import {createHash,randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {z} from "zod";
import {after,NextResponse} from "next/server";
import {designDraftSchema,getNames,hasStudentNamePlacement,isContactComplete,isCupQuantity,maxOrderNames,maxOrderNamesLength,minCupQuantity} from "@/lib/design";
import {deleteOrderImage,putOrderImage} from "@/lib/order-images";
import {canAccessAdmin} from "@/lib/admin-access";
import {orderTemplateSuffix} from "@/lib/order-preview";
import {orderNumber,orderReference,publicDesignHref} from "@/lib/order-reference";
import {isProtectedOrder,orderStatusInfo} from "@/lib/order-status";
import {layerPreviewSuffix,orderLayerData,orderLayerIds,orderLayerLimit,orderLayerPath} from "@/lib/order-layers";
import {validateUpload} from "@/lib/image-processing/validation";
import type {DesignDraft} from "@/lib/design";
import {gmailNotificationConfig,sendGmailNotification} from "@/lib/gmail-notification";
import {removeDiscardedOrderVersions} from "@/lib/order-version-files";
import {orderImageResponse} from "@/lib/order-image-response";
import {orderNotificationContent} from "@/lib/order-notification-content";
import {privacyPolicyVersion} from "@/lib/privacy-policy";
import {customerEditableStatuses,customerCanEditStatus} from "@/lib/order-edit";
import {canEditFromCookie,setOrderEditCookie} from "@/lib/order-edit-session";
import {receiveTransfer,reserveTransfer,transferDatabase} from "@/lib/order-transfer-server";
import {transferCustomerHeader,transferHeader} from "@/lib/order-transfer-parts";

const orderImage=z.object({image:z.string().max(5600000),imageKind:z.literal("template").optional(),
  layers:z.record(z.string().min(1).max(100),z.string().max(orderLayerLimit)).optional()});
const submission=orderImage.extend({token:z.uuid(),draft:designDraftSchema,privacyVersion:z.string().max(32).optional()});
function failure(message:string,status:number) {return Response.json({message},{status});}
const maxOrderBody = 6_500_000 + orderLayerLimit;

function designTransferScope(request: Request) {
  const method = request.method === "PUT" ? request.headers.get("x-transfer-method") : request.method;
  if (method === "POST") return "design:new";
  if (/^Bearer .+$/.test(request.headers.get("authorization") ?? "")) return "design:team";
  const number = orderNumber(request.headers.get(transferCustomerHeader) ?? "");
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (secret && number !== undefined && canEditFromCookie(request, orderReference(number), secret)) {
    return "design:" + orderReference(number);
  }
}

export async function PUT(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Abrí el editor desde el sitio.", 403);
  const method = request.headers.get("x-transfer-method");
  if (method !== "POST" && method !== "PATCH") return failure("Carga no válida.", 400);
  const scope = designTransferScope(request);
  if (!scope) return failure("Necesitás acceso privado para editar este diseño.", 403);
  try {
    const db = transferDatabase();
    if (scope === "design:team") {
      const auth = await db.auth.getClaims(request.headers.get("authorization")!.slice(7));
      if (auth.error || !canAccessAdmin(auth.data?.claims)) return failure("Acceso restringido al equipo.", 403);
    }
    return reserveTransfer(request, db, scope, maxOrderBody);
  } catch {
    return failure("El servicio de carga no está disponible.", 503);
  }
}

async function readOrderRequest(request: Request) {
  if (request.headers.has(transferHeader)) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Abrí el editor desde el sitio.", 403);
    const scope = designTransferScope(request);
    if (!scope) return failure("Necesitás acceso privado para editar este diseño.", 403);
    try {
      const bytes = await receiveTransfer(request, transferDatabase(), scope, maxOrderBody);
      const json: unknown = JSON.parse(bytes.toString("utf8"));
      if (request.method === "PATCH" && scope !== "design:team" &&
          (!json || typeof json !== "object" || !("customerCode" in json) ||
           json.customerCode !== request.headers.get(transferCustomerHeader))) {
        return failure("La carga no corresponde al diseño que estás editando.", 403);
      }
      return { json };
    } catch {
      return failure("La carga está incompleta o venció. Volvé a intentar.", 400);
    }
  }
  if (Number(request.headers.get("content-length")) > maxOrderBody) return failure("El diseño supera el tamaño permitido.", 413);
  let size = 0;
  let tooLarge = false;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, stream) {
      size += chunk.byteLength;
      if (size > maxOrderBody) { tooLarge = true; stream.error(new Error("large order")); }
      else stream.enqueue(chunk);
    },
  }));
  const json: unknown = await new Response(body).json().catch(() => null);
  return tooLarge ? failure("El diseño supera el tamaño permitido.", 413) : { json };
}

