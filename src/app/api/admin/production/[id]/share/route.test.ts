// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createDefaultDraft } from "../../../../../../lib/design";
import { productionAdmin } from "@/lib/production-admin";
import { GET, PATCH } from "./route";
import type { AdjustmentRow } from "../../../../../../lib/production-adjustments";

vi.mock("@/lib/design", () => import("../../../../../../lib/design"));
vi.mock("@/lib/order-reference", () => import("../../../../../../lib/order-reference"));
vi.mock("@/lib/order-status", () => import("../../../../../../lib/order-status"));
vi.mock("@/lib/production-adjustments-server", () => import("../../../../../../lib/production-adjustments-server"));
vi.mock("@/lib/production-admin", async () => ({
  ...await import("../../../../../../lib/production-admin"),
  productionAdmin: vi.fn(),
}));

const id = "00000000-0000-4000-8000-000000000001";
const order = {
  order_number: 1200, customer_name: "Contacto de prueba", status: "en_produccion",
  cup_quantity: 30, production_folder_id: "drive-folder", production_file_id: "drive-file",
  design: { ...createDefaultDraft(), names: "lucía\njosé maría" },
};
const folder = { folder_name: "01-12-2026 CONTACTO DE PRUEBA" };
const request = () => GET(new Request("http://localhost", { headers: { Authorization: "Bearer test" } }), {
  params: Promise.resolve({ id }),
});

function mockOrders(row: typeof order, exported: typeof folder | null = folder, adjustments: AdjustmentRow[] = []) {
  const from = vi.fn((table: string) => {
    const query = {
      select: () => query,
      eq: vi.fn(() => query),
      order: async () => ({ data: adjustments, error: null }),
      maybeSingle: async () => ({ data: table === "design_orders" ? row : exported, error: null }),
    };
    return query;
  });
  vi.mocked(productionAdmin).mockResolvedValueOnce({ from } as unknown as Awaited<ReturnType<typeof productionAdmin>>);
  return from;
}

it("comparte la carpeta registrada y los nombres en el orden del PDF", async () => {
  const from = mockOrders(order);
  const response = await request();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const { message } = await response.json();
  expect(message).toContain("Pedido VG-1200");
  expect(message).not.toMatch(/^Contacto:/m);
  expect(message).toContain(folder.folder_name);
  expect(message).toContain("https://drive.google.com/drive/folders/drive-folder");
  expect(message).toContain("30 en total · 2 con nombre · 28 sin nombre");
  expect(message).toContain("1. Lucía\n2. José María");
  expect(from.mock.results[1].value.eq.mock.calls).toEqual([
    ["order_id", id], ["folder_id", "drive-folder"], ["file_id", "drive-file"],
  ]);
});

it("acepta un pedido completado con 400 vasos sin nombre", async () => {
  mockOrders({ ...order, status: "completado", cup_quantity: 400, design: { ...order.design, names: "" } });
  const { message } = await (await request()).json();
  expect(message).toContain("400 en total · 0 con nombre · 400 sin nombre");
  expect(message).toContain("Sin nombres para imprimir.");
});

it("requiere acceso de administrador y un archivo de producción asociado", async () => {
  vi.mocked(productionAdmin).mockResolvedValueOnce(undefined);
  expect((await request()).status).toBe(403);
  const from = mockOrders({ ...order, status: "solicitado" });
  expect((await request()).status).toBe(404);
  expect(from).not.toHaveBeenCalledWith("production_exports");
  mockOrders(order, null);
  expect((await request()).status).toBe(404);
});

const patch = (combo: unknown) => PATCH(new Request("http://localhost", {
  method: "PATCH", headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
  body: JSON.stringify({ combo }),
}), { params: Promise.resolve({ id }) });

function mockComboWrite(data: { id: string } | null) {
  const query = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data, error: null }),
  };
  const from = vi.fn(() => query);
  vi.mocked(productionAdmin).mockResolvedValueOnce({ from } as unknown as Awaited<ReturnType<typeof productionAdmin>>);
  return query;
}

it.each(["lente", "tiro", "lente_y_tiro", null])("registra la selección %s solo para un pedido exportado en producción", async combo => {
  const query = mockComboWrite({ id });
  expect(await (await patch(combo)).json()).toEqual({ combo });
  expect(query.update).toHaveBeenCalledWith({ production_combo: combo });
  expect(query.eq.mock.calls).toEqual([["id", id], ["status", "en_produccion"], ["deletion_pending", false]]);
  expect(query.not.mock.calls).toEqual([["production_folder_id", "is", null], ["production_file_id", "is", null]]);
});

it("rechaza una selección inválida, un pedido fuera de producción y un solicitante sin acceso", async () => {
  const query = mockComboWrite({ id });
  expect((await patch("otro")).status).toBe(400);
  expect(query.update).not.toHaveBeenCalled();
  mockComboWrite(null);
  expect((await patch("lente")).status).toBe(409);
  vi.mocked(productionAdmin).mockResolvedValueOnce(undefined);
  expect((await patch("lente")).status).toBe(403);
});

it("lista nombres adicionales y conserva el enlace de la misma carpeta", async () => {
  mockOrders(order, folder, [{ id, revision: 1, kind: "add", quantity: 3, names: ["Flavia", "Darío"], done: true, file_id: "extra" }]);
  const { message } = await (await request()).json();
  expect(message).toContain("https://drive.google.com/drive/folders/drive-folder");
  expect(message).toContain("33 en total · 4 con nombre · 29 sin nombre");
  expect(message).toContain("Adicional 1 · 3 vasos · 2 con nombre · 1 sin nombre\n1. Flavia\n2. Darío");
});

it("comparte solo los vasos vigentes después de reducir y espera los ajustes pendientes", async () => {
  const reduced: AdjustmentRow = { id, revision: 1, kind: "reduce", quantity: 18, names: ["José María"], done: true, file_id: "drive-file" };
  mockOrders(order, folder, [reduced]);
  const { message } = await (await request()).json();
  expect(message).toContain("18 en total · 1 con nombre · 17 sin nombre");
  expect(message).toContain("1. José María");
  expect(message).not.toContain("Lucía");
  mockOrders(order, folder, [{ ...reduced, done: false }]);
  expect((await request()).status).toBe(409);
});
