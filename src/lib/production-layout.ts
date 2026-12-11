import { rowsWithDetails } from "./name-details";
import { getNames, hasStudentNamePlacement, isCupQuantity, type DesignDraft } from "./design";
import { sheetWidth, sheetHeight } from "./print-layout";

export const productionPixels = { width: 2126, height: 1654 };
export const productionPoints = { width: sheetWidth * 72 / 2.54, height: sheetHeight * 72 / 2.54 };
export const maxProductionPdfBytes = 60 * 1024 * 1024;

export function productionNames(draft: DesignDraft, quantity: number) {
  const names = getNames(draft.names);
  if (!isCupQuantity(quantity, names.length)) throw new Error("La cantidad de vasos debe cubrir todos los nombres.");
  if (names.length && !hasStudentNamePlacement(draft)) throw new Error("Ubicá el texto Nombre del alumno en el editor antes de exportar.");
  return Array.from({ length: quantity }, (_, index) => names[index] ?? "");
}

export function productionNameRows(draft: DesignDraft, quantity: number) {
  const pages = productionNames(draft, quantity);
  return rowsWithDetails(pages, draft.nameDetails);
}

export function productionFolderName(name: string, date: Date) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Argentina/Cordoba", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date).replaceAll("/", "-");
  return formatted + " " + name.trim().replace(/\s+/gu, " ").toLocaleUpperCase("es-AR");
}
