import { createClient } from "@supabase/supabase-js";
import { publicArtworkSchema } from "@/lib/design";
import { orderTemplateSuffix } from "@/lib/order-preview";
import { orderImageResponse, orderImageUnavailable, privateOrderImageHeaders } from "@/lib/order-image-response";
import { orderReference, parsePublicDesignCode } from "@/lib/order-reference";
import { customerCanEditStatus } from "@/lib/order-edit";
import { canEditFromCookie } from "@/lib/order-edit-session";

type ViewContext = { params: Promise<{ code: string }> };

async function serveDesign(request: Request, context: ViewContext, checkOnly: boolean) {
  const { code } = await context.params;
  const lookup = parsePublicDesignCode(code);
  if (!lookup) return orderImageUnavailable(404);

  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return orderImageUnavailable(503);
  const db = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const orders = () => db.from("design_orders");
  const order = await orders().select("image_path,order_number,status")
    .eq(lookup.column, lookup.value).eq("deletion_pending", false).neq("status", "borrador").maybeSingle();
  if (order.error) return orderImageUnavailable(503);
  if (!order.data) return orderImageUnavailable(404);
  const codeForEdit = orderReference(order.data.order_number);
  const editAllowed = customerCanEditStatus(order.data.status) && canEditFromCookie(request, codeForEdit, SUPABASE_SERVICE_ROLE_KEY);
  const headers = new Headers(privateOrderImageHeaders);
  if (editAllowed) headers.set("X-Design-Edit-Code", codeForEdit);
  if (checkOnly) return new Response(null, { status: 204, headers });
  if (new URL(request.url).searchParams.get("format") === "3d" && !order.data.image_path.endsWith(orderTemplateSuffix)) {
    const stored = await orders().select("design")
      .eq(lookup.column, lookup.value).eq("deletion_pending", false).neq("status", "borrador").maybeSingle();
    if (stored.error) return orderImageUnavailable(503);
    const artwork = publicArtworkSchema.safeParse(stored.data?.design);
    if (!artwork.success) return orderImageUnavailable(404);
    return Response.json(artwork.data, { headers });
  }
  const image = await orderImageResponse(db, order.data.image_path);
  if (image.ok && editAllowed) image.headers.set("X-Design-Edit-Code", codeForEdit);
  return image;
}

export function HEAD(request: Request, context: ViewContext) {
  return serveDesign(request, context, true);
}

export function GET(request: Request, context: ViewContext) {
  return serveDesign(request, context, false);
}
