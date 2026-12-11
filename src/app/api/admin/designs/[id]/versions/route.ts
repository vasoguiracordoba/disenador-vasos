import { z } from "zod";
import { designDraftSchema } from "@/lib/design";
import { orderImageResponse, orderImageUnavailable } from "@/lib/order-image-response";
import { getOrderImage } from "@/lib/order-images";
import { orderLayerPath } from "@/lib/order-layers";
import { isProtectedOrder } from "@/lib/order-status";
import { removeDiscardedOrderVersions } from "@/lib/order-version-files";
import { productionAdmin, productionResponse as reply } from "@/lib/production-admin";

type Context = { params: Promise<{ id: string }> };
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("cleanup") }),
  z.strictObject({ action: z.literal("restore"), version: z.uuid(), updatedAt: z.iso.datetime({ offset: true }) }),
]);
const unavailable = { message: "No pudimos consultar el historial." };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const version = new URL(request.url).searchParams.get("preview");
  if (!z.uuid().safeParse(id).success || (version && !z.uuid().safeParse(version).success)) return reply(unavailable, 400);
  try {
    const db = await productionAdmin(request);
    if (!db) return reply({ message: "Ingresá al panel del equipo." }, 403);
    const order = await db.from("design_orders").select("status").eq("id", id).eq("deletion_pending", false).maybeSingle();
    if (order.error) return reply(unavailable, 503);
    if (!order.data) return reply(unavailable, 404);

    const versions = () => db.from("order_design_versions").select("id,archived_at,source")
      .eq("order_id", id).not("design", "is", null).order("archived_at", { ascending: false }).order("id", { ascending: false }).limit(3);
    if (version) {
      if (isProtectedOrder(order.data.status)) return orderImageUnavailable(404);
      const result = await db.from("order_design_versions").select("image_path")
        .eq("order_id", id).eq("id", version).not("design", "is", null).maybeSingle();
      if (result.error || !result.data) return orderImageUnavailable(result.error ? 503 : 404);
      return await orderImageResponse(db, result.data.image_path);
    }
    const [history, cleanup] = await Promise.all([
      isProtectedOrder(order.data.status) ? Promise.resolve({ data: [], error: null }) : versions(),
      db.from("order_design_versions").select("id").eq("order_id", id).is("design", null).limit(1),
    ]);
    if (history.error || cleanup.error) return reply(unavailable, 503);
    return reply({ versions: history.data, cleanupPending: Boolean(cleanup.data?.length) });
  } catch {
    return reply(unavailable, 503);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !parsed.success) return reply({ message: "Revisá la versión seleccionada." }, 400);
  try {
    const db = await productionAdmin(request);
    if (!db) return reply({ message: "Ingresá al panel del equipo." }, 403);
    if (parsed.data.action === "cleanup") {
      const cleaned = await removeDiscardedOrderVersions(db, id);
      return reply({ cleanupPending: !cleaned });
    }
    const { version, updatedAt } = parsed.data;
    const order = await db.from("design_orders").select("status,image_path,design,customer_name,phone,cup_quantity")
      .eq("id", id).eq("updated_at", updatedAt).eq("deletion_pending", false).maybeSingle();
    if (order.error) return reply(unavailable, 503);
    if (!order.data || isProtectedOrder(order.data.status)) {
      return reply({ message: "El pedido cambió o ya está en producción. Actualizá el detalle." }, 409);
    }
    const saved = await db.from("order_design_versions").select("image_path,design")
      .eq("order_id", id).eq("id", version).not("design", "is", null).maybeSingle();
    if (saved.error) return reply(unavailable, 503);
    if (!saved.data) return reply({ message: "Esa versión ya no está disponible." }, 404);
    const current = designDraftSchema.safeParse(order.data.design);
    if (!current.success) return reply({ message: "No pudimos recuperar los datos del diseño vigente." }, 409);
    const draft = designDraftSchema.safeParse({
      ...saved.data.design,
      customerName: order.data.customer_name,
      customerPhone: order.data.phone,
      customerPhoneCountry: current.data.customerPhoneCountry,
      customerPhoneFromLink: current.data.customerPhoneFromLink,
      names: current.data.names,
      nameDetails: current.data.nameDetails,
      cupQuantity: order.data.cup_quantity,
    });
    if (!draft.success) return reply({ message: "Esa versión no conserva un diseño válido." }, 409);

    // Check the assets before committing the new active version. The guarded update prevents a parallel
    // edit, production export or deletion from reactivating a version that was discarded in the meantime.
    const preview = await orderImageResponse(db, saved.data.image_path);
    if (!preview.ok) return reply({ message: "No pudimos recuperar la muestra de esa versión." }, preview.status === 404 ? 409 : 503);
    await preview.body?.cancel();
    const layers = orderLayerPath(saved.data.image_path);
    if (layers) {
      const bundle = await getOrderImage(layers);
      if (!bundle) return reply({ message: "No pudimos recuperar las capas de esa versión." }, 409);
      await bundle.cancel();
    }
    const result = await db.from("design_orders").update({
      design: draft.data, image_path: saved.data.image_path, design_revision_source: "restauracion",
    }).eq("id", id).eq("updated_at", updatedAt).eq("status", order.data.status)
      .eq("image_path", order.data.image_path).eq("deletion_pending", false).select("id").maybeSingle();
    if (result.error) return reply({ message: "No pudimos restaurar esa versión." }, 503);
    if (!result.data) return reply({ message: "El pedido cambió. Actualizá el detalle antes de restaurar." }, 409);
    return reply({ cleanupPending: !await removeDiscardedOrderVersions(db, id) });
  } catch {
    return reply({ message: "No pudimos restaurar esa versión. Volvé a intentarlo." }, 503);
  }
}
