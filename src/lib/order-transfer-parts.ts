export const transferPartBytes = 4 * 1024 * 1024;
export const inlineTransferBytes = 3 * 1024 * 1024;
export const transferHeader = "x-order-transfer";
export const transferCustomerHeader = "x-transfer-customer";
export const transferBucket = "order-transfers";

export function transferPaths(id: string, size: number) {
  return Array.from({ length: Math.ceil(size / transferPartBytes) }, (_, index) => `${id}/${index}.bin`);
}
