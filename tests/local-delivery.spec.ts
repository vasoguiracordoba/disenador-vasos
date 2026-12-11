import { editHeadline } from "./canvas-actions";
import {expect,test,type APIRequestContext,type Page} from "@playwright/test";
import {skipEditorTour} from "./canvas-actions";

test.beforeEach(async ({page}, info) => { await skipEditorTour(page, { keepNamePrompt: info.tags.includes("@student-name") }); });
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {parseEnv} from "node:util";
import {createClient} from "@supabase/supabase-js";
import {createDefaultDraft,DRAFT_STORAGE_KEY} from "../src/lib/design";
import {adminEmail} from "../src/lib/admin-access";
import {privacyPolicyVersion} from "../src/lib/privacy-policy";
import {orderEditKey} from "../src/lib/order-edit-session";

test.use({trace:"off"});
const googleAdminState=process.env.PLAYWRIGHT_GOOGLE_ADMIN_STATE;

test("bloquea el WhatsApp del enlace y conserva las correcciones del nombre", async ({page}) => {
  await page.goto("/disenar?nombre=luc%C3%ADa%20%20P%C3%89REZ&telefono=%2B56961234567&origen=invitacion");
  const choices = page.getByRole("dialog", { name: "¿Cómo querés diseñar tu vaso?" });
  await expect(choices).toBeVisible();
  await expect(page.locator(".designer-page")).toHaveCount(0);
  await choices.getByRole("button", { name: "Cerrar opciones" }).click();
  await expect(choices).toBeHidden();
  await page.locator(".hero").getByRole("button", { name: "Diseñar mi vaso" }).click();
  await choices.getByRole("button", { name: "Diseñar a mano" }).click();
  const prepare = page.getByRole("button", {name:"Preparar diseño", exact:true});
  await prepare.click();
  const order = page.getByRole("dialog", {name:"Preparar diseño"});
  await expect(order.getByLabel("Tu nombre")).toHaveValue("Lucía Pérez");
  const country = order.getByRole("button", {name:/País del WhatsApp: Chile/});
  const phone = order.getByLabel("Número con código de área");
  await expect(country).toBeDisabled();
  await expect(phone).toHaveValue("961234567");
  await expect(phone).toBeDisabled();
  await expect(order.getByText("WhatsApp completado desde el enlace.")).toBeVisible();
  await order.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  await expect(order.getByRole("button", {name:"Confirmar diseño"})).toBeEnabled();
  await expect(page).toHaveURL("/disenar?origen=invitacion");
  await order.getByLabel("Tu nombre").fill("LUCÍA DÍAZ");
  await page.setViewportSize({width:360,height:760});
  await page.reload();
  await prepare.click();
  await expect(order.getByLabel("Tu nombre")).toHaveValue("LUCÍA DÍAZ");
  await expect(country).toBeDisabled();
  await expect(phone).toBeDisabled();
});

