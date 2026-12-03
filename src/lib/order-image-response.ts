import type { SupabaseClient } from "@supabase/supabase-js";
import { getOrderImage } from "@/lib/order-images";

export const privateOrderImageHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

export function orderImageUnavailable(status: number) {
  return new Response(null, { status, headers: privateOrderImageHeaders });
}

export async function orderImageResponse(db: SupabaseClient, path: string) {
  const headers = { ...privateOrderImageHeaders, "Content-Type": "image/png" };
  const primary = await getOrderImage(path).then(
    image => ({ image, unavailable: false }),
    () => ({ image: null, unavailable: true }),
  );
  if (primary.image) return new Response(primary.image, { headers });
  if (process.env.ORDER_STORAGE_PROVIDER === "supabase") {
    return orderImageUnavailable(primary.unavailable ? 503 : 404);
  }
  try {
    const { data, error } = await db.storage.from("finished-designs").download(path);
    if (data) return new Response(data, { headers });
    const missing = error && "statusCode" in error && String(error.statusCode) === "404";
    return orderImageUnavailable(!primary.unavailable && missing ? 404 : 503);
  } catch {
    return orderImageUnavailable(503);
  }
}
