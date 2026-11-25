import { describe, expect, it } from "vitest";
import { createDefaultDraft, getNames, isContactComplete, parseStoredDraft } from "./design";

describe("design draft", () => {
  it("falls back safely when stored JSON is invalid", () => {
    expect(parseStoredDraft("not-json")).toEqual(createDefaultDraft());
  });

  it("uses the new promo year at midnight in Córdoba", () => {
    expect(createDefaultDraft(new Date("2027-01-01T02:59:59Z")).headline).toBe("PROMO 26");
    expect(createDefaultDraft(new Date("2027-01-01T03:00:00Z")).headline).toBe("PROMO 27");
  });

  it("counts names separated by commas or lines", () => {
    expect(getNames("Ana, Juan\n Sol")).toEqual(["Ana", "Juan", "Sol"]);
  });

  it("requires a usable name and phone", () => {
    expect(isContactComplete({ ...createDefaultDraft(), customerName: "Ana", customerPhone: "351 555 1212" })).toBe(true);
    expect(isContactComplete(createDefaultDraft())).toBe(false);
  });
});
