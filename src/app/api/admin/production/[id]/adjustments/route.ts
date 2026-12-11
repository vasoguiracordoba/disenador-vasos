import { randomUUID } from "node:crypto";
import { z } from "zod";
import { formatName, hasStudentNamePlacement } from "@/lib/design";
import { receiveTransfer, reserveTransfer } from "@/lib/order-transfer-server";
import { transferHeader } from "@/lib/order-transfer-parts";
import { orderReference } from "@/lib/order-reference";
import { isProtectedOrder } from "@/lib/order-status";
import { nameDetailSchema } from "../../../../../../lib/name-details";
import { adjustmentError, nameDetailMatches } from "@/lib/production-adjustments";
import { loadProductionState } from "@/lib/production-adjustments-server";
import { productionAdmin, productionResponse as reply } from "@/lib/production-admin";
import { driveAccess, driveConfig, DriveError, driveRootReady, productionPdfToTrash, requireProductionPdf, reserveDriveIds, writeProductionFile } from "@/lib/production-drive";
import { maxProductionPdfBytes } from "@/lib/production-layout";
import { matchesProductionPdf, readProductionPdf } from "@/lib/production-pdf-request";

export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };
const intent = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
  kind: z.enum(["add", "reduce"]),
  quantity: z.number().int().min(1).max(400),
  nameDetails: z.array(nameDetailSchema.nullable()).max(400).optional(),
  names: z.array(z.string().min(1).max(8000).refine(name => !/[\r\n,]/.test(name) && formatName(name) === name)).max(400),
});
const fallback = "No pudimos guardar el ajuste en Google Drive. Podés reintentar desde el detalle.";

async function withOrder(request: Request, { params }: Context, handler: (input: NonNullable<Awaited<ReturnType<typeof findOrder>>>) => Promise<Response>) {
  try {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return reply({}, 404);
    const db = await productionAdmin(request);
    if (!db) return reply({ message: "Ingresá al panel del equipo." }, 403);
    const result = await findOrder(db, id);
    if (!result) return reply({ message: "El pedido no tiene un PDF de producción asociado." }, 404);
    return await handler(result);
  } catch (error) {
    if (error instanceof DriveError) return reply({ message: error.message }, error.status);
    return reply({ message: request.method === "GET" ? "No pudimos recuperar los vasos del pedido." : fallback }, 503);
  }
}

async function findOrder(db: NonNullable<Awaited<ReturnType<typeof productionAdmin>>>, id: string) {
  const { data: order, error } = await db.from("design_orders")
    .select("status,order_number,design,cup_quantity,production_folder_id,production_file_id")
    .eq("id", id).eq("deletion_pending", false).maybeSingle();
  if (error) throw error;
  if (!order || !isProtectedOrder(order.status) || !order.production_folder_id || !order.production_file_id) return null;
  return { db, id, order, ...await loadProductionState(db, id, order) };
}

type OrderContext = NonNullable<Awaited<ReturnType<typeof findOrder>>>;
const adjustmentId = (request: Request) => request.headers.get("x-production-adjustment");

async function adjustmentReceipt({ db, id, order, state }: OrderContext, operation: string | null, includeCanceled = false) {
  const parsed = z.uuid().safeParse(operation);
  if (!parsed.success) return null;
  const { data, error } = await db.from("production_order_adjustments").select("id,revision,kind,canceled")
    .eq("order_id", id).eq("id", parsed.data).eq("done", true).maybeSingle();
  if (error) throw error;
  if (!data || (data.canceled && !includeCanceled)) return null;
  const latest = state.revision >= data.revision ? state : (await loadProductionState(db, id, order)).state;
  return reply({ ...latest, ...(data.canceled ? { canceledId: data.id } : { confirmedId: data.id, confirmedKind: data.kind }) });
}

export function GET(request: Request, context: Context) {
  return withOrder(request, context, async input => await adjustmentReceipt(input, adjustmentId(request), true) ?? reply(input.state));
}

export function POST(request: Request, context: Context) {
  return withOrder(request, context, async input => {
    const { db, id, order, state, draft } = input;
    const parsed = intent.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ message: "Revisá la cantidad de vasos y los nombres del ajuste." }, 400);
    const change = parsed.data;
    const replay = await adjustmentReceipt(input, change.id);
    if (replay) return replay;
    if (state.pending?.id === change.id) {
      const { kind, quantity, names, revision } = state.pending;
      if (kind !== change.kind || quantity !== change.quantity || revision !== change.revision + 1 ||
        names.length !== change.names.length || names.some((name, index) => name !== change.names[index] || !nameDetailMatches(state.pending?.name_details?.[index], change.nameDetails?.[index]))) {
        return reply({ message: "Este ajuste ya está reservado con otros datos. Revisá el ajuste pendiente." }, 409);
      }
      return reply({ id: change.id });
    }
    if (order.status === "completado" && change.kind !== "add") {
      return reply({ message: "En un pedido completado solo podés agregar vasos." }, 409);
    }
    if (state.pending || state.revision !== change.revision) {
      return reply({ message: "El pedido cambió o tiene un ajuste pendiente. Volvé a abrir el detalle." }, 409);
    }
    const invalid = adjustmentError(state, change, hasStudentNamePlacement(draft));
    if (invalid) return reply({ message: invalid }, 400);
    const config = driveConfig();
    if (!config) return reply({ message: "Configurá Google Drive antes de ajustar el pedido." }, 503);
    const token = await driveAccess(db, config);
    if (!await driveRootReady(token, order.production_folder_id)) {
      return reply({ message: "No tenemos permiso para guardar PDF en la carpeta de este pedido." }, 409);
    }
    if (change.kind === "reduce") await requireProductionPdf(token, order.production_folder_id, order.production_file_id);
    const fileId = change.kind === "reduce" ? order.production_file_id : (await reserveDriveIds(token))[0];
    const args = {
      p_id: change.id, p_order_id: id, p_revision: change.revision, p_kind: change.kind,
      p_quantity: change.quantity, p_names: change.names, p_file_id: fileId,
    };
    const { data, error } = change.nameDetails
      ? await db.rpc("reserve_personalized_production_adjustment", { ...args, p_name_details: change.nameDetails })
      : await db.rpc("reserve_production_adjustment", args);
    if (error) throw error;
    if (!data) return reply({ message: "Otro ajuste cambió el pedido. Volvé a abrir el detalle." }, 409);
    return reply({ id: change.id });
  });
}

