import { designDraftSchema, restoreDraftStartMode } from "./design";
import { productionNames } from "./production-layout";
import { productionState, type AdjustmentRow } from "./production-adjustments";
import type { productionAdmin } from "./production-admin";

type Database = NonNullable<Awaited<ReturnType<typeof productionAdmin>>>;

export async function loadProductionState(db: Database, id: string, order: { design: unknown; cup_quantity: number }) {
  const draft = restoreDraftStartMode(designDraftSchema.parse(order.design));
  const pages = productionNames(draft, order.cup_quantity);
  const { data, error } = await db.from("production_order_adjustments")
    .select("id,revision,kind,quantity,names,file_id,done,drive_write_started,canceled,name_details").eq("order_id", id).order("revision");
  if (error) throw error;
  return { draft, state: productionState(pages, data as AdjustmentRow[], draft.nameDetails) };
}
