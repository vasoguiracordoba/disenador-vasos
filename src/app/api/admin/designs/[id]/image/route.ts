import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { orderImageResponse, orderImageUnavailable, privateOrderImageHeaders } from "@/lib/order-image-response";
import { canAccessAdmin } from "@/lib/admin-access";
import { orderLayerPath } from "@/lib/order-layers";
import { getOrderImage } from "@/lib/order-images";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return new Response(null, { status: 401 });
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return new Response(null, { status: 503 });
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });

  const db = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const auth = await db.auth.getClaims(token);
  if (auth.error || !canAccessAdmin(auth.data?.claims)) {
    return new Response(null, { status: 403 });
  }
  const order = await db.from("design_orders").select("image_path").eq("id", id).maybeSingle();
  if (order.error) return new Response(null, { status: 503 });
  if (!order.data) return new Response(null, { status: 404 });
  if (new URL(request.url).searchParams.get("layers") === "1") {
    const path = orderLayerPath(order.data.image_path);
    if (!path) return orderImageUnavailable(404);
    try {
      const bundle = await getOrderImage(path);
      return bundle ? new Response(bundle, { headers: { ...privateOrderImageHeaders, "Content-Type": "application/json" } }) : orderImageUnavailable(404);
    } catch { return orderImageUnavailable(503); }
  }
  return orderImageResponse(db, order.data.image_path);
}
