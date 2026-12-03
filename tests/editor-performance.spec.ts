import { expect, test, type Page } from "@playwright/test";
import { createDefaultDraft, createDetail, DRAFT_STORAGE_KEY } from "../src/lib/design";
import { skipEditorTour } from "./canvas-actions";

declare global {
  interface Window {
    finishFrameSample(): number[];
    fontLoads: Record<string, number>;
  }
}

async function measureDrag(page: Page, label: string, x: number, y: number) {
  await page.mouse.move(x, y);
  await page.evaluate(() => {
    const intervals: number[] = [];
    let previous = performance.now();
    let frame = 0;
    function tick(now: number) {
      if (now > previous) intervals.push(now - previous);
      previous = now;
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    Object.assign(window, { finishFrameSample() {
      cancelAnimationFrame(frame);
      return intervals.sort((a, b) => a - b);
    } });
  });
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 30, { steps: 75 });
  await page.mouse.up();
  const frames = await page.evaluate(() => window.finishFrameSample());
  expect(frames.length).toBeGreaterThan(10);
  const p95 = frames[Math.ceil(frames.length * .95) - 1];
  console.log(label, {frames: frames.length, p95Ms: p95.toFixed(1), maxMs: frames.at(-1)!.toFixed(1)});
  expect(p95, label).toBeLessThan(50);
}

for (const mode of ["manual", "reference"] as const) {
  test("mide el arrastre y giro 3D en modo " + mode, async ({ page }) => {
    test.setTimeout(120000);
    await skipEditorTour(page);
    await page.setViewportSize({width: 1680, height: 900});
    if (mode === "reference") {
      const draft = createDefaultDraft();
      draft.startMode = mode;
      draft.pieces.headline = {hidden: false};
      for (let i = 0; i < 60; i++) {
        draft.pieces["slogan:" + i] = {text: "Alumno " + i, font: "Barlow Condensed", textSize: 12,
          textWidth: 85, x: (i % 8) * 88, y: 300 + Math.floor(i / 8) * 30};
      }
      await page.addInitScript(() => {
        const counts: Record<string, number> = {};
        const load = document.fonts.load.bind(document.fonts);
        document.fonts.load = (font, text) => {
          counts[font] = (counts[font] ?? 0) + 1;
          return load(font, text);
        };
        Object.assign(window, { fontLoads: counts });
      });
      draft.details = Array.from({length: 80}, (_, i) => ({
        ...createDetail("line", "Franja", "v", "#1743ab"), x: (i % 10) * 70, y: 310 + Math.floor(i / 10) * 30,
      }));
      await page.addInitScript(({key, value}) => localStorage.setItem(key, value),
        {key: DRAFT_STORAGE_KEY, value: JSON.stringify(draft)});
    }
    await page.goto("/disenar");
    const stage = page.locator(".konva-wrap .konvajs-content");
    await stage.click({position: {x: 4, y: 4}});
    const box = (await stage.boundingBox())!;
    const cup = page.locator(".cup-viewport canvas");
    await expect(cup).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await measureDrag(page, mode + " lienzo", box.x + box.width / 4, box.y + box.height * 195 / 560);
    await expect(page.getByRole("button", {name: "Deshacer", exact: true}).first()).toBeEnabled();
    const bounds = (await cup.boundingBox())!;
    const beforeRotation = await cup.screenshot();
    await measureDrag(page, mode + " giro 3D", bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect.poll(async () => (await cup.screenshot()).equals(beforeRotation)).toBe(false);
    if (mode === "reference") {
      const calls = await page.evaluate(() => window.fontLoads);
      console.log("Carga de Barlow Condensed (400)", calls['400 16px "Barlow Condensed"']);
      expect(calls['400 16px "Barlow Condensed"']).toBe(1);
    }
  });
}

test("mide la apertura de rutas locales", async ({page}) => {
  for (const route of ["/", "/disenar", "/privacidad", "/admin", "/ver-diseno"]) {
    const response = await page.goto(route);
    expect(response?.ok()).toBe(true);
    const timing = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      return {ttfbMs: Math.round(nav.responseStart), domMs: Math.round(nav.domContentLoadedEventEnd)};
    });
    console.log(route, timing);
  }
});

test("arrastra un texto en pantalla móvil con CPU limitada", async ({page, browserName}) => {
  test.skip(browserName !== "chromium", "La limitación de CPU usa el protocolo de Chrome.");
  await skipEditorTour(page);
  await page.setViewportSize({width: 390, height: 844});
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", {rate: 4});
  try {
    await page.goto("/disenar");
    const stage = page.locator(".konva-wrap .konvajs-content");
    await stage.click({position: {x: 4, y: 4}});
    const bounds = (await stage.boundingBox())!;
    await measureDrag(page, "Móvil CPU ×4", bounds.x + bounds.width / 4, bounds.y + bounds.height * 195 / 560);
    await expect(page.getByRole("button", {name: "Deshacer", exact: true}).first()).toBeEnabled();
  } finally {
    await session.send("Emulation.setCPUThrottlingRate", {rate: 1});
    await session.detach();
  }
});
