// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { createClient, getOrderImage, download } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getOrderImage: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/lib/order-images", () => ({ getOrderImage }));
vi.mock("@/lib/order-image-response", () => import("../../../../../../lib/order-image-response"));
vi.mock("@/lib/admin-access", () => import("../../../../../../lib/admin-access"));
vi.mock("@/lib/order-layers", () => import("../../../../../../lib/order-layers"));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function requestPreview(email = "vasoguiracordoba@gmail.com", layers = false) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  createClient.mockReturnValue({
    auth: {
      getClaims: async () => ({
        data: { claims: { email, app_metadata: { provider: "google" }, amr: [{ method: "oauth" }] } },
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { image_path: layers ? "sample-layers.template.png" : "sample.png" } }) }) }) }),
    storage: { from: () => ({ download }) },
  });
  return GET(new Request(`http://localhost/${layers ? "?layers=1" : ""}`, { headers: { Authorization: "Bearer test" } }), {
    params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }),
  });
}

it("recupera una muestra histórica aunque R2 esté caído", async () => {
  getOrderImage.mockRejectedValue(new Error("R2 no responde"));
  download.mockResolvedValue({ data: new Blob(["muestra histórica"]) });
  const response = await requestPreview();
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("muestra histórica");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("distingue una muestra ausente de una caída del almacenamiento", async () => {
  download.mockResolvedValue({ error: { statusCode: "404" } });
  getOrderImage.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("R2 no responde"));
  expect((await requestPreview()).status).toBe(404);
  expect((await requestPreview()).status).toBe(503);
});

it("no consulta los almacenes para una cuenta no autorizada", async () => {
  expect((await requestPreview("otro@example.com")).status).toBe(403);
  expect((await requestPreview("otro@example.com", true)).status).toBe(403);
  expect(getOrderImage).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});

it("sirve las capas privadas del pedido al equipo", async () => {
  getOrderImage.mockResolvedValue(new Blob([JSON.stringify({ layer: "data:image/png;base64,AA==" })]).stream());
  const response = await requestPreview(undefined, true);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(getOrderImage).toHaveBeenCalledWith("sample.layers.json");
  expect(await response.json()).toEqual({ layer: "data:image/png;base64,AA==" });
});
