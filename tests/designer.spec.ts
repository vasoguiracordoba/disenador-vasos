import { addFreeText, editHeadline, skipEditorTour } from "./canvas-actions";
import { expect, test, type Page } from "@playwright/test";
import { createDefaultDraft, DRAFT_STORAGE_KEY, orderedPieces, publicArtworkSchema } from "../src/lib/design";
import { artworkFonts } from "../src/lib/artwork-fonts";

const selectedInk = (page:Page) => page.locator(".ink-current-tone > i");

async function seedShortHeadline(page: Page) {
  const draft = { ...createDefaultDraft(), headline: "PROMO" };
  await page.addInitScript(({ key, draft }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft));
  }, { key: DRAFT_STORAGE_KEY, draft });
}

test.beforeEach(async ({ page }, testInfo) => {
  if (!testInfo.tags.includes("@editor-tour")) await skipEditorTour(page);
});

test("guarda un cambio de emoji desde el editor privado del cliente", async ({ page }) => {
  const code = "VG-1234";
  const draft = {
    ...createDefaultDraft(), cupQuantity: 3, names: "Lucía\nLucía",
    nameDetails: [{ kind: "emoji", symbol: "⚽", position: "after" }, null],
  };
  await page.route(`**/api/designs/view/${code}?format=3d`, route => route.fulfill({
    json: publicArtworkSchema.parse(draft), headers: { "X-Design-Edit-Code": code },
  }));
  await page.route(`**/api/designs/edit/${code}`, route => route.fulfill({ json: {
    id: "2d74a13a-b6f7-4eb4-94c1-a8bc41fb724d", previous: "example/template.png",
    updatedAt: "2026-12-11T15:00:00Z", draft,
  } }));
  await page.route("**/api/designs", async route => {
    expect(route.request().method()).toBe("PATCH");
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({
      personalizarNombres: true,
      draft: { names: "Lucía\nLucía", cupQuantity: 3 },
    });
    expect(payload.draft.nameDetails).toBeUndefined();
    await route.fulfill({ status: 204 });
  });
  await page.goto(`/ver-diseno?codigo=${code}`);
  await page.getByRole("button", { name: "Editar diseño", exact: true }).click();
  await page.getByRole("button", { name: "Personalizar nombres" }).click();
  const names = page.getByRole("dialog", { name: "Personalizar los vasos" });
  const changeDetail = names.getByRole("button", { name: /Cambiar detalle para Lucía, fila 1/ });
  await expect(changeDetail).toHaveText("Cambiar detalle");
  await changeDetail.click();
  const picker = page.getByRole("dialog", { name: "Detalle para Lucía" });
  const catalog = picker.getByRole("radiogroup");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 675 });
    const actions = picker.getByRole("group", { name: "Acciones del detalle" });
    const remove = await actions.getByRole("button", { name: "Quitar detalle" }).boundingBox();
    const apply = await actions.getByRole("button", { name: "Aplicar detalle" }).boundingBox();
    expect(remove!.y).toBe(apply!.y);
    expect(apply!.x).toBeGreaterThanOrEqual(remove!.x + remove!.width + 8);
    for (const category of ["Escudos", "Emojis"]) {
      const categories = picker.getByRole("group", { name: "Tipo de detalle" });
      const categoryButton = categories.getByRole("button", { name: category });
      await categoryButton.click();
      await expect(categoryButton).toHaveAttribute("aria-pressed", "true");
      await expect(categoryButton.locator(".name-detail-tab-check svg")).toBeVisible();
      await expect(categories.getByRole("button", { pressed: false })).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(catalog.getByRole("radio").nth(48)).toBeAttached();
      const layout = await catalog.evaluate(element => {
        const styles = getComputedStyle(element);
        return {
          columns: styles.gridTemplateColumns.split(" ").length,
          scrollsVertically: element.scrollHeight > element.clientHeight,
          scrollsHorizontally: element.scrollWidth > element.clientWidth,
        };
      });
      expect(layout).toEqual({ columns: 5, scrollsVertically: true, scrollsHorizontally: false });
      await expect(catalog).toHaveText("");
    }
  }
  const first = catalog.getByRole("radio").first();
  await first.focus();
  await first.press("ArrowRight");
  await expect(catalog.getByRole("radio").nth(1)).toBeChecked();
  await picker.getByRole("button", { name: "Quitar detalle" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await names.getByRole("button", { name: "Volver al diseño" }).click();
  await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
  await expect(page.getByText("Cambios guardados.", { exact: true })).toBeVisible();
});

for (const mode of ["manual", "reference"] as const) {
  test(`agrega textos y detalles en la capa superior del diseño ${mode}`, async ({ page }) => {
    const draft = createDefaultDraft();
    const existing = mode === "reference" ? "import:estampa" : "headline";
    if (mode === "reference") draft.startMode = "reference";
    draft.pieces[existing] = { order: 25, ...(mode === "reference" && { vectorPath: "M0 0 H720 V560 H0 Z" }) };
    await page.addInitScript(({ key, draft }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft));
    }, { key: DRAFT_STORAGE_KEY, draft });
    await page.goto("/disenar");

    const currentDraft = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
    const inspector = page.getByRole("complementary", { name: "Editar pieza" });
    const showLayer = () => inspector.getByRole("button", { name: "Capa", exact: true }).click();
    const moveUp = inspector.getByRole("button", { name: "Mover capa hacia arriba" });
    const closeMenu = () => inspector.getByRole("button", { name: "Cerrar menú" }).click();

    await addFreeText(page);
    await showLayer();
    await expect(moveUp).toBeDisabled();
    const withText = await currentDraft();
    const textId = orderedPieces(withText, false).at(-1)!;
    expect(withText.pieces[textId].text).toBe("Nuevo texto");
    await closeMenu();

    await page.getByRole("button", { name: "Agregar detalles" }).click();
    const catalog = page.getByRole("dialog", { name: "Catálogo de detalles" });
    await catalog.getByRole("button", { name: "Franja recta", exact: true }).click();
    await inspector.getByRole("button", { name: "Editar", exact: true }).click();
    await showLayer();
    await expect(moveUp).toBeDisabled();
    const withDetail = await currentDraft();
    expect(orderedPieces(withDetail, false).slice(-3)).toEqual([existing, textId, withDetail.details.at(-1).id]);
  });
}

test("activa las miniaturas de modelos cuando llegan a la vista", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/disenar");
  const thumbnails = page.locator(".template-gallery .konvajs-content");
  await expect(page.locator(".konva-wrap canvas").first()).toBeVisible();
  await expect(thumbnails).toHaveCount(0);
  await page.getByRole("button", { name: "Diseños prearmados" }).click();
  const first = page.getByRole("button", { name: /Elegir modelo 1:/ });
  await expect(first).toBeVisible();
  await expect(first.locator(".konvajs-content")).toHaveCount(1);
  await first.click();
  await expect(page.locator(".konva-wrap canvas").first()).toBeVisible();
  await expect(thumbnails).toHaveCount(0);
});

test("actualiza el frente y dorso cuando WebGL no está disponible", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      if (args[0].startsWith("webgl")) return null;
      return getContext.apply(this, args);
    } as typeof getContext;
  });
  await page.goto("/disenar");
  const face = page.locator(".dual-preview .front canvas");
  await expect(face).toBeVisible();
  await expect.poll(() => face.evaluate(canvas => {
    const ctx = (canvas as HTMLCanvasElement).getContext("2d")!;
    return ctx.getImageData(60, 60, 1, 1).data[3];
  })).toBe(255);
  const artwork = () => face.evaluate(canvas => {
    const node = canvas as HTMLCanvasElement;
    const pixels = node.getContext("2d")!.getImageData(0, 0, node.width, node.height).data;
    return pixels.reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), 0);
  });
  const before = await artwork();
  await editHeadline(page);
  await page.getByLabel("Contenido de la pieza").fill("Edición sin WebGL");
  await expect.poll(artwork).not.toBe(before);
});

test("reduce la copia de una imagen grande en el lienzo y conserva el original", async ({ page }) => {
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  const source = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2000;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#911938";
    ctx.fillRect(20, 20, 1960, 1560);
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({ name: "estampa.png", mimeType: "image/png", buffer: Buffer.from(source, "base64") });
  const inspector = page.getByRole("complementary", { name: "Editar pieza" });
  await expect(inspector).toHaveAttribute("title", "Imagen o logo");
  await expect.poll(() => page.evaluate(() => {
    const konva = (window as Window & { Konva?: typeof import("konva").default }).Konva;
    const stage = konva?.stages.find(item => item.container().closest(".konva-wrap"));
    const piece = stage?.findOne<import("konva/lib/Group").Group>("#logo");
    const bitmap = piece?.findOne<import("konva/lib/shapes/Image").Image>("Image")?.image();
    return bitmap instanceof ImageBitmap ? bitmap.width : null;
  })).toBe(1440);
  await inspector.getByRole("button", { name: "Editar", exact: true }).click();
  await inspector.getByRole("button", { name: "Mejorar imagen" }).click();
  await expect(page.getByRole("dialog", { name: "Mejorar imagen" }).getByText("2000 × 1600 px", { exact: true })).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`abre el tour al entrar y al recargar el editor en ${width}px`, { tag: "@editor-tour" }, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator(".driver-popover")).toHaveCount(0);
    await page.goto("/disenar");
    await page.getByRole("button", { name: "Omitir por ahora", exact: true }).click();
    const popover = page.locator(".vaso-editor-tour");
    await expect(popover.getByText("Diseñá tu vaso")).toBeVisible();
    await popover.getByRole("button", { name: "Omitir tour" }).click();
    await expect(popover).toHaveCount(0);
    await page.reload();
    await expect(popover.getByText("Diseñá tu vaso")).toBeVisible();
    await popover.getByRole("button", { name: "Omitir tour" }).click();
    await expect(page.getByRole("button", { name: "Ver tour" })).toBeEnabled();
    await expect(popover).toHaveCount(0);
    await page.getByRole("button", { name: "Ver tour" }).click();
    const track = popover.locator(".editor-tour-track");
    await expect(track.locator("span")).toHaveCount(7);
    await expect(track.locator('[data-step="current"]')).toHaveCount(1);
    for (const name of ["Diseños prearmados", "Lienzo editable", "Deshacer y rehacer", "Herramientas del diseño", "Vista 3D en vivo", "Preparar diseño"]) {
      await popover.getByRole("button", { name: "Siguiente" }).click();
      await expect(popover.getByText(name, { exact: true })).toBeInViewport();
    }
    await expect(track.locator('[data-step="complete"]')).toHaveCount(6);
    await expect(popover.locator(".driver-popover-footer").getByRole("button", { name: "Omitir tour" })).toBeInViewport();
    await popover.getByRole("button", { name: "Finalizar" }).click();
    await expect(popover).toHaveCount(0);
    await page.getByRole("button", { name: "Agregar detalles" }).click();
    await expect(page.getByRole("dialog", { name: "Catálogo de detalles" })).toBeVisible();
    await page.goto("/");
    await expect(popover).toHaveCount(0);
    await page.goto("/disenar");
    await expect(popover.getByText("Diseñá tu vaso")).toBeVisible();
  });
}

test("tour del editor omite los modelos al abrir un diseño desde foto", { tag: "@editor-tour" }, async ({ page }) => {
  await page.addInitScript(({ key, draft }) => localStorage.setItem(key, JSON.stringify(draft)), {
    key: DRAFT_STORAGE_KEY, draft: { ...createDefaultDraft(), startMode: "reference" },
  });
  await page.goto("/disenar");
  const popover = page.locator(".vaso-editor-tour");
  await expect(popover.getByText("Paso 1 de 6")).toBeVisible();
  await popover.getByRole("button", { name: "Siguiente" }).click();
  await expect(popover.getByText("Lienzo editable", { exact: true })).toBeVisible();
  await popover.getByRole("button", { name: "Omitir tour" }).click();
  await expect(popover).toHaveCount(0);
});

async function readInk(page:Page) {
  const rgb=await selectedInk(page).evaluate(el=>getComputedStyle(el).backgroundColor);
  const channels=rgb.match(/\d+/g)!.map(Number);
  return { rgb, channels, hex:"#"+channels.map(n=>n.toString(16).padStart(2,"0")).join("") };
}

test("el vaso recorta un vector al cruzar la guía lateral", async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto("/disenar");
  const cup = page.locator(".cup-viewport canvas");
  await expect(cup).toBeVisible();
  const vector = async (left: number, right: number) => {
    await page.evaluate(([key, x, end]) => {
      const draft = JSON.parse(localStorage.getItem(String(key))!);
      draft.pieces["import:prueba"] = {x: Number(x), y: 160, color: "#00ff00",
        vectorPath: `M0 0 H${Number(end) - Number(x)} V180 H0 Z`};
      localStorage.setItem(String(key), JSON.stringify(draft));
    }, [DRAFT_STORAGE_KEY, left, right] as const);
    await page.reload();
    await expect(cup).toBeVisible();
    await expect(page.locator(".konva-wrap canvas").first()).toBeVisible();
    const box = (await cup.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+box.height/5,box.y+box.height/2,{steps:6});
    await page.mouse.up();
    return cup.screenshot();
  };
  const outside = await vector(0, 20);
  const crossing = await vector(0, 100);
  const trimmed = await vector(23, 100);
  expect(crossing.equals(outside)).toBe(false);
  expect(trimmed.equals(crossing)).toBe(true);
});

