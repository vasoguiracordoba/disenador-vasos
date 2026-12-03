import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { canAccessAdmin } from "@/lib/admin-access";
import { deleteOrderImage } from "@/lib/order-images";
import { orderLayerPath } from "@/lib/order-layers";
import { canDeleteOrder } from "@/lib/order-status";
import { deleteProductionFolder, driveAccess, driveConfig, DriveError } from "@/lib/production-drive";
import { productionAdmin } from "@/lib/production-admin";

const confirmation = z.object({ updatedAt: z.iso.datetime({ offset: true }) });
export const maxDuration = 180;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const payload = z.object({ activityRevision: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !payload.success) return new Response(null, { status: 400 });

  try {
    const db = await productionAdmin(request);
    if (!db) return new Response(null, { status: 403 });
    const { error } = await db.from("design_orders").update({ unread_activity: null })
      .eq("id", id).eq("activity_revision", payload.data.activityRevision).not("unread_activity", "is", null);
    return new Response(null, { status: error ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ message: "Ingresá al panel del equipo." }, { status: 401 });
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ message: "Servicio no disponible." }, { status: 503 });
  }
  const db = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const auth = await db.auth.getClaims(token);
  if (auth.error || !canAccessAdmin(auth.data?.claims)) {
    return Response.json({ message: "Acceso restringido al equipo." }, { status: 403 });
  }
  const { id } = await context.params;
  const parsed = confirmation.safeParse(await request.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !parsed.success) {
    return Response.json({ message: "No pudimos validar el pedido." }, { status: 400 });
  }

  const lookup = await db.from("design_orders")
    .select("image_path,request_hash,deletion_pending,status,production_folder_id").eq("id", id).maybeSingle();
  if (lookup.error) return Response.json({ message: "No pudimos consultar el pedido." }, { status: 503 });
  if (!lookup.data) return new Response(null, { status: 204 });
  const order = lookup.data;
  if (!canDeleteOrder(order.status)) {
    return Response.json({ message: "Los pedidos en producción no se pueden eliminar." }, { status: 409 });
  }

  if (!order.deletion_pending) {
    const claim = await db.from("design_orders").update({ deletion_pending: true })
      .eq("id", id).eq("status", order.status).eq("updated_at", parsed.data.updatedAt).eq("deletion_pending", false)
      .select("id").maybeSingle();
    if (claim.error) return Response.json({ message: "No pudimos iniciar la eliminación. Reintentá." }, { status: 503 });
    if (!claim.data) return Response.json({ message: "El pedido cambió. Volvé a abrirlo antes de eliminarlo." }, { status: 409 });
  }

  try {
    const exports = await db.from("production_exports")
      .select("folder_id,root_id,lease,lease_until").eq("order_id", id);
    if (exports.error) throw new DriveError("No pudimos consultar las carpetas de Google Drive del pedido.");
    if (exports.data.some(row => row.lease && row.lease_until && Date.parse(row.lease_until) > Date.now())) {
      throw new DriveError("Hay una exportación en curso. Esperá a que termine y reintentá la eliminación.");
    }

    const folders = new Set(exports.data.map(row => row.folder_id));
    if (order.production_folder_id) folders.add(order.production_folder_id);
    if (folders.size) {
      const config = driveConfig();
      if (!config) throw new DriveError("Configurá Google Drive para completar la eliminación.");
      const roots = new Set([config.folderId, ...exports.data.map(row => row.root_id)]);
      if ([...folders].some(folder => roots.has(folder) || !/^[\w-]+$/.test(folder))) {
        throw new DriveError("No pudimos validar que la carpeta de Google Drive pertenezca al pedido.");
      }
      const token = await driveAccess(db, config);
      for (const folder of folders) await deleteProductionFolder(token, folder);
    }

    const paths = new Set([order.image_path]);
    if (/^[a-f0-9]{64}$/.test(order.request_hash)) paths.add(order.request_hash + ".png");
    const layers = orderLayerPath(order.image_path);
    if (layers) await deleteOrderImage(layers);
    for (const path of paths) await deleteOrderImage(path);
    if (process.env.ORDER_STORAGE_PROVIDER !== "supabase") {
      const legacy = await db.storage.from("finished-designs").remove([...paths]);
      if (legacy.error && !("statusCode" in legacy.error && String(legacy.error.statusCode) === "404")) throw legacy.error;
    }

    const result = await db.from("design_orders").delete().eq("id", id).eq("deletion_pending", true);
    if (result.error) throw result.error;
    return new Response(null, { status: 204 });
  } catch (error) {
    const message = error instanceof DriveError
      ? `${error.message} La eliminación quedó pendiente.`
      : "Quedó pendiente la eliminación. Podés reintentarlo.";
    return Response.json({ message, pending: true }, { status: 503 });
  }
}
