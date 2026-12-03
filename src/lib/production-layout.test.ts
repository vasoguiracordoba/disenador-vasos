import { expect, it } from "vitest";
import { createDefaultDraft } from "./design";
import { productionFolderName, productionNames, productionPixels, productionPoints } from "./production-layout";

it("genera una entrada por vaso y deja vacías las últimas cinco", () => {
  const names = Array.from({ length: 25 }, (_, index) => `alumno ${index + 1}`);
  const draft = { ...createDefaultDraft(), names: names.join("\n") };
  const sheets = productionNames(draft, 30);
  expect(sheets).toHaveLength(30);
  expect(sheets[0]).toBe("Alumno 1");
  expect(sheets[24]).toBe("Alumno 25");
  expect(sheets.slice(25)).toEqual(["", "", "", "", ""]);
});

it("rechaza pedidos con nombres sin ubicación o más nombres que vasos", () => {
  const draft = { ...createDefaultDraft(), names: "Ana\nMaría" };
  expect(() => productionNames(draft, 1)).toThrow("cantidad de vasos");
  expect(() => productionNames({ ...draft, pieces: { studentName: { hidden: true } } }, 2)).toThrow("Nombre del alumno");
});

it("usa la fecha local de Córdoba y el tamaño de la muestra", () => {
  expect(productionFolderName("Nombre  de Prueba", new Date("2026-12-02T02:30:00Z"))).toBe("01-12-2026 NOMBRE DE PRUEBA");
  expect(productionPixels).toEqual({ width: 2126, height: 1654 });
  expect(productionPoints.width * 2.54 / 72).toBeCloseTo(27);
  expect(productionPoints.height * 2.54 / 72).toBeCloseTo(21);
});
