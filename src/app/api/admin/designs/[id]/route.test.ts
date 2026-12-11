// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { DELETE, PATCH } from "./route";

const { createClient, deleteOrderImage, driveConfig, driveAccess } = vi.hoisted(() => ({
  createClient: vi.fn(),
  deleteOrderImage: vi.fn(),
  driveConfig: vi.fn(),
  driveAccess: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("../../../../../lib/order-images", () => ({ deleteOrderImage }));
vi.mock("@/lib/order-version-files", () => import("../../../../../lib/order-version-files"));
vi.mock("@/lib/admin-access", () => import("../../../../../lib/admin-access"));
vi.mock("@/lib/order-layers", () => import("../../../../../lib/order-layers"));
vi.mock("@/lib/order-status", () => import("../../../../../lib/order-status"));
vi.mock("@/lib/production-admin", () => import("../../../../../lib/production-admin"));
vi.mock("@/lib/production-drive", async () => ({
  ...await import("../../../../../lib/production-drive"),
  driveConfig,
  driveAccess,
}));

const id = "00000000-0000-4000-8000-000000000001";
const activityRevision = "00000000-0000-4000-8000-000000000002";
const updatedAt = "2026-11-30T10:00:00+00:00";
const hash = "a".repeat(64);
const imagePath = id + "/latest.template.png";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function setup(email = "vasoguiracordoba@gmail.com", status = "solicitado") {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  let order = { image_path: imagePath, request_hash: hash, deletion_pending: false, status, production_folder_id: null as string | null };
  const readExports = vi.fn().mockResolvedValue({ data: [] });
  const lookup = vi.fn(async () => ({ data: order }));
  const claim = vi.fn(async (): Promise<{ data: { id: string } | null }> => {
    order = { ...order, deletion_pending: true };
    return { data: { id } };
  });
  const removeLegacy = vi.fn(async () => ({ error: null }));
  const removeRow = vi.fn(async () => ({ error: null }));
  const archivedPath = id + "/archived-layers.template.png";
  let discarded: Array<{ id: string; image_path: string }> = [];
  const clearHistory = vi.fn(async () => { discarded = []; return { error: null }; });
  const history = { eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    limit: vi.fn(async () => ({ data: discarded })), in: clearHistory };
  const claimQuery = { eq: vi.fn().mockReturnThis(), select: () => ({ maybeSingle: claim }) };
  const from = vi.fn((table: string) => {
    if (table === "production_exports") return { select: () => ({ eq: readExports }) };
    if (table === "order_design_versions") return { select: () => history, delete: () => history };
    return {
      select: () => ({ eq: () => ({ maybeSingle: lookup }) }),
      update: () => claimQuery,
      delete: () => ({ eq: () => ({ eq: removeRow }) }),
    };
  });
  const client = {
    auth: { getClaims: async () => ({ data: { claims: { email, app_metadata: { provider: "google" }, amr: [{ method: "oauth" }] } } }) },
    from,
    storage: { from: () => ({ remove: removeLegacy }) },
  };
  createClient.mockReturnValue(client);
  const request = (token?: string) => DELETE(new Request("http://localhost/api/admin/designs/" + id, {
    method: "DELETE", headers: token ? { Authorization: "Bearer " + token } : {}, body: JSON.stringify({ updatedAt }),
  }), { params: Promise.resolve({ id }) });
  return { request, from, client, claim, removeLegacy, removeRow, readExports, clearHistory, archivedPath,
    discardHistory: () => { discarded = [{ id: activityRevision, image_path: archivedPath }]; },
    setFolder: (folder: string) => { order.production_folder_id = folder; } };
}

it("protege el borrado de pedidos en el servidor", async () => {
  const { request, from } = setup("otro@example.com");
  expect((await request()).status).toBe(401);
  expect((await request("token")).status).toBe(403);
  expect(from).not.toHaveBeenCalled();
  expect(deleteOrderImage).not.toHaveBeenCalled();
});

it("solo reconoce la revisión abierta por una sesión del equipo", async () => {
  const request = (token?: string) => PATCH(new Request("http://localhost/api/admin/designs/" + id, {
    method: "PATCH", headers: token ? { Authorization: "Bearer " + token } : {},
    body: JSON.stringify({ activityRevision }),
  }), { params: Promise.resolve({ id }) });
  const { from } = setup("otro@example.com");
  expect((await request()).status).toBe(403);
  expect((await request("token-ajeno")).status).toBe(403);
  expect(from).not.toHaveBeenCalled();

  const { client } = setup();
  const query = { eq: vi.fn().mockReturnThis(), not: vi.fn().mockResolvedValue({ error: null }) };
  const update = vi.fn().mockReturnValue(query);
  createClient.mockReturnValue({ ...client, from: () => ({ update }) });
  expect((await request("token-equipo")).status).toBe(204);
  expect(update).toHaveBeenCalledExactlyOnceWith({ unread_activity: null });
  expect(query.eq.mock.calls).toEqual([["id", id], ["activity_revision", activityRevision]]);
});

it("no borra archivos cuando el pedido cambió antes de confirmar", async () => {
  const { request, claim, removeRow } = setup();
  claim.mockResolvedValueOnce({ data: null });
  expect((await request("token")).status).toBe(409);
  expect(deleteOrderImage).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();
});

it("bloquea el borrado de un pedido en producción antes de tocar los archivos", async () => {
  const { request, claim, removeLegacy, removeRow } = setup(undefined, "en_produccion");
  expect((await request("token")).status).toBe(409);
  expect(claim).not.toHaveBeenCalled();
  expect(deleteOrderImage).not.toHaveBeenCalled();
  expect(removeLegacy).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();
});

it("reintenta el borrado de la muestra histórica y de sus capas antes de borrar el pedido", async () => {
  const { request, archivedPath, clearHistory, discardHistory, removeLegacy, removeRow } = setup();
  discardHistory();
  const archivedLayers = id + "/archived.layers.json";
  deleteOrderImage.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("R2 no responde"));
  expect((await request("token")).status).toBe(503);
  expect(deleteOrderImage.mock.calls).toEqual([[archivedPath], [archivedLayers]]);
  expect(clearHistory).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();
  expect((await request("token")).status).toBe(204);
  expect(removeLegacy).toHaveBeenCalledWith([archivedPath, archivedLayers]);
  expect(clearHistory).toHaveBeenCalledWith("id", [activityRevision]);
  expect(removeRow).toHaveBeenCalledOnce();
});

it.each(["solicitado", "completado"])("reintenta un borrado de R2 y Storage para un pedido %s", async status => {
  const { request, claim, removeLegacy, removeRow } = setup(undefined, status);
  deleteOrderImage.mockRejectedValueOnce(new Error("R2 no responde"));
  removeLegacy.mockRejectedValueOnce(new Error("Storage no responde"));

  for (const attempt of [1, 2]) {
    const result = await request("token");
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ pending: true });
    expect(deleteOrderImage).toHaveBeenCalledTimes(attempt === 1 ? 1 : 3);
    expect(removeRow).not.toHaveBeenCalled();
  }

  expect((await request("token")).status).toBe(204);
  expect(claim).toHaveBeenCalledTimes(1);
  expect(deleteOrderImage).toHaveBeenCalledWith(imagePath);
  expect(deleteOrderImage).toHaveBeenLastCalledWith(hash + ".png");
  expect(removeLegacy).toHaveBeenLastCalledWith([imagePath, hash + ".png"]);
  expect(removeRow).toHaveBeenCalledWith("deletion_pending", true);
});