test("edita un texto desde el lienzo y modifica su copia por separado", async ({page}) => {
  await page.setViewportSize({width: 1680, height: 900});
  await seedShortHeadline(page);
  await page.goto("/disenar");
  const stage = page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds = (await stage.boundingBox())!;
  const position = {x: bounds.width / 4, y: bounds.height * 195 / 560};
  await stage.hover({position});
  await expect(page.locator(".konva-wrap")).toHaveCSS("cursor", "pointer");
  await stage.click({position});
  const inspector = page.getByRole("complementary", {name:"Editar pieza"});
  await expect.poll(async () => {
    const panel = await inspector.boundingBox();
    return panel && Math.abs(panel.x - (bounds.x + bounds.width * 320 / 720 + 10)) < 3;
  }).toBe(true);
  const open = () => inspector.getByRole("button",{name:"Editar",exact:true}).click();
  await open();
  for (const [label,value] of [["Tamaño","250"],["Giro","90"]]) {
    await inspector.getByRole("button",{name:label}).click();
    const start = await inspector.boundingBox();
    const input = inspector.getByRole("spinbutton",{name:label});
    await input.fill(value);
    await input.press("Enter");
    await expect(input).toHaveValue(value);
    const end = await inspector.boundingBox();
    expect(Math.abs(end!.x-start!.x)+Math.abs(end!.y-start!.y)).toBeLessThan(2);
    const geometry = await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).pieces.headline,DRAFT_STORAGE_KEY);
    const angle = geometry.rotation * Math.PI / 180 || 0;
    // The default headline occupies one line of 72 units.
    expect(geometry.x + geometry.scale*(140*Math.cos(angle)-36*Math.sin(angle))).toBeCloseTo(180,0);
    expect(geometry.y + geometry.scale*(140*Math.sin(angle)+36*Math.cos(angle))).toBeCloseTo(201,0);
    await inspector.getByRole("button",{name:"Volver"}).click();
  }
  const content = page.getByLabel("Contenido de la pieza");
  await content.fill("PROMO SUR");
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).headline, DRAFT_STORAGE_KEY)).toBe("PROMO SUR");
  await page.getByRole("button", {name: "Duplicar"}).click();
  await open();
  await content.fill("MI COPIA");
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).headline, DRAFT_STORAGE_KEY)).toBe("PROMO SUR");
  await inspector.getByLabel("Cerrar menú").click();
  await inspector.getByLabel("Eliminar pieza").click();
  await expect(content).toBeHidden();
  await page.getByRole("region", {name: "Editor del diseño"}).press("Control+z");
  await page.reload();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
  expect(Object.values(saved.pieces)).toContainEqual(expect.objectContaining({text: "MI COPIA"}));
});

test("mantiene las opciones de la pieza dentro del lienzo móvil", async ({page}) => {
  await page.setViewportSize({width:390,height:720});
  await page.goto("/disenar");
  const stage = page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds = (await stage.boundingBox())!;
  await stage.click({position:{x:bounds.width / 4,y:bounds.height * 195 / 560}});
  const panel = page.getByRole("complementary",{name:"Editar pieza"});
  await expect(panel).toBeInViewport({ratio:1});
  await expect(page.getByLabel("Contenido de la pieza")).toBeHidden();
  await panel.getByRole("button",{name:"Editar",exact:true}).click();
  await expect(page.getByLabel("Contenido de la pieza")).toBeVisible();
});

test.describe("visor en pantalla de alta densidad", () => {
  test.use({viewport:{width:1680,height:900}, deviceScaleFactor:1.5});
  test("actualiza el vaso al agregar y arrastrar una franja antes de soltarla", async ({page}) => {
    await page.goto("/disenar");
    const viewer = page.locator(".cup-viewport canvas");
    const capture = async () => (await viewer.screenshot()).toString("base64");
    await expect(viewer).toBeVisible();
    const before = await capture();
    await page.getByRole("button",{name:/agregar detalles/i}).click();
    await page.getByRole("button",{name:"Franja recta"}).click();

    await expect.poll(async () => (await capture()) !== before).toBe(true);
    const withStripe = await capture();
    const stored=()=>page.evaluate(key=>localStorage.getItem(key),DRAFT_STORAGE_KEY);
    const beforeDrag=await stored();
    const bounds = (await page.locator(".konva-wrap .konvajs-content").boundingBox())!;
    const x = bounds.x + bounds.width * 285/720;
    const y = bounds.y + bounds.height * 285/560;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-55,y+50,{steps:6});
    await expect.poll(async () => (await capture()) !== withStripe).toBe(true);
    expect(await stored()).toBe(beforeDrag);
    await page.mouse.up();
    await expect.poll(stored).not.toBe(beforeDrag);
    await page.getByRole("region", {name: "Editor del diseño"}).press("Control+z");
    await expect.poll(stored).toBe(beforeDrag);
  });
  test("mantiene el canvas dentro del panel al redimensionar", async ({page}) => {
    await page.goto("/disenar");
    const canvas = page.locator(".cup-viewport canvas");
    await expect(canvas).toBeVisible();
    for (const width of [1680, 390, 1280]) {
      await page.setViewportSize({width, height:900});
      await expect.poll(() => canvas.evaluate(node => {
        const panel = node.parentElement!;
        return node.clientWidth === panel.clientWidth &&
          node.clientHeight === panel.clientHeight && panel.clientHeight >= 84 &&
          document.documentElement.scrollHeight <= window.innerHeight;
      })).toBe(true);
    }
  });
});

test("mantiene las herramientas fijas y permite editar y preparar en celular y tablet", async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({width:1280,height:650});
  await page.goto("/disenar");
  for(const size of [{width:360,height:640},{width:390,height:720},{width:820,height:1180},{width:900,height:420}]){
    await page.setViewportSize(size);
    await page.reload(); // Start each device facing the lettering that this test edits.
    await page.getByRole("button",{name:"Diseños prearmados",exact:true}).click();
    await expect(page.locator(".control-panel")).toBeVisible();
    await page.locator(".template-gallery button").nth(size.width===390?0:1).click();
    const stage=page.locator(".konva-wrap canvas").first();
    const viewer=page.locator(".cup-viewport canvas");
    await expect(stage).toBeInViewport({ratio:.95});
    await expect(viewer).toBeInViewport({ratio:.95});
    const dock=page.getByRole("group",{name:"Herramientas del diseño"});
    await expect(dock).toHaveCSS("position","fixed");
    const bar=(await dock.boundingBox())!;
    expect(Math.abs(bar.y+bar.height-size.height)).toBeLessThan(2);
    for(const tool of await dock.getByRole("button").all()){
      await expect(tool).toBeInViewport({ratio:1});
      expect((await tool.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const canvasBox=(await stage.boundingBox())!;
    const cupBox=(await viewer.boundingBox())!;
    for(const selector of [".editor-toolbar",".viewer-caption",".canvas-label"]){
      await expect(page.locator(selector)).toBeHidden();
    }
    expect(cupBox.y+cupBox.height).toBeLessThanOrEqual(canvasBox.y+1);
    expect(canvasBox.y+canvasBox.height).toBeLessThanOrEqual(bar.y+1);
    if(size.height>size.width){
      expect(canvasBox.width).toBeGreaterThan(size.width*.7);
    }
    const before=await viewer.screenshot();
    const headline=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).pieces.headline,DRAFT_STORAGE_KEY);
    await page.mouse.click(canvasBox.x+canvasBox.width*(headline.x+headline.textWidth/2)/720,
      canvasBox.y+canvasBox.height*(headline.y+headline.textHeight/2)/560);
    await page.getByRole("button",{name:"Editar",exact:true}).click();
    await page.getByLabel("Contenido de la pieza").fill("PROMO "+size.width);
    await expect.poll(async()=>!(await viewer.screenshot()).equals(before)).toBe(true);
    await page.getByLabel("Cerrar menú").click();
    const previousAngle=await viewer.screenshot();
    await page.mouse.move(cupBox.x+cupBox.width/2,cupBox.y+cupBox.height/2);
    await page.mouse.down();
    await page.mouse.move(cupBox.x+cupBox.width*.72,cupBox.y+cupBox.height/2,{steps:6});
    await page.mouse.up();
    await expect.poll(async()=>!(await viewer.screenshot()).equals(previousAngle)).toBe(true);
    await dock.getByRole("button",{name:"Preparar diseño"}).click();
    const form=page.getByRole("dialog",{name:"Preparar diseño"});
    await form.getByLabel("Tu nombre").fill("Ana");
    const country = form.getByRole("button", { name: "País del WhatsApp: Argentina (+54)" });
    await expect(country).toHaveText("+54");
    const flag = country.locator('img[src="/flags/ar"]');
    await expect.poll(() => flag.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await country.click();
    const countrySearch = form.getByRole("searchbox", { name: "Buscar país" });
    await countrySearch.fill("xyz");
    await expect(form.getByRole("status")).toHaveText("No encontramos ese país.");
    await countrySearch.press("Escape");
    await expect(country).toBeFocused();
    await expect(countrySearch).toBeHidden();
    await form.getByLabel("Número con código de área").fill("9 351 555 1212");
    await expect(form.getByLabel("Nombre para el vaso")).toBeHidden();
    await form.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
    await expect(form.getByRole("button",{name:"Confirmar diseño"})).toBeEnabled();
    await form.getByRole("button",{name:"Volver al diseño"}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(size.height);
  }
});

test("conserva el borrador antes del envío y lo limpia al confirmar", async ({ page }) => {
  test.setTimeout(60_000);
  const submission = Promise.withResolvers<void>();
  let submittedImage: string;
  await page.addInitScript(({key,draft})=>{
    if(!sessionStorage.getItem("seeded-order-test")) {
      localStorage.setItem(key,JSON.stringify(draft));
      sessionStorage.setItem("seeded-order-test","1");
    }
  },{key:DRAFT_STORAGE_KEY,draft:createDefaultDraft()});
  await page.route("**/api/designs", async route => {
    const { draft, image, imageKind } = route.request().postDataJSON();
    submittedImage = image;
    expect(draft).toMatchObject({ names: "Ana María\nLuca", cupQuantity: 3, customerName: "Ana Pérez", customerPhone: "+56961234567", customerPhoneCountry: "CL" });
    expect(draft.nameDetails).toEqual([
      { kind: "team", symbol: "team:4", position: "before" },
      { kind: "emoji", symbol: "⚽", position: "after" },
    ]);
    const png=Buffer.from(image.split(",")[1], "base64");
    expect(imageKind).toBe("template");
    expect(png.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)/png.readUInt32BE(20)).toBeCloseTo(672/560,2);
    await submission.promise;
    return route.fulfill({ json: { code: "VG-1025", viewCode: "VG-1025" } });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /tu curso/i })).toBeVisible();
  const start = page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" });
  await start.click();
  const choices = page.getByRole("dialog", { name: "¿Cómo querés diseñar tu vaso?" });
  await expect(choices.getByRole("button", { name: "Empezar con una foto de referencia" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link")).toHaveCount(0);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await page.locator(".site-header").boundingBox())?.y).toBe(0);
  await nav.getByRole("button", { name: "Diseñar mi vaso" }).click();
  await choices.getByRole("button", { name: "Diseñar a mano" }).click();
  await page.getByRole("dialog", { name: "Tenés un borrador local" }).getByRole("button", { name: "Continuar con el borrador" }).click();
  await expect(page.locator("main[data-ready='true']")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Extraer diseño" })).toHaveCount(0);
  await editHeadline(page);
  const headline = page.getByLabel("Contenido de la pieza");
  await expect(headline).toBeVisible({ timeout: 15_000 });
  const viewer = page.locator(".cup-viewport canvas");
  await expect(viewer).toBeVisible();
  const capture = async () => (await viewer.screenshot()).toString("base64");
  const initialTexture = await capture();
  await headline.fill("PROMO 2027");
  await expect.poll(async () => (await capture()) !== initialTexture).toBe(true);
  const front = await capture();
  await viewer.dispatchEvent("wheel", {deltaY:-360});
  expect(await capture()).toBe(front);
  const cupBounds=(await viewer.boundingBox())!;
  await page.mouse.move(cupBounds.x+cupBounds.width*.4,cupBounds.y+cupBounds.height*.5);
  await page.mouse.down();
  await page.mouse.move(cupBounds.x+cupBounds.width*.7,cupBounds.y+cupBounds.height*.5,{steps:8});
  await page.mouse.up();
  await expect.poll(async () => (await capture()) !== front).toBe(true);
  await page.getByRole("button", { name: /agregar detalles/i }).click();
  await page.getByRole("dialog", { name: "Catálogo de detalles" }).getByRole("button", { name: "Cargar más" }).click();
  await page.getByRole("button", { name: "Franja en V" }).click();

  await expect(page.locator(".selection-bar")).toHaveAttribute("title","Franja en V");
  await expect(page.getByText("Datos para enviar el diseño", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Tu nombre")).toBeHidden();
  await expect(page.getByText("Nombres para los vasos")).toBeHidden();
  await page.getByRole("button", { name: /preparar diseño/i }).click();
  const form = page.getByRole("dialog", { name: "Preparar diseño" });
  await form.getByLabel("Tu nombre").fill("Ana Pérez");
  await form.getByText("Nombres para los vasos").click();
  const entry = form.getByLabel("Nombre para el vaso");
  await entry.evaluate(element => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "ana MARÍA\nSOFÍA, luca");
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  });
  await expect(form.getByRole("list", { name: "Nombres cargados" }).getByRole("listitem")).toHaveCount(3);
  await form.getByRole("button", { name: "Quitar a Sofía" }).click();
  await form.getByRole("button", { name: "Quitar a Luca" }).click();
  await entry.fill("LUCA ⚽");
  await entry.press("Enter");
  await expect(form.getByRole("list", { name: "Nombres cargados" }).getByRole("listitem")).toHaveCount(2);
  await form.getByRole("button", { name: /Agregar detalle para Ana María/ }).click();
  const details = page.getByRole("dialog", { name: "Detalle para Ana María" });
  await details.getByRole("searchbox", { name: "Buscar equipo" }).fill("pirata");
  await details.getByRole("radio", { name: "Belgrano (Córdoba)", exact: true }).click();
  await details.getByLabel("Posición del detalle").selectOption("before");
  await details.getByRole("button", { name: "Aplicar detalle" }).click();
  await expect(form.getByRole("img", { name: "Belgrano (Córdoba)" })).toBeVisible();
  await expect(form.getByRole("img", { name: "⚽" })).toBeVisible();
  const confirm = form.getByRole("button", { name: "Confirmar diseño" });
  await expect(confirm).toBeDisabled();
  await form.getByRole("button", { name: "País del WhatsApp: Argentina (+54)" }).click();
  const countrySearch = form.getByRole("searchbox", { name: "Buscar país" });
  await expect(countrySearch).toBeFocused();
  await countrySearch.fill("mexico");
  await expect(form.getByRole("button", { name: "México +52" })).toBeVisible();
  await countrySearch.fill("Chile");
  await form.getByRole("button", { name: "Chile +56" }).click();
  await form.getByLabel("Número con código de área").fill("9 6123 4567");
  await form.getByLabel("Cantidad de vasos").fill("3");
  await form.getByRole("button", { name: "Volver al diseño" }).click();
  await page.getByRole("button", { name: /preparar diseño/i }).click();
  await expect(form.getByRole("button", { name: "País del WhatsApp: Chile (+56)" }).locator('img[src="/flags/cl"]')).toBeVisible();
  await expect(form.getByLabel("Número con código de área")).toHaveValue("9 6123 4567");
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
  expect(saved.headline).toBe("PROMO 2027");
  expect(saved.details).toMatchObject([{label:"Franja en V"}]);
  await form.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  await confirm.click();
  const sending = page.getByRole("dialog", { name: "Enviando tu diseño…" });
  await expect(sending.getByRole("status")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sending).toBeVisible();
  submission.resolve();
  const receipt = page.getByRole("dialog", { name: "Solicitud de diseño enviada" });
  await expect(receipt.getByText("VG-1025", { exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull();
  const url = new URL("/ver-diseno?codigo=VG-1025", page.url()).href;
  const message = [
    "Código de diseño: VG-1025", `Ver diseño en 3D: ${url}`, "", "Vasos en total: 3",
    "Con nombre: 2", "Sin nombre: 1", "", "Lista de nombres", "1. [Belgrano (Córdoba)] Ana María", "2. Luca ⚽",
  ].join("\n");
  const share = receipt.getByRole("button", { name: "Compartir diseño" });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: async ({ text, files }: ShareData) => {
      const file = files?.[0];
      const image = file && new Uint8Array(await file.arrayBuffer());
      sessionStorage.setItem("receipt-share", JSON.stringify({ text, name: file?.name,
        image: image && Array.from(image).map(byte => byte.toString(16).padStart(2, "0")).join("") }));
    } });
  });
  await share.click();
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("receipt-share") ?? "null")))
    .toEqual({ text: message, name: "VG-1025-plantilla.png", image: Buffer.from(submittedImage!.split(",")[1], "base64").toString("hex") });
  const fallback = receipt.getByRole("group", { name: "Compartir por WhatsApp" });
  await expect(fallback).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false }));
  await share.click();
  await expect(fallback.getByLabel("Mensaje del diseño")).toHaveValue(message);
  await expect(fallback.getByRole("link", { name: "Abrir WhatsApp" }))
    .toHaveAttribute("href", "https://wa.me/?text=" + encodeURIComponent(message));
  await expect(fallback.getByRole("link", { name: "Descargar plantilla" })).toHaveAttribute("href", submittedImage!);
  const download = page.waitForEvent("download");
  await fallback.getByRole("link", { name: "Descargar plantilla" }).click();
  expect((await download).suggestedFilename()).toBe("VG-1025-plantilla.png");
  await fallback.getByRole("button", { name: "Copiar mensaje" }).click();
  await expect(fallback.getByRole("status")).toHaveText("Mensaje copiado.");
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(message);

  await page.reload();
  await page.waitForFunction(() => document.querySelector("main[data-ready=true]"));
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull();
  await page.goto("/");
  await page.locator(".hero").getByRole("button", {name:"Diseñar mi vaso"}).click();
  await page.getByRole("button", {name:"Diseñar a mano"}).click();
  await expect(page).toHaveURL("/disenar");
});

