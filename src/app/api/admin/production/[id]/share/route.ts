import { nameRowLabel, rowsWithDetails } from "../../../../../../lib/name-details";
import { z } from "zod";
import { loadProductionState } from "@/lib/production-adjustments-server";
import { orderReference } from "@/lib/order-reference";
import { isProtectedOrder } from "@/lib/order-status";
import { productionAdmin, productionResponse as reply } from "@/lib/production-admin";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return reply({}, 404);

  try {
    const db = await productionAdmin(request);
    if (!db) return reply({}, 403);

    const { data: order, error } = await db.from("design_orders")
      .select("order_number,status,design,cup_quantity,production_folder_id,production_file_id")
      .eq("id", id).eq("deletion_pending", false).maybeSingle();
    if (error) return reply({}, 503);
    if (!order || !isProtectedOrder(order.status) || !order.production_folder_id || !order.production_file_id) {
      return reply({}, 404);
    }

    const { data: exported, error: exportError } = await db.from("production_exports").select("folder_name")
      .eq("order_id", id).eq("folder_id", order.production_folder_id).eq("file_id", order.production_file_id).maybeSingle();
    if (exportError) return reply({}, 503);
    if (!exported) return reply({ message: "No encontramos el nombre de la carpeta de producción." }, 404);

    const { state: { quantity, names, nameDetails, pending, additions, consolidated } } = await loadProductionState(db, id, order);
    if (pending) return reply({ message: "Terminá de guardar el ajuste de producción antes de compartir el pedido." }, 409);
    const code = orderReference(order.order_number);
    const folderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(order.production_folder_id)}`;
    const message = [
      `Pedido ${code} · Producción`,
      `Carpeta en Drive: ${exported.folder_name}`,
      folderUrl,
      "",
      `Vasos: ${quantity} en total · ${names.length} con nombre · ${quantity - names.length} sin nombre`,
      "",
      names.length ? "Nombres para imprimir:" : "Sin nombres para imprimir.",
      ...rowsWithDetails(names, nameDetails).map((row, index) => `${index + 1}. ${nameRowLabel(row)}`),
      ...(consolidated ? ["", "PDF principal actualizado con los vasos que corresponden."] : []),
      ...additions.flatMap(addition => [
        "",
        `Adicional ${addition.revision} · ${addition.quantity} vasos · ${addition.names.length} con nombre · ${addition.quantity - addition.names.length} sin nombre`,
        ...rowsWithDetails(addition.names, addition.name_details).map((row, index) => `${index + 1}. ${nameRowLabel(row)}`),
      ]),
    ].join("\n");
    return reply({ code, message });
  } catch {
    return reply({}, 503);
  }
}

const comboRequest = z.strictObject({ combo: z.enum(["lente", "tiro", "lente_y_tiro"]).nullable() });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return reply({}, 404);

  try {
    const db = await productionAdmin(request);
    if (!db) return reply({}, 403);
    const parsed = comboRequest.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ message: "Elegí un combo válido." }, 400);

    const { data, error } = await db.from("design_orders")
      .update({ production_combo: parsed.data.combo })
      .eq("id", id).eq("status", "en_produccion").eq("deletion_pending", false)
      .not("production_folder_id", "is", null).not("production_file_id", "is", null)
      .select("id").maybeSingle();
    if (error) return reply({ message: "No pudimos guardar el combo. Volvé a intentarlo." }, 503);
    if (!data) return reply({ message: "El pedido ya no permite registrar un combo." }, 409);
    return reply({ combo: parsed.data.combo });
  } catch {
    return reply({ message: "No pudimos guardar el combo. Volvé a intentarlo." }, 503);
  }
}