async function layerBundle(draft: DesignDraft, layers: Record<string, string> = {}) {
  const ids = orderLayerIds(draft);
  const entries = Object.entries(layers);
  if (entries.length !== ids.length || ids.length > 128 || ids.some(id => !Object.hasOwn(layers, id))) throw new Error("missing layers");
  if (!ids.length) return;
  const content = Buffer.from(JSON.stringify(layers));
  if (content.length > orderLayerLimit) throw new Error("large layers");
  for (const [, value] of entries) {
    const match = orderLayerData.exec(value);
    if (!match || match[2].length % 4) throw new Error("invalid layer");
    const mime = await validateUpload(new File([Buffer.from(match[2], "base64")], "layer"));
    if (mime !== `image/${match[1]}`) throw new Error("invalid layer type");
  }
  return content;
}

async function deleteRevision(path: string) {
  const layers = orderLayerPath(path);
  await Promise.allSettled([deleteOrderImage(path), ...(layers ? [deleteOrderImage(layers)] : [])]);
}

function orderNotice(
  order: Omit<Parameters<typeof orderNotificationContent>[0], "adminLink" | "publicLink" | "isTemplate" | "filename">,
  origin: string, path: string, image: Buffer,
) {
  const isTemplate = path.endsWith(orderTemplateSuffix);
  const filename = `${order.reference}-${isTemplate ? "plantilla" : "diseno"}.png`;
  return {
    ...orderNotificationContent({
      ...order, isTemplate, filename,
      adminLink: new URL(`/admin?id=${encodeURIComponent(order.reference)}`, origin).href,
      publicLink: new URL(publicDesignHref(order.reference), origin).href,
    }),
    attachment: { filename, content: image, contentType: "image/png" as const },
  };
}

async function sendLocalOrderNotice({ subject, text, html, attachment }: ReturnType<typeof orderNotice>) {
  const sent = await fetch("http://127.0.0.1:54324/api/v1/send", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: "disenos@vasoguira.test" }, To: [{ Email: "equipo@vasoguira.test" }], Subject: subject, Text: text, HTML: html,
      Attachments: [{ Filename: attachment.filename, ContentType: attachment.contentType, Content: attachment.content.toString("base64") }],
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!sent.ok) throw new Error("No se pudo enviar el aviso local");
}

