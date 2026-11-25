import { expect, test } from "@playwright/test";
import { DRAFT_STORAGE_KEY } from "../src/lib/design";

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
  await expect(page.locator('option[value="headline"]')).toHaveText("PROMO SUR");
  await page.getByRole("button", {name: "Duplicar"}).click();
  await open();
  await content.fill("MI COPIA");
  await expect(page.locator('option[value="headline"]')).toHaveText("PROMO SUR");
  await inspector.getByLabel("Cerrar menú").click();
  await inspector.getByLabel("Eliminar pieza").click();
  await expect(content).toBeHidden();
  await page.getByRole("button", {name: "Deshacer"}).click();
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
    await page.getByRole("button",{name:"Deshacer"}).click();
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
    for(const selector of [".zoom-controls",".history-controls",".viewer-caption",".canvas-label > span"]){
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
  await page.getByRole("link", { name: /diseñar mi vaso/i }).click();
  await expect(page.locator("main[data-ready='true']")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Elegir un texto del lienzo").selectOption("headline");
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
  await expect(page.locator('option[value="headline"]')).toHaveText("PROMO 2027");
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
  await page.getByLabel("Deshacer").click();
  await expect.poll(scale).toBe(1);
  await stage.click({position:{x:180*unit,y:195*unit}});
  const cx=box.x+180*unit, cy=box.y+237*unit;
  const radius=(72+50)*unit;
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
  await submenu("Curva");
  await button("Aumentar Curva").click();
  await expect(panel.getByRole("spinbutton")).toHaveValue("1");
  await back();
  await submenu("Fuente");
  await button("Playfair Display").click();
  await expect(button("Playfair Display")).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>document.fonts.check('700 16px "Playfair Display"'))).toBe(true);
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
  await page.getByLabel("Elegir un texto del lienzo").selectOption("headline");
  await page.getByLabel("Contenido de la pieza").fill("PROMO SUR");
  await page.reload();
  await expect(page.locator('option[value="headline"]')).toHaveText("PROMO SUR");
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),DRAFT_STORAGE_KEY);
  expect(saved).toMatchObject({modelId:23,templateApplied:true,pieces:{headline:{font:"Playfair Display"}}});
});

test("aplica un nuevo color al lienzo y a los 23 diseños prearmados", async ({page})=>{
  await page.setViewportSize({width:1680,height:900});
  await page.goto("/disenar");
  const colors=page.getByRole("button",{name:"Colores",exact:true});
  await colors.click();
  const add=page.getByRole("button",{name:/Agregar color/});
  await add.click();
  const swatch=page.getByLabel("Color de paleta · Color 5");
  await swatch.click();
  await page.getByLabel("Hexadecimal").fill("#13ed71");
  await page.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await expect(swatch).toHaveCSS("border-top-width","0px");
  await expect(swatch).toHaveCSS("border-radius","8px");
  await page.getByLabel("Cerrar colores").click();
  const more=page.getByRole("button",{name:"Cargar más"});
  while(await more.count()) await more.click();
  const artwork=page.locator(".konva-wrap canvas").first();
  const thumbnails=page.locator(".template-gallery canvas");
  async function paintsGreen(canvas:HTMLCanvasElement) {
    const pixels=canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i]===19 && pixels[i+1]===237 && pixels[i+2]===113 && pixels[i+3]===255) return true;
    }
    return false;
  }
  await expect.poll(()=>artwork.evaluate(paintsGreen)).toBe(true);
  await expect(thumbnails).toHaveCount(23);
  for(const canvas of await thumbnails.all()) await expect.poll(()=>canvas.evaluate(paintsGreen)).toBe(true);
  await colors.click();
  await add.click();
  await page.reload();
  await colors.click();
  await expect(page.getByLabel("Color de paleta · Color 6")).toBeVisible();
  await swatch.click();
  await expect(page.getByLabel("Hexadecimal")).toHaveValue("#13ed71");
  await page.getByLabel(/Opacidad ·/).press("Home");
  await page.getByLabel(/Opacidad ·/).press("ArrowRight");
  await expect(page.getByLabel("Hexadecimal")).toHaveValue("#13ed7103");
  await page.getByRole("button",{name:"Aplicar color",exact:true}).click();
  await page.reload();
  await colors.click();
  await swatch.click();
  await expect(page.getByLabel("Hexadecimal")).toHaveValue("#13ed7103");
  await page.getByRole("button",{name:"Cancelar edición de color"}).click();
  await page.getByLabel("Quitar Color 5").click();
  await expect(page.getByLabel("Color de paleta · Color 6")).toHaveCount(0);
  await page.getByLabel("Quitar Principal").click();
  await expect(page.getByLabel("Color de paleta · Principal")).toHaveCount(0);
});

test("agrega textos independientes sin ampliar el panel de configuración", async ({page})=>{
  await page.goto("/disenar");
  const picker=page.getByLabel("Elegir un texto del lienzo");
  await expect(picker.locator("option")).toHaveCount(5);
  for(let i=1;i<=6;i++){
    await page.getByRole("button",{name:/Agregar texto/}).click();
    await page.getByLabel("Contenido de la pieza").fill("Inscripción "+i);
  }
  await expect(page.locator(".control-panel .piece-content")).toHaveCount(0);
  await page.reload();
  await expect(picker.locator("option")).toHaveCount(11);
  await picker.selectOption({label:"Inscripción 2"});
  await expect(page.getByLabel("Contenido de la pieza")).toHaveValue("Inscripción 2");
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
  await page.getByLabel("Hexadecimal").fill("#ab258c");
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
  expect(draft.pieces["base-1-0"].color).toBe("#ab258c");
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
  await page.getByLabel("Color de paleta · Principal").click();
  const picker=page.getByRole("dialog",{name:"Editar color · Principal"});
  await expect(picker).toBeInViewport({ratio:1});
  await picker.getByRole("button",{name:"Elegir #2563eb"}).click();
  await picker.locator(".ink-pad").click({position:{x:50,y:30}});
  await picker.getByLabel(/Opacidad ·/).press("Home");
  await expect(picker.getByLabel("Hexadecimal")).toHaveValue(/^#[a-f0-9]{6}00$/);
  await picker.getByRole("button",{name:"Aplicar color",exact:true}).click();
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