test("avisa sobre la privacidad durante la carga y retira una referencia rechazada", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const reviewed = Promise.withResolvers<void>();
  await page.route("**/api/reference-design", async route => {
    await reviewed.promise;
    await route.fulfill({ status: 422, json: {
      code: "inappropriate_reference",
      message: "La foto es inapropiada e infringe las normas del diseñador. Elegí otra referencia.",
    } });
  });
  await page.goto("/");
  await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  await page.getByRole("button", { name: "Empezar con una foto de referencia" }).click();
  const dialog = page.getByRole("dialog", { name: "Diseñá desde una foto" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    dialog.getByRole("button", { name: "Elegir imagen", exact: true }).click(),
  ]);
  const png = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
  await chooser.setFiles({ name: "referencia.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await dialog.getByRole("button", { name: "Reconstruir estampa" }).click();
  try {
    const notice = dialog.getByRole("status").locator(".reference-privacy-notice");
    await expect(notice).toContainText("El diseñador no guarda tu foto");
    await expect(notice).toContainText("Utilizamos solo el recorte");
    await expect(notice.locator("svg")).toBeVisible();
  } finally {
    reviewed.resolve();
  }
  await expect(dialog.getByRole("alert")).toContainText("infringe las normas del diseñador");
  await expect(dialog.getByRole("img", { name: "Foto de referencia para recortar" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Abrir en el editor" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Elegir imagen" })).toBeEnabled();
});

for (const inaccurate of [false, true]) test(`edita las piezas de una estampa espacial con el plan ${inaccurate ? "desplazado" : "preciso"}`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  const fixture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 500;
    const ctx = canvas.getContext("2d")!;
    const rect = (color: string, x: number, y: number, width: number, height: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(x*.6, y*.5, width*.6, height*.5);
    };
    const object = (label: string, x: number, y: number, width: number, height: number, outline: number[][] = []) => ({
      label, box: { x, y, width, height }, outline: outline.map(([x, y]) => ({ x, y })),
    });
    rect("#6535a9", 0, 0, 1000, 1000);
    rect("#acb2bd", 260, 640, 360, 280);
    rect("#313942", 290, 700, 65, 60);
    rect("#ffffff", 220, 460, 80, 300);
    rect("#ffffff", 220, 610, 210, 65);
    rect("#283041", 235, 485, 50, 80);
    rect("#d7a93c", 580, 140, 260, 220);
    rect("#fff0b0", 580, 200, 260, 95);
    ctx.font = "bold 28px Arial";
    ctx.fillStyle = "#171717";
    ctx.fillText("PILI", 390, 135);
    const metrics = ctx.measureText("PILI");
    const left = Math.floor((390-metrics.actualBoundingBoxLeft)/.6);
    const right = Math.ceil((390+metrics.actualBoundingBoxRight)/.6);
    const top = Math.floor((135-metrics.actualBoundingBoxAscent)/.5);
    const bottom = Math.ceil((135+metrics.actualBoundingBoxDescent)/.5);
    rect("#ffffff", 105, 150, 18, 20);
    rect("#ffffff", 485, 230, 18, 20);
    return {
      artwork: canvas.toDataURL("image/png"),
      plan: {
        background: "simple", baseColor: "#6535a9",
        objects: [
          object("Luna", 260, 640, 360, 280, [[260,760],[300,760],[300,675],[430,675],[430,640],[620,640],[620,920],[260,920]]),
          object("Astronauta", 220, 460, 210, 300, [[220,460],[300,460],[300,610],[430,610],[430,675],[300,675],[300,760],[220,760]]),
          object("Planeta", 580, 140, 260, 220),
          object("Estrella izquierda", 105, 150, 18, 20),
          object("Estrella derecha", 485, 230, 18, 20),
        ],
        texts: [
          { text: "PILI", orientation: "horizontal", font: "bold", color: "#171717",
            box: { x: left, y: top, width: right-left, height: bottom-top } },
          { text: "2026", orientation: "vertical", font: "bold", color: "#313942",
            box: { x: 290, y: 700, width: 65, height: 60 } },
        ],
      },
    };
  });
  if (inaccurate) {
    fixture.plan.background = "detailed";
    fixture.plan.objects = fixture.plan.objects.filter(object => object.label !== "Planeta");
    const star = fixture.plan.objects.find(object => object.label === "Estrella izquierda")!;
    star.box.x += 40;
    const { x, y, width, height } = star.box;
    star.outline = [{x,y}, {x:x+width,y}, {x:x+width,y:y+height}, {x,y:y+height}];
    for (const subject of fixture.plan.objects.slice(0,2)) {
      const centerX = subject.box.x+subject.box.width/2;
      const centerY = subject.box.y+subject.box.height/2;
      subject.outline = subject.outline.map(point => ({
        x: Math.round(centerX+(point.x-centerX)*.85), y: Math.round(centerY+(point.y-centerY)*.82),
      }));
    }
    const name = fixture.plan.texts[0].box;
    name.y += Math.round(name.height*.65);
  }
  await page.route("**/api/reference-design", route => {
    expect(route.request().postDataJSON().mode).toBe("reconstruct");
    return route.fulfill({ json: fixture });
  });
  await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  await page.getByRole("button", { name: "Empezar con una foto de referencia" }).click();
  const dialog = page.getByRole("dialog", { name: "Diseñá desde una foto" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    dialog.getByRole("button", { name: "Elegir imagen", exact: true }).click(),
  ]);
  await chooser.setFiles({ name: "espacio.png", mimeType: "image/png", buffer: Buffer.from(fixture.artwork.split(",")[1], "base64") });
  await dialog.getByRole("button", { name: "Reconstruir estampa" }).click();
  await expect(dialog.getByText("Las piezas separadas se pueden editar de forma individual.")).toBeVisible();
  await expect(dialog.getByText(/Algunos textos quedaron dentro de la ilustración/)).toBeVisible();
  await dialog.getByRole("button", { name: "Abrir en el editor" }).click();
  await expect(page).toHaveURL(/\/disenar$/);

  const readPieces = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).pieces as
    Record<string, { label?: string; x?: number; text?: string; asset?: string }>, DRAFT_STORAGE_KEY);
  const pieces = await readPieces();
  const id = (label: string) => Object.keys(pieces).find(key => pieces[key].label === label)!;
  expect(Object.values(pieces).map(piece => piece.label)).toEqual(
    inaccurate ? ["Ilustración de fondo", "Luna", "Astronauta", "Estrella derecha",
      "Elemento de la estampa", "Elemento de la estampa", "PILI"] :
      ["Luna", "Astronauta", "Planeta", "Estrella izquierda", "Estrella derecha", "PILI"]);
  if (inaccurate) {
    const recovered = Object.values(pieces).filter(piece => piece.label === "Elemento de la estampa");
    expect(Math.abs(recovered[0].x!- (24+580*.672))).toBeLessThan(1);
    expect(Math.abs(recovered[1].x!- (24+105*.672))).toBeLessThan(1);
  }
  expect(pieces[id("PILI")].text).toBe("PILI");
  expect(pieces[id("Luna")].asset).toBeTruthy();
  expect(pieces[id("Astronauta")].asset).toBeTruthy();
  expect(pieces[id("Luna")].asset).not.toBe(pieces[id("Astronauta")].asset);
  const preview = page.getByRole("region", { name: "Vista 3D del vaso" });
  const cup = preview.locator(".cup-viewport canvas").first();
  await expect(cup).toBeVisible();

  const stage = page.locator(".konvajs-content").first();
  const box = (await stage.boundingBox())!;
  const point = (x: number, y: number) => ({ x: box.x+(24+x*.672)*box.width/720, y: box.y+y*box.height/1000 });
  // This point is within the astronaut's rectangular bounds but on visible lunar pixels.
  const start = point(365, 720);
  await expect.poll(() => page.evaluate(({ x, y }) => {
    const konva = (window as Window & { Konva?: typeof import("konva").default }).Konva;
    const stage = konva?.stages.find(item => item.container().closest(".konva-wrap"));
    return stage?.getIntersection({ x, y })?.getParent()?.id();
  }, { x: start.x-box.x, y: start.y-box.y })).toBe(id("Luna"));
  const cupBefore = await cup.screenshot({ style: ".cup-expand { visibility: hidden }" });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x+36, start.y+13, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await readPieces())[id("Luna")].x).toBeGreaterThan(pieces[id("Luna")].x!);
  await expect.poll(async () => (await cup.screenshot({ style: ".cup-expand { visibility: hidden }" })).equals(cupBefore))
    .toBe(false);
  const moved = await readPieces();
  for (const key of Object.keys(pieces)) {
    if (key !== id("Luna")) expect(moved[key]).toEqual(pieces[key]);
  }
  await page.reload();
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  expect(await readPieces()).toEqual(moved);
  expect(errors).toEqual([]);
});

