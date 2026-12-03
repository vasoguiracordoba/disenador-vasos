export const customerEditableStatuses = ["solicitado", "en_revision"] as const;

export function customerCanEditStatus(status: string) {
  return customerEditableStatuses.some(value => value === status);
}

export function customerEditApi(code: string) {
  return "/api/designs/edit/" + encodeURIComponent(code);
}
