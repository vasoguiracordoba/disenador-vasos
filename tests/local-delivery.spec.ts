import {expect,test} from "@playwright/test";
import {readFileSync} from "node:fs";
import {parseEnv} from "node:util";
import {DRAFT_STORAGE_KEY} from "../src/lib/design";

test.use({trace:"off"});

test("extrae dos tintas y recupera sus capas tras recargar",async({page})=>{
  await page.goto("/disenar");
  const png=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=64;c.height=32;
    const ctx=c.getContext("2d")!;
    ctx.fillStyle="red";ctx.fillRect(0,0,32,32);
    ctx.fillStyle="blue";ctx.fillRect(32,0,32,32);
    return c.toDataURL().split(",")[1];
  });
  await page.getByRole("button",{name:/Extraer diseño/}).click();
  await page.getByLabel("Imagen de referencia").setInputFiles({name:"estampa.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.getByLabel("Colores a extraer").fill("2");
  await page.getByRole("button",{name:"Agregar al lienzo"}).click();
  async function colors(){
    return page.evaluate(key=>{
      const raw=localStorage.getItem(key) ?? "{}";
      const pieces=Object.values(JSON.parse(raw).pieces ?? {}) as {color?:string;vectorPath?:string}[];
      return pieces.filter(p=>p.vectorPath).map(p=>p.color).sort();
    },DRAFT_STORAGE_KEY);
  }
  await expect.poll(colors).toEqual(["#0000ff","#ff0000"]);
  await page.reload();
  await expect(page.locator("main[data-ready='true']")).toBeVisible();
  expect(await colors()).toEqual(["#0000ff","#ff0000"]);
});

test("entrega el pedido, abre la muestra y guarda una revisión del equipo",async({page,request})=>{
  test.setTimeout(120000);
  await page.goto("/disenar");
  await page.locator("summary").filter({hasText:"Datos para enviar"}).click();
  await page.getByLabel("Tu nombre").fill("Pedido de prueba local");
  await page.getByLabel("WhatsApp").fill("3515551234");
  await page.getByRole("button",{name:/Preparar diseño/i}).click();
  await page.getByLabel("Lista de nombres").fill("Ana\nLuca");
  const result=page.waitForResponse(r=>r.url().endsWith("/api/designs")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Confirmar lista"}).click();
  const receipt=await result;
  expect(receipt.status()).toBe(200);
  const {code,id}=await receipt.json();
  const retry=await request.post("/api/designs",{data:receipt.request().postDataJSON()});
  expect(await retry.json()).toEqual({code,id});
  const messages=await request.get("http://127.0.0.1:54324/api/v1/search",{params:{query:"subject:"+code}});
  const mailbox=await messages.json();
  expect(mailbox.messages).toHaveLength(1);
  const mail=await (await request.get("http://127.0.0.1:54324/api/v1/message/"+mailbox.messages[0].ID)).json();
  expect(mail.Text).toContain("/admin?id="+id);
  await page.goto("/admin?id="+id);
  const credentials=parseEnv(readFileSync(".env.equipo.local","utf8"));
  await page.getByLabel("Correo del equipo").fill(credentials.EQUIPO_EMAIL!);
  await page.getByLabel("Contraseña").fill(credentials.EQUIPO_PASSWORD!);
  await page.getByRole("button",{name:"Ingresar"}).click();
  await expect(page.getByRole("heading",{name:code})).toBeVisible();
  const image=await page.getByRole("link",{name:"Abrir muestra del vaso"}).getAttribute("href");
  const png=await request.get(image!);
  expect((await png.body()).subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
  await page.getByLabel("Estado").selectOption("incompleto");
  await page.getByRole("button",{name:"Guardar cambios"}).click();
  await expect(page.getByRole("status")).toHaveText("Cambios guardados.");
  await page.getByRole("button",{name:"Editar en el diseñador"}).click();
  await page.getByLabel("Elegir un texto del lienzo").selectOption("headline");
  await page.getByLabel("Contenido de la pieza").fill("PROMO REVISADA");
  await page.getByRole("button",{name:"Guardar diseño del equipo"}).click();
  await expect(page.getByText(/PROMO REVISADA · Modelo/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/PROMO REVISADA · Modelo/)).toBeVisible();
  await expect(page.getByLabel("Estado")).toHaveValue("incompleto");
});
