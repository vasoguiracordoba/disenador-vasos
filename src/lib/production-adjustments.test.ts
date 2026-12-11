// @vitest-environment node
import { expect, it } from "vitest";
import { adjustmentError, productionState, type AdjustmentRow } from "./production-adjustments";

const base = ["Ana", "Ana", "José", ""];
const add: AdjustmentRow = { id: "one", revision: 1, kind: "add", quantity: 2, names: ["Luz"], done: true, file_id: "extra" };

it("mantiene una versión confirmada y conserva un ajuste pendiente hasta guardar el PDF", () => {
  const state = productionState(base, [add, { ...add, id: "two", revision: 2, done: false }]);
  expect(state).toMatchObject({ quantity: 6, names: ["Ana", "Ana", "José", "Luz"], revision: 1, additions: [add], pending: { id: "two" } });
});

it("consolida las reducciones en el PDF principal y conserva los adicionales posteriores", () => {
  const reduce: AdjustmentRow = { id: "two", revision: 2, kind: "reduce", quantity: 4, names: ["José", "Luz"], done: true, file_id: "main" };
  const later = { ...add, id: "three", revision: 3, quantity: 1, names: [], file_id: "other" };
  expect(productionState(base, [add, reduce, later])).toMatchObject({
    quantity: 5, names: ["José", "Luz"], revision: 3, additions: [later], consolidated: true,
  });
});

it("acepta retirar solo nombres y limita cantidad, duplicados, orden y ubicación", () => {
  const state = productionState(base, [add]);
  const reduce = { kind: "reduce" as const, quantity: 6, names: ["Ana", "Luz"] };
  expect(adjustmentError(state, reduce, true)).toBe("");
  expect(adjustmentError(state, { ...reduce, quantity: 1 }, true)).toContain("Quitá nombres");
  expect(adjustmentError(state, { ...reduce, names: ["Ana", "Ana", "Ana"] }, true)).toContain("Solo podés quitar");
  expect(adjustmentError(state, { ...reduce, names: ["Luz", "Ana"] }, true)).toContain("Solo podés quitar");
  const extra = { kind: "add" as const, quantity: 2, names: ["Luz"] };
  expect(adjustmentError(state, extra, false)).toContain("lugar");
  expect(adjustmentError(state, { ...extra, names: [] }, false)).toBe("");
  expect(adjustmentError(state, { ...extra, quantity: 395 }, true)).toContain("400");
});

it("avanza la revisión de una cancelación sin tocar los vasos ni los adicionales", () => {
  const canceled = { ...add, id: "canceled", revision: 2, done: true, canceled: true };
  expect(productionState(base, [add, canceled])).toMatchObject({
    quantity: 6, names: ["Ana", "Ana", "José", "Luz"], revision: 2, additions: [add], pending: null,
  });
});

it("conserva el detalle de la fila elegida al reducir nombres repetidos", () => {
  const club = { kind: "team", symbol: "team:19", position: "before" } as const;
  const icon = { kind: "emoji", symbol: "💜", position: "after" } as const;
  const state = productionState(["Ana", "Ana", ""], [], [club, icon]);
  expect(adjustmentError(state, { kind: "reduce", quantity: 1, names: ["Ana"], nameDetails: [icon] }, true)).toBe("");
  expect(adjustmentError(state, { kind: "reduce", quantity: 1, names: ["Ana"], nameDetails: [null] }, true)).toContain("Solo podés quitar");
});
