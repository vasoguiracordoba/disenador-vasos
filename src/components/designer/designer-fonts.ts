import "@fontsource/archivo-black/latin-400.css";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/bricolage-grotesque/latin-400.css";
import "@fontsource/bricolage-grotesque/latin-700.css";
import "@fontsource/bricolage-grotesque/latin-ext-400.css";
import "@fontsource/bricolage-grotesque/latin-ext-700.css";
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
import { artworkCompanionFonts, artworkFonts } from "@/lib/artwork-fonts";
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
const readyCanvasFonts = new Set<string>();
// The samples cover the Latin and Latin Extended faces that can be used together.
const extendedSample = "Ññ Áá Éé Íí Óó Úú Üü ¡¿ çã ºª € — Ő Ł Œ Ș Ž";

export function needsExtendedFont(text: string) {
  return /[^\u0000-\u007F]/u.test(text);
}

function canvasFontKey(font: string, extended: boolean) {
  return extended ? font + ":extended" : font;
}

export function isCanvasFontReady(font: string, extended: boolean) {
  return readyCanvasFonts.has(canvasFontKey(font, extended));
}

export function loadCanvasFont(font: string, extended = false) {
  const key = canvasFontKey(font, extended);
  const cached = canvasFonts.get(key);
  if (cached) return cached;
  const primary = [400, 700].map(weight => document.fonts.load(weight + ' 16px "' + font + '"', "A"));
  const supplement = extended ? [font, ...artworkCompanionFonts(font)].flatMap(family =>
    [400, 700].map(weight => document.fonts.load(weight + ' 16px "' + family + '"', extendedSample))
  ) : [];
  const pending = Promise.all([...primary, ...supplement]).then(results => {
    const ready = results.slice(0, primary.length).every(faces => faces.length > 0);
    if (ready) readyCanvasFonts.add(key);
    else canvasFonts.delete(key);
    return ready;
  }, () => {
    canvasFonts.delete(key);
    return false;
  });
  canvasFonts.set(key, pending);
  return pending;
}

export async function loadArtworkFonts(draft: DesignDraft, printedNames: readonly string[] = []) {
  const fonts = new Map<string, boolean>();
  const extendedNames = printedNames.some(needsExtendedFont);
  for (const id of orderedPieces(draft, false)) {
    const key = textKey(id);
    if (!key) continue;
    const piece = draft.pieces[id];
    const font = localCanvasFont(piece?.font ?? defaultPieceFont(key, draft.edition));
    if (!font) continue;
    const extended = needsExtendedFont(piece?.text ?? draft[key]) || (id === "studentName" && extendedNames);
    fonts.set(font, Boolean(fonts.get(font) || extended));
  }
  const pending = [...fonts].filter(([font, extended]) => !isCanvasFontReady(font, extended));
  if (!pending.length) return;
  const loaded = await Promise.all(pending.map(([font, extended]) => loadCanvasFont(font, extended)));
  const failed = pending.find((_, index) => !loaded[index]);
  if (failed) throw new Error(`No pudimos cargar la fuente ${failed[0]}. Volvé a intentar.`);
  // The canvas repaints after React applies the loaded fonts.
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
