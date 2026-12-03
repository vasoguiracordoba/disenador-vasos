import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { designDraftSchema, restoreDraftStartMode } from "@/lib/design";
import { customerCanEditStatus } from "@/lib/order-edit";
import { orderLayerIds, orderLayerPath } from "@/lib/order-layers";
import { orderReference } from "@/lib/order-reference";
import { productionAdmin, productionResponse as reply } from "@/lib/production-admin";
import { driveAccess, driveConfig, DriveError, driveRootReady, reserveDriveIds, writeProductionPdf } from "@/lib/production-drive";
import { maxProductionPdfBytes, productionFolderName, productionNames, productionPoints } from "@/lib/production-layout";
import { receiveTransfer, reserveTransfer } from "@/lib/order-transfer-server";
import { transferHeader } from "@/lib/order-transfer-parts";

export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };
const orderColumns = "id,order_number,status,deletion_pending,updated_at,design,image_path,cup_quantity,customer_name,production_folder_id,production_file_id";
const validRevision = z.iso.datetime({ offset: true });
const transferScope = (id: string, revision: string) => `pdf:${id}:${revision}`;

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const revision = validRevision.safeParse(request.headers.get("x-order-revision"));
  if (!z.uuid().safeParse(id).success || !revision.success) return reply({ message: "Reabrí el pedido antes de generar el PDF." }, 400);
  const db = await productionAdmin(request);
  if (!db) return reply({ message: "Ingresá al panel del equipo." }, 403);
  if (!driveConfig()) return reply({ message: "Configurá Google Drive antes de pasar a producción." }, 503);
  const { data, error } = await db.from("design_orders").select("status").eq("id", id)
    .eq("updated_at", revision.data).eq("deletion_pending", false).maybeSingle();
  if (error) return reply({ message: "No pudimos revisar el pedido." }, 503);
  if (!data || !customerCanEditStatus(data.status)) return reply({ message: "El pedido cambió. Actualizá el detalle." }, 409);
  return reserveTransfer(request, db, transferScope(id, revision.data), maxProductionPdfBytes);
}

