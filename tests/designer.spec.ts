import { editHeadline } from "./canvas-actions";
import { expect, test, type Page } from "@playwright/test";
import { DRAFT_STORAGE_KEY } from "../src/lib/design";

const selectedInk = (page:Page) => page.locator(".ink-current-tone > i");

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
    // Default headline wraps into two lines of 72 units.
    expect(geometry.x + geometry.scale*(140*Math.cos(angle)-72*Math.sin(angle))).toBeCloseTo(180,0);
    expect(geometry.y + geometry.scale*(140*Math.sin(angle)+72*Math.cos(angle))).toBeCloseTo(237,0);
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
    const headlineY=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).headlineY,DRAFT_STORAGE_KEY);
    await page.mouse.click(canvasBox.x+canvasBox.width/4,canvasBox.y+canvasBox.height*(headlineY+24)/560);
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
    await form.getByLabel("WhatsApp").fill("3515551212");
    await form.getByLabel("Lista de nombres").fill("Ana");
    await expect(form.getByRole("button",{name:"Confirmar lista"})).toBeEnabled();
    await form.getByRole("button",{name:"Volver al diseño"}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(size.height);
  }
});

test("creates and preserves a local design draft", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /tu curso/i })).toBeVisible();
  const start = page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" });
  await start.click();
  const choices = page.getByRole("dialog", { name: "¿Cómo querés diseñar tu vaso?" });
  await expect(choices.getByText("Próximamente")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link")).toHaveCount(0);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await page.locator(".site-header").boundingBox())?.y).toBe(0);
  await nav.getByRole("button", { name: "Diseñar mi vaso" }).click();
  await choices.getByRole("link", { name: "Diseñar a mano" }).click();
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
  await page.locator("summary").filter({ hasText: "Datos para enviar" }).click();
  await page.getByLabel("Tu nombre").fill("Ana Pérez");
  await page.getByLabel("WhatsApp").fill("351 555 1212");
  await expect(page.getByLabel("Lista de nombres")).toBeHidden();
  await page.getByRole("button", { name: /preparar diseño/i }).click();
  await expect(page.getByRole("button",{name:"Confirmar lista"})).toBeDisabled();
  await page.getByLabel("Lista de nombres").fill("Ana\nLuca");
  await page.getByRole("button",{name:"Confirmar lista"}).click();
  await expect(page.getByRole("status")).toContainText("listo");

  await page.reload();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).headline, DRAFT_STORAGE_KEY)).toBe("PROMO 2027");
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
  expect(saved.details).toMatchObject([{label:"Franja en V"}]);
});

test("redimensiona desde la esquina y deshace el gesto completo", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await page.goto("/disenar");
  const stage=page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const box=(await stage.boundingBox())!;
  const unit=box.width/720;
  await stage.click({position:{x:180*unit,y:195*unit}});
  await page.mouse.move(box.x+320*unit,box.y+309*unit);
  await page.mouse.down();
  await page.mouse.move(box.x+376*unit,box.y+338*unit,{steps:8});
  await page.mouse.up();
  const scale = ()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).pieces.headline?.scale ?? 1,DRAFT_STORAGE_KEY);
  await expect.poll(scale).toBeGreaterThan(1.15);
  await page.getByRole("region", {name: "Editor del diseño"}).press("Control+z");
  await expect.poll(scale).toBe(1);
  await stage.click({position:{x:180*unit,y:195*unit}});
  const resetBox=(await stage.boundingBox())!;
  const cx=resetBox.x+180*unit, cy=resetBox.y+237*unit;
  const radius=72*unit+50;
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
  await page.getByRole("button",{name:/Agregar texto/}).click();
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
  await expect(panel.getByRole("group",{name:"Familia tipográfica"}).getByRole("button")).toHaveCount(20);
  await button("Playfair Display").click();
  await expect(button("Playfair Display")).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>document.fonts.check('700 16px "Playfair Display"'))).toBe(true);
  await button("Ojuju").click();
  await expect(button("Ojuju")).toHaveAttribute("aria-pressed","true");
  await expect.poll(()=>page.evaluate(()=>[...document.fonts].some(font=>font.family==="Ojuju"&&font.status==="loaded"))).toBe(true);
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
  await editHeadline(page, 166);
  await page.getByLabel("Contenido de la pieza").fill("PROMO SUR");
  await page.reload();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).headline, DRAFT_STORAGE_KEY)).toBe("PROMO SUR");
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY);
  expect(saved).toMatchObject({modelId:23,edition:4,templateApplied:true,pieces:{
    headline:{font:"Playfair Display"}, "slogan:template-caption":{text:"NOCHE DE EGRESADOS"},
  }});
});

test("la pista del prearmado conserva el color a los dos lados de la guía central", async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto("/disenar");
  const more = page.getByRole("button", {name: "Cargar más"});
  await more.click();
  await more.click();
  await page.getByRole("button", {name: "Elegir modelo 7: Pista"}).click();
  const artwork = page.locator(".konva-wrap canvas").first();
  await expect.poll(() => artwork.evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext("2d")!;
    return [350, 360, 370].map(x => Array.from(context.getImageData(
      Math.round(x * canvas.width / 720), Math.round(275 * canvas.height / 560), 1, 1,
    ).data));
  })).toEqual(Array.from({length: 3}, () => [165, 27, 61, 255]));
});

