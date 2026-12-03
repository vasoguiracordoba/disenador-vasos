export const orderStatuses = [
  { value: "solicitado", label: "Solicitado", icon: "Solicitado" },
  { value: "en_produccion", label: "En producción", icon: "Producción" },
  { value: "completado", label: "Completado", icon: "Confirmado" },
  { value: "en_revision", label: "En revisión", icon: "Buscar" },
] as const;

export type OrderStatus = (typeof orderStatuses)[number]["value"];
export const privateOrderDraft = "borrador";
export type StoredOrderStatus = OrderStatus | typeof privateOrderDraft;

export function isProtectedOrder(status: string) {
  return status === "en_produccion" || status === "completado";
}

export function canDeleteOrder(status: string) {
  return status !== "en_produccion";
}

export function canSelectOrderStatus(current: StoredOrderStatus, next: OrderStatus) {
  if (current === next) return true;
  if (current === "completado") return false;
  if (current === "en_produccion") return next === "completado";
  return next !== "en_produccion";
}

export function orderStatusInfo(status: StoredOrderStatus) {
  return orderStatuses.find(item => item.value === status) ?? orderStatuses[3];
}

export function orderStatusSearch(query: string): OrderStatus | undefined {
  const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
  const search = normalize(query);
  return orderStatuses.find(({ label }) => {
    const normalized = normalize(label);
    return search === normalized || search === normalized.replace(/^en /, "");
  })?.value;
}
