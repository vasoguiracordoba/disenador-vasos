// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { createDefaultDraft } from "../../../../../../lib/design";
import { GET, POST } from "./route";

const { productionAdmin, orderImageResponse, getOrderImage, removeDiscardedOrderVersions } = vi.hoisted(() => ({
  productionAdmin: vi.fn(), orderImageResponse: vi.fn(), getOrderImage: vi.fn(), removeDiscardedOrderVersions: vi.fn(),
}));
vi.mock("@/lib/design", () => import("../../../../../../lib/design"));
vi.mock("@/lib/order-status", () => import("../../../../../../lib/order-status"));
vi.mock("@/lib/order-layers", () => import("../../../../../../lib/order-layers"));
vi.mock("@/lib/production-admin", async () => ({
  ...await import("../../../../../../lib/production-admin"), productionAdmin,
}));
vi.mock("@/lib/order-image-response", () => ({
  orderImageResponse, orderImageUnavailable: (status: number) => new Response(null, { status }),
}));
vi.mock("@/lib/order-images", () => ({ getOrderImage }));
vi.mock("@/lib/order-version-files", () => ({ removeDiscardedOrderVersions }));

const id = "f0000000-0000-4000-8000-000000000001";
const version = "f0000000-0000-4000-8000-000000000002";
const updatedAt = "2026-12-10T16:00:00Z";
const uri = "http://localhost/api/admin/designs/" + id + "/versions";
const context = { params: Promise.resolve({ id }) };
const restore = () => POST(new Request(uri, {
  method: "POST", body: JSON.stringify({ action: "restore", version, updatedAt }),
}), context);

beforeEach(() => vi.resetAllMocks());

function setup(status = "solicitado") {
  const saved = { image_path: "older-layers.template.png", design: { ...createDefaultDraft(), headline: "Versión anterior" } };
  const order = {
    status, customer_name: "Contacto vigente", phone: "+5493515550123", cup_quantity: 12, image_path: "latest.template.png",
    design: { ...createDefaultDraft(), names: "Ana", customerPhoneCountry: "AR", cupQuantity: 12 },
  };
  const orderQuery = { eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: order }) };
  const history = { eq: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: saved }) };
  const updateQuery = { eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { id } }) };
  const update = vi.fn().mockReturnValue(updateQuery);
  const db = { from: (table: string) => table === "design_orders" ? { update, select: () => orderQuery } : { select: () => history } };
  productionAdmin.mockResolvedValue(db);
  orderImageResponse.mockResolvedValue(new Response(new Uint8Array([1, 2])));
  getOrderImage.mockResolvedValue(new ReadableStream());
  removeDiscardedOrderVersions.mockResolvedValue(true);
  return { db, update, updateQuery, history, saved };
}

it("requiere sesión de admin para consultar o restaurar una versión", async () => {
  expect((await GET(new Request(uri), context)).status).toBe(403);
  expect((await restore()).status).toBe(403);
  expect(orderImageResponse).not.toHaveBeenCalled();
});

it("restaura solo el arte del pedido y conserva la selección vigente de nombres y vasos", async () => {
  const { db, update, updateQuery, history, saved } = setup();
  expect((await restore()).status).toBe(200);
  expect(history.eq.mock.calls).toEqual([["order_id", id], ["id", version]]);
  expect(update).toHaveBeenCalledWith({
    image_path: saved.image_path, design_revision_source: "restauracion",
    design: expect.objectContaining({ headline: "Versión anterior", customerName: "Contacto vigente",
      customerPhone: "+5493515550123", customerPhoneCountry: "AR", names: "Ana", cupQuantity: 12 }),
  });
  expect(updateQuery.eq).toHaveBeenCalledWith("updated_at", updatedAt);
  expect(getOrderImage).toHaveBeenCalledWith("older.layers.json");
  expect(removeDiscardedOrderVersions).toHaveBeenCalledWith(db, id);
});

it("rechaza restaurar cuando el pedido ya está en producción o cuando ganó otra edición", async () => {
  const locked = setup("en_produccion");
  expect((await restore()).status).toBe(409);
  expect(locked.update).not.toHaveBeenCalled();
  const editable = setup();
  editable.updateQuery.maybeSingle.mockResolvedValue({ data: null });
  expect((await restore()).status).toBe(409);
  expect(removeDiscardedOrderVersions).not.toHaveBeenCalled();
});
