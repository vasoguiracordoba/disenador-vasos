import { detailsFromRows, rowsWithDetails, type NameDetail } from "./name-details";
import { maxCupQuantity, maxOrderNamesLength } from "./design";

export type Adjustment = { kind: "add" | "reduce"; quantity: number; names: string[]; nameDetails?: (NameDetail | null)[] };
export type AdjustmentRow = Adjustment & { id: string; revision: number; file_id: string; done: boolean; drive_write_started?: boolean; canceled?: boolean; name_details?: (NameDetail | null)[] | null };
export type ProductionState = {
  quantity: number;
  names: string[];
  nameDetails?: (NameDetail | null)[];
  revision: number;
  additions: AdjustmentRow[];
  pending: AdjustmentRow | null;
  consolidated: boolean;
};

export function productionState(pages: string[], rows: AdjustmentRow[], baseDetails?: (NameDetail | null)[]): ProductionState {
  let personalized = rowsWithDetails(pages, baseDetails).filter(row => row.name);
  const state: ProductionState = {
    quantity: pages.length, names: pages.filter(Boolean), revision: 0,
    additions: [], pending: null, consolidated: false,
  };
  for (const row of rows) {
    if (!row.done) {
      state.pending = row;
      continue;
    }
    state.revision = row.revision;
    if (row.canceled) continue;
    if (row.kind === "add") {
      state.quantity += row.quantity;
      personalized = [...personalized, ...rowsWithDetails(row.names, row.name_details ?? undefined)];
      state.additions.push(row);
    } else {
      state.quantity = row.quantity;
      personalized = rowsWithDetails(row.names, row.name_details ?? undefined);
      state.additions = [];
      state.consolidated = true;
    }
  }
  state.names = personalized.map(row => row.name);
  state.nameDetails = detailsFromRows(personalized);
  return state;
}

export function adjustmentError(state: ProductionState, adjustment: Adjustment, hasPlacement: boolean) {
  const { kind, quantity, names } = adjustment;
  if (adjustment.nameDetails && adjustment.nameDetails.length !== names.length) return "Revisá los detalles de los nombres.";
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxCupQuantity) return "Ingresá una cantidad entre 1 y 400.";
  if (names.length > quantity) return "Quitá nombres antes de reducir la cantidad o aumentá la cantidad de vasos.";
  if (names.length && !hasPlacement) return "El diseño de producción no tiene un lugar para imprimir nombres.";
  const allNames = kind === "add" ? [...state.names, ...names] : names;
  if (allNames.join("\n").length > maxOrderNamesLength) return "La lista de nombres supera los 8.000 caracteres.";
  if (kind === "add") {
    return state.quantity + quantity > maxCupQuantity ? "El pedido admite hasta 400 vasos en total." : "";
  }
  if (quantity > state.quantity) return "Usá Agregar vasos para aumentar la cantidad.";
  const originals = rowsWithDetails(state.names, state.nameDetails);
  const next = rowsWithDetails(names, adjustment.nameDetails);
  let retained = 0;
  for (const row of originals) {
    if (row.name === next[retained]?.name && nameDetailMatches(row.detail, next[retained]?.detail)) retained++;
  }
  if (retained !== names.length) return "Solo podés quitar nombres de la lista existente.";
  if (quantity === state.quantity && names.length === state.names.length) return "Quitá al menos un vaso o un nombre.";
  return "";
}


export function nameDetailMatches(a?: NameDetail | null, b?: NameDetail | null) {
  return a?.kind === b?.kind && a?.symbol === b?.symbol && a?.position === b?.position;
}
