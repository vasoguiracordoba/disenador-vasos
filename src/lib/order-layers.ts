import type { DesignDraft } from "./design";
import type { StoredImage } from "./image-processing/draft-images";
import { orderTemplateSuffix } from "./order-preview";
import { prepareRaster } from "./image-processing/validation";

export const layerPreviewSuffix = "-layers" + orderTemplateSuffix;
export const orderLayerLimit = 24_000_000;
export const orderLayerData = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export function orderLayerPath(preview: string) {
  return preview.endsWith(layerPreviewSuffix) ? preview.slice(0, -layerPreviewSuffix.length) + ".layers.json" : undefined;
}

export function orderLayerIds(draft: DesignDraft) {
  return [...new Set(Object.values(draft.pieces).filter(piece => !piece.hidden)
    .flatMap(piece => [piece.asset, piece.originalAsset]).filter((id): id is string => Boolean(id)))];
}

export async function encodeOrderLayers(draft: DesignDraft, assets: Record<string, StoredImage>) {
  const ids = orderLayerIds(draft);
  const images = await Promise.all(ids.map(id => {
    const blob = assets[id]?.blob;
    if (!blob) throw new Error("Hay capas de imagen que todavía no están disponibles.");
    return prepareRaster(blob);
  }));
  if (images.reduce((size, blob) => size + Math.ceil(blob.size / 3) * 4, 0) > orderLayerLimit - 10_000) {
    throw new Error("Las capas de imagen superan el tamaño disponible para guardar el diseño.");
  }
  const entries = await Promise.all(ids.map((id, index) => new Promise<[string, string]>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve([id, String(reader.result)]);
    reader.onerror = () => reject(new Error("No pudimos leer una de las capas de imagen."));
    reader.readAsDataURL(images[index]);
  })));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function decodeOrderLayers(draft: DesignDraft, layers: Record<string, string>): Record<string, StoredImage> {
  return Object.fromEntries(orderLayerIds(draft).map(id => {
    const match = orderLayerData.exec(layers[id] ?? "");
    if (!match) throw new Error("Falta una capa de imagen del pedido.");
    return [id, { blob: new Blob([Uint8Array.from(atob(match[2]), char => char.charCodeAt(0))], { type: `image/${match[1]}` }) }];
  }));
}
