import { z } from "zod";
import { emojiArtworkUrl } from "./emoji-artwork";
import { teamArtworkUrl, teamOptions } from "./team-catalog";

const emojiPattern = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const segments = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("es", { granularity: "grapheme" }) : undefined;
const graphemes = (value: string) => segments ? Array.from(segments.segment(value), part => part.segment) : Array.from(value);

export function isNameEmoji(value: string) {
  return emojiPattern.test(value) && graphemes(value).length === 1;
}

export const nameDetailSchema = z.strictObject({
  kind: z.enum(["emoji", "team"]),
  symbol: z.string().min(1).max(64),
  position: z.enum(["before", "after"]),
}).refine(detail => detail.kind === "team" ? Boolean(teamArtworkUrl(detail.symbol)) : isNameEmoji(detail.symbol) &&
  Array.from(detail.symbol).length <= 12 && !/[\r\n,;]/u.test(detail.symbol));

export type NameDetail = z.infer<typeof nameDetailSchema>;
export type NameRow = { name: string; detail?: NameDetail };

export function nameDetailImage(detail: NameDetail) {
  return detail.kind === "team" ? teamArtworkUrl(detail.symbol) : emojiArtworkUrl(detail.symbol);
}

export function nameDetailLabel(detail: NameDetail) {
  return detail.kind === "team" ? teamOptions.find(([, symbol]) => symbol === detail.symbol)?.[0] ?? "Escudo" : detail.symbol;
}

export function nameRowLabel(row: NameRow) {
  if (!row.detail) return row.name;
  const label = nameDetailLabel(row.detail);
  const mark = row.detail.kind === "team" ? `[${label}]` : label;
  return row.detail.position === "before" ? `${mark} ${row.name}` : `${row.name} ${mark}`;
}

export function splitNameDetail(value: string): NameRow {
  const glyphs = graphemes(value.trim());
  for (const position of ["before", "after"] as const) {
    const symbol = position === "before" ? glyphs[0] : glyphs.at(-1);
    if (!symbol || !isNameEmoji(symbol)) continue;
    const name = (position === "before" ? glyphs.slice(1) : glyphs.slice(0, -1)).join("").trim();
    if (name) return { name, detail: { kind: "emoji", symbol, position } };
  }
  return { name: value };
}

export function rowsWithDetails(names: string[], details?: (NameDetail | null)[] | null): NameRow[] {
  return names.map((name, index) => details?.[index] ? { name, detail: details[index] } : splitNameDetail(name));
}

export function detailsFromRows(rows: NameRow[]) {
  return rows.some(row => row.detail) ? rows.map(row => row.detail ?? null) : undefined;
}
