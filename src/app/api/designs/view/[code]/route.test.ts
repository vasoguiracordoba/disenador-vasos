// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET, HEAD } from "./route";
import { createDefaultDraft } from "../../../../../lib/design";
import { orderEditKey } from "../../../../../lib/order-edit-session";

const { createClient, orderImageResponse } = vi.hoisted(() => ({
  createClient: vi.fn(),
  orderImageResponse: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/lib/design", () => import("../../../../../lib/design"));
vi.mock("@/lib/order-preview", () => import("../../../../../lib/order-preview"));
vi.mock("@/lib/order-reference", () => import("../../../../../lib/order-reference"));
vi.mock("@/lib/order-edit", () => import("../../../../../lib/order-edit"));
vi.mock("@/lib/order-edit-session", () => import("../../../../../lib/order-edit-session"));
vi.mock("@/lib/order-images", () => ({ getOrderImage: vi.fn() }));
vi.mock("@/lib/order-image-response", async () => ({
  ...await import("../../../../../lib/order-image-response"),
  orderImageResponse,
}));

const id = "8afa060a-3a2a-4e9b-834e-c6439ea94d50";
const code = "VG-1037";
const legacyCode = "VG-8AFA060A3A2A4E9B834EC6439EA94D50";
const requestView = (code: string) => GET(new Request("http://localhost/"), {
  params: Promise.resolve({ code }),
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function setup(order: { image_path: string; order_number?: number; status?: string } | null) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  const maybeSingle = vi.fn().mockResolvedValue({ data: order });
  const neq = vi.fn(() => ({ maybeSingle }));
  const eqPending = vi.fn(() => ({ neq }));
  const eqId = vi.fn(() => ({ eq: eqPending }));
  const select = vi.fn(() => ({ eq: eqId }));
  const db = { from: vi.fn(() => ({ select })) };
  createClient.mockReturnValue(db);
  return { db, select, eqId, eqPending, neq, maybeSingle };
}

it("rechaza referencias incompletas, UUID crudos y comodines antes de consultar", async () => {
  setup(null);
  for (const invalid of ["VG-", id, "VG-8AFA060A3A2A4E9B834EC6439EA94D5", code + "*", "VG-2147483648"]) {
    expect((await requestView(invalid)).status).toBe(404);
  }
  expect(createClient).not.toHaveBeenCalled();
});

it("busca la imagen de un único pedido y excluye borradores y eliminaciones pendientes", async () => {
  const path = "fixture.template.png";
  const { db, select, eqId, eqPending, neq } = setup({ image_path: path });
  orderImageResponse.mockResolvedValue(new Response("image", { headers: { "content-type": "image/png" } }));

  const response = await requestView(code.toLowerCase());
  expect(db.from).toHaveBeenCalledWith("design_orders");
  expect(select).toHaveBeenCalledWith("image_path,order_number,status");
  expect(eqId).toHaveBeenCalledWith("order_number", 1037);
  expect(eqPending).toHaveBeenCalledWith("deletion_pending", false);
  expect(neq).toHaveBeenCalledWith("status", "borrador");
  expect(orderImageResponse).toHaveBeenCalledWith(db, path);
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(await response.text()).toBe("image");
});

it("conserva los enlaces largos que ya se compartieron", async () => {
  const { eqId } = setup(null);
  expect((await requestView(legacyCode)).status).toBe(404);
  expect(eqId).toHaveBeenCalledWith("id", id);
});

it("responde sin datos cuando el código válido no tiene una imagen disponible", async () => {
  setup(null);
  const response = await requestView(code);
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("");
  expect(orderImageResponse).not.toHaveBeenCalled();
});

it("confirma la existencia del pedido sin descargar la imagen", async () => {
  const { maybeSingle } = setup({ image_path: "fixture.template.png" });
  const request = new Request("http://localhost/", { method: "HEAD" });
  const context = { params: Promise.resolve({ code }) };
  expect((await HEAD(request, context)).status).toBe(204);
  maybeSingle.mockResolvedValueOnce({ data: null });
  expect((await HEAD(request, context)).status).toBe(404);
  expect(orderImageResponse).not.toHaveBeenCalled();
});

it.each([
  ["solicitado", true],
  ["en_revision", true],
  ["en_produccion", false],
  ["completado", false],
] as const)("expone el permiso privado para %s solo si corresponde", async (status, allowed) => {
  setup({ image_path: "fixture.template.png", order_number: 1037, status });
  const context = { params: Promise.resolve({ code }) };
  const request = (cookie?: string) => new Request("http://localhost/", { method: "HEAD", headers: cookie ? { cookie } : {} });
  expect((await HEAD(request(), context)).headers.has("X-Design-Edit-Code")).toBe(false);
  const wrong = orderEditKey("VG-1038", "test-key");
  expect((await HEAD(request(`vg-edit-${code}=${wrong}`), context)).headers.has("X-Design-Edit-Code")).toBe(false);
  const key = orderEditKey(code, "test-key");
  expect((await HEAD(request(`vg-edit-${code}=${key}`), context)).headers.has("X-Design-Edit-Code")).toBe(allowed);
});

it("expone solo piezas visuales al reconstruir un pedido antiguo", async () => {
  const { maybeSingle } = setup({ image_path: "old.png" });
  maybeSingle.mockResolvedValueOnce({ data: { image_path: "old.png" } }).mockResolvedValueOnce({
    data: { design: {
      ...createDefaultDraft(), customerName: "Cliente", customerPhone: "+5493515551234", names: "Persona del curso", nameDetails: [{ kind: "team", symbol: "team:19", position: "after" }],
      pieces: { "slogan:custom": { text: "Promo", asset: "private-key", originalAsset: "private-original" } },
    } },
  });
  const response = await GET(new Request("http://localhost/?format=3d"), { params: Promise.resolve({ code }) });
  expect(response.status).toBe(200);
  const artwork = await response.json();
  expect(artwork.pieces).toEqual({ "slogan:custom": { text: "Promo" } });
  for (const key of ["names", "nameDetails", "customerName", "customerPhone"]) expect(artwork).not.toHaveProperty(key);
  expect(orderImageResponse).not.toHaveBeenCalled();
});
