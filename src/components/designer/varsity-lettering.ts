import type Konva from "konva";

const varsityProfiles = new Map([
  ["University", { thickness: .105, outline: false }],
  ["Athletic", { thickness: .085, outline: false }],
  ["College", { thickness: .065, outline: false }],
  ["Collegiate", { thickness: .092, outline: false }],
  ["Collegiate Outline", { thickness: .092, outline: true }],
]);

// Points within an accent's box, with its bottom edge closest to the letter.
const acute = [[.18, 1], [.49, 0], [1, 0], [.55, 1]];
const marks = new Map([
  ["\u0301", [acute]],
  ["\u0300", [acute.map(([x, y]) => [1 - x, y])]],
  ["\u0302", [[[0, 1], [.34, 0], [.66, 0], [1, 1], [.71, 1], [.5, .44], [.29, 1]]]],
  ["\u0303", [[[0, .88], [.16, .12], [.36, 0], [.66, .42], [.79, .3], [.84, 0], [1, .12],
    [.87, .88], [.66, 1], [.36, .58], [.21, .7], [.16, 1]]]],
  ["\u0308", [[[0, .1], [.35, .1], [.35, .9], [0, .9]], [[.65, .1], [1, .1], [1, .9], [.65, .9]]]],
]);

type Accent = { index: number; base: string; mark: string };

export function varsityLine(font: string, content: string) {
  if (!/[^\u0000-\u007F]/u.test(content)) return;
  const family = font.split(",")[0].trim().replace(/^["']|["']$/g, "");
  const profile = varsityProfiles.get(family);
  if (!profile) return;
  const accents: Accent[] = [];
  let text = "";
  for (const letter of content.normalize("NFC")) {
    const [base, mark, extra] = Array.from(letter.normalize("NFD"));
    if (mark && !extra && /^[a-z]$/i.test(base) && marks.has(mark)) {
      accents.push({ index: text.length, base, mark });
      text += base;
    } else {
      text += letter;
    }
  }
  return accents.length ? { text, accents, profile } : undefined;
}

export const accentClearance = .18;

/** The letter itself is drawn by the original font. Only the mark is drawn here. */
export function drawVarsityAccents(context: Konva.Context, line: NonNullable<ReturnType<typeof varsityLine>>,
  left: number, baseline: number, size: number, fill: string, stroke?: string, border = 0) {
  const { accents, profile, text } = line;
  context.save();
  context.setAttr("textAlign", "left");
  context.setAttr("lineJoin", "round");
  context.beginPath();
  for (const { index, base, mark } of accents) {
    const metrics = context.measureText(base);
    const advance = context.measureText(text.slice(0, index + 1)).width - metrics.width;
    const center = left + advance + (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2;
    const width = Math.min(size * .39, Math.max(size * .21,
      (metrics.actualBoundingBoxRight + metrics.actualBoundingBoxLeft) * .76));
    const height = size * (mark === "\u0303" ? profile.thickness * .94 : profile.thickness * 1.28);
    const top = baseline - metrics.actualBoundingBoxAscent - size * .045 - height;
    for (const polygon of marks.get(mark)!) {
      polygon.forEach(([x, y], index) => {
        const px = center + (x - .5) * width, py = top + y * height;
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      });
      context.closePath();
    }
  }
  if (stroke && border) {
    context.setAttr("strokeStyle", stroke);
    context.setAttr("lineWidth", (profile.outline ? size * .023 : 0) + border);
    context.stroke();
  }
  if (profile.outline) {
    context.setAttr("strokeStyle", fill);
    context.setAttr("lineWidth", size * .023);
    context.stroke();
  } else {
    context.setAttr("fillStyle", fill);
    context.fill();
  }
  context.restore();
}
