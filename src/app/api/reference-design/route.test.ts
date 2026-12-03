// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

vi.mock("@/lib/image-processing/validation", async () => import("../../../lib/image-processing/validation"));
vi.mock("@/lib/reference-design", async () => import("../../../lib/reference-design"));
vi.mock("@/lib/reference-reconstruction", async () => import("../../../lib/reference-reconstruction"));
vi.mock("@/lib/reference-layer-plan", async () => import("../../../lib/reference-layer-plan"));
vi.mock("@/lib/reference-vision", async () => import("../../../lib/reference-vision"));
vi.mock("@/lib/reference-content", async () => import("../../../lib/reference-content"));

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xd9]);
const submit = (mode: "reconstruct" | "layers" = "reconstruct") => POST(new Request("http://localhost/api/reference-design", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ image: "data:image/jpeg;base64," + jpeg.toString("base64"), mode }),
}));
const decision = (value: string) => Response.json({
  status: "completed",
  output: [{ content: [{ type: "output_text", text: JSON.stringify({ decision: value }) }] }],
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("reference design content review", () => {
  it.each(["reconstruct", "layers"] as const)("blocks an inappropriate reference before running %s", async mode => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValueOnce(decision("blocked"));
    vi.stubGlobal("fetch", fetchMock);
    const response = await submit(mode);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "inappropriate_reference" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/v1\/responses$/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).store).toBe(false);
  });

  it("halts when the photo could not be verified", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("timeout"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await submit()).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(["allowed", "blocked"])("checks that the reconstructed garment artwork omits the model (%s)", async result => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(decision("garment"))
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: "iVBORw0KGgo" }] }))
      .mockResolvedValueOnce(decision(result))
      .mockResolvedValueOnce(Response.json({ status: "incomplete" }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await submit();
    expect(response.status).toBe(result === "allowed" ? 200 : 422);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).prompt).toContain("Omit the model");
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).instructions).toContain("no depiction of the model");
    expect(await response.json()).toEqual(result === "allowed" ? {
      artwork: "data:image/png;base64,iVBORw0KGgo", layerStatus: "unavailable",
    } :
      { message: expect.stringContaining("incluye a la persona") });
  });
});

it("requests detailed contours and rotated text after reconstructing a reference", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_REFERENCE_IMAGE_QUALITY", "high");
  const artwork = "data:image/png;base64,iVBORw0KGgo";
  const box = { x: 100, y: 250, width: 200, height: 300 };
  const plan = {
    background: "detailed", baseColor: "#1166aa",
    objects: [{ label: "Escudo", box, outline: [{ x:100, y:250 }, { x:300, y:250 }, { x:200, y:550 }] }],
    texts: [{ text: "PROMO", color: "#ffffff", font: "bold", orientation: "vertical", rotation: -90, box }],
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(decision("allowed"))
    .mockResolvedValueOnce(Response.json({ data: [{ b64_json: artwork.split(",")[1] }] }))
    .mockResolvedValueOnce(Response.json({
      status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(plan) }] }],
    }));
  vi.stubGlobal("fetch", fetchMock);
  const response = await submit();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ artwork, plan });
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ quality: "high", n: 1 });
  expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({
    max_output_tokens: 16_000,
    input: [{ content: [{ type: "input_image", image_url: artwork, detail: "original" }] }],
    text: { format: { type: "json_schema", strict: true } },
  });
});

it("streams a reconstruction larger than the standard Function response limit", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  const png = "iVBORw0KGgo" + "A".repeat(5_000_001);
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(decision("allowed"))
    .mockResolvedValueOnce(Response.json({ data: [{ b64_json: png }] }))
    .mockResolvedValueOnce(Response.json({ status: "incomplete" })));
  const response = await submit();
  expect(response.status).toBe(200);
  expect(response.headers.has("content-length")).toBe(false);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let chunks = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    chunks++;
    body += decoder.decode(part.value, { stream: true });
  }
  expect(chunks).toBeGreaterThan(1);
  expect(JSON.parse(body + decoder.decode())).toEqual({
    artwork: "data:image/png;base64," + png, layerStatus: "unavailable",
  });
});
