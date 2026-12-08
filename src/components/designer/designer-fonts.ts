import "@fontsource/archivo-black/latin-400.css";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/bricolage-grotesque/latin-400.css";
import "@fontsource/bricolage-grotesque/latin-700.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/cinzel/latin-400.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-700.css";
import "@fontsource/dm-serif-text/latin-400.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/ojuju/latin-400.css";
import "@fontsource/ojuju/latin-700.css";
import "@fontsource/rubik/latin-400.css";
import "@fontsource/rubik/latin-700.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "@fontsource/work-sans/latin-400.css";
import "@fontsource/work-sans/latin-700.css";
import "@fontsource/barlow-condensed/latin-400.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/courier-prime/latin-400.css";
import "@fontsource/courier-prime/latin-700.css";
import "./egresados-fonts.css";
import { artworkFonts } from "@/lib/artwork-fonts";
import { defaultPieceFont, orderedPieces, textKey, type DesignDraft } from "@/lib/design";

const loadableFonts = new Set<string>([
  ...artworkFonts.map(({family}) => family),
  "Barlow Condensed", "Playfair Display", "Courier Prime",
  "Archivo Black", "Barlow", "Bricolage Grotesque", "DM Sans", "Cinzel",
  "Cormorant Garamond", "DM Serif Text", "Instrument Serif", "Ojuju", "Rubik",
  "Space Mono", "Work Sans",
]);

export function localCanvasFont(font: string | undefined) {
  const family = font?.split(",")[0]?.trim();
  return family && loadableFonts.has(family) ? family : undefined;
}

const canvasFonts = new Map<string, Promise<boolean>>();
export const readyCanvasFonts = new Set<string>();

export function loadCanvasFont(font: string) {
  const cached = canvasFonts.get(font);
  if (cached) return cached;
  const pending = Promise.allSettled([400, 700].map(weight =>
    document.fonts.load(weight + ' 16px "' + font + '"')
  )).then(results => {
    const ready = results.every(result => result.status === "fulfilled" && result.value.length > 0);
    if (ready) readyCanvasFonts.add(font);
    else canvasFonts.delete(font);
    return ready;
  });
  canvasFonts.set(font, pending);
  return pending;
}

export async function loadArtworkFonts(draft: DesignDraft) {
  const fonts = new Set(orderedPieces(draft, false).flatMap(id => {
    const key = textKey(id);
    if (!key) return [];
    const font = localCanvasFont(draft.pieces[id]?.font ?? defaultPieceFont(key, draft.edition));
    return font ? [font] : [];
  }));
  const pending = [...fonts].filter(font => !readyCanvasFonts.has(font));
  if (!pending.length) return;
  const loaded = await Promise.all(pending.map(loadCanvasFont));
  const failed = pending.find((_, index) => !loaded[index]);
  if (failed) throw new Error(`No pudimos cargar la fuente ${failed}. Volvé a intentar.`);
  // The canvas repaints after React applies the loaded fonts.
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
