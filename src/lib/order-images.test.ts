// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { deleteOrderImage, getOrderImage, putOrderImage } from "./order-images";

const path = "order/design.layers.json";
const bytes = new TextEncoder().encode("{}");
const fetchStorage = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ORDER_STORAGE_PROVIDER", "supabase");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://storage.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.stubGlobal("fetch", fetchStorage);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("uploads editable layers to the private bucket and preserves create-only semantics", async () => {
  fetchStorage.mockResolvedValueOnce(Response.json({ Key: "finished-designs/" + path }));
  await putOrderImage(path, bytes, true, "application/json");
  const [url, options] = fetchStorage.mock.calls[0];
  expect(String(url)).toContain("/storage/v1/object/finished-designs/" + path);
  expect(new Headers(options?.headers).get("x-upsert")).toBe("false");

  fetchStorage.mockResolvedValueOnce(Response.json({ code: "ResourceAlreadyExists" }, { status: 409 }));
  await expect(putOrderImage(path, bytes, true, "application/json")).resolves.toBeUndefined();
});

test("reads and removes layers, and distinguishes a missing object from a service failure", async () => {
  fetchStorage.mockResolvedValueOnce(new Response(bytes));
  expect(await new Response(await getOrderImage(path)).text()).toBe("{}");
  fetchStorage.mockResolvedValueOnce(Response.json({ code: "NoSuchKey" }, { status: 404 }));
  await expect(getOrderImage(path)).resolves.toBeNull();
  fetchStorage.mockResolvedValueOnce(Response.json({ code: "InternalError" }, { status: 500 }));
  await expect(getOrderImage(path)).rejects.toMatchObject({ code: "InternalError" });
  fetchStorage.mockResolvedValueOnce(Response.json([]));
  await deleteOrderImage(path);
  expect(fetchStorage.mock.calls.at(-1)?.[1]?.method).toBe("DELETE");
});
