import { composeReferenceDraft } from "./reference-design";
import { separateReferencePixels, solidReferenceShape } from "./reference-layer-pixels";
import type { ReferenceLayerPlan } from "./reference-layer-plan";
import { createPieceId, designDraftSchema, maxPieceScale, minPieceScale } from "./design";
import { sideMargin } from "./print-layout";
import type { StoredImage } from "./image-processing/draft-images";
import { artworkFontStack, referenceFonts } from "./artwork-fonts";
import { loadCanvasFont, needsExtendedFont } from "@/components/designer/designer-fonts";

const leftEdge = 720 * sideMargin;
const printWidth = 720 - leftEdge * 2;

export function referencePng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("No se pudo guardar la estampa.")), "image/png"));
}

function runSeparation(pixels: ImageData, plan: ReferenceLayerPlan, signal: AbortSignal) {
  signal.throwIfAborted();
  const runLocally = () => {
    const layers = separateReferencePixels(pixels, plan);
    return { layers, background: layers.detailed ? pixels : null };
  };
  if (typeof Worker === "undefined") return Promise.resolve(runLocally());
  let worker: Worker;
  try { worker = new Worker(new URL("./reference-layer.worker.ts", import.meta.url), { type: "module" }); }
  catch { return Promise.resolve(runLocally()); }
  return new Promise<ReturnType<typeof runLocally>>((resolve, reject) => {
    function finish() {
      signal.removeEventListener("abort", abort);
      clearTimeout(timeout);
      worker.terminate();
    }
    function abort() { finish(); reject(signal.reason); }
    const timeout = setTimeout(() => { finish(); reject(new Error("No se pudieron separar las piezas a tiempo.")); }, 12000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = event => { finish(); resolve(event.data); };
    worker.onerror = () => { finish(); reject(new Error("No se pudieron separar las piezas en este navegador.")); };
    worker.postMessage({ pixels, plan }, [pixels.data.buffer]);
  });
}

export async function composeEditableReconstruction(canvas: HTMLCanvasElement, plan: ReferenceLayerPlan, signal: AbortSignal) {
  const context = canvas.getContext("2d")!;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { layers: { baseColor, detailed, texts, objects }, background } = await runSeparation(pixels, plan, signal);
  if (!objects.length && !texts.length) return;
  const fonts = new Map<string, boolean>();
  for (const text of texts) {
    const font = referenceFonts[text.font];
    fonts.set(font, Boolean(fonts.get(font) || needsExtendedFont(text.text)));
  }
  await Promise.all([...fonts].map(([font, extended]) => loadCanvasFont(font, extended)));
  signal.throwIfAborted();
  const shapes = objects.map(object=>solidReferenceShape(object.pixels));
  const palette = [...texts.map(text => text.color), ...shapes.flatMap(shape=>shape ? [shape.color] : [])];
  const draft = composeReferenceDraft({ usable: true, baseColor, palette, layers: [], notes: [] });
  const assets: Record<string, StoredImage> = {};
  const partCanvas = document.createElement("canvas");
  const partContext = partCanvas.getContext("2d")!;
  const scale = printWidth / canvas.width;
  async function addImage(part: ImageData, label: string, left: number, top: number, order: number, alphaHit?: boolean) {
    partCanvas.width = part.width;
    partCanvas.height = part.height;
    partContext.putImageData(part, 0, 0);
    const asset = createPieceId();
    assets[asset] = { blob: await referencePng(partCanvas) };
    draft.pieces["logo:" + asset] = { asset, label, order, x: leftEdge+left*scale, y: top*scale,
      imageSize: Math.max(part.width,part.height)*scale, alphaHit };
  }
  if (background) await addImage(background, "Ilustración de fondo", 0, 0, 0);
  for (const [index, object] of objects.entries()) {
    signal.throwIfAborted();
    const shape = shapes[index];
    if (!shape) {
      await addImage(object.pixels, object.label, object.bounds.left, object.bounds.top, index+1, true);
      continue;
    }
    const w = object.pixels.width*scale, h = object.pixels.height*scale;
    const vectorPath = shape.shape === "ellipse" ?
      `M0 ${h/2}A${w/2} ${h/2} 0 1 0 ${w} ${h/2}A${w/2} ${h/2} 0 1 0 0 ${h/2}Z` : `M0 0H${w}V${h}H0Z`;
    draft.pieces["import:" + index] = { label: object.label, vectorPath, color: shape.color, order: index+1,
      x: leftEdge+object.bounds.left*scale, y:object.bounds.top*scale };
  }
  texts.forEach((text,index)=>{
    const { left, top, right, bottom } = text.bounds;
    const width = (right-left)*scale;
    const height = (bottom-top)*scale;
    const font = referenceFonts[text.font];
    context.font = `bold 100px ${artworkFontStack(font)}`;
    const metrics = context.measureText(text.text.normalize("NFC"));
    const curve = Math.max(-100, Math.min(100, text.curve*scale));
    const glyphHeight = height-Math.abs(curve);
    const fontSize = Math.min(560, Math.max(1, 100*glyphHeight/Math.max(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent,1)));
    const naturalWidth = metrics.width*fontSize/100;
    const scaleX = Math.max(minPieceScale, Math.min(maxPieceScale, width/Math.max(naturalWidth,1)));
    const textWidth = Math.min(720, Math.max(1, Math.ceil(naturalWidth)+1));
    const angle = text.rotation * Math.PI / 180;
    const offset = Math.max(0,(fontSize-glyphHeight)/2)-Math.max(0,curve);
    draft.pieces["slogan:reference-" + index] = { text: text.text, label: text.text.slice(0,60),
      x: leftEdge+left*scale+offset*Math.sin(angle), y: top*scale-offset*Math.cos(angle),
      align: "left", rotation: text.rotation || undefined,
      scale: scaleX, scaleY: 1, curve: curve || undefined,
      order: objects.length+index+1, color: text.color.toLowerCase(), font, textWidth, textSize: fontSize };
  });
  return { draft: designDraftSchema.parse(draft), assets, detailed, outlinedObjects: detailed ? objects.length : 0,
    unseparatedText: plan.texts.length-texts.length };
}
