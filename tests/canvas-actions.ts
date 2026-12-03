import { expect, type Page } from "@playwright/test";

export async function skipEditorTour(page: Page, { keepNamePrompt = false } = {}) {
  await page.addLocatorHandler(page.getByRole("button", { name: "Omitir tour", exact: true }), button => button.click());
  if (!keepNamePrompt) {
    await page.addLocatorHandler(page.getByRole("button", { name: "Omitir por ahora", exact: true }), button => button.click());
  }
}

export async function addFreeText(page: Page) {
  await page.getByRole("button", { name: "Agregar texto", exact: true }).click();
  await page.getByRole("dialog", { name: "Agregar texto" }).getByRole("button", { name: "Texto libre" }).click();
}

export async function editHeadline(page: Page, y = 195) {
  const stage = page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds = (await stage.boundingBox())!;
  await stage.click({ position: { x: bounds.width / 4, y: bounds.height * y / 560 } });
  const panel = page.getByRole("complementary", { name: "Editar pieza" });
  await panel.getByRole("button", { name: "Editar", exact: true }).click();
}
