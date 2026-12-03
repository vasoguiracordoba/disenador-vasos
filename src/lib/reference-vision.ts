import { z } from "zod";
import { referenceModel } from "./reference-design";

export async function requestReferenceVision(image: string, instructions: string, output: z.ZodType,
  name: string, apiKey: string, signal: AbortSignal,
  { maxOutputTokens = 2600, detail = "high" }: { maxOutputTokens?: number; detail?: "high" | "original" } = {}) {
  const schema = z.toJSONSchema(output, { target: "draft-7" });
  delete schema.$schema;
  return fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: referenceModel,
      store: false,
      reasoning: { effort: "none" },
      instructions,
      input: [{ role: "user", content: [{ type: "input_image", image_url: image, detail }] }],
      max_output_tokens: maxOutputTokens,
      text: { format: { type: "json_schema", name, strict: true, schema } },
    }),
    signal,
    cache: "no-store",
  });
}

export async function readReferenceVision(response: Response) {
  const result = await response.json() as {
    status?: string;
    incomplete_details?: { reason?: string };
    output?: { content?: { type: string; text?: string }[] }[];
  };
  const content = result.output?.flatMap(item => item.content ?? []);
  return {
    refused: content?.some(item => item.type === "refusal"),
    filtered: result.incomplete_details?.reason === "content_filter",
    incompleteReason: result.incomplete_details?.reason,
    output: result.status === "completed" ? content?.find(item => item.type === "output_text")?.text : undefined,
  };
}
