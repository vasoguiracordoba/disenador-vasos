export const productionComboLabels = {
  lente: "Lente",
  tiro: "Tiro",
  lente_y_tiro: "Lente y Tiro",
} as const;

export type ProductionCombo = keyof typeof productionComboLabels;
