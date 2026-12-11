import { orderNamesDraft } from "./design";
import { describe, expect, it } from "vitest";
import { createDefaultDraft, getNames, hasStudentNamePlacement, isContactComplete, orderedPieces, parseStoredDraft, publicArtworkSchema } from "./design";
import { contactPhoneFields, internationalContactPhone, queryContactPhoneFields } from "./contact-phone";
import { composeReconstructedDraft } from "./reference-design";
import { applyTemplate, templates } from "./templates";
import { modelVector } from "./model-vectors";

describe("design draft", () => {
  it("falls back safely when stored JSON is invalid", () => {
    expect(parseStoredDraft("not-json")).toEqual(createDefaultDraft());
  });

  it("uses the new promo year at midnight in Córdoba", () => {
    expect(createDefaultDraft(new Date("2027-01-01T02:59:59Z")).headline).toBe("PROMO 26");
    expect(createDefaultDraft(new Date("2027-01-01T03:00:00Z")).headline).toBe("PROMO 27");
  });

  it("round-trips all 23 catalog models without changing historical geometry", () => {
    const previous = parseStoredDraft(JSON.stringify({ ...createDefaultDraft(), edition: 4, templateApplied: true }));
    expect(previous.edition).toBe(4);
    expect(modelVector("base-1-0", 1, 0, previous.edition)?.label).not.toEqual(
      modelVector("base-1-0", 1, 0, 5)?.label,
    );
    expect(templates).toHaveLength(23);
    templates.forEach((_, index) => {
      const draft = applyTemplate(createDefaultDraft(), index + 1);
      expect(parseStoredDraft(JSON.stringify(draft))).toEqual(draft);
      expect(publicArtworkSchema.parse(draft).edition).toBe(5);
      expect(orderedPieces(draft, false)).toContain("studentName");
    });
    expect(modelVector("base-1-1", 1, 0, 5)?.slot).toBe(1);
    expect(modelVector("base-1-1", 1, 1, 5)?.slot).toBe(4);
    const nextPromo = { ...createDefaultDraft(), promoYear: "27" };
    expect(applyTemplate(nextPromo, 12).pieces["slogan:template-year-1"].text).toBe("XXVII");
    expect(applyTemplate(nextPromo, 13).pieces["slogan:template-year-2"].text).toBe("7");
  });

  it("renders only imported or explicitly placed pieces for a reference design", () => {
    const draft = composeReconstructedDraft("photo", "#334455");
    draft.additionalColors.push("#ffffff");
    draft.pieces["base-1-0:copy"] = { color: "#ffffff" };
    expect(hasStudentNamePlacement(draft)).toBe(false);
    expect(orderedPieces(draft, true)).toEqual(["logo:photo"]);
    expect(orderedPieces({ ...publicArtworkSchema.parse(draft), names: "", customerName: "", customerPhone: "" }, false)).toEqual([]);
    draft.studentName = "Ana";
    draft.pieces.studentName = { hidden: false };
    expect(hasStudentNamePlacement(draft)).toBe(true);
    expect(orderedPieces(draft, true)).toEqual(["studentName", "logo:photo"]);
  });

  it("counts names separated by commas or lines", () => {
    expect(getNames("Ana, Juan\n Sol")).toEqual(["Ana", "Juan", "Sol"]);
    expect(getNames("maria, jOSE   MARIA\nÁLVARO núÑEZ")).toEqual(["Maria", "Jose Maria", "Álvaro Núñez"]);
  });

  it("requires a usable name and phone", () => {
    expect(isContactComplete({ ...createDefaultDraft(), customerName: "Ana", customerPhone: "351 555 1212" })).toBe(true);
    expect(isContactComplete(createDefaultDraft())).toBe(false);
  });

  it("restores local and international WhatsApp numbers and combines the selected prefix", () => {
    expect(contactPhoneFields("351 555 1212")).toEqual({ country: "AR", number: "351 555 1212" });
    expect(contactPhoneFields("+56 9 6123 4567")).toEqual({ country: "CL", number: "961234567" });
    expect(internationalContactPhone("9 351 555 1212", "AR")).toBe("+5493515551212");
    expect(internationalContactPhone("9 6123 4567", "CL")).toBe("+56961234567");
    expect(internationalContactPhone("123", "AR")).toBeUndefined();
  });

  it("recognizes country codes in URLs without losing digits from an incomplete or invalid national number", () => {
    expect(queryContactPhoneFields("933515550123")).toEqual({ country: "AF", number: "3515550123" });
    expect(queryContactPhoneFields("+933515550123")).toEqual({ country: "AF", number: "3515550123" });
    expect(queryContactPhoneFields("5493515550123")).toEqual({ country: "AR", number: "93515550123" });
    expect(queryContactPhoneFields("3515550123")).toEqual({ country: "AR", number: "3515550123" });
  });
});


it("mantiene detalles individuales al pegar una lista que repite nombres", () => {
  const names = orderNamesDraft([], "1- ⚽mariano\n2- mariano 💜\n3- Ana Paula");
  expect(names.submitted).toBe("Mariano\nMariano\nAna Paula");
  expect(names.nameDetails).toEqual([
    { kind: "emoji", position: "before", symbol: "⚽" },
    { kind: "emoji", position: "after", symbol: "💜" },
    null,
  ]);
});