test("separa textos, escudo y franja de una bandera con fondo complejo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const fixture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#4832b8";
    ctx.fillRect(0, 280, canvas.width, 320);
    const texture = ctx.createLinearGradient(0, 280, 720, 600);
    texture.addColorStop(0, "#3970b0");
    texture.addColorStop(1, "#513391");
    ctx.fillStyle = texture;
    ctx.fillRect(0, 280, 720, 320);
    const boxFor = (x: number, y: number, right: number, bottom: number) => ({
      x: Math.floor(x/720*1000), y: Math.floor(y/600*1000),
      width: Math.ceil(right/720*1000)-Math.floor(x/720*1000),
      height: Math.ceil(bottom/600*1000)-Math.floor(y/600*1000),
    });
    const makeObject = (label: string, points: number[][]) => {
      ctx.beginPath();
      for (const [x,y] of points) ctx.lineTo(x,y);
      ctx.closePath();
      ctx.fill();
      const xs = points.map(([x]) => x), ys = points.map(([,y]) => y);
      return { label, box: boxFor(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)),
        outline: points.map(([x,y]) => ({x:Math.round(x/720*1000),y:Math.round(y/600*1000)})) };
    };
    ctx.fillStyle = "#f0d05c";
    const objects = [
      makeObject("Franja dorada", [[0,530],[650,530],[650,550],[0,550]]),
      makeObject("Escudo", [[450,367],[530,367],[530,409],[490,439],[450,409]]),
    ];
    ctx.fillStyle = "#ffffff";
    const texts = [
      ...["LUCI", "MAROLIO", "SOFI", "ZOE", "BENJA", "AARON", "RAFA", "EDU",
        "TIZZI", "PAME", "THOMAS", "YAZ", "MATE", "SANTINO", "TANI", "XIOMI"].map((text, index) =>
        ({ text, x: 40 + index%4*175, y: 95 + Math.floor(index/4)*130, size: 23, arch: 0 })),
      { text: "EGRESADOS", x: 210, y: 204, size: 40, arch: 17 },
      { text: "2025", x: 250, y: 313, size: 68, arch: 0 },
    ].map(({ text, x, y, size, arch }) => {
      ctx.font = `bold ${size}px Arial`;
      const metrics = ctx.measureText(text);
      if (arch) {
        let cursor = x;
        for (const char of text) {
          const advance = ctx.measureText(char).width;
          const u = (cursor-x+advance/2)/metrics.width;
          ctx.fillText(char, cursor, y-4*arch*u*(1-u));
          cursor += advance;
        }
      } else ctx.fillText(text, x, y);
      const top = y - metrics.actualBoundingBoxAscent - arch;
      return { text, color: "#ffffff", font: "bold", orientation: arch ? "arch-up" : "horizontal",
        box: { x: Math.round(x/720*1000), y: Math.floor(top/600*1000),
          width: Math.ceil(metrics.width/720*1000), height: Math.ceil((y-top+2)/600*1000) } };
    });
    const vertical = "PROMO";
    const position = { x: 699, y: 560 };
    ctx.font = "bold 22px Arial";
    const verticalMetrics = ctx.measureText(vertical);
    ctx.save();
    ctx.translate(position.x, position.y);
    ctx.rotate(-Math.PI/2);
    ctx.fillText(vertical, 0, 0);
    ctx.restore();
    const verticalBox = boxFor(position.x-verticalMetrics.actualBoundingBoxAscent,
      position.y-verticalMetrics.actualBoundingBoxRight, position.x+verticalMetrics.actualBoundingBoxDescent+1,
      position.y+verticalMetrics.actualBoundingBoxLeft+1);
    const artwork = canvas.toDataURL("image/png");
    return { artwork, plan: { background: "detailed", baseColor: "#111111", objects, texts: [
      ...texts, {text: vertical, color:"#ffffff", font:"bold", orientation:"vertical", rotation:-90, box:verticalBox},
    ] } };
  });
  await page.route("**/api/reference-design", route => route.fulfill({ json: fixture }));
  await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  await page.getByRole("button", { name: "Empezar con una foto de referencia" }).click();
  const dialog = page.getByRole("dialog", { name: "Diseñá desde una foto" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    dialog.getByRole("button", { name: "Elegir imagen", exact: true }).click(),
  ]);
  await chooser.setFiles({ name: "bandera.png", mimeType: "image/png", buffer: Buffer.from(fixture.artwork.split(",")[1], "base64") });
  await dialog.getByRole("button", { name: "Reconstruir estampa" }).click();
  await expect(dialog.getByText("Las piezas separadas se pueden editar de forma individual.")).toBeVisible();
  await expect(dialog.getByText(/reconstrucción aproximada del fondo/)).toBeVisible();
  await dialog.getByRole("button", { name: "Abrir en el editor" }).click();
  await expect(page).toHaveURL(/\/disenar$/);
  const pieces = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).pieces as Record<string, {
    x: number; y: number; text?: string; curve?: number; label?: string; scale?: number; scaleY?: number;
    order: number; rotation?: number; asset?: string; vectorPath?: string;
  }>, DRAFT_STORAGE_KEY);
  const saved = Object.values(await pieces());
  expect(saved.filter(piece => piece.text).map(piece => piece.text)).toEqual(fixture.plan.texts.map(piece => piece.text));
  expect(saved.find(piece => piece.text === "EGRESADOS")?.curve).toBeGreaterThan(0);
  expect(saved.find(piece => piece.text === "PROMO")?.rotation).toBe(-90);
  const background = saved.find(piece => piece.label === "Ilustración de fondo")!;
  const stripe = saved.find(piece => piece.label === "Franja dorada")!;
  const badge = saved.find(piece => piece.label === "Escudo")!;
  expect(background.asset).toBeTruthy();
  expect(stripe.vectorPath).toBeTruthy();
  expect(badge.asset).toBeTruthy();
  expect(badge.order).toBeGreaterThan(background.order);
  const name = saved.find(piece => piece.text === "LUCI")!;
  const canvas = page.locator(".konva-wrap canvas").first();
  const box = (await canvas.boundingBox())!;
  const unit = box.width/720;
  await page.locator(".konvajs-content").click({ position: { x: (name.x+6)*unit, y: (name.y+8)*unit } });
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Contenido de la pieza").fill("LUCÍA");
  await expect.poll(async () => Object.values(await pieces()).some(piece => piece.text === "LUCÍA")).toBe(true);
  const inspector = page.getByRole("complementary", { name: "Editar pieza" });
  await inspector.getByRole("button", { name: "Tamaño", exact: true }).click();
  const size = inspector.getByRole("spinbutton", { name: "Tamaño" });
  const target = Math.round(name.scale!*150);
  await size.fill(String(target));
  await size.press("Enter");
  await expect.poll(async () => Object.values(await pieces()).find(piece => piece.text === "LUCÍA")?.scaleY)
    .toBeCloseTo(name.scaleY!*target/(name.scale!*100), 2);
  await page.getByRole("button", { name: "Cerrar menú" }).click();
  const canvasBox = (await canvas.boundingBox())!;
  const spot = { x: (badge.x+36)*canvasBox.width/720, y: (badge.y+22)*canvasBox.width/720 };
  const center = { x: canvasBox.x+spot.x, y: canvasBox.y+spot.y };
  const colorAtCenter = () => canvas.evaluate((element, {x,y}) => {
    const art = element as HTMLCanvasElement;
    const ratio = art.width/art.getBoundingClientRect().width;
    return Array.from(art.getContext("2d")!.getImageData(Math.round(x*ratio),Math.round(y*ratio),1,1).data).slice(0,3);
  }, spot);
  await expect.poll(colorAtCenter).toEqual([240,208,92]);
  const badgeId = Object.entries(await pieces()).find(([,piece]) => piece.label === "Escudo")![0];
  await expect.poll(() => page.evaluate(spot => {
    const konva = (window as Window & { Konva?: typeof import("konva").default }).Konva;
    const stage = konva?.stages.find(item => item.container().closest(".konva-wrap"));
    return stage?.getIntersection(spot)?.getParent()?.id();
  }, spot)).toBe(badgeId);
  await page.mouse.move(center.x,center.y);
  await page.mouse.down();
  await page.mouse.move(center.x-85,center.y+6,{steps:6});
  await page.mouse.up();
  await expect.poll(async () => Object.values(await pieces()).find(piece => piece.label === "Escudo")?.x).toBeLessThan(badge.x);
  await expect.poll(async () => (await colorAtCenter())[0]).toBeLessThan(95);
  expect(Object.values(await pieces()).find(piece => piece.label === "Ilustración de fondo")).toEqual(background);
});