async function readPdf(request: Request) {
  if (request.headers.get("content-type") !== "application/pdf" || Number(request.headers.get("content-length")) > maxProductionPdfBytes) return;
  const reader = request.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxProductionPdfBytes) { await reader.cancel(); return; }
    chunks.push(value);
  }
  const pdf = Buffer.concat(chunks, length);
  return pdf.subarray(0, 5).toString("ascii") === "%PDF-" ? pdf : undefined;
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const parsedRevision = validRevision.safeParse(request.headers.get("x-order-revision"));
  if (!z.uuid().safeParse(id).success || !parsedRevision.success) {
    return reply({ message: "Reabrí el pedido antes de generar el PDF." }, 400);
  }
  const revision = parsedRevision.data;
  const db = await productionAdmin(request);
  if (!db) return reply({ message: "Ingresá al panel del equipo." }, 403);
  const config = driveConfig();
  if (!config) return reply({ message: "Configurá Google Drive antes de pasar a producción." }, 503);

  const { data: order, error } = await db.from("design_orders").select(orderColumns).eq("id", id).eq("deletion_pending", false).maybeSingle();
  if (error || !order) return reply({ message: "No pudimos recuperar el pedido." }, error ? 503 : 404);
  if (order.status === "en_produccion" && order.production_folder_id && order.production_file_id) {
    return reply({ folderId: order.production_folder_id, fileId: order.production_file_id });
  }
  if (order.updated_at !== revision || !customerCanEditStatus(order.status)) {
    return reply({ message: "El pedido cambió o su estado ya no permite generar el PDF. Actualizá el detalle." }, 409);
  }
  const source = designDraftSchema.safeParse(order.design);
  if (!source.success) return reply({ message: "El pedido no conserva un diseño editable válido." }, 409);
  const draft = restoreDraftStartMode(source.data);
  if (orderLayerIds(draft).length && !orderLayerPath(order.image_path)) {
    return reply({ message: "Faltan capas de imagen. Abrí el diseño y volvé a guardarlo con sus imágenes antes de exportar." }, 409);
  }
  let pageCount: number;
  try { pageCount = productionNames(draft, order.cup_quantity).length; }
  catch (error) { return reply({ message: (error as Error).message }, 409); }
  const pdf = request.headers.has(transferHeader)
    ? await receiveTransfer(request, db, transferScope(id, revision), maxProductionPdfBytes).catch(() => null)
    : await readPdf(request);
  if (!pdf || pdf.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return reply({ message: "El PDF es inválido, supera 60 MB o la carga quedó incompleta. Volvé a intentar." }, 400);
  }
  try {
    const document = await PDFDocument.load(pdf, { updateMetadata: false, throwOnInvalidObject: true });
    if (document.getPageCount() !== pageCount || document.getPages().some(page => {
      const { width, height } = page.getSize();
      return Math.abs(width - productionPoints.width) > .01 || Math.abs(height - productionPoints.height) > .01;
    })) throw new Error();
  } catch {
    return reply({ message: "El PDF no coincide con la cantidad de vasos o el formato de 27 × 21 cm." }, 400);
  }

  const uploads = () => db.from("production_exports");
  const exportRow = () => uploads().select("folder_id,file_id,folder_name").eq("order_id", id).eq("root_id", config.folderId).maybeSingle();
  const lease = randomUUID();
  let claimed = false;
  try {
    const token = await driveAccess(db, config);
    if (!await driveRootReady(token, config.folderId)) throw new DriveError("Autorizá la carpeta de destino en Google Drive.", 409);
    let reserved = await exportRow();
    if (reserved.error) throw reserved.error;
    if (!reserved.data) {
      const [folder_id, file_id] = await reserveDriveIds(token);
      const { error } = await uploads().upsert({
        order_id: id, root_id: config.folderId, folder_id, file_id, folder_name: productionFolderName(order.customer_name, new Date()),
      }, { onConflict: "order_id,root_id", ignoreDuplicates: true });
      if (error) throw error;
      reserved = await exportRow();
    }
    if (reserved.error || !reserved.data) throw new Error("No se pudo reservar la exportación.");
    const busy = await uploads().update({ lease, lease_until: new Date(Date.now() + 300_000).toISOString() })
      .eq("order_id", id).eq("root_id", config.folderId)
      .or("lease.is.null,lease_until.lt." + new Date().toISOString()).select("order_id").maybeSingle();
    if (busy.error) throw busy.error;
    if (!busy.data) throw new DriveError("Ya se está enviando este pedido a Drive. Esperá y volvé a abrir el detalle.", 409);
    claimed = true;
    const checkRevision = await db.from("design_orders").select("id").eq("id", id).eq("updated_at", revision!)
      .eq("status", order.status).eq("deletion_pending", false).maybeSingle();
    if (checkRevision.error || !checkRevision.data) throw new DriveError("El pedido cambió. Volvé a generar el PDF.", 409);
    const { folder_id: folderId, file_id: fileId, folder_name: folderName } = reserved.data;
    await writeProductionPdf(token, config.folderId, folderId, fileId, folderName, orderReference(order.order_number), pdf);
    const updated = await db.from("design_orders").update({
      status: "en_produccion", production_folder_id: folderId, production_file_id: fileId,
      production_exported_at: new Date().toISOString(), production_source_revision: revision,
    }).eq("id", id).eq("updated_at", revision!).eq("status", order.status).eq("deletion_pending", false).select("id").maybeSingle();
    if (updated.error || !updated.data) throw new DriveError("El pedido cambió durante la carga. Reabrilo para generar el PDF vigente.", 409);
    return reply({ folderId, fileId });
  } catch (error) {
    if (error instanceof DriveError) return reply({ message: error.message }, error.status);
    console.error("Falló la exportación de producción", orderReference(order.order_number));
    return reply({ message: "No pudimos guardar el PDF en Drive. Podés volver a intentar." }, 503);
  } finally {
    if (claimed) await uploads().update({ lease: null, lease_until: null }).eq("order_id", id).eq("root_id", config.folderId).eq("lease", lease);
  }
}
