// Lateral cut lines in the editor's 720 × 560 coordinate system.
export const sideMargin = 24 / 720;
export const sheetHeight = 21;
export const fold = 1;
export const foldMargin = fold / sheetHeight;
export const sheetWidth = 27;
const bareWidth = 5;
export const circumference = sheetWidth + bareWidth;
export const radius = circumference / (2 * Math.PI);
export const outerHeight = sheetHeight - 2 * fold;
export const printAngle = sheetWidth / radius;
export const printStart = -Math.PI / 2 + bareWidth / (2 * radius);

export function printStrip(width: number) {
  // Never sample a pixel straddling the cut, including at fractional display scales.
  const inset = Math.ceil(width * sideMargin);
  return { x: inset, width: Math.max(0, width - 2 * inset) };
}

export function drawCupFace(
  artwork: HTMLCanvasElement, context: CanvasRenderingContext2D,
  face: number, width: number, height: number, offset = 0, trimmed = false,
) {
  const strip = trimmed ? { x: 0, width: artwork.width } : printStrip(artwork.width);
  if (!strip.width || !artwork.height) return;
  context.fillStyle = "#fff";
  context.fillRect(offset, 0, width, height);
  for (let x = 0; x < width; x++) {
    const angle = face * Math.PI + Math.asin(2 * (x + .5) / width - 1);
    const u = (angle - printStart) / printAngle;
    if (u >= 0 && u < 1) {
      context.drawImage(artwork, strip.x + Math.floor(u * strip.width), foldMargin * artwork.height,
        1, (1 - 2 * foldMargin) * artwork.height, offset + x, 0, 1, height);
    } else {
      context.fillStyle = "#a8acaf";
      context.fillRect(offset + x, 0, 1, height);
    }
  }
}