test("permite ingresar a mano los datos omitidos en el enlace", async ({page}) => {
  await page.goto("/disenar?nombre=Ana");
  await page.getByRole("button", {name:"Preparar diseño", exact:true}).click();
  const order = page.getByRole("dialog", {name:"Preparar diseño"});
  await expect(order.getByLabel("Tu nombre")).toHaveValue("Ana");
  const phone = order.getByLabel("Número con código de área");
  await expect(order.getByRole("button", {name:/País del WhatsApp: Argentina/})).toBeEnabled();
  await expect(phone).toHaveValue("");
  await phone.fill("9 351 555 0123");
  const confirm = order.getByRole("button", {name:"Confirmar diseño"});
  const consent = order.getByRole("checkbox", {name:"Acepto la política de privacidad"});
  await expect(consent).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  const opened = page.waitForEvent("popup");
  await order.getByRole("link", {name:/Leer la política/}).click();
  const policy = await opened;
  await expect(policy).toHaveURL("/privacidad");
  await expect(policy.getByRole("heading", {name:"Política de privacidad"})).toBeVisible();
  await policy.setViewportSize({width:360,height:760});
  expect(await policy.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await policy.close();
  await expect(order).toBeVisible();
  await expect(phone).toHaveValue("9 351 555 0123");
  await consent.check();
  await expect(confirm).toBeEnabled();
  await consent.uncheck();
  await expect(confirm).toBeDisabled();
});

test("permite corregir el país y el número inválido del enlace", async ({page}) => {
  await page.goto("/disenar?nombre=Lucas&telefono=933515550123");
  await page.getByRole("dialog", { name: "¿Cómo querés diseñar tu vaso?" }).getByRole("button", { name: "Diseñar a mano" }).click();
  await page.getByRole("button", {name:"Preparar diseño", exact:true}).click();
  const order = page.getByRole("dialog", {name:"Preparar diseño"});
  const country = order.getByRole("button", {name:"País del WhatsApp: Afganistán (+93)"});
  await expect(country).toBeEnabled();
  const phone = order.getByLabel("Número con código de área");
  await expect(phone).toHaveValue("3515550123");
  await expect(phone).toBeEditable();
  await expect(phone).toHaveAttribute("aria-invalid", "true");
  const alert = order.getByRole("alert");
  await expect(alert).toContainText("El número de WhatsApp del enlace no es válido");
  await expect(alert).toContainText("Revisá el país y corregí el número");
  await page.setViewportSize({width:360,height:760});
  await expect(alert).toBeVisible();
  expect(await order.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await order.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  const confirm = order.getByRole("button", {name:"Confirmar diseño"});
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveAccessibleDescription(/El número de WhatsApp del enlace no es válido/);
  await country.click();
  await order.getByRole("searchbox", {name:"Buscar país"}).fill("Argentina");
  await order.getByRole("button", {name:"Argentina +54"}).click();
  await phone.fill("93515550123");
  await expect(alert).toHaveCount(0);
  await expect(phone).toBeEditable();
  await expect(order.getByRole("button", {name:"País del WhatsApp: Argentina (+54)"})).toBeEnabled();
  await expect(confirm).toBeEnabled();
});

test("recupera las capas extraídas de un borrador existente", async ({page}) => {
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready='true']")).toBeVisible();
  await page.evaluate(key => {
    const draft = JSON.parse(localStorage.getItem(key)!);
    draft.pieces["import:legacy"] = {x: 300, y: 120, color: "#0000ff", vectorPath: "M0 0 H100 V45 H0 Z"};
    localStorage.setItem(key, JSON.stringify(draft));
  }, DRAFT_STORAGE_KEY);
  await page.reload();
  const stage = page.locator(".konva-wrap .konvajs-content");
  await expect(stage).toBeVisible();
  const bounds = (await stage.boundingBox())!;
  await stage.click({position: {x: 350 * bounds.width / 720, y: 140 * bounds.height / 560}});
  await expect(page.getByRole("complementary", {name: "Editar pieza"})).toHaveAttribute("title", "Color extraído");
});

test("ubica el nombre del alumno y permite preparar sin él", { tag: "@student-name" }, async ({page}) => {
  await page.goto("/disenar");
  const placement=page.getByRole("dialog",{name:"Nombre del alumno",exact:true});
  await placement.getByLabel("Nombre de ejemplo").fill("Valentina");
  await placement.getByRole("button",{name:"Colocar nombre"}).click();
  const prepare=page.getByRole("button",{name:"Preparar diseño",exact:true});
  await prepare.click();
  const order=page.getByRole("dialog",{name:"Preparar diseño"});
  await expect(order.getByText(/no aparecerán en los vasos/)).toHaveCount(0);
  await order.getByText("Nombres para los vasos").click();
  await order.getByRole("button",{name:"Pegar lista"}).click();
  const listEntry = order.getByLabel("Lista de nombres");
  const addNames = order.getByRole("button",{name:"Agregar nombres"});
  await listEntry.fill(Array.from({length:401}, () => "María").join("\n"));
  await expect(addNames).toBeDisabled();
  await expect(order.getByRole("alert")).toContainText("400 nombres");
  await listEntry.fill("1- Gaston\n2-martin; • SoFíA\t 4. María José");
  await addNames.click();
  await expect(order.getByRole("list",{name:"Nombres cargados"}).locator(".order-name-preview"))
    .toHaveText(["Gaston","Martin","Sofía","María José"]);
  const quantity = order.getByLabel("Cantidad de vasos");
  await expect(quantity).toHaveValue("4");
  await quantity.fill("6");
  await listEntry.fill("Valentina");
  await addNames.click();
  await expect(quantity).toHaveValue("6");
  await expect(quantity).toHaveAttribute("min", "5");
  await order.getByRole("button", { name: "Quitar a Valentina" }).click();
  await expect(quantity).toHaveValue("6");
  await order.getByRole("button",{name:"Volver al diseño"}).click();
  await page.getByRole("button",{name:"Eliminar pieza"}).click();
  const removal=page.getByRole("dialog",{name:"¿Quitar el nombre del alumno?"});
  await expect(removal.getByText(/no se imprimirán/)).toBeVisible();
  await removal.getByRole("button",{name:"Quitar nombre"}).click();
  await prepare.click();
  await expect(order.getByText(/no aparecerán en los vasos/)).toBeVisible();
  await order.getByLabel("Tu nombre").fill("Ana Pérez");
  await order.getByLabel("Número con código de área").fill("9 351 555 1234");
  const confirm=order.getByRole("button",{name:"Confirmar diseño"});
  await order.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  await expect(confirm).toBeEnabled();
  await expect(order.getByRole("group",{name:"Nombres para los vasos"})).toHaveAttribute("aria-disabled","true");
  await expect(order.getByLabel("Nombre para el vaso")).toHaveCount(0);
  await expect(order.getByLabel("Cantidad de vasos")).toHaveAttribute("min","1");
  await page.route("**/api/designs", route => {
    expect(route.request().postDataJSON().draft.names).toBe("");
    return route.fulfill({status:503,json:{message:"No pudimos confirmar el diseño."}});
  });
  await confirm.click();
  await expect(order.getByRole("alert")).toHaveText("No pudimos confirmar el diseño.");
  await order.getByRole("button", {name:"Volver al diseño"}).click();
  await prepare.click();
  await order.getByRole("button",{name:"Agregar nombre del alumno"}).click();
  await expect(placement).toBeVisible();
  await placement.getByRole("button",{name:"Cancelar"}).click();
  await page.getByRole("button",{name:"Agregar texto",exact:true}).click();
  await page.getByRole("dialog",{name:"Agregar texto"}).getByRole("button",{name:"Nombre del alumno"}).click();
  await placement.getByLabel("Nombre de ejemplo").fill("Valentina");
  await placement.getByRole("button",{name:"Colocar nombre"}).click();
  await prepare.click();
  await expect(quantity).toHaveAttribute("min","4");
  await expect(quantity).toHaveValue("6");
  await order.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  await quantity.fill("3");
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(confirm).toBeDisabled();
  await quantity.fill("4");
  await expect(confirm).toBeEnabled();
});

test("solicita ubicar el nombre al abrir un diseño nuevo desde una foto", { tag: "@student-name" }, async ({page}) => {
  await page.addInitScript(({key,draft}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft));
  }, {key:DRAFT_STORAGE_KEY,draft:{
    ...createDefaultDraft(),startMode:"reference",studentNamePlacementPrompted:false,pieces:{studentName:{hidden:true}},
  }});
  await page.goto("/disenar");
  const placement=page.getByRole("dialog",{name:"Nombre del alumno",exact:true});
  await expect(placement.getByText(/dónde se imprimirá/)).toBeVisible();
  await placement.getByRole("button",{name:"Omitir por ahora"}).click();
  await page.reload();
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  await expect(placement).toHaveCount(0);
});

