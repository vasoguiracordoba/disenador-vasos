export function orderReference(number: number) {
  return `VG-${number}`;
}

export function orderNumber(reference: string) {
  const digits = /^(?:VG-)?([1-9]\d{0,9})$/i.exec(reference.trim())?.[1];
  const number = Number(digits);
  return number <= 2147483647 ? number : undefined;
}

export const orderUuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function parsePublicDesignCode(input: string) {
  const number = orderNumber(input);
  if (number !== undefined) return { code: orderReference(number), column: "order_number" as const, value: number };

  const code = input.trim().toUpperCase();
  const match = /^VG-([A-F0-9]{8})([A-F0-9]{4})(4[A-F0-9]{3})([89AB][A-F0-9]{3})([A-F0-9]{12})$/.exec(code);
  return match ? { code, column: "id" as const, value: match.slice(1).join("-").toLowerCase() } : null;
}

export function publicDesignHref(code: string) {
  return "/ver-diseno?codigo=" + encodeURIComponent(code);
}