export async function POST(request:Request) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !secret) {
    return failure("El servicio de diseños no está configurado.",503);
  }
  const local=["localhost","127.0.0.1"].includes(new URL(url).hostname);
  const body = await readOrderRequest(request);
  if (body instanceof Response) return body;
  const parsed=submission.safeParse(body.json);
  if(!parsed.success) return failure("Revisá los datos y la imagen del diseño.",400);
  if(parsed.data.privacyVersion!==privacyPolicyVersion) {
    return failure("Aceptá la política de privacidad vigente para confirmar el diseño. Si la página estaba abierta, recargala e intentá de nuevo.",400);
  }
  const {token,image,imageKind}=parsed.data;
  const names=getNames(parsed.data.draft.names);
  if(parsed.data.draft.nameDetails && parsed.data.draft.nameDetails.length !== names.length) return failure("Revisá los detalles de los nombres.",400);
  const draft={...parsed.data.draft,names:names.join("\n"),cupQuantity:parsed.data.draft.cupQuantity??minCupQuantity};
  if(!isContactComplete(draft)) return failure("Revisá el nombre de contacto y el WhatsApp.",400);
  if(names.length>maxOrderNames) return failure(`Podés cargar hasta ${maxOrderNames} nombres.`,400);
  if(draft.names.length>maxOrderNamesLength) return failure(`Los nombres pueden ocupar hasta ${maxOrderNamesLength} caracteres.`,400);
  if(!isCupQuantity(draft.cupQuantity,names.length)) return failure("La cantidad de vasos debe cubrir todos los nombres cargados.",400);
  if(names.length && !hasStudentNamePlacement(draft)) return failure("Ubicá el nombre del alumno en el diseño antes de cargar nombres.",400);
  const prefix="data:image/png;base64,";
  if(!image.startsWith(prefix)) return failure("La muestra debe ser PNG.",400);
  const bytes=Buffer.from(image.slice(prefix.length),"base64");
  if(bytes.length<32 || bytes.length>4194304 || bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a") return failure("La muestra es inválida.",400);
  let bundle;
  try { bundle=await layerBundle(draft,parsed.data.layers); }
  catch { return failure("Revisá las capas de imagen del diseño.",400); }

  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const hash=createHash("sha256").update(token).digest("hex");
  const path=hash+"/"+createHash("sha256").update(bytes).update(bundle??"").digest("hex")+(bundle?layerPreviewSuffix:imageKind==="template"?orderTemplateSuffix:".png");
  const columns="id,order_number,created_at,status,customer_name,phone,design,image_path,notified_at,deletion_pending";
  const lookup=()=>db.from("design_orders").select(columns).eq("request_hash",hash).maybeSingle();
  let operation="lookup";
  try {
    const existing=await lookup();
    if(existing.error) throw existing.error;
    let order=existing.data;
    if(!order) {
      operation="image upload";
      await putOrderImage(path,bytes,true);
      if(bundle) await putOrderImage(orderLayerPath(path)!,bundle,true,"application/json");
      operation="database insert";
      const inserted=await db.from("design_orders").insert({request_hash:hash,customer_name:draft.customerName.trim(),
        phone:draft.customerPhone.trim(),design:draft,image_path:path,design_revision_source:"cliente",
        privacy_policy_version:privacyPolicyVersion,privacy_accepted_at:new Date().toISOString()}).select(columns).single();
      if(inserted.error && inserted.error.code!=="23505") throw inserted.error;
      order=inserted.data ?? (await lookup()).data;
      if(inserted.error?.code==="23505" && order && order.image_path!==path){
        await deleteRevision(path);
      }
    }
    if(!order) throw new Error("missing receipt");
    if(order.deletion_pending)return failure("Este pedido está pendiente de eliminación.",409);
    const reference=orderReference(order.order_number);
    const savedOrder=order;
    async function newOrderNotice(origin: string) {
      const { design }=savedOrder;
      let image=bytes;
      if (savedOrder.image_path!==path) {
        const stored=await orderImageResponse(db,savedOrder.image_path);
        if (!stored.ok) throw new Error("No se pudo recuperar la plantilla del pedido");
        image=Buffer.from(await stored.arrayBuffer());
      }
      return orderNotice({
        reference, status: orderStatusInfo(savedOrder.status).label, createdAt: savedOrder.created_at,
        customerName: savedOrder.customer_name, phone: savedOrder.phone, cupQuantity: design.cupQuantity ?? minCupQuantity,
        nameCount: getNames(design.names).length,
      }, origin, savedOrder.image_path, image);
    }
    const gmail=gmailNotificationConfig();
    if(gmail && !order.notified_at) {
      const {id}=order;
      after(async () => {
        const timestamp=new Date();
        const claimTime=timestamp.toISOString();
        const expired=new Date(timestamp.getTime()-60_000).toISOString();
        try {
          const claim=await db.from("design_orders").update({notification_claimed_at:claimTime})
            .eq("id",id).eq("deletion_pending",false).is("notified_at",null)
            .or("notification_claimed_at.is.null,notification_claimed_at.lt."+expired).select("id");
          if (claim.error) throw new Error("No se pudo reservar la notificación");
          if (!claim.data?.length) return;
          try {
            await sendGmailNotification(gmail,await newOrderNotice(gmail.origin));
          } catch (error) {
            await db.from("design_orders").update({notification_claimed_at:null}).eq("id",id).eq("notification_claimed_at",claimTime);
            throw error;
          }
          const marked=await db.from("design_orders").update({notified_at:new Date().toISOString()}).eq("id",id).eq("notification_claimed_at",claimTime);
          if(marked.error) throw new Error("El correo se envió pero no se pudo registrar el aviso");
        } catch (error) {
          const code=error && typeof error === "object" && "code" in error ? error.code : undefined;
          const reason=typeof code === "string" && /^(?:EAUTH|ECONNECTION|ETIMEDOUT|ESOCKET|EENVELOPE|EMESSAGE)$/.test(code) ? ` (${code})` : "";
          console.error(`No se pudo completar el aviso Gmail de ${reference}${reason}`);
        }
      });
    } else if(!gmail && local && !order.notified_at) {
      const now=new Date();
      const stale=new Date(now.getTime()-60000).toISOString();
      const claim=await db.from("design_orders").update({notification_claimed_at:now.toISOString()})
        .eq("id",order.id).eq("deletion_pending",false).is("notified_at",null).or("notification_claimed_at.is.null,notification_claimed_at.lt."+stale).select("id");
      if(claim.error || !claim.data?.length) return failure("Diseño guardado. Reintentá la confirmación en un momento.",503);
      try {
        const port=new URL(request.url).port || "3001";
        await sendLocalOrderNotice(await newOrderNotice("http://localhost:"+port));
        const marked=await db.from("design_orders").update({notified_at:new Date().toISOString()}).eq("id",order.id);
        if(marked.error) throw marked.error;
      } catch {
        await db.from("design_orders").update({notification_claimed_at:null}).eq("id",order.id);
        return failure("Diseño guardado. Reintentá para avisar al equipo.",503);
      }
    }
    const response=NextResponse.json({id:order.id,code:reference,viewCode:reference}, {headers:{"Cache-Control":"private, no-store"}});
    if(customerCanEditStatus(order.status)) setOrderEditCookie(response,request,reference,secret);
    return response;
  } catch (error) {
    const detail=error instanceof Error && /^(R2 upload failed: \d{3}|Missing R2 configuration)$/.test(error.message) ? error.message : undefined;
    console.error(`Design order failed during ${operation}${detail ? ": "+detail : ""}`);
    return failure("No pudimos confirmar el diseño. Podés reintentar.",503);
  }
}

