import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import { adminEmail } from "../src/lib/admin-access";
import { createDefaultDraft } from "../src/lib/design";

const id = "00000000-0000-4000-8000-000000000001";
const code = "VG-1200";
const imagePath = `/api/admin/designs/${id}/image`;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlQl1sAAAAASUVORK5CYII=", "base64");
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

for (const native of [true, false]) {
  test(`comparte un pedido producido ${native ? "con archivos en el panel nativo" : "desde WhatsApp Web"}`, async ({ page }) => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? parseEnv(readFileSync(".env.local", "utf8")).NEXT_PUBLIC_SUPABASE_URL;
    if (!url) throw new Error("Falta NEXT_PUBLIC_SUPABASE_URL para iniciar el panel de prueba.");
    const supabase = new URL(url);
    const sessionKey = `sb-${supabase.hostname.split(".")[0]}-auth-token`;
    const claims = { sub: id, email: adminEmail, role: "authenticated", app_metadata: { provider: "google" },
      amr: [{ method: "oauth" }], exp: Math.floor(Date.now() / 1000) + 3600 };
    const user = { id, email: adminEmail, app_metadata: claims.app_metadata, user_metadata: {}, aud: "authenticated" };
    const session = {
      access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}.dGVzdA`,
      refresh_token: "test-token", token_type: "bearer", expires_in: 3600, expires_at: claims.exp, user,
    };
    const requestHeaders = { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range",
      "access-control-allow-headers": "*" };
    const row = {
      id, order_number: 1200, tracking_code: "VG-123456ABCDEF", status: native ? "en_produccion" : "completado",
      created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z", customer_name: "Contacto",
      phone: "+5493515550123", design: createDefaultDraft(), image_path: "design.template.png",
      image_reference: imagePath, deletion_pending: false, cup_quantity: 30,
      production_folder_id: "drive-folder", production_file_id: "drive-file",
    };
    const message = `Pedido ${code}\nVasos: 30 en total · 25 con nombre · 5 sin nombre\n1. Lucía`;
    await page.addInitScript(({ sessionKey, session, native }) => {
      localStorage.setItem(sessionKey, JSON.stringify(session));
      Object.defineProperty(navigator, "canShare", { value: () => native });
      Object.defineProperty(navigator, "share", { value: async ({ files, text }: ShareData) => {
        sessionStorage.setItem("shared", JSON.stringify({ text, file: files?.[0]?.name, type: files?.[0]?.type }));
      } });
      Object.defineProperty(navigator.clipboard, "writeText", { value: async (text: string) => {
        sessionStorage.setItem("copied", text);
      } });
    }, { sessionKey, session, native });
    await page.route(`${supabase.origin}/auth/v1/user`, route => route.fulfill({ json: user, headers: requestHeaders }));
    let showOrders = native;
    await page.route(`${supabase.origin}/rest/v1/design_orders?*`, route => route.fulfill({
      headers: { ...requestHeaders, "content-range": showOrders ? "0-0/1" : "*/0" },
      json: showOrders ? (route.request().headers().accept?.includes("vnd.pgrst.object") ? row : [row]) : [],
    }));
    await page.route(`**${imagePath}`, route => route.fulfill({ contentType: "image/png", body: png }));
    await page.route(`**/api/admin/production/${id}/share`, route => route.fulfill({ json: { code, message } }));
    await page.setViewportSize({ width: native ? 400 : 1280, height: 800 });
    if (!native) {
      await page.route("**/api/admin/drive", route => {
        expect(route.request().headers().authorization).toBe(`Bearer ${session.access_token}`);
        return route.fulfill({ json: { state: "connect" } });
      });
      await page.goto("/admin");
      await expect(page.getByText("Todavía no hay diseños recibidos")).toBeVisible();
      await page.getByRole("button", { name: "Google Drive", exact: true }).click();
      const settings = page.getByRole("dialog", { name: "Configurar Google Drive" });
      await expect(settings.getByRole("button", { name: "Conectar Google Drive" })).toBeEnabled();
      await expect(settings.getByRole("button", { name: "Generar PDF y enviar" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(settings).toBeHidden();
      showOrders = true;
    }
    await page.goto(`/admin?id=${code}`);
    const share = page.getByRole("button", { name: "Compartir por WhatsApp" });
    await expect(share).toBeEnabled();
    await share.click();
    if (native) {
      expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("shared")!))).toEqual({
        text: message, file: `${code}-plantilla.png`, type: "image/png",
      });
      return;
    }
    const dialog = page.getByRole("dialog", { name: "Compartir por WhatsApp" });
    await expect(dialog.getByLabel("Mensaje del pedido")).toHaveValue(message);
    await dialog.getByRole("button", { name: "Copiar mensaje" }).click();
    expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(message);
    const download = page.waitForEvent("download");
    await dialog.getByRole("link", { name: "Descargar plantilla" }).click();
    expect((await download).suggestedFilename()).toBe(`${code}-plantilla.png`);
    await expect(dialog.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}