for (const existingDraft of [false, true]) test(`reconstruye la estampa y abre un editor interactivo ${existingDraft ? "al reemplazar el borrador" : "sin borrador previo"}`, async ({ page }) => {
  await page.setViewportSize(existingDraft ? { width: 1440, height: 900 } : { width: 390, height: 784 });
  const fixture = { artwork: "" };
  const reconstruction = Promise.withResolvers<void>();
  await page.route("**/api/reference-design", async route => {
    const request = route.request().postDataJSON();
    expect(request.image).toMatch(/^data:image\/jpeg;base64,/);
    if (request.mode === "reconstruct") {
      await reconstruction.promise;
      await route.fulfill({ json: { artwork: fixture.artwork, plan: existingDraft ? {
        background: "simple", baseColor: "#0094cc", objects: [],
        texts: [
          { text: "EGRESADOS", color: "#ffffff", font: "condensed", orientation: "vertical",
            box: { x: 278, y: 340, width: 80, height: 560 } },
        ],
      } : {
        background: "simple", baseColor: "#963fd6",
        objects: [
          { label: "Franja naranja", box: { x: 247, y: 328, width: 450, height: 340 } },
          { label: "Emblema", box: { x: 744, y: 700, width: 188, height: 275 } },
        ],
        texts: [{ text: "PILI", color: "#142335", font: "bold", orientation: "horizontal", box: { x: 342, y: 130, width: 230, height: 155 } }],
      } } });
      return;
    }
    expect(request.mode).toBe("layers");
    await route.fulfill({ json: {
      usable: true, baseColor: "#172e50", palette: ["#e7c36a", "#fdf8ee"], notes: ["Revisá la ubicación del escudo."],
      layers: [
        { kind: "shape", box: { x: 0, y: 450, width: 1000, height: 120 }, shape: "diagonal", color: "#e7c36a" },
        { kind: "text", box: { x: 45, y: 75, width: 410, height: 180 }, color: "#fdf8ee", text: "PROMO DE PRUEBA", uncertain: false, font: "condensed" },
      ],
    } });
  });
  if (existingDraft) await page.addInitScript(({ key, draft }) => {
    if (!sessionStorage.getItem("seeded-reference-test")) {
      localStorage.setItem(key, JSON.stringify(draft));
      sessionStorage.setItem("seeded-reference-test", "1");
    }
  }, { key: DRAFT_STORAGE_KEY, draft: { ...createDefaultDraft(), startMode: "manual", headline: "GASTON", cupColor: "#6431ae" } });
  await page.goto(existingDraft ? "/" : "/disenar?nombre=matias&telefono=543513736621&origen=invitacion");
  const oldDraft = await page.evaluate(key=>localStorage.getItem(key), DRAFT_STORAGE_KEY);
  if (existingDraft) await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  else {
    await expect(page.getByRole("dialog", { name: "¿Cómo querés diseñar tu vaso?" })).toBeVisible();
    await expect(page.locator(".designer-page")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Empezar con una foto de referencia" }).click();
  if (existingDraft) {
    const draftChoice = page.getByRole("dialog", { name: "Tenés un borrador local" });
    await expect(draftChoice.getByText(/se eliminará junto con sus imágenes/)).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBe(oldDraft);
    await draftChoice.getByRole("button", { name: "Continuar con el borrador" }).click();
    await expect(page.locator("main[data-ready=true]")).toBeVisible();
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY)).toEqual(JSON.parse(oldDraft!));
    await page.getByRole("link", { name: "Volver al inicio" }).click();
    await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
    await page.getByRole("button", { name: "Empezar con una foto de referencia" }).click();
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("vaso-guira-recursos", 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("imagenes", "readwrite");
        tx.objectStore("imagenes").put({ discarded: { blob: new Blob(["borrador"]) } }, "borrador");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    }));
    await draftChoice.getByRole("button", { name: "Comenzar de cero" }).click();
    await expect.poll(() => page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull();
    expect(await page.evaluate(() => new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open("vaso-guira-recursos", 1);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("imagenes").objectStore("imagenes").get("borrador");
        read.onsuccess = () => { db.close(); resolve(Object.keys(read.result ?? {})); };
        read.onerror = () => { db.close(); reject(read.error); };
      };
      open.onerror = () => reject(open.error);
    }))).toEqual([]);
  }
  const dialog = page.getByRole("dialog", { name: "Diseñá desde una foto" });
  const sample = await page.evaluate(complex => {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#159d93";
    ctx.fillRect(0, 0, 360, 240);
    const photo = canvas.toDataURL("image/png").split(",")[1];
    if (complex) {
      ctx.fillStyle = "#0094cc";
      ctx.fillRect(0, 0, 360, 240);
      ctx.fillStyle = "#080808";
      ctx.fillRect(0, 138, 360, 102);
      for (let index = 0; index < 80; index++) {
        ctx.beginPath();
        ctx.arc((index * 47) % 360, 97 + index % 43, 2 + index % 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.translate(124, 213);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 22px Arial";
      ctx.fillText("EGRESADOS", 0, 0);
      return { photo, artwork: canvas.toDataURL("image/png") };
    }
    ctx.fillStyle = "#963fd6";
    ctx.fillRect(0, 0, 360, 240);
    ctx.fillStyle = "#ed8c29";
    ctx.fillRect(90, 80, 160, 80);
    ctx.fillStyle = "#142335";
    ctx.font = "bold 42px Arial";
    ctx.fillText("PILI", 128, 65);
    ctx.fillStyle = "#3eceff";
    ctx.beginPath(); ctx.arc(300, 200, 28, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#fff700";
    ctx.beginPath(); ctx.arc(306, 196, 14, 0, Math.PI*2); ctx.fill();
    return { photo, artwork: canvas.toDataURL("image/png") };
  }, existingDraft);
  fixture.artwork = sample.artwork;
  await expect(dialog.getByRole("button", { name: "Reconstruir estampa", exact: true })).toHaveCount(0);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    dialog.getByRole("button", { name: "Elegir imagen", exact: true }).click(),
  ]);
  await chooser.setFiles({ name: "referencia.png", mimeType: "image/png", buffer: Buffer.from(sample.photo, "base64") });
  await expect(dialog.getByText("referencia.png", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cambiar foto" })).toBeEnabled();
  await expect(dialog.getByRole("img", { name: "Foto de referencia para recortar" })).toBeVisible();
  await dialog.getByLabel("Izquierda").press("ArrowRight");
  await dialog.getByLabel("Cómo importar el diseño").selectOption("layers");
  await dialog.getByRole("button", { name: "Analizar foto" }).click();
  await expect(dialog.getByRole("img", { name: "Propuesta para el frente y el dorso del vaso" })).toBeVisible();
  await dialog.getByRole("button", { name: "Ajustar recorte" }).click();
  await dialog.getByLabel("Cómo importar el diseño").selectOption("reconstruct");
  await dialog.getByRole("button", { name: "Reconstruir estampa" }).click();
  try {
    await expect(dialog.getByRole("status")).toContainText("Reconstruyendo tu estampa");
    await expect(dialog.getByRole("status")).toHaveCSS("caret-color", "rgba(0, 0, 0, 0)");
    await expect(dialog).toHaveCSS("user-select", "none");
    await expect(dialog.getByRole("button", { name: "Cerrar opciones" })).toHaveCount(0);
    await page.mouse.click(4, 4);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img", { name: "Foto de referencia para recortar" })).toHaveCount(0);
    const wrap = dialog.locator(".reference-loading-wrap");
    await expect(wrap).toHaveCSS("animation-name", "reference-cup-wrap");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(wrap).toHaveCSS("animation-name", "none");
  } finally {
    reconstruction.resolve();
  }
  await expect(dialog.getByRole("img", { name: "Estampa reconstruida sobre la plantilla plana" })).toBeVisible();
  if (!existingDraft) {
    const keepOriginal = dialog.getByRole("checkbox", { name: "Conservar la estampa completa" });
    await keepOriginal.check();
    await expect(dialog.getByText("Podés mover y redimensionar la estampa completa en el editor.")).toBeVisible();
    await keepOriginal.uncheck();
  }
  const whiteRows = (element: Element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const rows = new Set<number>();
    for (let y = Math.floor(canvas.height*.30); y < canvas.height*.91; y++) {
      for (let x = Math.floor(canvas.width*.27); x < canvas.width*.39; x++) {
        const i = (y*canvas.width+x)*4;
        if (pixels[i] > 240 && pixels[i+1] > 240 && pixels[i+2] > 240) rows.add(y);
      }
    }
    return rows.size / canvas.height;
  };
  const preview = dialog.getByRole("img", { name: "Estampa reconstruida sobre la plantilla plana" });
  if (existingDraft) await expect.poll(() => preview.evaluate(whiteRows)).toBeGreaterThan(.35);
  await expect(dialog.getByText("Reconstruyendo tu estampa")).toHaveCount(0);
  await expect(dialog).not.toHaveCSS("caret-color", "rgba(0, 0, 0, 0)");
  await expect(dialog.getByRole("button", { name: "Cerrar opciones" })).toBeVisible();
  await dialog.getByRole("button", { name: "Abrir en el editor" }).click();
  await expect(page).toHaveURL(existingDraft ? "/disenar" : "/disenar?origen=invitacion");
  await expect(page.locator(".design-start-dialog:modal")).toHaveCount(0);
  await expect(page.locator(".designer-layout-pro")).toHaveAttribute("data-templates", "false");
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).cupColor,DRAFT_STORAGE_KEY)).toBe(existingDraft ? "#0094cc" : "#963fd6");
  await expect(page.getByRole("button", { name: "Diseños prearmados", includeHidden: true })).toHaveCount(0);
  await expect(page.locator(".template-gallery")).toHaveCount(0);
  if (!existingDraft) {
    await page.getByRole("button", { name: "Preparar diseño", exact: true }).click();
    const order = page.getByRole("dialog", { name: "Preparar diseño" });
    await expect(order.getByLabel("Tu nombre")).toHaveValue("Matias");
    await expect(order.getByRole("button", { name: "País del WhatsApp: Argentina (+54)" })).toBeDisabled();
    const phone = order.getByLabel("Número con código de área");
    await expect(phone).toHaveValue("3513736621");
    await expect(phone).toBeDisabled();
    await order.getByRole("button", { name: "Volver al diseño" }).click();
  }
  await page.getByRole("button", { name: "Agregar detalles" }).click({ timeout: 5000 });
  await expect(page.getByRole("dialog", { name: "Catálogo de detalles" })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalles" }).click();
  const canvas = page.locator(".konva-wrap canvas").first();
  const readPieces = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).pieces as Record<string, {
    x?: number; y?: number; text?: string; label?: string; asset?: string; vectorPath?: string;
  }>, DRAFT_STORAGE_KEY);
  const showsImage = () => canvas.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 237 && pixels[i+1] === 140 && pixels[i+2] === 41) return true;
    }
    return false;
  });
  if (existingDraft) {
    await expect.poll(() => canvas.evaluate(whiteRows)).toBeGreaterThan(.35);
    const imported = Object.keys(await readPieces()).filter(id => id.startsWith("logo:") || id.includes(":reference-"));
    expect(imported).toEqual([expect.stringMatching(/^logo:/)]);
  } else {
    await expect.poll(showsImage).toBe(true);
  }
  if (!existingDraft) {
    const pieces = await readPieces();
    const text = pieces["slogan:reference-0"];
    const object = Object.entries(pieces).find(([,piece])=>piece.label==="Emblema");
    expect(text?.text).toBe("PILI");
    expect(Object.values(pieces).find(piece=>piece.label==="Franja naranja")?.vectorPath).toBeTruthy();
    expect(object?.[1].asset).toBeTruthy();
    const box = (await canvas.boundingBox())!;
    const unit = box.width/720;
    await page.locator(".konvajs-content").click({ position: { x: (text.x!+6)*unit, y: (text.y!+14)*unit } });
    await page.getByRole("button",{ name: "Editar", exact: true }).click();
    const field = page.getByLabel("Contenido de la pieza");
    await field.fill("GASTON");
    const lines = () => page.evaluate(() => {
      const konva = (window as Window & { Konva?: typeof import("konva").default }).Konva;
      const stage = konva?.stages.find(item => item.container().closest(".konva-wrap"));
      const piece = stage?.findOne("#slogan:reference-0");
      const text = (piece as import("konva/lib/Group").Group | undefined)?.findOne<import("konva/lib/shapes/Text").Text>("Text");
      return text?.textArr.map(line=>line.text);
    });
    await expect.poll(lines).toEqual(["GASTON"]);
    await field.press("End");
    await field.press("Enter");
    await field.pressSequentially("PROMO");
    await expect.poll(lines).toEqual(["GASTON", "PROMO"]);
    await expect.poll(async()=> (await readPieces())["slogan:reference-0"]?.text).toBe("GASTON\nPROMO");
    await page.getByRole("button",{ name: "Cerrar menú" }).click();
    const [id, piece] = object!;
    const start = { x: box.x+(piece.x!+30)*unit, y: box.y+(piece.y!+30)*unit };
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    await page.mouse.move(start.x-28,start.y-16,{steps:6});
    await page.mouse.up();
    await expect.poll(async()=> (await readPieces())[id].x).toBeLessThan(piece.x!);
  }
  await page.reload();
  if (existingDraft) await expect.poll(() => canvas.evaluate(whiteRows)).toBeGreaterThan(.35);
  else await expect.poll(showsImage).toBe(true);
  await expect(page.locator(".designer-layout-pro")).toHaveAttribute("data-templates", "false");
  const pieces = await readPieces();
  if (existingDraft) expect(Object.keys(pieces).filter(key => key.startsWith("logo:"))).toHaveLength(1);
  else {
    expect(pieces["slogan:reference-0"].text).toBe("GASTON\nPROMO");
    expect(Object.values(pieces).some(piece=>piece.label==="Emblema" && !!piece.asset)).toBe(true);
  }

  await page.getByRole("link", { name: "Volver al inicio" }).click();
  await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  await page.getByRole("button", { name: "Diseñar a mano" }).click();
  await page.getByRole("dialog", { name: "Tenés un borrador local" }).getByRole("button", { name: "Comenzar de cero" }).click();
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  await expect(page.locator(".designer-layout-pro")).toHaveAttribute("data-templates", "true");
  const fresh = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
  expect(fresh.startMode).not.toBe("reference");
  expect(fresh.cupColor).toBe(createDefaultDraft().cupColor);
  expect(Object.keys(fresh.pieces).some(id => /^(logo:|slogan:reference-|import:)/.test(id))).toBe(false);
  if (!existingDraft) await page.getByRole("button", { name: "Diseños prearmados" }).click();
  await expect(page.getByRole("button", { name: /Elegir modelo 1:/ })).toBeVisible();
});

test("permite cancelar o reemplazar desde otra foto un diseño de referencia", async ({page}) => {
  await page.setViewportSize({width:390,height:820});
  await page.addInitScript(({key, draft}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft));
  }, {key: DRAFT_STORAGE_KEY, draft: {...createDefaultDraft(), startMode: "reference", studentNamePlacementPrompted: true,
    pieces: { "slogan:previous": { text: "BORRADOR ANTERIOR" } } }});
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  const change = page.getByRole("button", {name: "Cambiar foto"});
  await change.click();
  const warning = page.getByRole("dialog", {name: "¿Reemplazar el diseño?"});
  await expect(warning.getByText(/se descartará todo el borrador/)).toBeVisible();
  await warning.getByRole("button", {name: "Conservar borrador"}).click();
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
  expect((await read()).pieces["slogan:previous"].text).toBe("BORRADOR ANTERIOR");

  await change.click();
  await warning.getByRole("button", {name: "Continuar", exact: true}).click();
  const modal = page.getByRole("dialog", {name: "Diseñá desde otra foto"});
  const png = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
  await page.route("**/api/reference-design", route => route.fulfill({ json: {
    usable: true, baseColor: "#336699", palette: [], notes: [], layers: [{ kind: "text", text: "NUEVA ESTAMPA",
      color: "#ffffff", font: "bold", uncertain: false, box: {x:100,y:100,width:350,height:150} }],
  } }));
  await modal.locator("input[type=file]").setInputFiles({name:"foto.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await modal.getByLabel("Cómo importar el diseño").selectOption("layers");
  await modal.getByRole("button", {name: "Analizar foto"}).click();
  const replace = modal.getByRole("button", {name: "Reemplazar diseño"});
  await expect(replace).toBeVisible();
  expect((await read()).pieces["slogan:previous"].text).toBe("BORRADOR ANTERIOR");
  await replace.click();
  await expect(modal).toBeHidden();
  await expect.poll(async () => (await read()).pieces["slogan:reference-0"]?.text).toBe("NUEVA ESTAMPA");
  expect((await read()).pieces["slogan:previous"]).toBeUndefined();
  await expect(page.locator(".designer-layout-pro")).toHaveAttribute("data-templates", "false");
});

test("redimensiona desde la esquina y los cuatro lados y deshace cada gesto", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await seedShortHeadline(page);
  await page.goto("/disenar");
  const stage=page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const box=(await stage.boundingBox())!;
  const unit=box.width/720;
  await stage.click({position:{x:180*unit,y:195*unit}});
  await page.mouse.move(box.x+320*unit,box.y+237*unit);
  await page.mouse.down();
  await page.mouse.move(box.x+376*unit,box.y+252*unit,{steps:8});
  await page.mouse.up();
  const scale = ()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).pieces.headline?.scale ?? 1,DRAFT_STORAGE_KEY);
  await expect.poll(scale).toBeGreaterThan(1.15);
  await page.getByRole("region", {name: "Editor del diseño"}).press("Control+z");
  await expect.poll(scale).toBe(1);
  const geometry = () => page.evaluate(key => {
    const piece = JSON.parse(localStorage.getItem(key)!).pieces.headline;
    return { x: piece?.x ?? 40, y: piece?.y ?? 165, widthScale: piece?.scale ?? 1, heightScale: piece?.scaleY ?? piece?.scale ?? 1 };
  }, DRAFT_STORAGE_KEY);
  for (const [x, y, dx, dy] of [[40, 201, -30, 0], [320, 201, 30, 0], [180, 165, 0, -30], [180, 237, 0, 30]]) {
    await stage.click({ position: { x: 180*unit, y: 195*unit } });
    await page.mouse.move(box.x+x*unit, box.y+y*unit);
    await page.mouse.down();
    await page.mouse.move(box.x+(x+dx)*unit, box.y+(y+dy)*unit, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => {
      const size = await geometry();
      return dx ? size.widthScale : size.heightScale;
    }).toBeGreaterThan(1.07);
    const size = await geometry();
    expect(dx ? size.heightScale : size.widthScale).toBeCloseTo(1, 5);
    if (dx < 0) expect(Math.abs(size.x+280*size.widthScale-320)).toBeLessThan(1);
    if (dy < 0) expect(Math.abs(size.y+72*size.heightScale-237)).toBeLessThan(1);
    await page.getByRole("region", {name: "Editor del diseño"}).press("Control+z");
    await expect.poll(geometry).toEqual({ x:40, y:165, widthScale:1, heightScale:1 });
  }
  await stage.click({position:{x:180*unit,y:195*unit}});
  const resetBox=(await stage.boundingBox())!;
  const cx=resetBox.x+180*unit, cy=resetBox.y+201*unit;
  const radius=36*unit+50;
  await page.mouse.move(cx,cy-radius);
  await page.mouse.down();
  await page.mouse.move(cx+radius,cy,{steps:10});
  await page.mouse.up();
  await expect.poll(()=>page.evaluate(key=>Math.round(JSON.parse(localStorage.getItem(key)!).pieces.headline?.rotation ?? 0),DRAFT_STORAGE_KEY)).toBeCloseTo(90,-1);
});

