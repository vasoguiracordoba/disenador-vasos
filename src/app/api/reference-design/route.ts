import { z } from "zod";
import { validateUpload } from "@/lib/image-processing/validation";
import { maxReferenceBytes, referenceInstructions, referenceProposal } from "@/lib/reference-design";
import { reconstructReference } from "@/lib/reference-reconstruction";
import { layerInstructions, referenceVisionLayerPlan } from "@/lib/reference-layer-plan";
import { readReferenceVision, requestReferenceVision } from "@/lib/reference-vision";
import { garmentOnly, isReferenceSafetyError, reviewReferenceContent } from "@/lib/reference-content";

export const maxDuration = 180;

const maxBodyBytes = Math.ceil(maxReferenceBytes / 3) * 4 + 100;
const payload = z.strictObject({
  image: z.string().startsWith("data:image/jpeg;base64,"),
  mode: z.enum(["reconstruct", "layers"]).default("reconstruct")
});

// Bound usage and concurrency within this server instance.
const usage = { day: "", attempts: 0, reconstructions: 0, pending: 0 };
const perDay = 50;

const noStore = { "Cache-Control": "no-store" };
const problem = (message: string, status: number) => Response.json({ message }, { status, headers: noStore });
const inappropriate = () => Response.json({
  code: "inappropriate_reference",
  message: "La foto es inapropiada e infringe las normas del diseñador. Elegí otra referencia.",
}, { status: 422, headers: noStore });
const reviewUnavailable = () => problem("No pudimos verificar la foto o es inapropiada. Volvé a intentar o elegí otra referencia.", 503);

function reconstructionResponse(result: { artwork: string; plan?: unknown; layerStatus?: "unavailable" }) {
  // Keep the response format while streaming the PNG data, without persisting the reference or its result.
  const { artwork, ...metadata } = result;
  const prefix = JSON.stringify(metadata).slice(0, -1) + ',"artwork":"';
  let offset = 0;
  const stream = new ReadableStream<string>({
    start(controller) { controller.enqueue(prefix); },
    pull(controller) {
      if (offset === artwork.length) {
        controller.enqueue('"}');
        controller.close();
        return;
      }
      const end = Math.min(offset + 64 * 1024, artwork.length);
      controller.enqueue(artwork.slice(offset, end));
      offset = end;
    },
  });
  return new Response(stream.pipeThrough(new TextEncoderStream()), {
    headers: { ...noStore, "Content-Type": "application/json" },
  });
}

