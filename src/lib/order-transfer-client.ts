import { inlineTransferBytes, transferCustomerHeader, transferHeader, transferPartBytes } from "./order-transfer-parts";

type TransferOptions = {
  method: "POST" | "PATCH";
  headers: HeadersInit;
  body: Blob | string;
  customerCode?: string;
};

export async function sendOrderPayload(endpoint: string, options: TransferOptions) {
  const payload = typeof options.body === "string" ? new Blob([options.body]) : options.body;
  if (payload.size <= inlineTransferBytes) return fetch(endpoint, options);

  const headers = new Headers(options.headers);
  if (options.customerCode) headers.set(transferCustomerHeader, options.customerCode);
  headers.set("x-transfer-method", options.method);
  headers.set("x-transfer-size", String(payload.size));
  const reservation = await fetch(endpoint, { method: "PUT", headers });
  if (!reservation.ok) return reservation;
  const { id, parts } = await reservation.json() as { id: string; parts: string[] };
  if (parts.length !== Math.ceil(payload.size / transferPartBytes)) throw new Error("No pudimos preparar todas las partes de la carga.");

  for (const [index, location] of parts.entries()) {
    const start = index * transferPartBytes;
    const part = payload.slice(start, start + transferPartBytes);
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(location, {
        method: "PUT", body: part, headers: { "Content-Type": "application/octet-stream", "x-upsert": "false" },
        credentials: "omit", referrerPolicy: "no-referrer",
      }).catch(() => null);
      if (response?.ok) break;
      const code = response && await response.json().catch(() => null);
      // A retry may find a part that arrived before the connection dropped.
      if (attempt > 0 && /^(Duplicate|KeyAlreadyExists|ResourceAlreadyExists|already_exists)$/i.test(code?.code ?? code?.error ?? "")) break;
      if (attempt >= 2 || (response && response.status < 500 && response.status !== 429)) {
        throw new Error("No pudimos subir el archivo. Revisá la conexión y volvé a intentar.");
      }
    }
  }

  const finalHeaders = new Headers(options.headers);
  if (options.customerCode) finalHeaders.set(transferCustomerHeader, options.customerCode);
  finalHeaders.set(transferHeader, id);
  return fetch(endpoint, { method: options.method, headers: finalHeaders });
}
