import catalog from "./egresados-catalog.json";
import type { ModelVector } from "./legacy-model-vectors";

export const catalogEdition = 5;

type CatalogText = {
  key: "promo" | "year" | "name" | "extra";
  text: string;
  box: [number, number, number, number];
  font: string;
  layout?: "arc" | "vertical";
  stretch?: number;
  border: number;
  strokeMin?: number;
  stamp?: string;
};

export const egresadosModels = catalog as {
  name: string;
  vectors: (ModelVector & { fallbackSlot?: number })[];
  text: CatalogText[];
}[];

export function catalogTextEntries(model: number) {
  let promoCount = 0;
  let yearCount = 0;
  return egresadosModels[model - 1].text.map(layer => {
    const id = layer.key === "name" ? "studentName"
      : layer.key === "extra" ? "specialty"
        : layer.key === "year" ? `slogan:template-year-${++yearCount}`
          : promoCount++ === 0 ? "headline" : `headline:template-promo-${promoCount}`;
    return [id, layer] as const;
  });
}

const textsById = egresadosModels.map((_, index) => new Map(catalogTextEntries(index + 1)));

export function catalogText(model: number, id: string) {
  return textsById[model - 1]?.get(id);
}

export function catalogOutline(palette: string[]) {
  function lightness(color: string) {
    const linear = [1, 3, 5].map(offset => {
      const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2] + .05;
  }
  const text = lightness(palette[2]);
  return palette.find((color, index) => index !== 2 && index !== 3
    && Math.max(lightness(color) / text, text / lightness(color)) >= 4.5)
    ?? (text / .05 >= 1.05 / text ? "#000000" : "#ffffff");
}
