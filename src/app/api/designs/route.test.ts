// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { after } from "next/server";
import { adminEmail } from "../../../lib/admin-access";
import { createDefaultDraft, maxOrderNames } from "../../../lib/design";
import { orderEditKey } from "../../../lib/order-edit-session";
import { privacyPolicyVersion } from "../../../lib/privacy-policy";
import { PATCH, POST } from "./route";

vi.mock("@/lib/design", () => import("../../../lib/design"));
vi.mock("@/lib/admin-access", () => import("../../../lib/admin-access"));
vi.mock("@/lib/order-preview", () => import("../../../lib/order-preview"));
vi.mock("@/lib/order-reference", () => import("../../../lib/order-reference"));
vi.mock("@/lib/order-status", () => import("../../../lib/order-status"));
vi.mock("@/lib/order-layers", () => import("../../../lib/order-layers"));
vi.mock("@/lib/image-processing/validation", () => import("../../../lib/image-processing/validation"));
vi.mock("@/lib/gmail-notification", async () => ({
  ...await import("../../../lib/gmail-notification"),
  sendGmailNotification,
}));
vi.mock("@/lib/order-image-response", () => import("../../../lib/order-image-response"));
vi.mock("@/lib/order-notification-content", () => import("../../../lib/order-notification-content"));
vi.mock("@/lib/privacy-policy", () => import("../../../lib/privacy-policy"));
vi.mock("@/lib/order-edit", () => import("../../../lib/order-edit"));
vi.mock("@/lib/order-edit-session", () => import("../../../lib/order-edit-session"));
vi.mock("@/lib/order-transfer-server", () => import("../../../lib/order-transfer-server"));
vi.mock("@/lib/order-transfer-parts", () => import("../../../lib/order-transfer-parts"));
vi.mock("@/lib/order-images", () => ({ putOrderImage, deleteOrderImage: vi.fn() }));
vi.mock("@/lib/order-version-files", () => ({ removeDiscardedOrderVersions }));
const { createClient, putOrderImage, sendGmailNotification, removeDiscardedOrderVersions } = vi.hoisted(() => ({
  createClient: vi.fn(), putOrderImage: vi.fn(), sendGmailNotification: vi.fn(),
  removeDiscardedOrderVersions: vi.fn(async () => true),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function submit(names: string, cupQuantity?: number, hidePlacement = false, privacyVersion: string | null = privacyPolicyVersion) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  const image = Buffer.alloc(32);
  image.write("89504e470d0a1a0a", "hex");
  return POST(new Request("http://localhost/api/designs", {
    method: "POST",
    body: JSON.stringify({
      token: randomUUID(), image: "data:image/png;base64," + image.toString("base64"), privacyVersion: privacyVersion ?? undefined,
      draft: { ...createDefaultDraft(), customerName: "Ana", customerPhone: "3515551234", names, cupQuantity,
        pieces: hidePlacement ? { studentName: { hidden: true } } : {} },
    }),
  }));
}

it.each([null, "2026-01-01"])("requiere aceptar la versión vigente antes de guardar (%s)", async version => {
  const response = await submit("", 1, false, version);
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ message: expect.stringContaining("Aceptá la política de privacidad vigente") });
  expect(createClient).not.toHaveBeenCalled();
  expect(putOrderImage).not.toHaveBeenCalled();
});

it("accepts a confirmation without names", async () => {
  const order = { id: randomUUID(), order_number: 1001, notified_at: "2026-11-29" };
  createClient.mockReturnValue({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: order }) }) }) }),
  });
  const result = await submit("");
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ id: order.id, code: "VG-1001", viewCode: "VG-1001" });
});

it("keeps the maximum for optional names", async () => {
  const result = await submit(Array(maxOrderNames+1).fill("Ana").join("\n"));
  expect(result.status).toBe(400);
  expect(createClient).not.toHaveBeenCalled();
});

it.each([0, 401, 1.5])("rechaza la cantidad inválida %s antes de guardar", async quantity => {
  expect((await submit("", quantity)).status).toBe(400);
  expect(createClient).not.toHaveBeenCalled();
});

it("rechaza un pedido con menos vasos que nombres", async () => {
  const response = await submit("María, Juan", 1);
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ message: "La cantidad de vasos debe cubrir todos los nombres cargados." });
  expect(createClient).not.toHaveBeenCalled();
});

it("rechaza nombres sin un texto de referencia visible", async () => {
  const response = await submit("María", 1, true);
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ message: "Ubicá el nombre del alumno en el diseño antes de cargar nombres." });
  expect(createClient).not.toHaveBeenCalled();
});