test("aplica los controles contextuales de texto, trazo e imagen", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/disenar");
  const panel=page.getByRole("complementary",{name:"Editar pieza"});
  const button=(name:string)=>panel.getByRole("button",{name,exact:true});
  const submenu=async(name:string)=>button(name).click();
  const back=()=>button("Volver").click();
  await addFreeText(page);
  await panel.getByLabel("Contenido de la pieza").fill("ÚLTIMO AÑO");
  await submenu("Color");
  await expect(panel.getByLabel("Relleno")).toBeVisible();
  await expect(panel.getByRole("button", {name: /^Aplicar color #/})).toHaveCount(0);
  await panel.getByLabel("Relleno").click();
  await page.getByRole("button",{name:"Claro",exact:true}).click();
  const {hex:fill}=await readInk(page);
  await page.getByRole("button", {name: "Aplicar color", exact: true}).click();
  await expect.poll(() => page.evaluate(({key,color}) => Object.values(JSON.parse(localStorage.getItem(key)!).pieces)
    .some(piece => (piece as {color?: string}).color === color), {key:DRAFT_STORAGE_KEY,color:fill})).toBe(true);
  await back();
  await submenu("Curva");
  await button("Aumentar Curva").click();
  await expect(panel.getByRole("spinbutton")).toHaveValue("1");
  await back();
  await submenu("Fuente");
  await expect(panel.getByRole("group",{name:"Familia tipográfica"}).getByRole("button"))
    .toHaveText(artworkFonts.map(({label}) => `${label}Tu texto`));
  await expect.poll(() => page.evaluate(families => families.filter(family =>
    [...document.fonts].some(face => face.family === family && face.status === "loaded")),
  artworkFonts.map(({family}) => family))).toHaveLength(18);
  await button("Caligrafía").click();
  await expect(button("Caligrafía")).toHaveAttribute("aria-pressed","true");
  await button("Gótica").focus();
  await page.keyboard.press("Enter");
  await expect(button("Gótica")).toHaveAttribute("aria-pressed","true");
  await back();
  await submenu("Orientación");
  await button("Vertical").click();
  await expect(button("Vertical")).toHaveAttribute("aria-pressed","true");
  await back();
  await submenu("Capa");
  await button("Mover capa hacia abajo").click();
  await expect(button("Mover capa hacia arriba")).toBeEnabled();
  await button("Cerrar menú").click();
  await page.getByRole("button",{name:/Agregar detalles/}).click();
  await page.getByRole("button",{name:"Franja recta"}).click();
  await button("Editar").click();
  await submenu("Grosor");
  await button("Aumentar Grosor").click();
  await expect(panel.getByRole("spinbutton")).toHaveValue("13");
  await back();
  await submenu("Color");
  await expect(panel.getByLabel("Relleno",{exact:true})).toBeVisible();
  await expect(panel.getByRole("button",{name:/^Aplicar color #/})).toHaveCount(0);
  const artwork=page.locator(".konva-wrap canvas").first();
  const beforeBorder=await artwork.evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL());
  await panel.getByLabel("Borde",{exact:true}).click();
  const borderPicker=page.getByRole("dialog",{name:"Editar color · Borde"});
  await borderPicker.getByRole("button",{name:"Claro",exact:true}).click();
  await borderPicker.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await panel.getByLabel("Grosor del borde").fill("8");
  await expect.poll(()=>artwork.evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL())).not.toBe(beforeBorder);
  await expect(panel.getByLabel("Sombra",{exact:true})).toBeVisible();
  await button("Cerrar menú").click();
  await page.getByRole("button",{name:/Agregar detalles/}).click();
  await page.getByRole("tab",{name:"Laureles"}).click();
  await page.getByRole("button",{name:"Laurel clásico",exact:true}).click();
  await button("Editar").click();
  await submenu("Color");
  for(const label of ["Relleno","Borde","Grosor del borde","Sombra"]){
    await expect(panel.getByLabel(label,{exact:true})).toBeVisible();
  }
  await page.locator("input[type=file]").setInputFiles({name:"logo.svg",mimeType:"image/svg+xml",buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30"/></svg>')});
  await button("Editar").click();
  await submenu("Color");
  await expect(panel.getByLabel("Sombra",{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

test("usa fuentes locales para los caracteres especiales de las 18 opciones", async ({page}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await page.goto("/disenar");
  await addFreeText(page);
  const panel = page.getByRole("complementary", { name: "Editar pieza" });
  await panel.getByLabel("Contenido de la pieza").fill("¿Muñoz, Sofía y Agüero?");
  await panel.getByRole("button", { name: "Fuente", exact: true }).click();
  await panel.getByRole("button", { name: "Collegiate Outline", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Collegiate Outline", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(font =>
    font.family === "Bungee Outline" && font.status === "loaded"))).toBe(true);

  const samples = panel.locator(".piece-font-sample");
  await expect(samples).toHaveCount(artworkFonts.length);
  const example = "ÁÉÍÓÚÜÑ áéíóúüñ ¡¿ ºª° çã ’–€ Ő Ł Ž";
  await samples.evaluateAll((nodes, text) => {
    for (const node of nodes) node.textContent = text;
  }, example);
  await page.evaluate(async () => { await document.fonts.ready; });

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: ".piece-font-sample" });
    expect(nodeIds).toHaveLength(artworkFonts.length);
    for (const [index, nodeId] of nodeIds.entries()) {
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.length, artworkFonts[index].family).toBeGreaterThan(0);
      expect(fonts.filter(font => !font.isCustomFont), artworkFonts[index].family).toEqual([]);
    }
  } finally {
    await cdp.detach();
  }
});

test("conserva los glifos universitarios al dibujar tildes, eñes y diéresis", async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith("GAST")) {
        const previous = JSON.parse(sessionStorage.getItem("varsity-lettering") ?? "[]");
        if (!previous.some((entry: { font: string; text: string }) => entry.font === this.font && entry.text === text)) {
          sessionStorage.setItem("varsity-lettering", JSON.stringify([...previous, { font: this.font, text }]));
        }
      }
      if (maxWidth === undefined) fillText.call(this, text, x, y);
      else fillText.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto("/disenar");
  await addFreeText(page);
  const panel = page.getByRole("complementary", { name: "Editar pieza" });
  await panel.getByLabel("Contenido de la pieza").fill("GASTÓÑÜ");
  await panel.getByRole("button", { name: "Fuente", exact: true }).click();

  for (const family of ["Collegiate Outline", "Collegiate", "College", "Athletic", "University"]) {
    await panel.getByRole("button", { name: family, exact: true }).click();
    await expect.poll(() => page.evaluate(font => {
      const draws: { font: string; text: string }[] = JSON.parse(sessionStorage.getItem("varsity-lettering") ?? "[]");
      return draws.filter(draw => draw.font.split(/\s+\d+(?:\.\d+)?px\s+/).at(-1)?.split(",")[0]
        .replace(/^["']|["']$/g, "") === font).map(draw => draw.text);
    }, family)).toEqual(expect.arrayContaining(["GASTONU"]));
  }
});

test("muestra los modelos de a tres y conserva la composición elegida", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await page.goto("/disenar");
  const cards=page.locator(".template-gallery button");
  const more=page.getByRole("button",{name:"Cargar más"});
  await expect(cards).toHaveCount(3);
  for (const count of [6,9,12,15,18,21,23]) {
    await more.click();
    await expect(cards).toHaveCount(count);
  }
  await expect(more).toHaveCount(0);
  await cards.last().click();
  await editHeadline(page, 100);
  await page.getByLabel("Contenido de la pieza").fill("PROMO SUR");
  await page.reload();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).headline, DRAFT_STORAGE_KEY)).toBe("PROMO SUR");
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY);
  expect(saved).toMatchObject({modelId:23,edition:5,templateApplied:true,pieces:{
    headline:{font:"Times New Roman"}, "slogan:template-year-1":{text:createDefaultDraft().promoYear},
  }});
});

test("el primer prearmado conserva la franja de lado a lado", async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto("/disenar");
  await page.getByRole("button", {name: "Elegir modelo 1: Franjas horizontales"}).click();
  const artwork = page.locator(".konva-wrap canvas").first();
  await expect.poll(() => artwork.evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext("2d")!;
    return [350, 360, 370].map(x => Array.from(context.getImageData(
      Math.round(x * canvas.width / 720), Math.round(275 * canvas.height / 560), 1, 1,
    ).data));
  })).toEqual(Array.from({length: 3}, () => [165, 27, 61, 255]));
});

test("aplica colores nuevos a las zonas previstas y renderiza los 23 modelos", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("response", response => {
    if (response.url().includes("/fonts/catalog/") && response.status() >= 400) {
      runtimeErrors.push(`Falló un recurso del catálogo: ${response.status()}`);
    }
  });
  await page.goto("/disenar");
  await page.getByRole("button", {name: "Elegir modelo 1: Franjas horizontales"}).click();
  const colors=page.getByRole("button",{name:"Colores",exact:true});
  await colors.click();
  const add=page.getByRole("button",{name:/Agregar color/});
  await add.click();
  const swatch=page.getByLabel("Color de paleta · Color 3");
  await swatch.click();
  await page.getByLabel("Tono",{exact:true}).fill("145");
  const green=await readInk(page);
  await page.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await expect(swatch).toHaveCSS("border-top-width","0px");
  await expect(swatch).toHaveCSS("border-radius","8px");
  await page.getByLabel("Cerrar colores").click();
  const more=page.getByRole("button",{name:"Cargar más"});
  while(await more.count()) await more.click();
  const artwork=page.locator(".konva-wrap canvas").first();
  const thumbnails=page.locator(".template-gallery .template-art");
  async function paintsGreen(canvas:HTMLCanvasElement, [r,g,b]:number[]) {
    const pixels=canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i]===r && pixels[i+1]===g && pixels[i+2]===b && pixels[i+3]===255) return true;
    }
    return false;
  }
  await expect.poll(()=>artwork.evaluate(paintsGreen,green.channels)).toBe(true);
  await expect(thumbnails).toHaveCount(23);
  for(const [index, thumbnail] of (await thumbnails.all()).entries()) {
    await thumbnail.scrollIntoViewIfNeeded();
    const faces = thumbnail.locator(".template-cup canvas");
    await expect(faces).toHaveCount(2);
    await expect.poll(async () => (await Promise.all((await faces.all()).map(face => face.evaluate(paintsGreen,[165,27,61])))).some(Boolean)).toBe(true);
    if (index === 0 || index === 1 || index === 8) {
      const hasExtraZone = index !== 8;
      await expect.poll(async () => (await Promise.all((await faces.all()).map(face => face.evaluate(paintsGreen,green.channels)))).some(Boolean)).toBe(hasExtraZone);
    }
  }
  await colors.click();
  await add.click();
  await page.reload();
  await colors.click();
  await expect(page.getByLabel("Color de paleta · Color 4")).toBeVisible();
  await swatch.click();
  await expect(selectedInk(page)).toHaveCSS("background-color",green.rgb);
  await expect(page.getByLabel(/Opacidad ·/)).toHaveCount(0);
  await page.getByRole("button",{name:"Claro",exact:true}).click();
  const lighter=await readInk(page);
  await page.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await page.reload();
  await colors.click();
  await swatch.click();
  await expect(selectedInk(page)).toHaveCSS("background-color",lighter.rgb);
  await page.getByRole("button",{name:"Cancelar edición de color"}).click();
  await page.getByLabel("Quitar Color 3").click();
  await expect(page.getByLabel("Color de paleta · Color 4")).toHaveCount(0);
  await page.getByLabel("Quitar Fondo o Base").click();
  await expect(page.getByLabel("Color de paleta · Fondo o Base")).toBeVisible();
  await expect(page.getByLabel("Color de paleta · Color 3")).toHaveCount(0);
  expect(runtimeErrors).toEqual([]);
});

test("agrega textos independientes sin ampliar el panel de configuración", async ({page})=>{
  await page.goto("/disenar");
  await expect(page.getByLabel("Elegir un texto del lienzo")).toHaveCount(0);
  for(let i=1;i<=6;i++){
    await addFreeText(page);
    await page.getByLabel("Contenido de la pieza").fill("Inscripción "+i);
  }
  await expect(page.locator(".control-panel .piece-content")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("main[data-ready='true']")).toBeVisible();
  const texts = await page.evaluate(key => Object.values(JSON.parse(localStorage.getItem(key)!).pieces)
    .map(piece => (piece as {text?: string}).text).filter(Boolean), DRAFT_STORAGE_KEY);
  expect(texts).toEqual(Array.from({length: 6}, (_, i) => "Inscripción " + (i + 1)));
});