async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return problem("La extracción con IA todavía no está configurada.", 503);
  if (request.headers.get("sec-fetch-site") === "cross-site") return problem("Solicitud fuera del diseñador.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return problem("Enviá una referencia JPEG.", 415);

  let input: z.infer<typeof payload>;
  try {
    const raw = await readBody(request);
    if (raw === null) return problem("La referencia supera el máximo de 2 MB.", 413);
    input = payload.parse(JSON.parse(raw));
    const encoded = input.image.slice("data:image/jpeg;base64,".length);
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length > maxReferenceBytes || bytes.toString("base64") !== encoded ||
      await validateUpload(new File([bytes], "referencia.jpg", { type: "image/jpeg" })) !== "image/jpeg") {
      return problem("El recorte de la foto no es válido.", 400);
    }
  } catch {
    return problem("El recorte de la foto no es válido.", 400);
  }

  const day = new Date().toISOString().slice(0, 10);
  if (usage.day !== day) {
    usage.day = day;
    usage.attempts = 0;
    usage.reconstructions = 0;
  }
  if (usage.attempts >= perDay) return problem("Se alcanzó el límite diario de análisis. Volvé a intentar mañana.", 429);
  if (input.mode === "reconstruct" && usage.reconstructions >= 10) return problem("Se alcanzó el límite diario de reconstrucciones. Volvé a intentar mañana.", 429);
  if (usage.pending >= 3) return problem("Hay varios diseños en proceso. Probá de nuevo en un momento.", 429);
  usage.pending++;
  usage.attempts++;
  try {
    const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(175_000)]);
    const reviewSignal = AbortSignal.any([deadline, AbortSignal.timeout(18_000)]);
    const review = await reviewReferenceContent(input.image, apiKey, reviewSignal).catch(() => "uncertain");
    if (review === "blocked") return inappropriate();
    if (review === "uncertain") return reviewUnavailable();
    const garmentInstructions = review === "garment" ? garmentOnly : "";
    if (input.mode === "reconstruct") {
      usage.reconstructions++;
      const response = await reconstructReference(input.image, apiKey, deadline, garmentInstructions);
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
        const providerMessage = failure?.error?.message ?? "";
        if (isReferenceSafetyError(failure?.error?.code)) return inappropriate();
        const missingPermissions = /missing scopes|insufficient permissions/i.test(providerMessage);
        const requiredScopes = providerMessage.match(/\b(?:api\.)?(?:model|images|responses)\.[a-z]+(?:\.[a-z]+)*\b/gi) ?? [];
        console.warn("Reference reconstruction rejected", response.status, response.headers.get("x-request-id"),
          failure?.error?.code, { missingPermissions, requiredScopes });
        if (failure?.error?.code === "model_not_found" || /organization must be verified/i.test(providerMessage)) {
          return problem("El proyecto de OpenAI todavía no tiene acceso al modelo de reconstrucción de imágenes.", 503);
        }
        if (missingPermissions) {
          return problem("OpenAI rechazó los permisos de la clave. Revisá Images → Request en el proyecto correcto.", 503);
        }
        if (response.status === 401 || response.status === 403) {
          return problem("OpenAI rechazó el acceso de este proyecto a la edición de imágenes.", 503);
        }
        if (response.status === 429) return problem("La reconstrucción está temporalmente ocupada o sin saldo. Probá más tarde.", 503);
        if (response.status === 400) return problem("La IA no pudo reconstruir esta imagen. Probá con un encuadre distinto.", 422);
        return problem("No pudimos reconstruir la estampa en este momento.", 503);
      }
      const result = await response.json() as { data?: { b64_json?: string }[] };
      const png = result.data?.[0]?.b64_json;
      if (!png?.startsWith("iVBORw0KGgo") || png.length > 24_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(png)) {
        return problem("La reconstrucción no devolvió una imagen válida.", 502);
      }
      const artwork = "data:image/png;base64," + png;
      if (garmentInstructions) {
        const artworkSignal = AbortSignal.any([deadline, AbortSignal.timeout(15_000)]);
        const artworkReview = await reviewReferenceContent(artwork, apiKey, artworkSignal, true).catch(() => "uncertain");
        if (artworkReview === "blocked") {
          return problem("La estampa incluye a la persona de la foto. Probá con un recorte centrado en el diseño de la prenda.", 422);
        }
        if (artworkReview !== "allowed") return reviewUnavailable();
      }
      const layerSignal = AbortSignal.any([deadline, AbortSignal.timeout(60_000)]);
      try {
        const analysis = await requestReferenceVision(artwork, layerInstructions, referenceVisionLayerPlan, "capas_de_estampa", apiKey,
          layerSignal, { detail: "original", maxOutputTokens: 16_000 });
        if (analysis.ok) {
          const { output, refused, filtered, incompleteReason } = await readReferenceVision(analysis);
          const plan = output && referenceVisionLayerPlan.safeParse(JSON.parse(output));
          if (plan && plan.success) return reconstructionResponse({ artwork, plan: plan.data });
          console.warn("Reference layer analysis unavailable",
            refused || filtered ? "filtered" : incompleteReason === "max_output_tokens" ? "output_limit" : "invalid_plan",
            analysis.headers.get("x-request-id"));
        } else {
          console.warn("Reference layer analysis rejected", analysis.status, analysis.headers.get("x-request-id"));
        }
      } catch {
        if (!request.signal.aborted) console.warn("Reference layer analysis unavailable", layerSignal.aborted ? "timeout" : "request_failed");
      }
      return reconstructionResponse({ artwork, layerStatus: "unavailable" });
    }
    const instructions = garmentInstructions ? garmentInstructions + "\n" + referenceInstructions : referenceInstructions;
    const response = await requestReferenceVision(input.image, instructions, referenceProposal, "diseno_vaso", apiKey,
      AbortSignal.any([deadline, AbortSignal.timeout(45_000)]));
    if (!response.ok) {
      console.warn("Reference design provider rejected request", response.status, response.headers.get("x-request-id"));
      return problem(response.status === 429 ? "La IA está temporalmente ocupada o sin saldo. Probá más tarde." :
        "No pudimos analizar la referencia en este momento.", 503);
    }
    const { refused, output } = await readReferenceVision(response);
    if (refused) return problem("No se pudo analizar este recorte. Probá otra referencia.", 422);
    if (!output) return problem("El análisis quedó incompleto. Probá con un recorte más simple.", 422);
    const proposal = referenceProposal.safeParse(JSON.parse(output));
    if (!proposal.success) return problem("El análisis no produjo un diseño válido. Probá con otro recorte.", 422);
    return Response.json(proposal.data, { headers: noStore });
  } catch {
    return problem("No pudimos completar el análisis. Podés volver a intentar.", 503);
  } finally {
    usage.pending--;
  }
}
