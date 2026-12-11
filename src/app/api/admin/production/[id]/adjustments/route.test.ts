// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { createDefaultDraft } from "../../../../../../lib/design";
import { DriveError, requireProductionPdf, writeProductionFile } from "@/lib/production-drive";
import { productionAdmin } from "@/lib/production-admin";
import { DELETE, GET, PATCH, POST } from "./route";
import type { AdjustmentRow } from "../../../../../../lib/production-adjustments";

vi.mock("@/lib/design", () => import("../../../../../../lib/design"));
vi.mock("@/lib/order-reference", () => import("../../../../../../lib/order-reference"));
vi.mock("@/lib/order-status", () => import("../../../../../../lib/order-status"));
vi.mock("@/lib/production-adjustments", () => import("../../../../../../lib/production-adjustments"));
vi.mock("@/lib/production-adjustments-server", () => import("../../../../../../lib/production-adjustments-server"));
vi.mock("@/lib/production-layout", () => import("../../../../../../lib/production-layout"));
vi.mock("@/lib/production-pdf-request", () => ({ readProductionPdf: vi.fn(), matchesProductionPdf: vi.fn() }));
vi.mock("@/lib/order-transfer-server", () => ({ reserveTransfer: vi.fn(), receiveTransfer: vi.fn() }));
vi.mock("@/lib/order-transfer-parts", () => import("../../../../../../lib/order-transfer-parts"));
vi.mock("@/lib/production-admin", async () => ({
  ...await import("../../../../../../lib/production-admin"),
  productionAdmin: vi.fn(),
}));
vi.mock("@/lib/production-drive", async () => ({
  ...await import("../../../../../../lib/production-drive"),
  driveConfig: () => ({ folderId: "root" }), driveAccess: async () => "test",
  driveRootReady: async () => true, requireProductionPdf: vi.fn(), writeProductionFile: vi.fn(),
}));

const id = "00000000-0000-4000-8000-000000000035";
const operation = "00000000-0000-4000-8000-000000000036";
const context = { params: Promise.resolve({ id }) };
const row: AdjustmentRow = {
  id: operation, revision: 1, kind: "reduce", quantity: 2, names: ["Ana"], done: false,
  file_id: "main", drive_write_started: false,
};
const order = {
  status: "en_produccion", design: { ...createDefaultDraft(), names: "Ana\nLuz" }, cup_quantity: 3,
  production_folder_id: "folder", production_file_id: "main",
};

function mockDatabase(rows: AdjustmentRow[]) {
  const from = vi.fn((name: string) => {
    const query = {
      eq: vi.fn(),
      select: vi.fn(),
      order: async () => ({ data: rows, error: null }),
      maybeSingle: async () => ({
        data: name === "design_orders" ? order : rows.find(item => item.id === operation && item.done) ?? null,
        error: null,
      }),
    };
    query.eq.mockReturnValue(query);
    query.select.mockReturnValue(query);
    return query;
  });
  const rpc = vi.fn(async () => {
    rows[0] = { ...rows[0], done: true, canceled: true };
    return { data: true, error: null };
  });
  vi.mocked(productionAdmin).mockResolvedValueOnce({ from, rpc } as unknown as Awaited<ReturnType<typeof productionAdmin>>);
  return { rpc };
}

const request = (method: string, body?: object) => new Request("http://localhost", {
  method, headers: { "x-production-adjustment": operation }, body: body && JSON.stringify(body),
});

beforeEach(() => vi.clearAllMocks());

it("avisa si falta el principal antes de reservar la reducción", async () => {
  const { rpc } = mockDatabase([]);
  vi.mocked(requireProductionPdf).mockRejectedValueOnce(new DriveError("No encontramos el PDF principal.", 409));
  const response = await POST(request("POST", { id: operation, kind: "reduce", revision: 0, quantity: 2, names: ["Ana"] }), context);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ message: "No encontramos el PDF principal." });
  expect(requireProductionPdf).toHaveBeenCalledWith("test", "folder", "main");
  expect(rpc).not.toHaveBeenCalled();
  expect(writeProductionFile).not.toHaveBeenCalled();
});

it("recupera una confirmación por el mismo ID aunque ya no haya un ajuste pendiente", async () => {
  for (const method of [GET, PATCH]) {
    const { rpc } = mockDatabase([{ ...row, done: true }]);
    const response = await method(request(method === GET ? "GET" : "PATCH"), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ confirmedId: operation, pending: null, quantity: 2, names: ["Ana"] });
    expect(rpc).not.toHaveBeenCalled();
  }
  expect(writeProductionFile).not.toHaveBeenCalled();
});

it("cancela el ajuste pendiente y devuelve los vasos vigentes", async () => {
  const { rpc } = mockDatabase([row]);
  const response = await DELETE(request("DELETE"), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ quantity: 3, revision: 1, pending: null, names: ["Ana", "Luz"] });
  expect(rpc).toHaveBeenCalledWith("cancel_production_adjustment", { p_order_id: id, p_id: operation });
  expect(writeProductionFile).not.toHaveBeenCalled();
});


it("una cancelación registrada no aparece como un ajuste aplicado", async () => {
  mockDatabase([{ ...row, done: true, canceled: true }]);
  expect(await (await GET(request("GET"), context)).json()).toMatchObject({
    canceledId: operation, quantity: 3, pending: null,
  });
  mockDatabase([{ ...row, done: true, canceled: true }]);
  expect((await PATCH(request("PATCH"), context)).status).toBe(409);
  expect(writeProductionFile).not.toHaveBeenCalled();
});