test("edita la franja base y duplica un vector de color sin modificar su par", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await page.goto("/disenar");
  const stage=page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const panel=page.getByRole("complementary",{name:"Editar pieza"});
  async function selectAt(x:number,y:number) {
    const bounds=(await stage.boundingBox())!;
    await stage.click({position:{x:x*bounds.width/720,y:y*bounds.height/560}});
    await panel.getByRole("button",{name:"Editar",exact:true}).click();
  }
  await selectAt(340,270);
  await expect(panel).toHaveAttribute("title","Franja del modelo");
  await panel.getByRole("button",{name:"Color",exact:true}).click();
  await panel.getByLabel("Relleno").click();
  await page.getByLabel("Tono",{exact:true}).fill("320");
  const {hex:fill}=await readInk(page);
  await page.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await panel.getByLabel("Cerrar menú").click();
  await page.getByRole("button",{name:"Colores",exact:true}).click();
  await page.getByRole("button",{name:/Agregar color/}).click();
  await page.getByLabel("Cerrar colores").click();
  await selectAt(89,321);
  await expect(panel).toHaveAttribute("title","Franja del color 5 · frente");
  await panel.getByRole("button",{name:"Duplicar",exact:true}).click();
  await panel.getByLabel("Eliminar pieza").click();
  await page.reload();
  await selectAt(449,321);
  await expect(panel).toHaveAttribute("title","Franja del color 5 · dorso");
  const draft=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY);
  expect(draft.pieces["base-1-0"].color).toBe(fill);
  expect(Object.entries(draft.pieces).filter(([id])=>id.startsWith("accent-1-0:")).map(([,p])=>p))
    .toEqual([expect.objectContaining({hidden:true})]);
});

test("amplía el mismo vaso y vuelve al editor conservando el giro",async({page})=>{
  await page.goto("/disenar");
  for(const size of [{width:320,height:568},{width:390,height:720},{width:640,height:320},{width:820,height:1180},{width:1440,height:900}]){
    await page.setViewportSize(size);
    await page.reload();
    const canvas=page.locator(".cup-viewport canvas");
    const original=await canvas.elementHandle();
    const expand=page.getByRole("button",{name:"Ampliar vista del vaso"});
    await expand.click();
    const full=page.locator(".cup-stage:modal");
    await expect(full).toBeVisible();
    await expect.poll(async()=>Math.round((await canvas.boundingBox())!.height)).toBe(size.height);
    const box=(await canvas.boundingBox())!;
    expect(Math.round(box.width)).toBe(size.width);
    const before=await canvas.screenshot();
    const fit=full.getByRole("button",{name:"Ajustar"});
    await expect(fit).toBeInViewport({ratio:1});
    const angles = full.getByRole("group", { name: "Ángulos del vaso" });
    await expect(angles.getByRole("button")).toHaveText(["Frente", "Dorso", "Manija", "Interior", "Base"]);
    await expect(angles.getByRole("button", { name: "Base" })).toBeInViewport({ ratio: 1 });
    // Measure the printed surface, independently of focus and hover on the controls.
    async function printedHeight(){
      const png=(await canvas.screenshot({style:".cup-zoom,.cup-expand{visibility:hidden!important}"})).toString("base64");
      return page.evaluate(async data=>{
        const image=new Image();image.src="data:image/png;base64,"+data;await image.decode();
        const c=document.createElement("canvas");c.width=image.width;c.height=image.height;
        const ctx=c.getContext("2d")!;ctx.drawImage(image,0,0);
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        let first=c.height,last=-1;
        for(let y=0;y<c.height;y++)for(let x=4;x<c.width-4;x++){
          const i=(y*c.width+x)*4;
          if(Math.max(pixels[i],pixels[i+1],pixels[i+2])-Math.min(pixels[i],pixels[i+1],pixels[i+2])>50){
            first=Math.min(first,y);last=y;break;
          }
        }
        return last-first+1;
      },png);
    }
    await expect.poll(printedHeight).toBeGreaterThan(Math.min(size.width,size.height)*.50);
    const initial=await printedHeight();
    await full.getByRole("button",{name:"Acercar vaso"}).click();
    await expect.poll(printedHeight).toBeGreaterThan(initial*1.1);
    await full.getByRole("button",{name:"Alejar vaso"}).click();
    await expect.poll(async()=>Math.abs(await printedHeight()-initial)).toBeLessThan(4);
    if(size.width===320){
      const touch=await page.context().newCDPSession(page);
      const points=(d:number)=>[{x:160-d,y:240,id:1},{x:160+d,y:240,id:2}];
      await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(24)});
      await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(44)});
      await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await touch.detach();
      await expect.poll(printedHeight).toBeGreaterThan(initial*1.1);
      await fit.click();
      await expect.poll(async()=>Math.abs(await printedHeight()-initial)).toBeLessThan(4);
    }
    await page.mouse.move(box.width/2,box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.width*.7,box.height/2,{steps:6});
    await page.mouse.up();
    await expect.poll(async()=>!(await canvas.screenshot()).equals(before)).toBe(true);
    if (size.width === 1440) {
      const views = new Set<string>();
      for (const label of ["Manija", "Interior", "Base"]) {
        await angles.getByRole("button", { name: label, exact: true }).click();
        const image = await canvas.screenshot({ style: ".cup-zoom,.cup-expand{visibility:hidden!important}" });
        views.add(image.toString("base64"));
      }
      expect(views.size).toBe(3);
    }
    if(size.width===820)await page.keyboard.press("Escape");
    else await full.getByRole("button",{name:"Volver al editor"}).click();
    await expect(full).toHaveCount(0);
    await expect(expand).toBeFocused();
    expect(await canvas.evaluate((el,previous)=>el===previous,original)).toBe(true);
    await expect(page.locator(".konva-wrap canvas").first()).toBeInViewport();
  }
});

