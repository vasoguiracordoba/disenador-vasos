// Keep stored family names stable when labels in the selector change.
export const artworkFonts = [
  { family: "Mollie Rocky", label: "Mollie Rocky" },
  { family: "Great Vibes", label: "Caligrafía" },
  { family: "Permanent Marker", label: "Pincel" },
  { family: "University", label: "University" },
  { family: "Athletic", label: "Athletic" },
  { family: "College", label: "College" },
  { family: "Collegiate", label: "Collegiate" },
  { family: "Collegiate Outline", label: "Collegiate Outline" },
  { family: "Graduate", label: "Graduate" },
  { family: "Impact", label: "Impact" },
  { family: "Arciform", label: "Redonda" },
  { family: "Brighten", label: "Manuscrita" },
  { family: "Madrid", label: "Madrid" },
  { family: "Bungee", label: "Bungee" },
  { family: "Clarendon", label: "Clarendon" },
  { family: "Old English", label: "Gótica" },
  { family: "Times New Roman", label: "Clásica" },
  { family: "Joe College", label: "Joe College Serif" },
] as const;

export const freeTextFont = "Arciform";
export const referenceFonts = { bold: "Bungee", condensed: "Impact", serif: "Times New Roman" } as const;

const companionFonts: Readonly<Record<string, string>> = {
  "Mollie Rocky": "DM Serif Text",
  University: "Bungee",
  Athletic: "Graduate",
  College: "Barlow Condensed",
  Collegiate: "Graduate",
  "Collegiate Outline": "Bungee Outline",
  Arciform: "Bricolage Grotesque",
  Brighten: "Great Vibes",
  Clarendon: "DM Serif Text",
  "Old English": "Times New Roman",
};

const extendedFallback = "Bricolage Grotesque";

export function artworkCompanionFonts(family: string) {
  const companion = Object.hasOwn(companionFonts, family) ? companionFonts[family] : undefined;
  return [...new Set([companion, extendedFallback])]
    .filter((font): font is string => font !== undefined && font !== family);
}

export function artworkFontStack(font: string) {
  const [family, ...fallbacks] = font.split(",").map(name => name.trim());
  return [...new Set([family, ...artworkCompanionFonts(family), ...fallbacks, "sans-serif"])]
    .map(name => name.includes(" ") && !name.includes('"') && !name.includes("'") ? '"' + name + '"' : name)
    .join(", ");
}
