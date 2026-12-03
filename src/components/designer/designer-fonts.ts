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

export const bundledFonts = ["Barlow Condensed", "Playfair Display", "Courier Prime"];

export const additionalFonts = new Set([
  "Archivo Black", "Barlow", "Bricolage Grotesque", "DM Sans", "Cinzel",
  "Cormorant Garamond", "DM Serif Text", "Instrument Serif", "Ojuju", "Rubik",
  "Space Mono", "Work Sans",
]);

const canvasFonts = new Map<string, Promise<void>>();

export function loadCanvasFont(font: string) {
  const cached = canvasFonts.get(font);
  if (cached) return cached;
  const pending = Promise.allSettled([400, 700].map(weight =>
    document.fonts.load(weight + ' 16px "' + font + '"')
  )).then(results => {
    if (results.some(result => result.status === "rejected" || !result.value.length)) canvasFonts.delete(font);
  });
  canvasFonts.set(font, pending);
  return pending;
}
