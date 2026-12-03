import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { canAccessAdmin } from "@/lib/admin-access";
import { designDraftSchema } from "@/lib/design";
import { privateOrderImageHeaders, orderImageResponse } from "@/lib/order-image-response";
import { getOrderImage } from "@/lib/order-images";
import { orderLayerPath } from "@/lib/order-layers";
import { customerEditableStatuses } from "@/lib/order-edit";
import { canEditFromCookie, orderEditKey, setOrderEditCookie, verifyOrderEditKey } from "@/lib/order-edit-session";
import { orderNumber, orderReference } from "@/lib/order-reference";
import { orderTemplateSuffix } from "@/lib/order-preview";

type Context = { params: Promise<{ code: string }> };
const headers = privateOrderImageHeaders;
const unavailable = () => NextResponse.json({ message: "Este diseño no está disponible para edición." }, { status: 403, headers });
const failed = () => NextResponse.json({ message: "No pudimos recuperar el diseño. Volvé a intentarlo." }, { status: 503, headers });

async function editContext(context: Context) {
  const number = orderNumber((await context.params).code);
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: secret } = process.env;
  if (number === undefined || !url || !secret) return;
  const db = createClient(url, secret, { auth: { persistSession: false } });
  return { db, secret, code: orderReference(number), number };
}

export async function POST(request: Request, context: Context) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return unavailable();
  const edit = await editContext(context);
  if (!edit) return unavailable();
  const authorization = request.headers.get("authorization") ?? "";
  const adminToken = /^Bearer (.+)$/.exec(authorization)?.[1];
  const accessKey = /^Design (.+)$/.exec(authorization)?.[1];
  if (adminToken) {
    const auth = await edit.db.auth.getClaims(adminToken);
    if (auth.error || !canAccessAdmin(auth.data?.claims)) return unavailable();
  } else if (!verifyOrderEditKey(accessKey, edit.code, edit.secret)) {
    return unavailable();
  }

  const order = await edit.db.from("design_orders").select("id").eq("order_number", edit.number)
    .eq("deletion_pending", false).in("status", customerEditableStatuses).maybeSingle();
  if (order.error) return failed();
  if (!order.data) return unavailable();
  if (adminToken) return NextResponse.json({ key: orderEditKey(edit.code, edit.secret) }, { headers });
  const response = new NextResponse(null, { status: 204, headers });
  setOrderEditCookie(response, request, edit.code, edit.secret);
  return response;
}

export async function GET(request: Request, context: Context) {
  const edit = await editContext(context);
  if (!edit || !canEditFromCookie(request, edit.code, edit.secret)) return unavailable();

  const order = await edit.db.from("design_orders").select("id,updated_at,image_path,design").eq("order_number", edit.number)
    .eq("deletion_pending", false).in("status", customerEditableStatuses).maybeSingle();
  if (order.error) return failed();
  if (!order.data) return unavailable();
  const { id, updated_at: updatedAt, image_path: previous, design } = order.data;
  const assetRevision = new URL(request.url).searchParams.get("arte");
  if (assetRevision !== null) {
    if (assetRevision !== updatedAt) return unavailable();
    const bundlePath = orderLayerPath(previous);
    if (!bundlePath) return previous.endsWith(orderTemplateSuffix) ? orderImageResponse(edit.db, previous) : unavailable();
    try {
      const stream = await getOrderImage(bundlePath);
      return stream ? new Response(stream, { headers: { ...headers, "Content-Type": "application/json" } }) : failed();
    } catch {
      return failed();
    }
  }
  const draft = designDraftSchema.safeParse(design);
  if (!draft.success) return failed();
  return NextResponse.json({
    id, updatedAt, previous,
    draft: { ...draft.data, customerName: "", customerPhone: "", customerPhoneCountry: undefined, names: "", cupQuantity: undefined },
  }, { headers });
}
