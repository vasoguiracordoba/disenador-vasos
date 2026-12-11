"use client";

import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type Konva from "konva";
import { orderedPieces, type DesignDraft } from "@/lib/design";
import { nameDetailImage, type NameRow } from "@/lib/name-details";
import { detailImageUrl } from "@/lib/detail-catalog";
import type { StoredImage } from "@/lib/image-processing/draft-images";
import { maxProductionPdfBytes, productionPixels, productionPoints } from "@/lib/production-layout";
import { loadArtworkFonts } from "./designer-fonts";

async function encodePng(canvas: HTMLCanvasElement) {
  try {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No pudimos preparar una página del PDF.");
    return await blob.arrayBuffer();
  } finally { canvas.width = canvas.height = 0; }
}

export async function generateProductionPdf(draft: DesignDraft, assets: Record<string, StoredImage>, names: NameRow[], progress: (pages: number) => void) {
  const [{ PDFDocument, rgb, PrintScaling }, { ProductionArtwork }] = await Promise.all([import("pdf-lib"), import("./design-canvas")]);
  const width = productionPixels.width;
  const height = productionPixels.height;
  const urls: string[] = [];
  const images = Object.fromEntries(Object.entries(assets).map(([id, asset]) => {
    const url = URL.createObjectURL(asset.blob);
    urls.push(url);
    return [id, url];
  }));
  const host = document.createElement("div");
  host.hidden = true;
  document.body.append(host);
  const root = createRoot(host);
  const stageRef = createRef<Konva.Stage>();
  try {
    const ids = orderedPieces(draft, !!urls.length);
    const usedSources = new Set(ids.flatMap(id => {
      if (!id.startsWith("logo")) return [];
      const url = images[draft.pieces[id]?.asset ?? "logo"];
      if (!url) throw new Error("Falta una imagen de la estampa. Volvé a guardarla antes de exportar.");
      return [url];
    }));
    for (const detail of draft.details) {
      if (!ids.includes(detail.id)) continue;
      const source = detailImageUrl(detail.kind, detail.symbol);
      if (source) usedSources.add(source);
    }
    for (const [index, row] of names.entries()) {
      if (!row.detail) continue;
      const url = nameDetailImage(row.detail);
      if (!url) throw new Error(`El detalle del nombre de la página ${index + 1} no está disponible.`);
      usedSources.add(url);
    }
    const [preloaded] = await Promise.all([
      Promise.all([...usedSources].map(async src => {
        const image = new Image();
        image.src = src;
        try { await image.decode(); }
        catch {
          const row = names.findIndex(item => item.detail && nameDetailImage(item.detail) === src);
          throw new Error(row >= 0 ? `El detalle del nombre de la página ${row + 1} no está disponible.` : "No pudimos cargar una imagen de la plantilla para imprimir.");
        }
        return [src, image] as const;
      })).then(entries => new Map(entries)),
      loadArtworkFonts(draft, names.map(row => row.name)),
    ]);
    const render = ({ name: text, detail }: NameRow) => {
      const url = detail && nameDetailImage(detail);
      const image = url ? preloaded.get(url) : undefined;
      const printMark = detail && image ? { detail, image } : undefined;
      const studentName = { ...draft.pieces.studentName, text, hidden: !text };
      const version = { ...draft, studentName: text, pieces: { ...draft.pieces, studentName } };
      flushSync(() => root.render(<ProductionArtwork draft={version} images={images} preloaded={preloaded} stageRef={stageRef} printMark={printMark} />));
      const stage = stageRef.current;
      if (!stage) throw new Error("No pudimos preparar la plantilla de impresión.");
      return stage;
    };
    const pdf = await PDFDocument.create();
    pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
    const base = await pdf.embedPng(await encodePng(render({ name: "" }).toCanvas({ pixelRatio: 1 })));
    const patches = new Map<string, { image: Awaited<ReturnType<typeof pdf.embedPng>>; x: number; y: number; w: number; h: number }>();
    const wPt = productionPoints.width;
    const hPt = productionPoints.height;
    for (const [index, row] of names.entries()) {
      const key = JSON.stringify([row.name, row.detail?.kind, row.detail?.symbol, row.detail?.position]);
      if (row.name && !patches.has(key)) {
        const stage = render(row);
        const node = stage.findOne("#studentName");
        if (!node) throw new Error("No encontramos la pieza del nombre en la estampa.");
        const box = node.getClientRect();
        if (box.x < -1 || box.y < -1 || box.x + box.width > width + 1 || box.y + box.height > height + 1) {
          throw new Error(`El nombre o su detalle de la página ${index + 1} queda fuera de la estampa. Ajustá su posición o tamaño en el editor.`);
        }
        const x = Math.max(0, Math.floor(box.x) - 3);
        const y = Math.max(0, Math.floor(box.y) - 3);
        const w = Math.min(width, Math.ceil(box.x + box.width) + 3) - x;
        const h = Math.min(height, Math.ceil(box.y + box.height) + 3) - y;
        const image = await pdf.embedPng(await encodePng(stage.toCanvas({ x, y, width: w, height: h, pixelRatio: 1 })));
        patches.set(key, { image, x, y, w, h });
      }
      const page = pdf.addPage([wPt, hPt]);
      page.drawImage(base, { x: 0, y: 0, width: wPt, height: hPt });
      const patch = patches.get(key);
      if (patch) page.drawImage(patch.image, {
        x: patch.x * wPt / width, y: (height - patch.y - patch.h) * hPt / height,
        width: patch.w * wPt / width, height: patch.h * hPt / height,
      });
      for (const y of [.125, hPt - .125]) {
        page.drawLine({ start: { x: 0, y }, end: { x: wPt, y }, thickness: .25, color: rgb(0, 0, 0) });
      }
      progress(index + 1);
      if ((index + 1) % 8 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    const bytes = await pdf.save();
    if (bytes.length > maxProductionPdfBytes) throw new Error("El PDF supera 60 MB. Revisá el tamaño de las imágenes de la estampa.");
    return bytes;
  } finally {
    root.unmount();
    host.remove();
    urls.forEach(url => URL.revokeObjectURL(url));
  }
}
