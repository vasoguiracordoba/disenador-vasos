// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { sendOrderPayload } from "./order-transfer-client";
import { inlineTransferBytes, transferPartBytes } from "./order-transfer-parts";

afterEach(() => vi.unstubAllGlobals());

test("sends a small order as a normal request", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await sendOrderPayload("/api/designs", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith("/api/designs", expect.objectContaining({ method: "POST", body: "{}" }));
});

test("uploads a large PDF in parts and sends only a reference to finalize", async () => {
  const urls = ["https://storage.example.test/first", "https://storage.example.test/second"];
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "transfer-id", parts: urls }))
    .mockRejectedValueOnce(new Error("connection interrupted"))
    .mockResolvedValueOnce(Response.json({ code: "ResourceAlreadyExists" }, { status: 409 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ fileId: "drive-file" }));
  vi.stubGlobal("fetch", fetcher);
  const endpoint = "/api/admin/production/order-id";
  const response = await sendOrderPayload(endpoint, { method: "POST",
    headers: { Authorization: "Bearer admin", "X-Order-Revision": "revision" },
    body: new Blob([new Uint8Array(transferPartBytes + 32)]) });
  expect(response.ok).toBe(true);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([endpoint, urls[0], urls[0], urls[1], endpoint]);
  for (const [, request] of fetcher.mock.calls.slice(1, 4)) {
    expect(new Headers(request.headers).has("authorization")).toBe(false);
  }
  expect(fetcher.mock.calls[1][1].body.size).toBe(transferPartBytes);
  expect(fetcher.mock.calls[3][1].body.size).toBe(32);
  const final = fetcher.mock.calls[4][1];
  expect(final.body).toBeUndefined();
  expect(new Headers(final.headers).get("x-order-transfer")).toBe("transfer-id");
  expect(new Headers(final.headers).get("x-order-revision")).toBe("revision");
});

test("does not finalize an incomplete upload", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "transfer-id", parts: ["https://storage.example.test/part"] }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(sendOrderPayload("/api/designs", { method: "POST", headers: {},
    body: new Blob([new Uint8Array(inlineTransferBytes + 1)]) })).rejects.toThrow("No pudimos subir el archivo.");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
