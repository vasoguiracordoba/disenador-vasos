// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { productionPdfToTrash, writeProductionFile } from "./production-drive";

const pdf = new Uint8Array([1, 2, 3]);
const session = "https://www.googleapis.com/upload/drive/v3/files?upload_id=test";
const metadata = { parents: ["order-folder"], mimeType: "application/pdf", trashed: false };

afterEach(() => vi.unstubAllGlobals());

it("crea un adicional dentro de la carpeta original y reutiliza su ID reservado", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { headers: { location: session } }))
    .mockResolvedValueOnce(Response.json({ id: "extra" }));
  vi.stubGlobal("fetch", fetch);

  await writeProductionFile("fake", "order-folder", "extra", "VG-1200-adicional-1.pdf", pdf);
  const [url, init] = fetch.mock.calls[1];
  expect(new URL(url).pathname).toBe("/upload/drive/v3/files");
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toMatchObject({ id: "extra", parents: ["order-folder"] });
  expect(fetch.mock.calls[2][1]).toMatchObject({ method: "PUT", body: pdf });
});

it("reemplaza el PDF principal mediante PATCH y nunca crea otro si falta el original", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(metadata))
    .mockResolvedValueOnce(new Response(null, { headers: { location: session } }))
    .mockResolvedValueOnce(Response.json({ id: "main" }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetch);

  await writeProductionFile("fake", "order-folder", "main", "VG-1200.pdf", pdf, true);
  const [url, init] = fetch.mock.calls[1];
  expect(new URL(url).pathname).toBe("/upload/drive/v3/files/main");
  expect(init.method).toBe("PATCH");
  const markWrite = vi.fn(async () => undefined);
  await expect(writeProductionFile("fake", "order-folder", "main", "VG-1200.pdf", pdf, true, markWrite)).rejects.toThrow("PDF principal");
  expect(markWrite).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("solo retira PDFs adicionales que pertenezcan a la carpeta registrada", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...metadata, parents: ["different-folder"] }))
    .mockResolvedValueOnce(Response.json({ ...metadata, capabilities: { canTrash: true } }))
    .mockResolvedValueOnce(Response.json({ trashed: true }));
  vi.stubGlobal("fetch", fetch);

  await expect(productionPdfToTrash("fake", "order-folder", "wrong")).rejects.toThrow("no permite retirar");
  const trash = await productionPdfToTrash("fake", "order-folder", "extra");
  await trash?.();
  expect(fetch.mock.calls[2][1]).toMatchObject({ method: "PATCH", body: '{"trashed":true}' });
});