test("aplica un nuevo color al lienzo y a los 23 diseños prearmados", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await page.goto("/disenar");
  const colors=page.getByRole("button",{name:"Colores",exact:true});
  await colors.click();
  const add=page.getByRole("button",{name:/Agregar color/});
  await add.click();
  const swatch=page.getByLabel("Color de paleta · Color 4");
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
  for(const thumbnail of await thumbnails.all()) {
    const faces = thumbnail.locator(".template-cup canvas");
    await expect(faces).toHaveCount(2);
    await expect.poll(async () => (await Promise.all((await faces.all()).map(face => face.evaluate(paintsGreen,green.channels)))).some(Boolean)).toBe(true);
  }
  await colors.click();
  await add.click();
  await page.reload();
  await colors.click();
  await expect(page.getByLabel("Color de paleta · Color 5")).toBeVisible();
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
  await page.getByLabel("Quitar Color 4").click();
  await expect(page.getByLabel("Color de paleta · Color 5")).toHaveCount(0);
  await page.getByLabel("Quitar Fondo o Base").click();
  await expect(page.getByLabel("Color de paleta · Fondo o Base")).toBeVisible();
  await expect(page.getByLabel("Color de paleta · Color 4")).toHaveCount(0);
});

test("agrega textos independientes sin ampliar el panel de configuración", async ({page})=>{
  await page.goto("/disenar");
  await expect(page.getByLabel("Elegir un texto del lienzo")).toHaveCount(0);
  for(let i=1;i<=6;i++){
    await page.getByRole("button",{name:/Agregar texto/}).click();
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
  const add=page.getByRole("button",{name:"Agregar texto",exact:true});
  const input=page.getByLabel("Contenido de la pieza");
  for(const text of ["Promo Norte","Turno tarde"]){
    await add.click();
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
  await tools.getByRole("button",{name:"Agregar texto"}).click();
  const field=page.getByLabel("Contenido de la pieza");
  await expect(field).not.toBeFocused();
  const fieldBefore=await field.boundingBox();
  await field.click();
  await expect(field).toBeFocused();
  expect(await field.boundingBox()).toEqual(fieldBefore);
  await expect(page.locator(".piece-inspector input").first()).toBeFocused();
  await field.fill("Egresados");
  expect(await geometry()).toEqual(initial);
  await field.press("Enter");
  await expect(field).not.toBeFocused();
  await expect(field).toHaveValue("Egresados");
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
  test(`historial y restablecimiento del primer modelo en ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/disenar");
    const button = (name:string) => page.getByRole("button",{name,exact:true});
    const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_STORAGE_KEY);
    const choose = async (model:string) => {
      if (width < 1100) await button("Diseños prearmados").click();
      await button(model).click();
    };
    await expect(button("Deshacer")).toBeDisabled();
    await choose("Elegir modelo 2: Tribuna");
    const original = await stored();
    await choose("Elegir modelo 3: Órbita");
    await button("Agregar texto").click();
    await button("Cerrar menú").click();
    await button("Deshacer").click();
    await expect.poll(async () => Object.values((await stored()).pieces).some(p => (p as {text?:string}).text === "Nuevo texto")).toBe(false);
    await button("Rehacer").click();
    await expect.poll(async () => Object.values((await stored()).pieces).some(p => (p as {text?:string}).text === "Nuevo texto")).toBe(true);
    await page.reload();
    await button("Restablecer diseño inicial").click();
    await expect.poll(stored).toEqual(original);
    await button("Deshacer").click();
    await expect.poll(async () => (await stored()).modelId).toBe(3);
    await button("Rehacer").click();
    await expect.poll(stored).toEqual(original);
    await expect(button("Restablecer diseño inicial")).toBeInViewport();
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

test("procesa una imagen transparente con IA y restaura el original",async({page})=>{
  await page.setViewportSize({width:390,height:784});
  await page.goto("/disenar");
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
  await page.reload();
  const stage=page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds=(await stage.boundingBox())!;
  await expect(async()=>{
    await stage.click({position:{x:bounds.width*550/720,y:bounds.height*100/560}});
    await expect(inspector.getByRole("button",{name:"Editar",exact:true})).toBeVisible({timeout:400});
  }).toPass({timeout:8_000});
  await inspector.getByRole("button",{name:"Editar",exact:true}).click();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  await expect(dialog.getByText("96 × 64 px",{exact:true})).toBeVisible();
  await dialog.getByRole("button",{name:"Restaurar imagen original"}).click();
  await expect(dialog.getByText("48 × 32 px",{exact:true})).toBeVisible();
  await dialog.getByRole("button",{name:"Aplicar al diseño"}).click();
  await inspector.getByRole("button",{name:"Mejorar imagen"}).click();
  await expect(dialog.getByText("48 × 32 px",{exact:true})).toBeVisible();
});

test("confirma el recorte antes de modificar los píxeles de una imagen opaca",async({page})=>{
  await page.goto("/disenar");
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
