import { expect, type Page } from "@playwright/test";

export async function editHeadline(page: Page, y = 195) {
  const stage = page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds = (await stage.boundingBox())!;
  await stage.click({ position: { x: bounds.width / 4, y: bounds.height * y / 560 } });
  const panel = page.getByRole("complementary", { name: "Editar pieza" });
  await panel.getByRole("button", { name: "Editar", exact: true }).click();
}