const revisionSchema=orderImage.extend({id:z.uuid(),previous:z.string().max(200),updatedAt:z.iso.datetime({offset:true}),draft:designDraftSchema,
  customerCode:z.string().max(14).optional(), personalizarNombres:z.boolean().optional()});
export async function PATCH(request:Request) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !secret)return failure("Servicio no disponible.",503);
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const db=createClient(url,secret,{auth:{persistSession:false}});
  if(token) {
    const auth=await db.auth.getClaims(token);
    if(auth.error || !canAccessAdmin(auth.data?.claims))return failure("Acceso restringido al equipo.",403);
  } else if(request.headers.get("sec-fetch-site")==="cross-site") {
    return failure("Abrí el editor desde la vista del diseño.",403);
  }
  const body = await readOrderRequest(request);
  if (body instanceof Response) return body;
  const parsed=revisionSchema.safeParse(body.json);
  if(!parsed.success)return failure("Datos inválidos.",400);
  const {id,previous,updatedAt,image,imageKind}=parsed.data;
  const customerOrderNumber=token ? undefined : orderNumber(parsed.data.customerCode ?? "");
  if(!token && (customerOrderNumber===undefined || !canEditFromCookie(request,orderReference(customerOrderNumber),secret))) {
    return failure("Necesitás acceso privado para editar este diseño.",403);
  }
  if(!image.startsWith("data:image/png;base64,"))return failure("Muestra inválida.",400);
  const bytes=Buffer.from(image.slice(22),"base64");
  if(bytes.length<32 || bytes.length>4194304 || bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")return failure("Muestra inválida.",400);
  const currentQuery=db.from("design_orders").select("design,customer_name,phone,status").eq("id",id).eq("image_path",previous).eq("updated_at",updatedAt).eq("deletion_pending",false);
  if(customerOrderNumber!==undefined) currentQuery.eq("order_number",customerOrderNumber).in("status",customerEditableStatuses);
  const current=await currentQuery.maybeSingle();
  if(current.error || !current.data)return failure("El pedido cambió. Volvé a abrirlo antes de editar.",409);
  if(isProtectedOrder(current.data.status))return failure("El pedido está en producción o completado. El diseño está en modo de solo lectura.",409);
  const stored=designDraftSchema.safeParse(current.data.design);
  if(!stored.success){
    return failure("No pudimos recuperar el diseño original.",409);
  }
  const original=stored.data;
  const draft=customerOrderNumber===undefined ? {...parsed.data.draft} : {
    ...parsed.data.draft, customerName:current.data.customer_name, customerPhone:current.data.phone,
    customerPhoneCountry:original.customerPhoneCountry, cupQuantity:original.cupQuantity,
    names:parsed.data.personalizarNombres ? parsed.data.draft.names : original.names,
    nameDetails:parsed.data.personalizarNombres ? parsed.data.draft.nameDetails : original.nameDetails,
  };
  const names=getNames(draft.names);
  draft.names=names.join("\n");
  if(draft.nameDetails && draft.nameDetails.length !== names.length) return failure("Revisá los detalles de los nombres.",400);
  if((customerOrderNumber===undefined && !isContactComplete(draft)) || names.length>maxOrderNames || draft.names.length>maxOrderNamesLength) {
    return failure("Revisá el contacto y la lista de nombres.",400);
  }
  const savedQuantity=stored.data.cupQuantity??minCupQuantity;
  const cupQuantity=draft.cupQuantity??savedQuantity;
  if(names.length && !hasStudentNamePlacement(draft) && (draft.names!==getNames(stored.data.names).join("\n") ||
    JSON.stringify(draft.nameDetails ?? []) !== JSON.stringify(stored.data.nameDetails ?? []))) {
    return failure("Ubicá el nombre del alumno en el diseño antes de cambiar los nombres cargados.",400);
  }
  if(!isCupQuantity(cupQuantity,names.length) && (cupQuantity!==savedQuantity || names.length!==getNames(stored.data.names).length)) {
    return failure("La cantidad de vasos debe cubrir todos los nombres cargados.",400);
  }
  let bundle;
  try { bundle=await layerBundle(draft,parsed.data.layers); }
  catch { return failure("Revisá las capas de imagen del diseño.",400); }
  const path=id+"/"+crypto.randomUUID()+(bundle?layerPreviewSuffix:imageKind==="template"?orderTemplateSuffix:".png");
  try {
    await putOrderImage(path,bytes);
    if(bundle) await putOrderImage(orderLayerPath(path)!,bundle,false,"application/json");
  } catch {
    await deleteRevision(path);
    return failure("No pudimos guardar la muestra.",503);
  }
  const updateQuery=db.from("design_orders").update({
    design:{...draft,cupQuantity},
    design_revision_source:customerOrderNumber===undefined ? "equipo" : "cliente",
    ...(customerOrderNumber===undefined ? {customer_name:draft.customerName,phone:draft.customerPhone} :
      {status:"en_revision",unread_activity:"customer_edit",activity_revision:randomUUID()}),
    image_path:path,
  })
    .eq("id",id).eq("status",current.data.status).eq("image_path",previous).eq("updated_at",updatedAt).eq("deletion_pending",false);
  if(customerOrderNumber!==undefined) updateQuery.eq("order_number",customerOrderNumber).in("status",customerEditableStatuses);
  const result=await updateQuery.select("id,created_at,updated_at").maybeSingle();
  if(result.error || !result.data){
    // A network error may mean the database committed the update but the response was lost.
    if(!result.error) await deleteRevision(path);
    return failure("No pudimos aplicar esta revisión. Volvé a abrir el pedido.",409);
  }
  if(customerOrderNumber!==undefined) {
    const gmail=gmailNotificationConfig();
    const local=["localhost","127.0.0.1"].includes(new URL(url).hostname);
    if(gmail || local) {
      const reference=orderReference(customerOrderNumber);
      const {created_at:createdAt,updated_at:editedAt}=result.data;
      after(async () => {
        try {
          const origin=gmail?.origin ?? "http://localhost:"+(new URL(request.url).port || "3001");
          const notice=orderNotice({
            reference,status:orderStatusInfo("en_revision").label,createdAt,editedAt,
            customerName:draft.customerName,phone:draft.customerPhone,cupQuantity,nameCount:names.length,
          },origin,path,bytes);
          if(gmail) await sendGmailNotification(gmail,notice);
          else await sendLocalOrderNotice(notice);
        } catch {
          console.error(`No se pudo enviar el aviso de edición de ${reference}`);
        }
      });
    }
  }
  after(async () => {
    if (!await removeDiscardedOrderVersions(db, id)) console.error("Quedó pendiente la limpieza de versiones del pedido.");
  });
  return Response.json({id});
}