async function seedLocalDraftImage(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("vaso-guira-recursos", 1);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("imagenes", "readwrite");
      tx.objectStore("imagenes").put({ old: { blob: new Blob(["borrador"]) } }, "borrador");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
    open.onerror = () => reject(open.error);
  }));
}

test("completa la limpieza pendiente de un envío al volver al inicio", async ({page}) => {
  await page.goto("/disenar");
  await expect(page.locator("main[data-ready=true]")).toBeVisible();
  await seedLocalDraftImage(page);
  const marker = "vaso-guira:submitted-draft-cleanup";
  await page.evaluate(({key, marker}) => {
    localStorage.removeItem(key);
    localStorage.setItem(marker, "vasoguira:envio:fixture");
  }, {key:DRAFT_STORAGE_KEY,marker});
  await page.goto("/");
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), marker)).toBeNull();
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull();
});

async function submitLocalOrder(page:Page,request:APIRequestContext, withLocalImage = false){
  await page.goto("/disenar");
  await page.getByRole("button",{name:/Preparar diseño/i}).click();
  await page.getByLabel("Tu nombre").fill("Pedido de prueba local");
  await page.getByLabel("Número con código de área").fill("9 351 555 1234");
  const quantity=page.getByLabel("Cantidad de vasos");
  const confirm=page.getByRole("button",{name:"Confirmar diseño"});
  await page.getByRole("checkbox", {name:"Acepto la política de privacidad"}).check();
  await expect(quantity).toHaveValue("1");
  for(const invalid of ["0","401","1.5"]){
    await quantity.fill(invalid);
    await expect(confirm).toBeDisabled();
  }
  await quantity.fill("400");
  if (withLocalImage) await seedLocalDraftImage(page);
  const result=page.waitForResponse(r=>r.url().endsWith("/api/designs")&&r.request().method()==="POST");
  await confirm.click();
  const receipt=await result;
  expect(receipt.status()).toBe(200);
  expect(receipt.request().postDataJSON().privacyVersion).toBe(privacyPolicyVersion);
  const {code,id,viewCode}=await receipt.json();
  const env=parseEnv(readFileSync(".env.local","utf8"));
  const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL!);
  expect(["localhost","127.0.0.1"]).toContain(url.hostname);
  const db=createClient(url.href,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const consent=await db.from("design_orders").select("privacy_policy_version,privacy_accepted_at").eq("id",id).single();
  expect(consent.error).toBeNull();
  expect(consent.data).toMatchObject({
    privacy_policy_version: privacyPolicyVersion,
    privacy_accepted_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
  });
  const retry=await request.post("/api/designs",{data:receipt.request().postDataJSON()});
  expect(await retry.json()).toEqual({code,id,viewCode});
  const messages=await request.get("http://127.0.0.1:54324/api/v1/search",{params:{query:"subject:"+code}});
  const mailbox=await messages.json();
  expect(mailbox.messages).toHaveLength(1);
  const mail=await (await request.get("http://127.0.0.1:54324/api/v1/message/"+mailbox.messages[0].ID)).json();
  expect(code).toMatch(/^VG-\d+$/);
  expect(viewCode).toBe(code);
  expect(mail.Text).toContain("/admin?id="+code);
  expect(mail.Text).toContain("/ver-diseno?codigo="+code);
  expect(mail.Text).toContain("Pedido de prueba local");
  expect(mail.Text).toContain("+5493515551234");
  expect(mail.Attachments).toEqual([expect.objectContaining({
    FileName: code+"-plantilla.png",
    ContentType: "image/png",
  })]);
  const attachment = await request.get("http://127.0.0.1:54324/api/v1/message/"+mail.ID+"/part/"+mail.Attachments[0].PartID);
  expect(attachment.ok()).toBe(true);
  expect((await attachment.body()).toString("base64")).toBe(receipt.request().postDataJSON().image.split(",",2)[1]);
  expect(mail.Text).toMatch(/Creado: \d{2}-\d{2}-\d{4} \d{2}:\d{2}/);
  expect(mail.Text).not.toMatch(/Lista de nombres|Modelo|Título|Especialidad|Frase/);
  expect(mail.Text).toContain("Cantidad de vasos: 400");
  expect(mail.Text).toContain("Cantidad de nombres: 0");
  expect(mail.HTML).toContain("Nuevo pedido de diseño");
  expect(mail.HTML).toContain(`href="http://localhost:${new URL(receipt.url()).port}/ver-diseno?codigo=${code}"`);
  expect(mail.HTML).toContain("Plantilla plana adjunta");
  if (withLocalImage) {
    const preview = await page.context().newPage();
    try {
      for (const width of [900, 360]) {
        await preview.setViewportSize({ width, height: 780 });
        await preview.setContent(mail.HTML);
        await expect(preview.getByRole("heading", { name: "Nuevo pedido de diseño" })).toBeVisible();
        await expect(preview.locator("td.email-section").first()).toHaveCSS("background-color", "rgb(23, 46, 80)");
        const admin = preview.getByRole("link", { name: "Abrir pedido" });
        const view = preview.getByRole("link", { name: "Ver diseño en 3D" });
        await expect(admin).toHaveAttribute("href", new RegExp("/admin\\?id=" + code + "$"));
        expect(await preview.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if (width === 360) {
          const primary = (await admin.boundingBox())!;
          const secondary = (await view.boundingBox())!;
          expect(secondary.y).toBeGreaterThanOrEqual(primary.y + primary.height);
          expect(secondary.width).toBe(primary.width);
        }
      }
    } finally {
      await preview.close();
    }
  }
  const previewPath="/api/admin/designs/"+id+"/image";
  expect((await request.get(previewPath)).status()).toBe(401);
  return {id,code,viewCode,previewPath};
}

test("entrega un pedido local, protege sus datos y permite ver el diseño desde la home",async({page,request})=>{
  const {code}=await submitLocalOrder(page,request,true);
  const receipt = page.getByRole("dialog", {name:"Solicitud de diseño enviada"});
  const href = "/ver-diseno?codigo=" + code;
  await expect(receipt.getByText(code, {exact:true})).toBeVisible();
  await expect(receipt.getByRole("link", {name:"Ver diseño en 3D"})).toHaveCount(0);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await receipt.getByRole("button", {name:"Copiar código de diseño"}).click();
  await expect(receipt.getByText("Código copiado.", {exact:true})).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", { configurable:true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable:true, value: async (data: ShareData) => {
      sessionStorage.setItem("test-shared-message", data.text ?? "");
      sessionStorage.setItem("test-shared-file", data.files?.[0].name ?? "");
    }});
  });
  const share = receipt.getByRole("button", {name:"Compartir diseño"});
  await share.click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("test-shared-message"))).toContain(new URL(href, page.url()).href);
  expect(await page.evaluate(() => sessionStorage.getItem("test-shared-file"))).toBe(`${code}-plantilla.png`);
  await expect(receipt.getByRole("group", {name:"Compartir por WhatsApp"})).toHaveCount(0);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable:true, value: undefined }));
  await share.click();
  await receipt.getByRole("button", {name:"Copiar mensaje", exact:true}).click();
  await expect(receipt.getByText("Mensaje copiado.", {exact:true})).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(new URL(href, page.url()).href);
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY)).toBeNull();
  await expect.poll(() => page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const open = indexedDB.open("vaso-guira-recursos", 1);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("imagenes").objectStore("imagenes").get("borrador");
      read.onsuccess = () => { db.close(); resolve(Object.keys(read.result ?? {})); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
    open.onerror = () => reject(open.error);
  }))).toEqual([]);
  await receipt.getByRole("button", {name:"Finalizar"}).click();
  await expect(page).toHaveURL("/");
  const imagePath="/api/designs/view/"+code;
  const response=await request.get(imagePath);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect((await response.body()).subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
  expect((await request.get("/api/designs/view/"+code+"%2A")).status()).toBe(404);
  await page.goto("/");
  await page.getByLabel("Código de diseño").fill("VG-2147483647");
  await page.getByRole("button",{name:"Buscar diseño"}).click();
  await expect(page.locator(".design-lookup-form").getByRole("alert")).toHaveText("El código ingresado no corresponde a un diseño.");
  await expect(page).toHaveURL("/");
  await page.getByLabel("Código de diseño").fill(code);
  await page.getByRole("button",{name:"Buscar diseño"}).click();
  await expect(page).toHaveURL("/ver-diseno?codigo="+code);
  const viewer=page.getByRole("region",{name:"Vista 3D del vaso"});
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button",{name:"Ampliar vista del vaso"}).click();
  await expect(viewer.locator(".cup-stage:modal")).toBeVisible();
  await viewer.getByRole("button",{name:"Salir de pantalla completa"}).click();
  await expect(viewer.locator(".cup-stage:modal")).toHaveCount(0);
  await expect(page.getByText("Pedido de prueba local",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Guardar cambios"})).toHaveCount(0);
});

test("edita desde la vista con permiso privado y bloquea cambios si el pedido avanzó", async ({page,request,browser}) => {
  const {id,code}=await submitLocalOrder(page,request);
  const view="/ver-diseno?codigo="+code;
  const endpoint="/api/designs/edit/"+code;
  const env=parseEnv(readFileSync(".env.local","utf8"));
  const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const updateStatus = async (status:string) => {
    expect((await db.from("design_orders").update({status}).eq("id",id)).error).toBeNull();
  };
  const guest=await browser.newContext({baseURL:new URL(page.url()).origin,viewport:{width:390,height:780}});
  try {
    const guestPage=await guest.newPage();
    expect((await guest.request.get(endpoint)).status()).toBe(403);
    expect((await guest.request.post(endpoint,{headers:{Authorization:"Design "+"x".repeat(43)}})).status()).toBe(403);
    await guestPage.goto(view);
    await expect(guestPage.getByRole("region",{name:"Vista 3D del vaso"})).toBeVisible();
    await expect(guestPage.getByRole("button",{name:"Editar diseño",exact:true})).toHaveCount(0);
    expect(await guestPage.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const privateKey=orderEditKey(code,env.SUPABASE_SERVICE_ROLE_KEY!);
    await guestPage.goto(view+"#editar="+privateKey);
    await expect(guestPage.getByRole("button",{name:"Editar diseño",exact:true})).toBeVisible();
    expect(new URL(guestPage.url()).hash).toBe("");
  } finally {
    await guest.close();
  }

  await page.goto(view);
  const edit=page.getByRole("button",{name:"Editar diseño",exact:true});
  await expect(edit).toBeVisible();
  await edit.click();
  const back=page.getByRole("button",{name:"Volver a la vista 3D"});
  await expect(back).toHaveCSS("display","flex");
  await expect(back).toHaveCSS("align-items","center");
  await back.click();
  await expect(edit).toBeVisible();
  expect((await db.from("design_orders").select("status").eq("id",id).single()).data?.status).toBe("solicitado");
  await edit.click();
  await editHeadline(page);
  await page.getByLabel("Contenido de la pieza").fill("PROMO EDITADA");
  const save=page.locator(".preview-panel").getByRole("button",{name:"Guardar cambios"});
  const didSave=page.waitForResponse(res=>res.request().method()==="PATCH"&&res.url().endsWith("/api/designs"));
  await save.click();
  const result=await didSave;
  expect(result.status()).toBe(200);
  await expect(page.getByText("Cambios guardados.",{exact:true})).toBeVisible();
  const saved=await db.from("design_orders").select("customer_name,phone,status,design").eq("id",id).single();
  expect(saved.data).toMatchObject({customer_name:"Pedido de prueba local",phone:"+5493515551234",status:"en_revision",
    design:{headline:"PROMO EDITADA",cupQuantity:400}});
  const revisionMail = async () => {
    const response = await request.get("http://127.0.0.1:54324/api/v1/search", {
      params: { query: "subject:"+code },
    });
    const { messages } = await response.json();
    return messages.filter((message: { Subject: string }) => message.Subject === `Diseño editado por el cliente · ${code}`);
  };
  await expect.poll(async () => (await revisionMail()).length).toBe(1);
  const [editedMessage] = await revisionMail();
  const revision = await (await request.get("http://127.0.0.1:54324/api/v1/message/"+editedMessage.ID)).json();
  const emailPreview = await page.context().newPage();
  try {
    await emailPreview.setViewportSize({ width: 360, height: 780 });
    await emailPreview.setContent(revision.HTML);
    const header = emailPreview.locator("td.email-section").first();
    await expect(header.getByRole("heading", { name: "El cliente editó su diseño" })).toBeVisible();
    await expect(header).toHaveCSS("background-color", "rgb(101, 44, 22)");
    await expect(header.getByText("En revisión", { exact: true })).toHaveCSS("background-color", "rgb(255, 226, 164)");
    await expect(emailPreview.getByRole("link", { name: "Abrir pedido" })).toHaveCSS("background-color", "rgb(138, 57, 21)");
    expect(await emailPreview.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  } finally {
    await emailPreview.close();
  }

  await edit.click();
  await expect(save).toBeEnabled();
  const pendingRevision=(await (await page.request.get(endpoint)).json());
  const directTransition=await db.from("design_orders").update({status:"en_produccion"}).eq("id",id);
  expect(directTransition.error?.message).toContain("Usá Pasar a producción");
  const exportTransition=await db.from("design_orders").update({
    status:"en_produccion",
    production_folder_id:"test-folder",
    production_file_id:"test-file",
    production_source_revision:pendingRevision.updatedAt,
  }).eq("id",id);
  expect(exportTransition.error).toBeNull();
  expect((await page.request.get(endpoint)).status()).toBe(403);
  expect((await page.request.get(endpoint+"?arte="+encodeURIComponent(pendingRevision.updatedAt))).status()).toBe(403);
  const blocked=page.waitForResponse(res=>res.request().method()==="PATCH"&&res.url().endsWith("/api/designs"));
  await save.click();
  expect((await blocked).status()).toBe(409);
  expect((await db.from("design_orders").select("status").eq("id",id).single()).data?.status).toBe("en_produccion");
  await expect(page.getByRole("heading",{name:"Vista del diseño"})).toBeVisible();
  await expect(edit).toHaveCount(0);
  await updateStatus("completado");
  await page.reload();
  await expect(page.getByRole("region",{name:"Vista 3D del vaso"})).toBeVisible();
  await expect(edit).toHaveCount(0);
  expect(await revisionMail()).toHaveLength(1);
});

test("inicia el acceso a Google con PKCE desde el panel",async({page})=>{
  await page.route("**/auth/v1/settings",route=>route.fulfill({json:{external:{google:true}},headers:{"access-control-allow-origin":"*"}}));
  await page.route("**/auth/v1/authorize?*",route=>route.fulfill({contentType:"text/html",body:"OAuth de prueba"}));
  await page.goto("/admin?id="+randomUUID());
  const authorize=page.waitForRequest(r=>new URL(r.url()).pathname==="/auth/v1/authorize");
  await page.getByRole("button",{name:"Continuar con Google"}).click();
  const params=new URL((await authorize).url()).searchParams;
  expect(params.get("provider")).toBe("google");
  expect(params.get("login_hint")).toBe(adminEmail);
  expect(new URL(params.get("redirect_to")!).pathname).toBe("/admin");
  expect(params.get("code_challenge_method")).toBe("s256");
});

test.describe("panel con sesión real de Google",()=>{
  test.skip(!googleAdminState,"Requiere PLAYWRIGHT_GOOGLE_ADMIN_STATE.");
  test.use({storageState:googleAdminState});

test("abre la muestra y guarda una revisión del equipo",async({page,request})=>{
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  await page.addInitScript(({key,draft})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(draft));
  },{key:DRAFT_STORAGE_KEY,draft:createDefaultDraft()});
  const {id,code,previewPath}=await submitLocalOrder(page,request);
  const preview=page.waitForResponse(r=>r.url().endsWith(previewPath));
  await page.goto("/admin?id="+code);
  await expect(page.getByRole("heading",{name:code})).toBeVisible();
  const artwork=page.getByRole("img",{name:"Plantilla plana del diseño"});
  await expect(artwork).toBeVisible();
  const png=await preview;
  expect(png.status()).toBe(200);
  expect((await png.body()).subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
  const viewport=page.viewportSize()!;
  await page.setViewportSize({width:414,height:850});
  await expect.poll(() => artwork.evaluate(image => {
    const artworkRect=image.getBoundingClientRect();
    const frame=image.parentElement!.getBoundingClientRect();
    return artworkRect.width>0 && artworkRect.height>0 && artworkRect.left>=frame.left &&
      artworkRect.right<=frame.right && artworkRect.top>=frame.top && artworkRect.bottom<=frame.bottom;
  })).toBe(true);
  await page.setViewportSize(viewport);
  const listing=page.getByRole("region",{name:"Listado de diseños"});
  await listing.getByLabel("Buscar diseño").fill(code);
  await listing.getByRole("button",{name:"Buscar",exact:true}).click();
  await expect(listing.getByRole("status")).toHaveText("1 diseño");
  await expect(listing.getByRole("button",{name:"Siguiente"})).toBeDisabled();
  const status=page.getByLabel("Estado del pedido");
  const designTab=page.getByRole("tab",{name:"Diseño",exact:true});
  const orderTab=page.getByRole("tab",{name:"Datos del pedido"});
  await expect(designTab).toHaveAttribute("aria-selected","true");
  await designTab.press("ArrowRight");
  await expect(orderTab).toBeFocused();
  const countryPicker=page.getByRole("button",{name:/País del WhatsApp: Argentina/});
  const quantity=page.getByLabel("Cantidad de vasos");
  await countryPicker.scrollIntoViewIfNeeded();
  const quantityBefore=await quantity.boundingBox();
  await countryPicker.click();
  await expect(page.getByRole("searchbox",{name:"Buscar país"})).toBeFocused();
  expect(await quantity.boundingBox()).toEqual(quantityBefore);
  await page.getByRole("searchbox",{name:"Buscar país"}).fill("Chile");
  await page.getByRole("button",{name:"Chile +56"}).click();
  await page.getByLabel("Número con código de área").fill("9 6123 4567");
  await expect(quantity).toHaveValue("400");
  await quantity.fill("12");
  await page.locator("summary").filter({hasText:"Nombres para los vasos"}).click();
  const names=page.getByLabel("Nombre para el vaso");
  await names.fill("mARía, jose maria");
  await names.press("Enter");
  await page.getByRole("button",{name:"Quitar a María"}).click();
  await expect(page.getByRole("list",{name:"Nombres cargados"}).locator(".order-name-preview")).toHaveText("Jose Maria");
  await designTab.click();
  await expect(status).toHaveValue("solicitado");
  await expect(status.locator('option[value="en_produccion"]')).toHaveCount(0);
  const designActions=page.getByRole("group",{name:"Acciones del diseño"});
  await expect(designActions.getByRole("link",{name:"Editar diseño",exact:true})).toBeVisible();
  await expect(designActions.getByRole("button",{name:"Pasar a producción"})).toBeVisible();
  await expect(designActions.getByRole("button",{name:"Copiar enlace del diseño"})).toBeVisible();
  await status.selectOption("en_revision");
  await page.getByRole("button",{name:"Guardar cambios"}).click();
  await expect(page.getByText("Cambios guardados.",{exact:true})).toBeVisible();
  await listing.getByLabel("Filtrar por estado").selectOption("solicitado");
  await listing.getByRole("button",{name:"Buscar",exact:true}).click();
  await expect(listing.getByRole("status")).toHaveText("0 diseños");
  const popup=page.waitForEvent("popup");
  await page.getByRole("link",{name:"Editar diseño",exact:true}).click();
  const editor=await popup;
  await expect(editor).toHaveURL(new RegExp("id="+code));
  await expect(editor).toHaveURL(/editar=1/);
  await editHeadline(editor);
  await expect(editor.getByRole("button", {name:"Ver tour"})).toHaveCount(0);
  await expect(editor.locator(".vaso-editor-tour")).toHaveCount(0);
  await editor.getByLabel("Contenido de la pieza").fill("PROMO REVISADA");
  const updatedPreview=page.waitForResponse(r=>r.url().endsWith(previewPath));
  await editor.getByRole("button",{name:"Guardar cambios",exact:true}).click();
  await expect(editor.getByText("Diseño actualizado.",{exact:true})).toBeVisible();
  expect((await updatedPreview).status()).toBe(200);
  await page.goto("/admin?id="+id);
  await expect(page.getByRole("heading",{name:code})).toBeVisible();
  await orderTab.click();
  await expect(page.getByRole("button",{name:/País del WhatsApp: Chile/})).toBeVisible();
  await expect(page.getByLabel("Número con código de área")).toHaveValue("961234567");
  await expect(status).toHaveValue("en_revision");
  await expect(quantity).toHaveValue("12");
  await page.locator("summary").filter({hasText:"Nombres para los vasos"}).click();
  await expect(page.getByRole("list",{name:"Nombres cargados"}).locator(".order-name-preview")).toHaveText("Jose Maria");
});

test("pagina de a diez y ordena por última edición en una pantalla angosta",async({page})=>{
  const env=parseEnv(readFileSync(".env.local","utf8"));
  const url=env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost","127.0.0.1"]).toContain(new URL(url).hostname);
  const db=createClient(url,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const customer="Paginacion "+randomUUID();
  const rows=Array.from({length:21},(_,index)=>{
    const id=randomUUID();
    const createdAt=`2026-01-15T14:${String(index).padStart(2,"0")}:00Z`;
    return {id,request_hash:id,customer_name:customer,phone:"+5493515551234",
      design:createDefaultDraft(),image_path:id+".png",created_at:createdAt,updated_at:createdAt};
  });
  const editDate="2026-01-16T14:00:00Z";
  rows[0].updated_at=editDate;
  try {
    const {error}=await db.from("design_orders").insert(rows);
    expect(error).toBeNull();
    await page.setViewportSize({width:360,height:740});
    await page.goto("/admin");
    const listing=page.getByRole("region",{name:"Listado de diseños"});
    await listing.getByLabel("Buscar diseño").fill(customer);
    await listing.getByLabel("Desde").fill("2026-01-15");
    await listing.getByLabel("Hasta").fill("2026-01-15");
    await listing.getByRole("button",{name:"Buscar",exact:true}).click();
    await expect(listing.getByRole("status")).toHaveText("21 diseños");
    await expect(listing.getByRole("listitem")).toHaveCount(10);
    await expect(listing.getByRole("listitem").first().locator("time")).toHaveAttribute("datetime",/^2026-01-16T14:00:00/);
    await listing.getByRole("button",{name:"Siguiente"}).click();
    await expect(listing.getByText("11–20 de 21")).toBeVisible();
    await expect(listing.getByRole("listitem")).toHaveCount(10);
    await expect(listing.getByText("Página 2 de 3")).toBeVisible();
    await listing.getByRole("button",{name:"Siguiente"}).click();
    await expect(listing.getByRole("listitem")).toHaveCount(1);
    await expect(listing.getByText("Página 3 de 3")).toBeVisible();
    await expect(listing.getByRole("button",{name:"Siguiente"})).toBeDisabled();
    await listing.getByLabel("Hasta").fill("2026-01-14");
    await listing.getByRole("button",{name:"Buscar",exact:true}).click();
    await expect(listing.getByRole("alert")).toContainText("La fecha «Hasta»");
    await listing.getByLabel("Desde").fill("2026-01-14");
    await listing.getByRole("button",{name:"Buscar",exact:true}).click();
    await expect(listing.getByRole("status")).toHaveText("0 diseños");
  } finally {
    const {error}=await db.from("design_orders").delete().in("id",rows.map(row=>row.id));
    expect(error).toBeNull();
  }
});
});
