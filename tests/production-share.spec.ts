import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { adminEmail } from "../src/lib/admin-access";
import { createDefaultDraft } from "../src/lib/design";
import type { ProductionCombo } from "../src/lib/production-combo";
import { editHeadline } from "./canvas-actions";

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
      production_combo: null as ProductionCombo | null,
    };
    let message = `Pedido ${code}\nVasos: 30 en total · 25 con nombre · 5 sin nombre\n1. Lucía`;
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
    let activity: "new" | "customer_edit" | null = null;
    const activityRevision = "00000000-0000-4000-8000-000000000002";
    await page.route(`${supabase.origin}/rest/v1/design_orders?*`, route => {
      if (route.request().method() === "PATCH") {
        const { design } = route.request().postDataJSON();
        expect(design.cupQuantity).toBe(3);
        row.design = design;
        row.cup_quantity = design.cupQuantity;
      }
      const filter = new URL(route.request().url()).searchParams.get("unread_activity");
      const include = showOrders && (!filter || filter === `eq.${activity}`);
      const order = { ...row, unread_activity: activity, activity_revision: activityRevision };
      return route.fulfill({
        headers: { ...requestHeaders, "content-range": include ? "0-0/1" : "*/0" },
        json: include ? (route.request().headers().accept?.includes("vnd.pgrst.object") ? order : [order]) : [],
      });
    });
    await page.route(`**${imagePath}`, route => route.fulfill({ contentType: "image/png", body: png }));
    const versionId = "00000000-0000-4000-8000-000000000033";
    let restoredHistory = false;
    await page.route(`**/api/admin/designs/${id}/versions**`, async route => {
      expect(route.request().headers().authorization).toBe(`Bearer ${session.access_token}`);
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual({ action: "restore", version: versionId, updatedAt: row.updated_at });
        restoredHistory = true;
        return route.fulfill({ json: { cleanupPending: false } });
      }
      if (route.request().url().includes("?preview=")) return route.fulfill({ contentType: "image/png", body: png });
      const versions = row.status === "solicitado" ? [{ id: versionId, archived_at: row.updated_at, source: "equipo" }] : [];
      return route.fulfill({ json: { versions, cleanupPending: false } });
    });
    const confirmedCombos: (ProductionCombo | null)[] = [];
    await page.route(`**/api/admin/production/${id}/share`, route => {
      if (route.request().method() === "GET") return route.fulfill({ json: { code, message } });
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().headers().authorization).toBe(`Bearer ${session.access_token}`);
      const { combo } = route.request().postDataJSON();
      confirmedCombos.push(combo);
      row.production_combo = combo;
      return route.fulfill({ json: { combo } });
    });
    const { productionState } = await import("../src/lib/production-adjustments");
    type AdjustmentRow = import("../src/lib/production-adjustments").AdjustmentRow;
    const adjustments: AdjustmentRow[] = [];
    const base = ["Lucía", ""];
    let summary = productionState(base, adjustments);
    const writtenPageCounts: number[] = [];
    let failFirstUpload = true;
    let loseSuccessResponse = false;
    let missingMain: "before-reservation" | "before-write" | null = null;
    await page.route(`**/api/admin/production/${id}/adjustments`, async route => {
      const request = route.request();
      expect(request.headers().authorization).toBe(`Bearer ${session.access_token}`);
      if (request.method() === "POST") {
        const adjustment = request.postDataJSON();
        expect(adjustment.revision).toBe(summary.revision);
        if (adjustment.kind === "reduce" && missingMain === "before-reservation") {
          return route.fulfill({ status: 409, json: { message: "No encontramos el PDF principal en la carpeta del pedido." } });
        }
        adjustments.push({ ...adjustment, revision: adjustment.revision + 1, file_id: "drive-file", done: false, drive_write_started: false,
          name_details: adjustment.nameDetails });
      }
      if (request.method() === "DELETE") {
        const pending = adjustments.at(-1)!;
        expect(request.headers()["x-production-adjustment"]).toBe(pending.id);
        expect(pending.drive_write_started).toBe(false);
        pending.done = true;
        pending.canceled = true;
      }
      let reopened = false;
      if (request.method() === "PATCH") {
        const pending = adjustments.at(-1)!;
        expect(request.headers()["x-production-adjustment"]).toBe(pending.id);
        const pdf = await PDFDocument.load(Uint8Array.from(request.postDataBuffer()!));
        expect(pdf.getPageCount()).toBe(pending.quantity);
        if (pending.kind === "reduce" && missingMain === "before-write") {
          return route.fulfill({ status: 409, json: { message: "No encontramos el PDF principal en la carpeta del pedido." } });
        }
        pending.drive_write_started = true;
        if (failFirstUpload) {
          failFirstUpload = false;
          return route.fulfill({ status: 503, json: { message: "No pudimos guardar el ajuste en Google Drive." } });
        }
        writtenPageCounts.push(pdf.getPageCount());
        pending.done = true;
        reopened = row.status === "completado";
        if (reopened) row.status = "en_produccion";
      }
      summary = productionState(base, adjustments);
      if (reopened) {
        message = [
          "Pedido " + code, "https://drive.google.com/drive/folders/drive-folder",
          "Vasos: 4 en total · 2 con nombre · 2 sin nombre", "1. Lucía", "2. Valentina",
          "Adicional 1 · 2 vasos", "1. Valentina",
        ].join("\n");
      }
      if (reopened && loseSuccessResponse) {
        loseSuccessResponse = false;
        return route.abort("failed");
      }
      const confirmed = adjustments.find(item => item.id === request.headers()["x-production-adjustment"] && item.done && !item.canceled);
      return route.fulfill({ json: { ...summary, reopened, confirmedId: confirmed?.id } });
    });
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
    } else {
      await page.goto("/admin");
    }
    showOrders = true;
    activity = "new";
    await page.route(`**/api/admin/designs/${id}`, route => {
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({ activityRevision });
      activity = null;
      return route.fulfill({ status: 204 });
    });
    const filter = page.getByLabel("Filtrar por novedades");
    const searchField = page.getByRole("searchbox", { name: "Buscar diseño" });
    const dates = page.getByRole("group", { name: "Fecha de creación" });
    const dateWidths = async () => {
      const from = await dates.getByLabel("Desde").boundingBox();
      const to = await dates.getByLabel("Hasta").boundingBox();
      expect(from?.y).toBe(to?.y);
      return [from?.width ?? 0, to?.width ?? 0];
    };
    if (native) await page.setViewportSize({ width: 320, height: 800 });
    await expect(searchField).toBeVisible();
    expect(Math.min(...await dateWidths())).toBeGreaterThanOrEqual(128);
    if (native) await page.setViewportSize({ width: 400, height: 800 });
    const search = page.getByRole("button", { name: "Buscar", exact: true });
    const pending = page.getByRole("button", { name: /VG-1200/ });
    const close = page.getByRole("button", { name: "Cerrar detalle" });
    await filter.selectOption("new");
    await search.click();
    await expect(pending).toContainText("Nuevo");
    const acknowledged = () => page.waitForResponse(response =>
      response.url().endsWith(`/api/admin/designs/${id}`) && response.status() === 204);
    await Promise.all([acknowledged(), pending.click()]);
    await close.click();
    await expect(page.getByText("No encontramos diseños con estos filtros")).toBeVisible();
    activity = "customer_edit";
    await filter.selectOption("customer_edit");
    await search.click();
    await expect(pending).toContainText("Editado por el cliente");
    await Promise.all([acknowledged(), pending.click()]);
    await close.click();
    await expect(page.getByText("No encontramos diseños con estos filtros")).toBeVisible();
    const orderModal = page.getByRole("dialog", { name: code, exact: true });
    if (!native) {
      const updateList = page.getByRole("button", { name: "Actualizar lista" });
      await updateList.click();
      await expect(filter).toHaveValue("");
      await expect(pending).toBeVisible();
      await expect(pending).not.toContainText("Editado por el cliente");
    }
    if (!native) {
      const searchBox = await searchField.boundingBox();
      const activityBox = await filter.boundingBox();
      expect(searchBox?.width ?? 0).toBeGreaterThan(244);
      expect(activityBox?.y).toBe(searchBox?.y);
      expect(Math.min(...await dateWidths())).toBeGreaterThanOrEqual(136);
      const list = page.locator(".orders-list-panel");
      const listBefore = await list.boundingBox();
      expect(listBefore?.width ?? 0).toBeGreaterThan(1100);
      await pending.focus();
      await page.keyboard.press("Enter");
      await expect(orderModal).toBeVisible();
      await expect(close).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(orderModal.getByLabel("Estado del pedido")).toBeDisabled();
      expect(await orderModal.evaluate(element => element.contains(document.activeElement))).toBe(true);
      expect(await list.boundingBox()).toEqual(listBefore);
      await page.keyboard.press("Escape");
      await expect(orderModal).toBeHidden();
      await expect(pending).toBeFocused();
      await expect(page).not.toHaveURL(/id=/);
    }
    await page.goto(`/admin?id=${code}`);
    const share = page.getByRole("button", { name: "Compartir por WhatsApp" });
    await expect(share).toBeEnabled();
    if (!native) {
      const widths = [];
      for (const width of [320, 900, 1440]) {
        await page.setViewportSize({ width, height: 760 });
        const box = await orderModal.boundingBox();
        expect(box!.width).toBeLessThan(width);
        expect(box!.x).toBeGreaterThan(0);
        expect(await orderModal.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
        widths.push(box!.width);
      }
      expect(widths[0]).toBeLessThan(widths[1]);
      expect(widths[1]).toBeLessThan(widths[2]);
      const preview = await orderModal.locator(".orders-preview-stage").boundingBox();
      const tools = await orderModal.getByRole("group", { name: "Acciones del diseño" }).boundingBox();
      expect(tools!.x).toBeGreaterThan(preview!.x + preview!.width);
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    await share.click();
    const dialog = page.getByRole("dialog", { name: "Compartir por WhatsApp" });
    if (native) {
      await page.setViewportSize({ width: 320, height: 640 });
      const noCombo = dialog.getByRole("radio", { name: "Sin combo" });
      await expect(noCombo).toBeChecked();
      await expect(noCombo).toHaveCSS("width", "16px");
      await expect(noCombo).toHaveCSS("height", "16px");
      await noCombo.focus();
      await page.keyboard.press("ArrowDown");
      await expect(dialog.getByRole("radio", { name: "Lente", exact: true })).toBeChecked();
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(dialog.getByRole("button", { name: "Continuar a WhatsApp" })).toBeInViewport({ ratio: 1 });
      await dialog.getByRole("radio", { name: "Lente y Tiro", exact: true }).check();
      await dialog.getByRole("button", { name: "Continuar a WhatsApp" }).click();
      expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("shared")!))).toEqual({
        text: message.replace("\n", "\nCombo: Lente y Tiro\n"), file: `${code}-plantilla.png`, type: "image/png",
      });
      expect(confirmedCombos).toEqual([]);
      await dialog.getByRole("button", { name: "Confirmar envío" }).click();
      await expect(page.getByText("Combo de producción · Lente y Tiro")).toBeVisible();
      expect(confirmedCombos).toEqual(["lente_y_tiro"]);
      await page.reload();
      await share.click();
      await expect(dialog.getByRole("radio", { name: "Lente y Tiro", exact: true })).toBeChecked();
      await dialog.getByRole("radio", { name: "Sin combo" }).check();
      await dialog.getByRole("button", { name: "Continuar a WhatsApp" }).click();
      expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("shared")!).text)).toBe(message);
      await dialog.getByRole("button", { name: "Confirmar envío" }).click();
      await expect(page.getByText("Combo de producción · Sin combo")).toBeVisible();
      expect(confirmedCombos).toEqual(["lente_y_tiro", null]);
      await page.getByRole("tab", { name: "Datos del pedido" }).click();
      const scroll = page.locator(".orders-detail-scroll");
      const actions = orderModal.getByRole("group", { name: "Acciones del pedido" });
      const stateSave = actions.getByRole("button", { name: "Guardar estado" });
      for (const viewport of [{ width: 1280, height: 600 }, { width: 320, height: 640 }]) {
        await page.setViewportSize(viewport);
        await page.getByRole("tab", { name: "Datos del pedido" }).click();
        await expect(stateSave).toBeInViewport();
        const before = (await stateSave.boundingBox())!;
        const footer = (await actions.boundingBox())!;
        const modal = (await orderModal.boundingBox())!;
        expect(before.width).toBeLessThan(footer.width * .65);
        expect(footer.x + footer.width - before.x - before.width).toBeLessThanOrEqual(20);
        expect(modal.y + modal.height - footer.y - footer.height).toBeLessThanOrEqual(2);
        await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
        expect(await stateSave.boundingBox()).toEqual(before);
        await page.getByRole("tab", { name: "Diseño", exact: true }).click();
        expect(await stateSave.boundingBox()).toEqual(before);
        await expect(page.getByRole("button", { name: "Cerrar detalle" })).toBeInViewport();
      }
      await page.getByRole("tab", { name: "Datos del pedido" }).click();
      await page.getByRole("button", { name: "Ajustar vasos y nombres" }).click();
      const adjust = page.getByRole("dialog", { name: "Ajustar vasos y nombres" });
      await expect(adjust).toBeVisible();
      expect(await adjust.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await adjust.getByLabel("Vasos adicionales").fill("3");
      await adjust.getByRole("button", { name: "Pegar lista" }).click();
      await adjust.getByLabel("Lista de nombres").fill("1- Sol\n2-Luz 💜");
      await adjust.getByRole("button", { name: "Agregar nombres" }).click();
      await expect(adjust.getByRole("img", { name: "💜" })).toBeVisible();
      await adjust.getByRole("button", { name: "Confirmar ajuste" }).click();
      await expect(adjust.getByRole("alert")).toHaveText("No pudimos guardar el ajuste en Google Drive.");
      await adjust.getByRole("button", { name: "Reintentar guardado" }).click();
      await expect(adjust).toBeHidden();
      expect(adjustments).toHaveLength(1);
      expect(summary).toMatchObject({ quantity: 5, names: ["Lucía", "Sol", "Luz"] });
      await page.getByRole("button", { name: "Ajustar vasos y nombres" }).click();
      await adjust.getByRole("button", { name: "Quitar vasos o nombres" }).click();
      await adjust.getByLabel("Vasos que quedan en total").fill("2");
      await expect(adjust.getByText(/Quitá nombres antes de reducir/)).toBeVisible();
      await expect(adjust.getByRole("button", { name: "Confirmar ajuste" })).toBeDisabled();
      await adjust.getByRole("checkbox", { name: "Sol", exact: true }).uncheck();
      await expect(adjust.getByText(/se reemplazará el PDF principal/i)).toBeVisible();
      await adjust.getByRole("button", { name: "Confirmar ajuste" }).click();
      await expect(adjust).toBeHidden();
      expect(writtenPageCounts).toEqual([3, 2]);
      expect(summary).toMatchObject({
        quantity: 2, names: ["Lucía", "Luz"], additions: [], consolidated: true,
        nameDetails: [null, { kind: "emoji", symbol: "💜", position: "after" }],
      });

      missingMain = "before-reservation";
      await page.getByRole("button", { name: "Ajustar vasos y nombres" }).click();
      await adjust.getByRole("button", { name: "Quitar vasos o nombres" }).click();
      await adjust.getByLabel("Lucía", { exact: true }).uncheck();
      await adjust.getByRole("button", { name: "Confirmar ajuste" }).click();
      await expect(adjust.getByRole("alert")).toHaveText(/No encontramos el PDF principal/);
      expect(adjustments).toHaveLength(2);
      await expect(adjust.getByRole("button", { name: "Cancelar ajuste" })).toHaveCount(0);

      missingMain = "before-write";
      await adjust.getByRole("button", { name: "Confirmar ajuste" }).click();
      const cancel = adjust.getByRole("button", { name: "Cancelar ajuste" });
      await expect(cancel).toBeEnabled();
      await cancel.click();
      await expect(adjust).toBeHidden();
      await expect(page.getByText("Ajuste cancelado. Los PDFs del pedido se conservaron.")).toBeVisible();
      expect(writtenPageCounts).toEqual([3, 2]);
      expect(summary).toMatchObject({ quantity: 2, names: ["Lucía", "Luz"], pending: null });
      return;
    }
    await expect(dialog.getByLabel("Mensaje del pedido")).toHaveValue(message);
    await dialog.getByRole("button", { name: "Copiar mensaje" }).click();
    expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(message);
    const download = page.waitForEvent("download");
    await dialog.getByRole("link", { name: "Descargar plantilla" }).click();
    expect((await download).suggestedFilename()).toBe(`${code}-plantilla.png`);
    await expect(dialog.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.getByRole("tab", { name: "Datos del pedido" }).click();
    const deleteOrder = orderModal.getByRole("button", { name: "Eliminar diseño" });
    await deleteOrder.click();
    const confirmation = page.getByRole("dialog", { name: "¿Eliminar VG-1200?" });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirmation).toBeHidden();
    await expect(deleteOrder).toBeFocused();

    await page.getByRole("button", { name: "Agregar vasos", exact: true }).click();
    const extras = page.getByRole("dialog", { name: "Agregar vasos a un pedido completado" });
    await expect(extras.getByRole("button", { name: "Quitar vasos o nombres" })).toHaveCount(0);
    await expect(extras.getByText(/volverá a En producción/)).toBeVisible();
    await extras.getByLabel("Vasos adicionales").fill("2");
    await extras.getByLabel("Nombre para el vaso").fill("Valentina");
    await extras.getByRole("button", { name: "Confirmar adicionales" }).click();
    await expect(extras.getByRole("alert")).toHaveText("No pudimos guardar el ajuste en Google Drive.");
    expect(row.status).toBe("completado");
    await expect(extras.getByRole("button", { name: "Cancelar ajuste" })).toHaveCount(0);
    loseSuccessResponse = true;
    await extras.getByRole("button", { name: "Reintentar guardado" }).click();
    await expect(extras).toBeHidden();
    await expect(page.getByRole("tab", { name: "Diseño", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Estado del pedido", { exact: true })).toHaveValue("en_produccion");
    expect(writtenPageCounts).toEqual([2]);
    expect(adjustments).toHaveLength(1);
    expect(summary).toMatchObject({ quantity: 4, names: ["Lucía", "Valentina"] });
    await share.click();
    const noCombo = await dialog.getByRole("radio", { name: "Sin combo" }).boundingBox();
    const lens = await dialog.getByRole("radio", { name: "Lente", exact: true }).boundingBox();
    expect(noCombo?.y).toBe(lens?.y);
    expect(lens!.x).toBeGreaterThan(noCombo!.x);
    await dialog.getByRole("radio", { name: "Tiro", exact: true }).check();
    await dialog.getByRole("button", { name: "Continuar a WhatsApp" }).click();
    const withCombo = message.replace("\n", "\nCombo: Tiro\n");
    await expect(dialog.getByLabel("Mensaje del pedido")).toHaveValue(withCombo);
    expect(withCombo).toContain("https://drive.google.com/drive/folders/drive-folder");
    expect(withCombo).toContain("Adicional 1 · 2 vasos\n1. Valentina");
    await dialog.getByRole("button", { name: "Copiar mensaje" }).click();
    expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(withCombo);
    await expect(dialog.getByRole("button", { name: "Confirmar envío" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect(confirmedCombos).toEqual([]);
    await share.click();
    await expect(dialog.getByRole("radio", { name: "Sin combo" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Tiro", exact: true }).check();
    await dialog.getByRole("button", { name: "Continuar a WhatsApp" }).click();
    await page.context().route("https://wa.me/**", route => route.fulfill({ body: "WhatsApp simulado" }));
    const popup = page.waitForEvent("popup");
    await dialog.getByRole("link", { name: "Abrir WhatsApp" }).click();
    await (await popup).close();
    expect(confirmedCombos).toEqual([]);
    await dialog.getByRole("button", { name: "Confirmar envío" }).click();
    await expect(page.getByText("Combo de producción · Tiro")).toBeVisible();
    expect(confirmedCombos).toEqual(["tiro"]);

    const duplicateKeys: string[] = [];
    const captureDuplicateKeys = (message: import("@playwright/test").ConsoleMessage) => {
      if (message.type() === "error" && message.text().includes("same key")) duplicateKeys.push(message.text());
    };
    page.on("console", captureDuplicateKeys);
    row.status = "solicitado";
    await page.reload();
    await expect(page.getByRole("button", { name: "Pasar a producción", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Historial de versiones", exact: true }).click();
    page.off("console", captureDuplicateKeys);
    expect(duplicateKeys).toEqual([]);
    const history = page.getByRole("dialog", { name: "Historial de versiones" });
    await history.getByRole("list", { name: "Versiones anteriores" }).getByRole("button").click();
    await expect(history.getByRole("img", { name: "Muestra de la versión seleccionada" })).toBeVisible();
    await history.getByRole("button", { name: "Restaurar versión" }).click();
    await expect(history).toBeHidden();
    await expect(page.getByText("Versión restaurada.")).toBeVisible();
    expect(restoredHistory).toBe(true);
    const footer = orderModal.getByRole("group", { name: "Acciones del pedido" });
    const remove = footer.getByRole("button", { name: "Eliminar diseño" });
    const save = footer.getByRole("button", { name: "Guardar cambios" });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const removeBox = (await remove.boundingBox())!;
      const saveBox = (await save.boundingBox())!;
      const footerBox = (await footer.boundingBox())!;
      expect(removeBox.y).toBe(saveBox.y);
      expect(removeBox.x + removeBox.width).toBeLessThan(saveBox.x);
      expect(footerBox.x + footerBox.width - saveBox.x - saveBox.width).toBeLessThanOrEqual(20);
    }
    await page.getByRole("tab", { name: "Datos del pedido" }).click();
    const country = orderModal.getByRole("button", { name: /^País del WhatsApp/ });
    const contact = orderModal.getByRole("region", { name: "Contacto", exact: true });
    const personalization = orderModal.getByRole("region", { name: "Vasos y personalización" });
    const quantity = personalization.getByLabel("Cantidad de vasos");
    const phone = contact.getByLabel("Número con código de área");
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const contactBox = (await contact.boundingBox())!;
      const personalizationBox = (await personalization.boundingBox())!;
      const countryBox = (await country.boundingBox())!;
      const phoneBox = (await phone.boundingBox())!;
      const quantityBox = (await quantity.boundingBox())!;
      expect(await orderModal.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      if (width === 320) {
        expect(personalizationBox.x).toBe(contactBox.x);
        expect(personalizationBox.y).toBeGreaterThanOrEqual(contactBox.y + contactBox.height);
        expect(phoneBox.x).toBe(countryBox.x);
        expect(phoneBox.y).toBeGreaterThan(countryBox.y + countryBox.height);
      } else {
        expect(personalizationBox.y).toBe(contactBox.y);
        expect(personalizationBox.x).toBeGreaterThanOrEqual(contactBox.x + contactBox.width);
        expect(phoneBox.x).toBeGreaterThan(countryBox.x + countryBox.width);
        expect(phoneBox.y).toBe(countryBox.y);
        expect(quantityBox.width).toBeLessThan(personalizationBox.width / 2);
      }
    }
    await country.click();
    const countrySearch = orderModal.getByRole("searchbox", { name: "Buscar país" });
    await expect(countrySearch).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(countrySearch).toBeHidden();
    await expect(country).toBeFocused();

    await page.locator("summary").filter({ hasText: "Nombres para los vasos" }).click();
    await quantity.fill("1");
    await page.getByRole("button", { name: "Pegar lista" }).click();
    await page.getByLabel("Lista de nombres").fill("1- valentina 2-josé maría, Luca");
    await page.getByRole("button", { name: "Agregar nombres" }).click();
    await expect(page.getByRole("list", { name: "Nombres cargados" }).locator(".order-name-preview"))
      .toHaveText(["Valentina", "José María", "Luca"]);
    await expect(page.getByLabel("Cantidad de vasos")).toHaveAttribute("min", "3");
    await expect(quantity).toHaveValue("3");
    await quantity.fill("2");
    await expect(save).toBeDisabled();
    await quantity.fill("4");
    await expect(save).toBeEnabled();
    await orderModal.getByRole("button", { name: /Agregar detalle para Valentina/ }).click();
    const detailPicker = page.getByRole("dialog", { name: "Detalle para Valentina" });
    await detailPicker.getByRole("searchbox", { name: "Buscar equipo" }).fill("pirata");
    await detailPicker.getByRole("radio", { name: "Belgrano (Córdoba)", exact: true }).click();
    await detailPicker.getByLabel("Posición del detalle").selectOption("before");
    await detailPicker.getByRole("button", { name: "Aplicar detalle" }).click();
    await expect(orderModal.getByRole("img", { name: "Belgrano (Córdoba)" })).toBeVisible();
    await quantity.fill("3");
    await save.click();
    await expect(page.getByText("Cambios guardados.", { exact: true })).toBeVisible();


    row.design = {
      ...row.design, names: "Lucía Núñez\nLucía Núñez", cupQuantity: 2,
      nameDetails: [null, { kind: "emoji", symbol: "💜", position: "after" }],
      pieces: { ...row.design.pieces, studentName: { font: "Collegiate Outline" } },
    };
    row.cup_quantity = 2;
    await page.route("**/api/designs", async route => {
      expect(route.request().method()).toBe("PATCH");
      const { draft, image } = route.request().postDataJSON();
      expect(draft.cupQuantity).toBe(3);
      expect(draft.pieces.headline.font).toBe("Permanent Marker");
      expect(draft.nameDetails).toEqual([
        { kind: "team", symbol: "team:19", position: "after" },
        { kind: "emoji", symbol: "💜", position: "after" },
      ]);
      expect(image).toMatch(/^data:image\/png;base64,/);
      row.design = draft;
      row.cup_quantity = draft.cupQuantity;
      await route.fulfill({ status: 204 });
    });
    await page.goto(`/admin?id=${code}&editar=1`);
    await editHeadline(page);
    await page.getByRole("button", { name: "Fuente", exact: true }).click();
    const brush = page.getByRole("button", { name: "Pincel", exact: true });
    await brush.click();
    await expect(brush).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Personalizar nombres" }).click();
    const editNames = page.getByRole("dialog", { name: "Personalizar los vasos" });
    await expect(editNames.getByText("2 vasos en el pedido.")).toBeVisible();
    const newName = editNames.getByLabel("Nombre para el vaso");
    await newName.fill("Cris");
    await newName.press("Enter");
    await expect(editNames.getByText("3 vasos en el pedido.")).toBeVisible();
    await editNames.getByRole("button", { name: "Quitar a Cris" }).click();
    await expect(editNames.getByText("3 vasos en el pedido.")).toBeVisible();
    await editNames.getByRole("button", { name: /Agregar detalle para Lucía Núñez, fila 1/ }).click();
    const editorPicker = page.getByRole("dialog", { name: "Detalle para Lucía Núñez" });
    await editorPicker.getByRole("searchbox", { name: "Buscar equipo" }).fill("talleres");
    await editorPicker.getByRole("radio", { name: "Talleres (Córdoba)", exact: true }).click();
    await editorPicker.getByRole("button", { name: "Aplicar detalle" }).click();
    await editNames.getByRole("button", { name: "Volver al diseño" }).click();
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await expect(page.getByText("Diseño actualizado.")).toBeVisible();

    let pickerConfirmed = false;
    await page.route("**/api/admin/drive", route => {
      if (route.request().method() === "PATCH") {
        return route.fulfill({ json: { token: "simulated", pickerKey: "simulated", projectNumber: "1", folderId: "test-folder" } });
      }
      return route.fulfill({ json: pickerConfirmed ? { state: "ready" } : { state: "folder", pickerReady: true } });
    });
    await page.evaluate(() => {
      class Picker {
        callback?: (event: { action: string; docs?: { id: string }[] }) => void;
        setAppId() { return this; }
        setDeveloperKey() { return this; }
        setOAuthToken() { return this; }
        setOrigin() { return this; }
        addView() { return this; }
        setCallback(callback: Picker["callback"]) { this.callback = callback; return this; }
        build() { return this; }
        setVisible() {
          const choose = document.createElement("button");
          choose.style.cssText = "position:fixed;inset:45% auto auto 40%;z-index:999;height:48px;background:white";
          choose.textContent = "Elegir carpeta simulada";
          choose.onclick = () => {
            choose.remove();
            this.callback?.({ action: "picked", docs: [{ id: "test-folder" }] });
          };
          document.body.append(choose);
        }
      }
      class View {
        setIncludeFolders() { return this; }
        setSelectFolderEnabled() { return this; }
      }
      Object.assign(window, { google: { picker: { PickerBuilder: Picker, DocsView: View, ViewId: { FOLDERS: "folders" } } } });
    });
    await page.route(`**/api/admin/production/${id}`, async route => {
      const payload = route.request().postDataBuffer()!;
      expect(route.request().headers()["content-type"]).toBe("application/pdf");
      const pdf = await PDFDocument.load(payload);
      const resources = pdf.getPages().map(sheet => sheet.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict).entries());
      expect(resources.map(items => items?.length)).toEqual([2, 2, 1]);
      expect(String(resources[0]?.[1]?.[1])).not.toBe(String(resources[1]?.[1]?.[1]));
      await route.fulfill({ json: {} });
    });
    await page.getByRole("button", { name: "Pasar a producción", exact: true }).click();
    const production = page.getByRole("dialog", { name: "Pasar a producción" });
    await production.getByRole("button", { name: "Autorizar carpeta" }).click();
    await expect(orderModal).toBeHidden();
    pickerConfirmed = true;
    await page.getByRole("button", { name: "Elegir carpeta simulada" }).click();
    await expect(production).toBeVisible();
    await expect(orderModal).toBeVisible();
    const generated = page.waitForResponse(response => response.url().endsWith(`/api/admin/production/${id}`) && response.ok());
    await production.getByRole("button", { name: "Generar PDF y enviar", exact: true }).click();
    await generated;
    await expect(production).toBeHidden();
    await expect.poll(() => page.evaluate(() => [...document.fonts].some(font =>
      font.family === "Bungee Outline" && font.status === "loaded"))).toBe(true);

    row.design = { ...row.design, names: "Lucía Núñez", nameDetails: undefined, cupQuantity: 2 };
    row.cup_quantity = 2;
    const uploadedTemplate = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      // WhatsApp can return the trimmed template at this rounded 6:5 ratio.
      canvas.width = 933;
      canvas.height = 778;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#00e589";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL();
    });
    const originalContact = row.design.customerName;
    await page.unroute("**/api/designs");
    await page.route("**/api/designs", async route => {
      const { draft, image, layers } = route.request().postDataJSON();
      expect(route.request().method()).toBe("PATCH");
      expect(draft).toMatchObject({
        startMode: "reference", headline: "", studentName: "", details: [],
        names: "Lucía Núñez", cupQuantity: 2, customerName: originalContact,
      });
      expect(image).toMatch(/^data:image\/png;base64,/);
      const png = Buffer.from(image.split(",")[1], "base64");
      expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(933);
      expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual(778);
      const previewPixel = await page.evaluate(async src => {
        const preview = new Image();
        preview.src = src;
        await preview.decode();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        context.drawImage(preview, 4, preview.height / 2, 1, 1, 0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      }, image);
      expect(previewPixel).toEqual([0, 229, 137, 255]);
      const [pieceId] = Object.keys(draft.pieces);
      expect(Object.keys(draft.pieces)).toEqual([expect.stringMatching(/^logo:/)]);
      expect(layers).toEqual({ [draft.pieces[pieceId].asset]: uploadedTemplate });
      await route.fulfill({ status: 204 });
    });
    await page.goto(`/admin?id=${code}&editar=1`);
    const importTemplate = page.getByRole("button", { name: "Cargar plantilla", exact: true });
    const replacement = page.getByRole("dialog", { name: "Reemplazar plantilla" });
    const file = replacement.getByLabel("Archivo de plantilla");
    const apply = replacement.getByRole("button", { name: "Reemplazar diseño" });
    await importTemplate.click();
    await expect(replacement).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(file).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(replacement).toBeHidden();
    await expect(importTemplate).toBeFocused();

    await page.setViewportSize({ width: 320, height: 650 });
    await importTemplate.click();
    await expect(replacement.getByText(/La lista de nombres se conserva/)).toBeVisible();
    await file.setInputFiles({ name: "archivo.png", mimeType: "image/png", buffer: Buffer.from("archivo dañado") });
    await apply.click();
    await expect(replacement.getByRole("alert")).toBeVisible();
    await replacement.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Deshacer", exact: true })).toBeDisabled();
    await importTemplate.click();
    await expect(apply).toBeDisabled();
    const fileName = "versión-anterior-de-la-plantilla-entregada-por-el-equipo-de-producción.png";
    await file.setInputFiles({ name: fileName, mimeType: "image/png", buffer: Buffer.from(uploadedTemplate.split(",")[1], "base64") });
    await expect(replacement.getByText(fileName, { exact: true })).toBeVisible();
    await expect(replacement.getByText("Cambiar", { exact: true })).toBeVisible();
    await expect(apply).toBeEnabled();
    await expect(apply).toHaveCSS("background-color", "rgb(16, 79, 193)");
    expect(await replacement.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    const pixel = () => page.locator(".konva-wrap canvas").first().evaluate((canvas: HTMLCanvasElement) =>
      Array.from(canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data));
    const previousPixel = await pixel();
    await apply.click();
    await expect(replacement).toBeHidden();
    await expect.poll(pixel).toEqual([0, 229, 137, 255]);
    const printableEdges = () => page.locator(".konva-wrap canvas").first().evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext("2d")!;
      return [28 / 720, 692 / 720].map(x =>
        Array.from(context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height / 2), 1, 1).data));
    });
    await expect.poll(printableEdges).toEqual([[0, 229, 137, 255], [0, 229, 137, 255]]);
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect.poll(pixel).toEqual(previousPixel);
    await page.getByRole("button", { name: "Rehacer", exact: true }).click();
    await expect.poll(pixel).toEqual([0, 229, 137, 255]);
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await expect(page.getByText("Diseño actualizado.")).toBeVisible();
  });
}