it("borra las carpetas registradas antes de limpiar Cloudflare y Supabase y permite reintentar", async () => {
  const { request, claim, removeRow, readExports, setFolder } = setup(undefined, "completado");
  setFolder("folder_old");
  readExports.mockResolvedValue({ data: [
    { folder_id: "folder_old", root_id: "old_root", lease: null },
    { folder_id: "folder_new", root_id: "current_root", lease: null },
  ] });
  driveConfig.mockReturnValue({ folderId: "current_root" });
  driveAccess.mockResolvedValue("test-access");
  const metadata = () => Response.json({ mimeType: "application/vnd.google-apps.folder", capabilities: { canDelete: true } });
  const fetch = vi.fn()
    .mockResolvedValueOnce(metadata()).mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(metadata()).mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(metadata()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);

  const failure = await request("token");
  expect(failure.status).toBe(503);
  expect(await failure.json()).toMatchObject({ pending: true, message: expect.stringContaining("Google Drive") });
  expect(deleteOrderImage).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();

  expect((await request("token")).status).toBe(204);
  expect(claim).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls.filter(([, init]) => init.method === "DELETE").map(([url]) => new URL(url).pathname)).toEqual([
    "/drive/v3/files/folder_old", "/drive/v3/files/folder_new", "/drive/v3/files/folder_new",
  ]);
  expect(fetch.mock.invocationCallOrder.at(-1)).toBeLessThan(deleteOrderImage.mock.invocationCallOrder[0]);
  expect(deleteOrderImage.mock.invocationCallOrder.at(-1)).toBeLessThan(removeRow.mock.invocationCallOrder[0]);
});

it("espera la exportación activa antes de borrar archivos", async () => {
  const { request, readExports, removeRow } = setup();
  readExports.mockResolvedValue({ data: [{ folder_id: "folder", root_id: "root", lease: "upload", lease_until: new Date(Date.now() + 60_000).toISOString() }] });
  const response = await request("token");
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ pending: true, message: expect.stringContaining("exportación en curso") });
  expect(deleteOrderImage).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();
});

it("rechaza una carpeta raíz guardada por error como carpeta del pedido", async () => {
  const { request, readExports, removeRow } = setup(undefined, "completado");
  readExports.mockResolvedValue({ data: [{ folder_id: "old_root", root_id: "old_root", lease: null }] });
  driveConfig.mockReturnValue({ folderId: "current_root" });
  const response = await request("token");
  expect(response.status).toBe(503);
  expect(driveAccess).not.toHaveBeenCalled();
  expect(deleteOrderImage).not.toHaveBeenCalled();
  expect(removeRow).not.toHaveBeenCalled();
});