test("edita la paleta en un celular pequeño",async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto("/disenar");
  await page.getByRole("button",{name:"Colores",exact:true}).click();
  const add=await page.getByRole("button",{name:"Agregar color",exact:true}).boundingBox();
  const shuffle=await page.getByRole("button",{name:"Cambiar combinación"}).boundingBox();
  expect(shuffle!.y).toBeGreaterThanOrEqual(add!.y+add!.height);
  await page.getByLabel("Color de paleta · Fondo o Base").click();
  const picker=page.getByRole("dialog",{name:"Editar color · Fondo o Base"});
  await expect(picker).toBeInViewport({ratio:1});
  const tones=picker.getByRole("group",{name:"Variaciones del color"});
  await expect(tones.locator("small")).toHaveText(["Más claro","Claro","Actual","Oscuro","Más oscuro"]);
  const toneBox=(await tones.boundingBox())!;
  const padBox=(await picker.getByLabel("Saturación y brillo").boundingBox())!;
  expect(toneBox.y+toneBox.height).toBeLessThan(padBox.y);
  await expect(picker.getByText("Tonos sugeridos")).toHaveCount(0);
  await expect(picker.getByRole("button",{name:/^Elegir #/})).toHaveCount(0);
  await picker.getByLabel("Saturación y brillo").click({position:{x:70,y:32}});
  await picker.getByLabel("Tono",{exact:true}).press("ArrowRight");
  await expect(picker.getByLabel(/Opacidad/)).toHaveCount(0);
  await expect(picker.getByLabel("Hexadecimal")).toHaveCount(0);
  const apply=picker.getByRole("button",{name:"Aplicar color",exact:true});
  const applyBox=(await apply.boundingBox())!;
  const usedBox=(await picker.locator(".ink-used-section").boundingBox())!;
  expect(applyBox.width).toBeCloseTo(padBox.width,0);
  expect(applyBox.y-usedBox.y-usedBox.height).toBeGreaterThanOrEqual(16);
  const swatch=picker.getByRole("button",{name:/^Copiar #/}).first();
  const buttonBox=(await swatch.boundingBox())!;
  const iconBox=(await swatch.locator("svg").boundingBox())!;
  expect(iconBox.x+iconBox.width/2).toBeCloseTo(buttonBox.x+buttonBox.width/2,0);
  expect(iconBox.y+iconBox.height/2).toBeCloseTo(buttonBox.y+buttonBox.height/2,0);
  await apply.click();
  await expect(page.getByLabel("Cerrar colores")).toBeVisible();
});

test("agrega y edita texto desde un celular por HTTP en la red local",async({page,baseURL})=>{
  await page.setViewportSize({width:360,height:640});
  // Keep the browser origin non-loopback while serving the local build.
  await page.route("http://vasoguira.test/**",async route=>{
    const url=new URL(route.request().url());
    const response=await route.fetch({url:new URL(url.pathname+url.search,baseURL).href});
    await route.fulfill({response});
  });
  await page.goto("http://vasoguira.test/disenar");
  expect(await page.evaluate(()=>window.isSecureContext)).toBe(false);
  await page.locator("main[data-ready=true]").waitFor();
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  const input=page.getByLabel("Contenido de la pieza");
  for(const text of ["Promo Norte","Turno tarde"]){
    await addFreeText(page);
    expect(errors).toEqual([]);
    await expect(input).toHaveValue("Nuevo texto");
    await input.fill(text);
  }
  await page.reload();
  await page.locator("main[data-ready=true]").waitFor();
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY);
  expect(Object.values(saved.pieces)).toEqual(expect.arrayContaining(["Promo Norte","Turno tarde"].map(text=>expect.objectContaining({text}))));
});

test("al escribir en móvil el campo permanece dentro del panel y el área de diseño conserva su tamaño",async({page})=>{
  await page.setViewportSize({width:360,height:740});
  await page.goto("/disenar");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content",/interactive-widget=resizes-visual/);
  const stage=page.locator(".konva-wrap canvas").first();
  const cup=page.locator(".cup-viewport canvas");
  const tools=page.getByRole("group",{name:"Herramientas del diseño"});
  await expect(cup).toBeVisible();
  const geometry=()=>Promise.all([stage,cup,tools].map(el=>el.boundingBox()));
  const initial=await geometry();
  await addFreeText(page);
  const field=page.getByLabel("Contenido de la pieza");
  await expect(field).not.toBeFocused();
  const fieldBefore=await field.boundingBox();
  await field.click();
  await expect(field).toBeFocused();
  expect(await field.boundingBox()).toEqual(fieldBefore);
  await expect(page.locator(".piece-inspector textarea")).toBeFocused();
  await field.fill("Egresados");
  expect(await geometry()).toEqual(initial);
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Egresados\n");
  expect(await geometry()).toEqual(initial);
});

test("el catálogo mantiene su tamaño al pasar de franjas a banderas en celular y tablet", async ({page}) => {
  for (const width of [320, 820]) {
    await page.setViewportSize({width, height:700});
    await page.goto("/disenar");
    await page.getByRole("button",{name:"Agregar detalles"}).click();
    const dialog=page.getByRole("dialog",{name:"Catálogo de detalles"});
    const bounds=await dialog.boundingBox();
    expect(bounds!.height).toBeGreaterThan(500);
    await dialog.getByRole("tab",{name:"Banderas"}).click();
    expect(await dialog.boundingBox()).toEqual(bounds);
    const flag=dialog.locator(".detail-grid button").first();
    expect((await flag.boundingBox())!.height).toBeGreaterThanOrEqual(90);
    await flag.click();
    const panel=page.getByRole("complementary",{name:"Editar pieza"});
    await panel.getByRole("button",{name:"Editar",exact:true}).click();
    expect((await panel.boundingBox())!.width).toBeGreaterThanOrEqual(300);
    await expect(panel.getByRole("button",{name:"Giro"})).toBeInViewport({ratio:1});
  }
});

for (const width of [390, 1440]) {
  test(`historial de edición sin restablecimiento general en ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/disenar");
    const button = (name:string) => page.getByRole("button",{name,exact:true});
    const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
    const choose = async (model:string) => {
      if (width < 1100) await button("Diseños prearmados").click();
      await button(model).click();
    };
    await expect(button("Deshacer")).toBeDisabled();
    await choose("Elegir modelo 2: Franjas en V");
    await choose("Elegir modelo 3: PROMO repetida");
    await addFreeText(page);
    await button("Cerrar menú").click();
    await button("Deshacer").click();
    await expect.poll(async () => Object.values((await stored()).pieces).some(p => (p as {text?:string}).text === "Nuevo texto")).toBe(false);
    await button("Rehacer").click();
    await expect.poll(async () => Object.values((await stored()).pieces).some(p => (p as {text?:string}).text === "Nuevo texto")).toBe(true);
    const current = await stored();
    await page.reload();
    const history = page.getByRole("group", { name: "Historial del diseño" });
    await expect(history.getByRole("button")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Restablecer diseño inicial", includeHidden: true })).toHaveCount(0);
    await expect.poll(stored).toEqual(current);
  });
}

test("cuentagotas de la plantilla, RGB de imprenta y tonos", async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/disenar");
  await page.locator(".konva-wrap canvas").first().waitFor();
  await page.locator('input[type=file]').setInputFiles({name:"verde.svg",mimeType:"image/svg+xml",buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#16a761"/></svg>')});
  const canvas=page.locator(".konva-wrap canvas").first();
  const locate=()=>canvas.evaluate((el:HTMLCanvasElement)=>{
    const rect=el.getBoundingClientRect();
    const pixels=el.getContext("2d")!.getImageData(0,0,el.width,el.height).data;
    for(let y=3;y<el.height;y+=5)for(let x=3;x<el.width;x+=5){
      const i=4*(y*el.width+x);
      if(pixels[i]===22&&pixels[i+1]===167&&pixels[i+2]===97)
        return {x:rect.x+(x+1)*rect.width/el.width,y:rect.y+(y+1)*rect.height/el.height};
    }
    return null;
  });
  await expect.poll(locate).not.toBeNull();
  const point=(await locate())!;
  await page.getByRole("button",{name:"Colores",exact:true}).click();
  await page.getByLabel("Color de paleta · Fondo o Base").click();
  const pad=page.getByLabel("Saturación y brillo");
  const apply=page.getByRole("button",{name:"Aplicar color",exact:true});
  await expect(apply).toHaveCSS("cursor","pointer");
  const restingColor=await apply.evaluate(button=>getComputedStyle(button).backgroundColor);
  await apply.hover();
  await expect(apply).not.toHaveCSS("background-color",restingColor);
  const box=(await pad.boundingBox())!;
  await pad.click({position:{x:box.width-5,y:box.height-20}});
  const warning=page.getByText("Colores muy oscuros suelen imprimirse en negro, te recomendamos aclararlo, para que no se pierda");
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCSS("color","rgb(180, 35, 24)");
  expect(await pad.boundingBox()).toEqual(box);
  await expect(apply).toBeEnabled();
  await page.getByRole("button",{name:"Más oscuro",exact:true}).click();
  const dark=await readInk(page);
  await apply.click();
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).cupColor,DRAFT_STORAGE_KEY)).toBe(dark.hex);
  await page.getByLabel("Color de paleta · Fondo o Base").click();
  await page.getByLabel("Cuentagotas de la plantilla").click();
  await page.mouse.move(point.x,point.y);
  const lens=page.locator(".ink-sampling-lens");
  await expect(lens).toBeVisible();
  const lensBox=(await lens.boundingBox())!;
  expect(lensBox.x+lensBox.width/2).toBeCloseTo(point.x,0);
  expect(lensBox.y+lensBox.height/2).toBeCloseTo(point.y,0);
  expect(await lens.locator("canvas").evaluate((canvas:HTMLCanvasElement)=>{
    const center=Math.floor(canvas.width/2);
    return Array.from(canvas.getContext("2d")!.getImageData(center,center,1,1).data);
  })).toEqual([22,167,97,255]);
  await page.mouse.click(point.x,point.y);
  await expect(lens).toHaveCount(0);
  await expect(selectedInk(page)).toHaveCSS("background-color","rgb(22, 167, 97)");
  await expect(page.getByLabel("Saturación y brillo")).toBeVisible();
  await expect(page.getByText("Colores que se están usando")).toBeVisible();
  await expect(page.locator(".ink-tones button")).toHaveCount(4);
  await apply.click();
});

test("amplía franjas y laureles y busca banderas y emojis",async({page})=>{
  await page.goto("/disenar");
  await page.getByRole("button",{name:"Agregar detalles"}).click();
  const dialog=page.getByRole("dialog",{name:"Catálogo de detalles"});
  for(const name of ["Franjas y trazos","Laureles"]){
    await dialog.getByRole("tab",{name}).click();
    await expect(dialog.locator(".detail-grid button:not(.detail-more)")).toHaveCount(8);
    await expect(dialog.locator(".detail-card > span")).toHaveCount(0);
    const more=dialog.getByRole("button",{name:"Cargar más"});
    await more.click();
    if(name==="Franjas y trazos")await more.click();
    await expect(dialog.locator(".detail-card svg path")).toHaveCount(name==="Laureles"?12:20);
    expect(await dialog.locator(".detail-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBeLessThanOrEqual(4);
    await expect(more).toHaveCount(0);
  }
  await dialog.getByRole("tab",{name:"Emoticones"}).click();
  await dialog.getByRole("searchbox").fill("astronauta");
  const astronaut=dialog.getByRole("button",{name:/astronauta/i}).first();
  await expect(astronaut).toBeVisible();
  await expect(astronaut).not.toContainText(/astronauta/i);
  const flatEmoji=astronaut.locator("img");
  await expect(flatEmoji).toHaveAttribute("src",/\/emojis\/[a-f0-9-]+$/);
  await expect.poll(()=>flatEmoji.evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBeGreaterThan(0);
  const canvas=page.locator(".konva-wrap canvas").first();
  const before=await canvas.evaluate((image:HTMLCanvasElement)=>image.toDataURL());
  await astronaut.click();
  await expect.poll(()=>canvas.evaluate((image:HTMLCanvasElement)=>image.toDataURL())).not.toBe(before);
  await page.getByRole("button",{name:"Agregar detalles"}).click();
  await dialog.getByRole("tab",{name:"Banderas"}).click();
  await dialog.getByRole("searchbox").fill("argentina");
  const argentina=dialog.getByRole("button",{name:"Argentina",exact:true});
  const card=(await argentina.boundingBox())!;
  for(const part of [argentina.locator(".flag-sample"),argentina.getByText("Argentina",{exact:true})]){
    const box=(await part.boundingBox())!;
    expect(box.x+box.width/2).toBeCloseTo(card.x+card.width/2,0);
  }
  await dialog.getByRole("searchbox").fill("japon");
  expect((await page.request.get("/flags/jp")).headers()["content-type"]).toContain("image/svg+xml");
  await dialog.getByRole("button",{name:"Japón"}).click();
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).details.at(-1).symbol,DRAFT_STORAGE_KEY)).toBe("flag:jp");
});

test("busca escudos de equipos e inserta una capa que se conserva al recargar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.url().includes("/escudos/") && response.status() >= 400) errors.push(response.url());
  });
  await page.goto("/disenar");
  await expect(page.getByRole("button", { name: "Cargar plantilla", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Agregar detalles" }).click();
  const catalog = page.getByRole("dialog", { name: "Catálogo de detalles" });
  await catalog.getByRole("tab", { name: "Equipos" }).click();
  const search = catalog.getByRole("searchbox", { name: "Buscar equipo" });
  await search.fill("velez");
  await expect(catalog.getByRole("button", { name: "Vélez Sarsfield" })).toBeEnabled();
  await search.fill("equipo inexistente");
  await expect(catalog.getByRole("status")).toHaveText("No encontramos equipos con esa búsqueda.");
  await search.fill("xeneize");
  const club = catalog.getByRole("button", { name: "Boca Juniors" });
  await expect(club).toBeEnabled();
  const response = await page.request.get("/escudos/5.png");
  expect(response.headers()["content-type"]).toContain("image/png");
  const countGoldPixels = () => page.locator(".konva-wrap canvas").first().evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > 215 && pixels[index + 1] > 150 && pixels[index + 2] < 65) count++;
    }
    return count;
  });
  const initialGoldPixels = await countGoldPixels();
  await club.click();
  await expect(catalog).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Editar pieza" })).toHaveAttribute("title", "Boca Juniors");
  const savedTeam = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).details.find(
    (detail: { symbol: string }) => detail.symbol === "team:5"
  ), DRAFT_STORAGE_KEY);
  await expect.poll(savedTeam).toMatchObject({ kind: "team", label: "Boca Juniors" });
  await expect.poll(countGoldPixels).toBeGreaterThan(initialGoldPixels);

  const crestReload = page.waitForResponse(response => response.url().endsWith("/escudos/5.png"));
  await page.reload();
  expect([200, 304]).toContain((await crestReload).status());
  await expect.poll(savedTeam).toMatchObject({ kind: "team", label: "Boca Juniors" });
  await expect.poll(countGoldPixels).toBeGreaterThan(initialGoldPixels);
  expect(errors).toEqual([]);
});

test("carga banderas en celular y dibuja la bandera elegida en el lienzo",async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:784},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await skipEditorTour(page);
    await page.route("**/flags/af",route=>route.fulfill({status:503,body:""}));
    await page.goto("/disenar");
    await page.getByRole("button",{name:"Agregar detalles"}).tap();
    const catalog=page.getByRole("dialog",{name:"Catálogo de detalles"});
    await catalog.getByRole("tab",{name:"Banderas"}).tap();
    const unavailable=catalog.getByRole("button",{name:"Afganistán",exact:true});
    await expect(unavailable).toContainText("No disponible");
    await expect(unavailable).toBeDisabled();

    await catalog.getByRole("searchbox").fill("japon");
    const flag=catalog.getByRole("button",{name:"Japón",exact:true});
    await expect(flag).toBeEnabled();
    expect(await flag.locator("img").evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    const canvas=page.locator(".konva-wrap canvas").first();
    const hasRedDisc=()=>canvas.evaluate(element=>{
      const canvas=element as HTMLCanvasElement;
      const pixels=canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
      for(let index=0;index<pixels.length;index+=4) {
        if(pixels[index]===188&&pixels[index+1]===0&&pixels[index+2]===45&&pixels[index+3]===255)return true;
      }
      return false;
    });
    expect(await hasRedDisc()).toBe(false);
    await flag.tap();
    await expect.poll(hasRedDisc).toBe(true);
    await page.reload();
    await expect.poll(hasRedDisc).toBe(true);
  } finally {
    await context.close();
  }
});

test("procesa una imagen transparente con IA y restaura el original",async({page})=>{
  await page.setViewportSize({width:390,height:784});
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  const source=await page.evaluate(()=>{
    const canvas=document.createElement("canvas");
    canvas.width=48;canvas.height=32;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#14315c";ctx.fillRect(6,4,36,24);
    ctx.fillStyle="#edf6ff";ctx.font="bold 10px sans-serif";ctx.fillText("VG",15,19);
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({name:"logo.png",mimeType:"image/png",buffer:Buffer.from(source,"base64")});
  const inspector=page.getByRole("complementary",{name:"Editar pieza"});
  await inspector.getByRole("button",{name:"Editar",exact:true}).click();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  const dialog=page.getByRole("dialog",{name:"Mejorar imagen"});
  await expect(dialog.getByText("48 × 32 px",{exact:true})).toBeVisible();
  await expect(dialog.getByText("Con transparencia",{exact:false})).toBeVisible();
  await dialog.getByRole("button",{name:"Aumentar resolución 2×"}).click();
  await expect(dialog.getByText("96 × 64 px",{exact:true})).toBeVisible({timeout:40_000});
  await dialog.getByRole("button",{name:"Antes",exact:true}).click();
  await expect(dialog.getByAltText("Imagen original")).toBeVisible();
  await dialog.getByRole("button",{name:"Después",exact:true}).click();
  await expect(dialog.getByRole("button",{name:/descargar/i})).toHaveCount(0);
  const alpha=await dialog.getByAltText("Vista previa de la imagen").evaluate(async(img:HTMLImageElement)=>{
    await img.decode();
    const c=document.createElement("canvas");
    c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext("2d")!;
    ctx.drawImage(img,0,0);
    return [ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(25,20,1,1).data[3]];
  });
  expect(alpha).toEqual([0,255]);
  await dialog.getByRole("button",{name:"Aplicar al diseño"}).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  const stage=page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds=(await stage.boundingBox())!;
  await expect(async()=>{
    await stage.click({position:{x:bounds.width*550/720,y:bounds.height*100/560}});
    await expect(inspector).toHaveAttribute("title","Imagen o logo",{timeout:400});
  }).toPass({timeout:8_000});
  await inspector.getByRole("button",{name:"Editar",exact:true}).click();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  await expect(dialog.getByText("96 × 64 px",{exact:true})).toBeVisible();
  await dialog.getByRole("button",{name:"Restaurar imagen original"}).click();
  await expect(dialog.getByText("48 × 32 px",{exact:true})).toBeVisible();
  await dialog.getByRole("button",{name:"Aplicar al diseño"}).click();
  await expect(dialog).toBeHidden();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  await expect(dialog.getByText("48 × 32 px",{exact:true})).toBeVisible();
});

test("confirma el recorte antes de modificar los píxeles de una imagen opaca",async({page})=>{
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  const source=await page.evaluate(()=>{
    const canvas=document.createElement("canvas");
    canvas.width=160;canvas.height=120;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#fafafa";ctx.fillRect(0,0,160,120);
    ctx.fillStyle="#971816";ctx.beginPath();ctx.ellipse(80,59,35,42,0,0,2*Math.PI);ctx.fill();
    ctx.fillStyle="white";ctx.font="bold 22px sans-serif";ctx.fillText("VG",63,65);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({name:"escudo.jpg",mimeType:"image/jpeg",buffer:Buffer.from(source,"base64")});
  const inspector=page.getByRole("complementary",{name:"Editar pieza"});
  await inspector.getByRole("button",{name:"Editar",exact:true}).click();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  const dialog=page.getByRole("dialog",{name:"Mejorar imagen"});
  await expect(dialog.getByText("Sin transparencia",{exact:false})).toBeVisible();
  await dialog.getByRole("button",{name:"Eliminar fondo"}).click();
  await dialog.getByRole("button",{name:"Conservar fondo"}).click();
  await expect(dialog.getByRole("button",{name:"Aplicar al diseño"})).toBeDisabled();
  await dialog.getByRole("button",{name:"Eliminar fondo"}).click();
  await dialog.getByRole("button",{name:"Confirmar eliminación"}).click();
  await expect(dialog.getByText("Con transparencia",{exact:false})).toBeVisible({timeout:40_000});
  const alpha=await dialog.getByAltText("Vista previa de la imagen").evaluate(async(img:HTMLImageElement)=>{
    await img.decode();
    const c=document.createElement("canvas");c.width=160;c.height=120;
    const ctx=c.getContext("2d")!;
    ctx.drawImage(img,0,0);
    return [ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(80,60,1,1).data[3]];
  });
  expect(alpha[0]).toBeLessThan(10);
  expect(alpha[1]).toBeGreaterThan(230);
});
