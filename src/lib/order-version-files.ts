import type { SupabaseClient } from "@supabase/supabase-js";
import { deleteOrderImage } from "./order-images";
import { orderLayerPath } from "./order-layers";

export async function removeOrderArtwork(db: SupabaseClient, previews: Iterable<string>) {
  const keys = new Set<string>();
  for (const path of previews) {
    keys.add(path);
    const layers = orderLayerPath(path);
    if (layers) keys.add(layers);
  }
  if (!keys.size) return;
  for (const key of keys) await deleteOrderImage(key);
  if (process.env.ORDER_STORAGE_PROVIDER !== "supabase") {
    const legacy = await db.storage.from("finished-designs").remove([...keys]);
    if (legacy.error && !("statusCode" in legacy.error && String(legacy.error.statusCode) === "404")) throw legacy.error;
  }
}

export async function removeDiscardedOrderVersions(db: SupabaseClient, orderId: string): Promise<boolean> {
  const batchSize = 12;
  try {
    const { data, error } = await db.from("order_design_versions").select("id,image_path")
      .eq("order_id", orderId).is("design", null).order("archived_at").limit(batchSize + 1);
    if (error || !data) return false;
    const discarded = data.slice(0, batchSize);
    if (!discarded.length) return true;
    const removed = await Promise.allSettled(discarded.map(row => removeOrderArtwork(db, [row.image_path])));
    const complete = discarded.filter((_, index) => removed[index].status === "fulfilled");
    if (complete.length) {
      const cleared = await db.from("order_design_versions").delete()
        .eq("order_id", orderId).is("design", null).in("id", complete.map(row => row.id));
      if (cleared.error) return false;
    }
    return complete.length === data.length;
  } catch {
    return false;
  }
}