it("guarda la impresión y las capas por separado antes de registrar el pedido", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
  const order = { id: randomUUID(), order_number: 1001, notified_at: "2026-11-29" };
  const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: order }) }) }));
  createClient.mockReturnValue({ from: () => ({ insert, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) });
  const draft = { ...createDefaultDraft(), startMode: "reference", customerName: "Ana", customerPhone: "3515551234",
    pieces: { "logo:photo": { asset: "photo" } } };
  const send = (layers?: Record<string, string>) => POST(new Request("http://localhost/api/designs", {
    method: "POST", body: JSON.stringify({ token: randomUUID(), image, draft, layers, imageKind: "template", privacyVersion: privacyPolicyVersion }),
  }));
  expect((await send()).status).toBe(400);
  expect(putOrderImage).not.toHaveBeenCalled();
  expect((await send({ photo: image })).status).toBe(200);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    privacy_policy_version: privacyPolicyVersion,
    privacy_accepted_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
  }));
  const [preview, bundle] = putOrderImage.mock.calls;
  expect(preview[0]).toMatch(/-layers\.template\.png$/);
  expect(bundle[0]).toBe(preview[0].replace(/-layers\.template\.png$/, ".layers.json"));
  expect(JSON.parse(bundle[1].toString())).toEqual({ photo: image });
  expect(bundle[3]).toBe("application/json");
  expect(putOrderImage.mock.invocationCallOrder[1]).toBeLessThan(insert.mock.invocationCallOrder[0]);
});

it.each([
  ["cliente", "gmail"],
  ["administrador", "gmail"],
  ["cliente", "mailpit"],
  ["administrador", "mailpit"],
])("aplica la política de aviso al editar como %s por %s", async (actor, transport) => {
  const secret = "test-key";
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", secret);
  vi.stubEnv("GMAIL_FROM", adminEmail);
  vi.stubEnv("ORDER_NOTIFICATION_TO", adminEmail);
  vi.stubEnv("ORDER_NOTIFICATION_ORIGIN", "http://localhost:3000");
  vi.stubEnv("GMAIL_APP_PASSWORD", transport === "gmail" ? "test-password" : "");
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetch);

  const code = "VG-1001";
  const id = randomUUID();
  const admin = actor === "administrador";
  const previous = "fixture.template.png";
  const draft = { ...createDefaultDraft(), customerName: "Ana", customerPhone: "3515551234" };
  const lookup = {
    eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { design: draft, customer_name: draft.customerName, phone: draft.customerPhone, status: "solicitado" } }),
  };
  const updateQuery = {
    eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T16:10:00Z" } }),
  };
  const update = vi.fn().mockReturnValue(updateQuery);
  createClient.mockReturnValue({
    auth: { getClaims: vi.fn().mockResolvedValue({
      data: { claims: { email: adminEmail, app_metadata: { provider: "google" }, amr: [{ method: "oauth" }] } },
    }) },
    from: vi.fn(() => ({ select: vi.fn().mockReturnValue(lookup), update })),
  });
  const bytes = Buffer.alloc(32);
  bytes.write("89504e470d0a1a0a", "hex");
  const response = await PATCH(new Request("http://localhost/api/designs", {
    method: "PATCH",
    headers: admin ? { Authorization: "Bearer admin-session" } : { Cookie: `vg-edit-${code}=${orderEditKey(code, secret)}` },
    body: JSON.stringify({
      id, previous, updatedAt: "2026-12-01T12:00:00Z", customerCode: admin ? undefined : code,
      draft: { ...draft, headline: "PROMO EDITADA" }, image: "data:image/png;base64," + bytes.toString("base64"), imageKind: "template",
    }),
  }));
  expect(response.status).toBe(200);
  expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    design: expect.objectContaining({ headline: "PROMO EDITADA" }),
    design_revision_source: admin ? "equipo" : "cliente",
  }));
  const cleanup = vi.mocked(after).mock.calls.at(-1)?.[0];
  if (typeof cleanup !== "function") throw new Error("No se programó la limpieza");
  await cleanup();
  expect(removeDiscardedOrderVersions).toHaveBeenCalledWith(expect.anything(), id);
  if (!admin) {
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      unread_activity: "customer_edit", activity_revision: expect.any(String),
    }));
    expect(after).toHaveBeenCalledTimes(2);
    const [[sendNotice]] = vi.mocked(after).mock.calls;
    if (typeof sendNotice !== "function") throw new Error("No se programó el envío");
    await sendNotice();
    const subject = "Diseño editado por el cliente · VG-1001";
    if (transport === "gmail") {
      expect(sendGmailNotification).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: adminEmail }), expect.objectContaining({
        subject, text: expect.stringContaining("Editado: 01-12-2026 13:10"),
        attachment: { filename: "VG-1001-plantilla.png", content: bytes, contentType: "image/png" },
      }));
      expect(fetch).not.toHaveBeenCalled();
      return;
    }
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
      Subject: subject,
      HTML: expect.stringContaining("El cliente editó su diseño"),
      Attachments: [{ Filename: "VG-1001-plantilla.png", Content: bytes.toString("base64") }],
    });
    expect(sendGmailNotification).not.toHaveBeenCalled();
    return;
  }
  expect(update.mock.calls[0][0]).not.toHaveProperty("unread_activity");
  expect(update.mock.calls[0][0]).not.toHaveProperty("activity_revision");
  expect(after).toHaveBeenCalledTimes(1);
  expect(sendGmailNotification).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
