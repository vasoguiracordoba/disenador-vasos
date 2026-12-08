import { catalogEdition, catalogOutline, catalogTextEntries, egresadosModels } from "./egresados-catalog";
import { designPalette, textLabels, type DesignDraft, type PieceStyle } from "./design";

export const templateEdition = catalogEdition;
export const templates = egresadosModels.map(({name}) => ({name}));

function promoNumber(placement: string, year: string) {
  if (placement === "2") return year.slice(0, -1);
  if (placement === "6") return year.slice(-1);
  if (placement !== "XXVI") return year;
  let value = Number(year.slice(-2));
  if (!value) return year;
  let roman = "";
  for (const [limit, letters] of [[90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const) {
    roman += letters.repeat(Math.floor(value / limit));
    value %= limit;
  }
  return roman;
}

export function applyTemplate(draft: DesignDraft, modelId: number): DesignDraft {
  const pieces: Record<string, PieceStyle> = Object.fromEntries(Object.entries(draft.pieces).filter(([id]) =>
    !Object.hasOwn(textLabels, id) && !id.includes(":template-") &&
    !/^(base|accent)-/.test(id) && id !== "template-ornament"));
  pieces.slogan = { hidden: true };
  pieces.specialty = { hidden: true };
  const outline = catalogOutline(designPalette(draft));
  const year = /^\d{2}(?:\d{2})?$/.test(draft.promoYear) ? draft.promoYear : "26";
  let headline = "PROMO";
  for (const [id, layer] of catalogTextEntries(modelId)) {
    const [x, y, textWidth, textHeight] = layer.box;
    const borderWidth = Math.max(layer.border, layer.strokeMin ?? 0);
    pieces[id] = {
      x, y, textWidth, textHeight, font: layer.font, fontStretch: layer.stretch,
      label: layer.key === "year" ? "Número de promo" : layer.key === "promo" ? "Texto de promo" : undefined,
      vertical: layer.layout === "vertical" || undefined,
      curve: layer.layout === "arc" ? textHeight * .22 : undefined,
      border: outline, borderWidth,
      text: id === "headline" || id === "studentName" ? undefined
        : layer.key === "year" ? promoNumber(layer.text, year) : layer.text,
      hidden: id === "studentName" ? draft.pieces.studentName?.hidden : undefined,
    };
    if (id === "headline") headline = layer.text;
  }
  return {
    ...draft, modelId, headline, edition: templateEdition, templateApplied: true,
    paletteLinks: { ...draft.paletteLinks, 3: draft.paletteLinks?.[0] ?? 0 },
    details: draft.details.filter(detail => detail.id !== "template-ornament"), pieces,
  };
}
