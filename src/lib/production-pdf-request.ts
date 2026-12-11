import { PDFDocument } from "pdf-lib";
import { maxProductionPdfBytes, productionPoints } from "@/lib/production-layout";

export async function readProductionPdf(request: Request) {
  if (request.headers.get("content-type") !== "application/pdf" || Number(request.headers.get("content-length")) > maxProductionPdfBytes) return;
  const reader = request.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxProductionPdfBytes) { await reader.cancel(); return; }
    chunks.push(value);
  }
  const pdf = Buffer.concat(chunks, length);
  return pdf.subarray(0, 5).toString("ascii") === "%PDF-" ? pdf : undefined;
}

export async function matchesProductionPdf(pdf: Uint8Array, pageCount: number) {
  try {
    const document = await PDFDocument.load(pdf, { updateMetadata: false, throwOnInvalidObject: true });
    if (document.getPageCount() !== pageCount || document.getPages().some(page => {
      const { width, height } = page.getSize();
      return Math.abs(width - productionPoints.width) > .01 || Math.abs(height - productionPoints.height) > .01;
    })) return false;
    return true;
  } catch {
    return false;
  }
}
