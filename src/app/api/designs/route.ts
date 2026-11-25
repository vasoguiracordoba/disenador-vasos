import {createHash} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {z} from "zod";
import {designDraftSchema,getNames,isContactComplete} from "@/lib/design";

const submission=z.object({token:z.uuid(),draft:designDraftSchema,image:z.string().max(5600000)});
const bucket="finished-designs";
function failure(message:string,status:number) {return Response.json({message},{status});}

export async function POST(request:Request) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !secret || !["localhost","127.0.0.1"].includes(new URL(url).hostname)) {
    return failure("El servicio local de diseños no está configurado.",503);
  }
  if(Number(request.headers.get("content-length"))>6500000) return failure("La muestra supera el tamaño permitido.",413);
  const parsed=submission.safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return failure("Revisá los datos y la imagen del diseño.",400);
  const {token,draft,image}=parsed.data;
  const names=getNames(draft.names);
  if(!isContactComplete(draft)||!names.length||names.length>400) return failure("Revisá el contacto y la lista de nombres.",400);
  const prefix="data:image/png;base64,";
  if(!image.startsWith(prefix)) return failure("La muestra debe ser PNG.",400);
  const bytes=Buffer.from(image.slice(prefix.length),"base64");
  if(bytes.length<32 || bytes.length>4194304 || bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a") return failure("La muestra es inválida.",400);

  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const hash=createHash("sha256").update(token).digest("hex");
  const path=hash+".png";
  const columns="id,tracking_code,created_at,status,customer_name,phone,design,notified_at";
  const lookup=()=>db.from("design_orders").select(columns).eq("request_hash",hash).maybeSingle();
  try {
    const existing=await lookup();
    if(existing.error) throw existing.error;
    let order=existing.data;
    if(!order) {
      const upload=await db.storage.from(bucket).upload(path,bytes,{contentType:"image/png",upsert:false});
      if(upload.error && String(upload.error.statusCode)!=="409" && !/already exists/i.test(upload.error.message)) throw upload.error;
      const inserted=await db.from("design_orders").insert({request_hash:hash,customer_name:draft.customerName.trim(),
        phone:draft.customerPhone.trim(),design:draft,image_path:path}).select(columns).single();
      if(inserted.error && inserted.error.code!=="23505") throw inserted.error;
      order=inserted.data ?? (await lookup()).data;
    }
    if(!order) throw new Error("missing receipt");
    if(!order.notified_at) {
      const now=new Date();
      const stale=new Date(now.getTime()-60000).toISOString();
      const claim=await db.from("design_orders").update({notification_claimed_at:now.toISOString()})
        .eq("id",order.id).is("notified_at",null).or("notification_claimed_at.is.null,notification_claimed_at.lt."+stale).select("id");
      if(claim.error || !claim.data?.length) return failure("Diseño guardado. Reintentá la confirmación en un momento.",503);
      try {
        const port=new URL(request.url).port || "3001";
        const link="http://localhost:"+port+"/admin?id="+order.id;
        const design=order.design;
        const message=[order.tracking_code,link,"ID: "+order.id,"Estado: "+order.status,"Creado: "+order.created_at,
          "Contacto: "+order.customer_name,"Teléfono: "+order.phone,"Modelo: "+design.modelId,"Título: "+design.headline,
          "Especialidad: "+design.specialty,"Frase: "+design.slogan,"Lista de nombres:",design.names].join("\n");
        const sent=await fetch("http://127.0.0.1:54324/api/v1/send",{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({From:{Email:"disenos@vasoguira.test"},To:[{Email:"equipo@vasoguira.test"}],
            Subject:"Diseño listo · "+order.tracking_code,Text:message}),signal:AbortSignal.timeout(5000)});
        if(!sent.ok) throw new Error("mail");
        const marked=await db.from("design_orders").update({notified_at:new Date().toISOString()}).eq("id",order.id);
        if(marked.error) throw marked.error;
      } catch {
        await db.from("design_orders").update({notification_claimed_at:null}).eq("id",order.id);
        return failure("Diseño guardado. Reintentá para avisar al equipo.",503);
      }
    }
    return Response.json({id:order.id,code:order.tracking_code});
  } catch {return failure("No pudimos confirmar el envío local. Podés reintentar.",503);}
}

const revisionSchema=z.object({id:z.uuid(),previous:z.string().max(200),draft:designDraftSchema,image:z.string().max(5600000)});
export async function PATCH(request:Request) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !secret || !["localhost","127.0.0.1"].includes(new URL(url).hostname))return failure("Servicio local no disponible.",503);
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if(!token)return failure("Ingresá al panel del equipo.",401);
  const db=createClient(url,secret,{auth:{persistSession:false}});
  const auth=await db.auth.getUser(token);
  if(auth.error || auth.data.user?.app_metadata.vasoguira_role!=="equipo")return failure("Acceso restringido al equipo.",403);
  const parsed=revisionSchema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return failure("Datos inválidos.",400);
  const {id,previous,draft,image}=parsed.data;
  if(!image.startsWith("data:image/png;base64,"))return failure("Muestra inválida.",400);
  const bytes=Buffer.from(image.slice(22),"base64");
  if(bytes.length>4194304 || bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")return failure("Muestra inválida.",400);
  const current=await db.from("design_orders").select("image_path").eq("id",id).single();
  if(current.error || current.data.image_path!==previous)return failure("El pedido cambió. Volvé a abrirlo antes de editar.",409);
  const path=id+"/"+crypto.randomUUID()+".png";
  const upload=await db.storage.from(bucket).upload(path,bytes,{contentType:"image/png"});
  if(upload.error)return failure("No pudimos guardar la muestra.",503);
  const result=await db.from("design_orders").update({design:draft,customer_name:draft.customerName,phone:draft.customerPhone,image_path:path})
    .eq("id",id).eq("image_path",previous).select("id").maybeSingle();
  if(result.error || !result.data){
    await db.storage.from(bucket).remove([path]);
    return failure("No pudimos aplicar esta revisión. Volvé a abrir el pedido.",409);
  }
  await db.storage.from(bucket).remove([previous]);
  return Response.json({id});
}