export function DELETE(request: Request, context: Context) {
  return withOrder(request, context, async ({ db, id, order, state }) => {
    const operation = adjustmentId(request);
    if (!state.pending || state.pending.id !== operation) return reply({ message: "El ajuste pendiente ya cambió. Volvé a abrir el detalle." }, 409);
    const { data, error } = await db.rpc("cancel_production_adjustment", { p_order_id: id, p_id: operation });
    if (error) throw error;
    if (!data) {
      return reply({ message: "No pudimos cancelar el ajuste. Hay una carga en curso o Drive ya pudo recibir cambios. Reintentá el guardado." }, 409);
    }
    return reply((await loadProductionState(db, id, order)).state);
  });
}

const scope = (id: string, adjustment: string) => `pdf:adjustment:${id}:${adjustment}`;

export function PUT(request: Request, context: Context) {
  return withOrder(request, context, async ({ db, id, order, state }) => {
    if (!state.pending || state.pending.id !== adjustmentId(request) || (order.status === "completado" && state.pending.kind !== "add")) return reply({ message: "Volvé a abrir el ajuste pendiente." }, 409);
    return reserveTransfer(request, db, scope(id, state.pending.id), maxProductionPdfBytes);
  });
}

export function PATCH(request: Request, context: Context) {
  return withOrder(request, context, async input => {
    const { db, id, order, state } = input;
    const operation = adjustmentId(request);
    const change = state.pending;
    if (!change || change.id !== operation) {
      return await adjustmentReceipt(input, operation) ?? reply({ message: "El ajuste ya no está pendiente. Volvé a abrir el detalle." }, 409);
    }
    if (order.status === "completado" && change.kind !== "add") return reply({ message: "En un pedido completado solo podés agregar vasos." }, 409);
    const pdf = request.headers.has(transferHeader)
      ? await receiveTransfer(request, db, scope(id, change.id), maxProductionPdfBytes).catch(() => null)
      : await readProductionPdf(request);
    if (!pdf || pdf.subarray(0, 5).toString("ascii") !== "%PDF-" || !await matchesProductionPdf(pdf, change.quantity)) {
      return reply({ message: "El PDF no coincide con la cantidad de vasos o el formato de 27 × 21 cm." }, 400);
    }
    const config = driveConfig();
    if (!config) return reply({ message: "Configurá Google Drive para continuar con el ajuste." }, 503);
    const lease = randomUUID();
    const claimed = await db.from("production_order_adjustments")
      .update({ lease, lease_until: new Date(Date.now() + 300_000).toISOString() })
      .eq("id", change.id).eq("order_id", id).eq("done", false)
      .or("lease.is.null,lease_until.lt." + new Date().toISOString()).select("id").maybeSingle();
    if (claimed.error) throw claimed.error;
    if (!claimed.data) {
      return await adjustmentReceipt(input, operation) ?? reply({ message: "El ajuste ya se está procesando. Esperá y volvé a abrir el detalle." }, 409);
    }

    try {
      const token = await driveAccess(db, config);
      const code = orderReference(order.order_number);
      const folder = order.production_folder_id;
      const reduce = change.kind === "reduce";
      const retire = [];
      const batchSize = 8;
      if (reduce) {
        for (let index = 0; index < state.additions.length; index += batchSize) {
          const batch = state.additions.slice(index, index + batchSize);
          retire.push(...await Promise.all(batch.map(addition => productionPdfToTrash(token, folder, addition.file_id))));
        }
      }
      const filename = reduce ? code + ".pdf" : code + "-adicional-" + change.revision + ".pdf";
      await writeProductionFile(token, folder, change.file_id, filename, Uint8Array.from(pdf), reduce, async () => {
        const started = await db.from("production_order_adjustments").update({ drive_write_started: true })
          .eq("order_id", id).eq("id", change.id).eq("lease", lease).eq("done", false)
          .gt("lease_until", new Date().toISOString()).select("id").maybeSingle();
        if (started.error) throw started.error;
        if (!started.data) throw new DriveError("El ajuste cambió antes de guardar el PDF. Volvé a abrir el detalle.", 409);
      });
      for (let index = 0; index < retire.length; index += batchSize) {
        const results = await Promise.allSettled(retire.slice(index, index + batchSize).map(trash => trash?.()));
        const failed = results.find(result => result.status === "rejected");
        if (failed) throw failed.reason;
      }
      const finished = await db.rpc("finish_production_adjustment", { p_order_id: id, p_id: change.id, p_lease: lease });
      if (finished.error || finished.data !== "en_produccion") throw new Error("No se confirmó el ajuste.");
      const latest = await loadProductionState(db, id, order);
      return reply({ ...latest.state, confirmedId: change.id, reopened: order.status === "completado" });
    } finally {
      await db.from("production_order_adjustments").update({ lease: null, lease_until: null })
        .eq("id", change.id).eq("lease", lease);
    }
  });
}
