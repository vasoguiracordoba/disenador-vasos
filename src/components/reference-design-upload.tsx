"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type DragEvent } from "react";
import "@fontsource/barlow-condensed/latin-700.css";
import { TemplatePreview } from "./designer/design-canvas";
import { PieceIcon } from "./designer/piece-icon";
import { createPieceId, designDraftSchema, DRAFT_STORAGE_KEY, type DesignDraft } from "@/lib/design";
import { readDraftImages, writeDraftImages, type StoredImage } from "@/lib/image-processing/draft-images";
import { validateUpload } from "@/lib/image-processing/validation";
import { composeReconstructedDraft, composeReferenceDraft, fitReferenceBox, maxReferenceBytes, referenceProposal, type ReferenceBox } from "@/lib/reference-design";
import { composeEditableReconstruction, referencePng } from "@/lib/reference-layer-compose";
import { referenceLayerPlan } from "@/lib/reference-layer-plan";
import { privacyPolicyHref } from "@/lib/privacy-policy";

const wholeImage = { x: 0, y: 0, width: 1000, height: 1000 };
const cropFields = { x: "Izquierda", y: "Arriba", width: "Ancho", height: "Alto" } as const;
type Photo = { url: string; name: string; width: number; height: number };
type Composition = { draft: DesignDraft; assets: Record<string, StoredImage>; images: Record<string, string> };
type Result = Composition & { notes: string[]; reconstructed?: boolean; original?: Composition };

function cropCanvas(source: CanvasImageSource, width: number, height: number, area: ReferenceBox, maxSide = 2048) {
  const box = fitReferenceBox(area);
  const sourceWidth = box.width * width / 1000;
  const sourceHeight = box.height * height / 1000;
  const ratio = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sourceWidth * ratio));
  canvas.height = Math.max(1, Math.round(sourceHeight * ratio));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar el recorte.");
  context.drawImage(source, box.x * width / 1000, box.y * height / 1000, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function prepareReconstruction(data: unknown) {
  if (typeof data !== "string" || !data.startsWith("data:image/png;base64,")) throw new Error("No se recibió la estampa reconstruida.");
  const picture = new window.Image();
  picture.src = data;
  await picture.decode();
  // Match the editor's printable strip. Its 3D texture expands it back to the physical sheet ratio.
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  const baseColor = "#" + [r, g, b].map(channel => channel.toString(16).padStart(2, "0")).join("");
  return { canvas, blob: await referencePng(canvas), baseColor };
}

function ReconstructionLoader() {
  return <div className="reference-loading" role="status">
    <div className="reference-loading-art" aria-hidden="true">
      <div className="reference-loading-cup">
        <span className="reference-loading-handle" />
        <span className="reference-loading-body">
          <span className="reference-loading-wrap" />
          <span className="reference-loading-mark"><PieceIcon name="Detalles" /></span>
        </span>
        <span className="reference-loading-rim" />
        <span className="reference-loading-pencil"><PieceIcon name="Editar" /></span>
      </div>
    </div>
    <strong>Reconstruyendo tu estampa</strong>
    <p>Espera un momento.</p>
    <div className="reference-privacy-notice">
      <PieceIcon name="Información" />
      <span>El diseñador no guarda tu foto. Utilizamos solo el recorte para revisar la imagen y crear tu diseño.</span>
    </div>
  </div>;
}

export function ReferenceDesignUpload({ onReconstructionChange, onOpenEditor, onApply, replaceDraft = false }: {
  onReconstructionChange: (pending: boolean) => void;
  onOpenEditor: () => void;
  onApply?: (draft: DesignDraft, assets: Record<string, StoredImage>) => void;
  replaceDraft?: boolean;
}) {
  const image = useRef<HTMLImageElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const lifecycle = useRef({ loadId: 0 });
  const allocatedUrls = useRef(new Set<string>());
  const request = useRef<AbortController | null>(null);
  const [photo, setPhoto] = useState<Photo>();
  const [dragging, setDragging] = useState(false);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [crop, setCrop] = useState(wholeImage);
  const [mode, setMode] = useState<"reconstruct" | "layers">("reconstruct");
  const [result, setResult] = useState<Result>();
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const urls = allocatedUrls.current;
    const state = lifecycle.current;
    return () => {
      state.loadId++;
      request.current?.abort();
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function createUrl(blob: Blob) {
    const url = URL.createObjectURL(blob);
    allocatedUrls.current.add(url);
    return url;
  }

  function release(url: string) {
    URL.revokeObjectURL(url);
    allocatedUrls.current.delete(url);
  }

  async function loadPhoto(file: File) {
    const state = lifecycle.current;
    const id = ++state.loadId;
    setLoadingPhoto(true);
    setError("");
    let url: string | undefined;
    try {
      const mime = await validateUpload(file);
      if (mime === "image/svg+xml") throw new Error("Elegí un JPG, PNG o WebP.");
      if (id !== state.loadId) return;
      url = createUrl(file.slice(0, file.size, mime));
      const candidate = new window.Image();
      candidate.src = url;
      await candidate.decode();
      if (id !== state.loadId) { release(url); return; }
      if (photo) release(photo.url);
      setCrop(wholeImage);
      setPhoto({ url, name: file.name, width: candidate.naturalWidth, height: candidate.naturalHeight });
    } catch (failure) {
      if (url) release(url);
      if (id === state.loadId) setError(failure instanceof Error ? failure.message : "No se pudo abrir la foto.");
    } finally {
      if (id === state.loadId) setLoadingPhoto(false);
    }
  }

  function dropPhoto(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy || loadingPhoto) return;
    if (event.dataTransfer.files.length > 1) {
      setError("Soltá una sola imagen por vez.");
      return;
    }
    const file = event.dataTransfer.files[0];
    if (file) void loadPhoto(file);
  }

  async function analyze() {
    if (!image.current || !photo || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    if (mode === "reconstruct") onReconstructionChange(true);
    setError("");
    try {
      const source = cropCanvas(image.current, photo.width, photo.height, crop);
      const analysis = document.createElement("canvas");
      analysis.width = source.width;
      analysis.height = source.height;
      const context = analysis.getContext("2d")!;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, source.width, source.height);
      context.drawImage(source, 0, 0);
      const jpeg = analysis.toDataURL("image/jpeg", .85);
      if (jpeg.length > Math.ceil(maxReferenceBytes / 3) * 4 + 23) throw new Error("El recorte supera los 2 MB. Elegí un área más chica.");
      const response = await fetch("/api/reference-design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: jpeg, mode }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (data?.code === "inappropriate_reference" && !controller.signal.aborted) {
          release(photo.url);
          setPhoto(undefined);
          setCrop(wholeImage);
        }
        throw new Error(typeof data?.message === "string" ? data.message : "No se pudo analizar la foto.");
      }
      if (mode === "reconstruct") {
        const { canvas, blob, baseColor } = await prepareReconstruction(data?.artwork);
        const plan = referenceLayerPlan.safeParse(data?.plan);
        let layers;
        if (plan.success && !controller.signal.aborted) {
          try { layers = await composeEditableReconstruction(canvas, plan.data, controller.signal); }
          catch { /* Keep the complete print when its layers cannot be prepared. */ }
        }
        if (controller.signal.aborted) return;
        const asset = createPieceId();
        const artwork = createUrl(blob);
        const original = {
          draft: composeReconstructedDraft(asset, baseColor),
          assets: { [asset]: { blob } }, images: { [asset]: artwork },
        };
        if (layers) {
          const { draft, assets, detailed, outlinedObjects, unseparatedText } = layers;
          const notes: string[] = [];
          if (outlinedObjects) notes.push("Al mover una figura, vas a ver una reconstrucción aproximada del fondo que tapaba.");
          else if (detailed) notes.push("La ilustración de fondo quedó agrupada para conservar sus detalles.");
          if (unseparatedText) notes.push("Algunos textos quedaron dentro de la ilustración porque no se pudieron separar con precisión.");
          setResult({
            draft, assets, original, reconstructed: true, notes,
            images: Object.fromEntries(Object.entries(assets).map(([id, item]) => [id, createUrl(item.blob)]))
          });
          return;
        }
        setResult({
          ...original, reconstructed: true,
          notes: [data?.layerStatus === "unavailable"
            ? "La estampa se generó, pero el análisis de capas no se completó. Podés volver a intentarlo."
            : "No pudimos separar las piezas de esta estampa. Podés ajustar el recorte y volver a intentar."],
        });
        return;
      }
      const proposal = referenceProposal.parse(data);
      if (!proposal.usable || proposal.layers.length === 0) {
        throw new Error(proposal.notes[0] || "No encontramos una estampa en ese recorte. Probá con otra zona.");
      }
      if (controller.signal.aborted) return;
      const draft = designDraftSchema.parse(composeReferenceDraft(proposal));
      setResult({
        draft, assets: {}, images: {},
        notes: [...proposal.notes, ...proposal.layers.flatMap(layer => layer.kind === "text" && layer.uncertain ? [`Revisá el texto «${layer.text}».`] : [])]
      });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo preparar el diseño.");
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        if (mode === "reconstruct") onReconstructionChange(false);
      }
    }
  }

  function revise() {
    if (result) {
      const urls = new Set([...Object.values(result.images), ...Object.values(result.original?.images ?? {})]);
      urls.forEach(release);
    }
    setResult(undefined);
    setKeepOriginal(false);
    setConfirmReplace(false);
    setError("");
  }

  const composition = keepOriginal && result?.original ? result.original : result;
  async function apply(confirmed: boolean) {
    if (!composition || saving) return;
    const state = lifecycle.current;
    const id = state.loadId;
    setError("");
    try {
      const existing = onApply ? null : localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!replaceDraft && !confirmed && existing !== null) {
        setConfirmReplace(true);
        return;
      }
      setSaving(true);
      onReconstructionChange(true);
      if (onApply) {
        onApply(composition.draft, composition.assets);
        onOpenEditor();
        return;
      }
      const previousAssets = existing === null ? undefined : await readDraftImages();
      if (id !== state.loadId) return;
      await writeDraftImages(composition.assets);
      if (id !== state.loadId) return;
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ ...composition.draft, studentNamePlacementPrompted: false }));
      } catch (error) {
        await writeDraftImages(previousAssets ?? {});
        throw error;
      }
      onOpenEditor();
    } catch {
      if (id !== state.loadId) return;
      setSaving(false);
      onReconstructionChange(false);
      setError("No pudimos guardar el diseño en este dispositivo. Revisá el espacio disponible y volvé a intentar.");
    }
  }

  if (busy && mode === "reconstruct") return <ReconstructionLoader />;

  return <div className="reference-design-flow">
    {result && composition ? <>
      {result.original && <label className="reference-choice">
        <input type="checkbox" checked={keepOriginal} disabled={confirmReplace || saving}
          onChange={event => setKeepOriginal(event.target.checked)} />
        Conservar la estampa completa
      </label>}
      {result.reconstructed ? <>
        <TemplatePreview draft={composition.draft} images={composition.images}
          logoUrl={Object.values(composition.images)[0]} showFlat />
        <p>{result.original && !keepOriginal ? "Las piezas separadas se pueden editar de forma individual." :
          "Podés mover y redimensionar la estampa completa en el editor."}</p>
      </> : <div role="img" aria-label="Propuesta para el frente y el dorso del vaso">
        <TemplatePreview draft={composition.draft} images={composition.images} logoUrl={Object.values(composition.images)[0]} />
      </div>}
      {!keepOriginal && !!result.notes.length && <ul>{result.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      {confirmReplace && <div className="warning-notice" role="alert">
        <PieceIcon name="Advertencia" />
        <span>Ya hay un borrador en este dispositivo. Si continuás, lo vas a reemplazar.</span>
      </div>}
      <div className="reference-actions">
        <button type="button" className="reference-secondary" disabled={saving} onClick={confirmReplace ? onOpenEditor : revise}>
          {confirmReplace ? "Conservar borrador" : "Ajustar recorte"}
        </button>
        <button type="button" className="button" disabled={saving} onClick={() => void apply(confirmReplace)}>
          {saving ? "Guardando…" : confirmReplace ? "Reemplazar y abrir" : replaceDraft ? "Reemplazar diseño" : "Abrir en el editor"}
        </button>
      </div>
    </> : <>
      <input ref={picker} hidden type="file" aria-label="Foto de referencia" accept="image/jpeg,image/png,image/webp"
        disabled={busy || loadingPhoto} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void loadPhoto(file);
        }} />
      <div className="reference-upload" data-dragging={dragging} data-selected={!!photo}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy || loadingPhoto ? "none" : "copy";
          if (!busy && !loadingPhoto) setDragging(true);
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={dropPhoto}>
        <span className="reference-upload-icon"><PieceIcon name="Imagen" /></span>
        <div className="reference-upload-copy">
          {photo ? <strong title={photo.name}>{photo.name}</strong> : <>
            <strong>Subí una foto de la estampa</strong>
            <p>Usá una imagen donde se vea bien el diseño.</p>
          </>}
          {loadingPhoto && <p role="status">Abriendo imagen…</p>}
        </div>
        <button type="button" className={photo ? "reference-secondary" : "button"}
          disabled={busy || loadingPhoto} onClick={() => picker.current?.click()}>
          {photo ? "Cambiar foto" : "Elegir imagen"}
        </button>
        {!photo && <p className="reference-upload-formats">
          <span className="reference-drop-hint">También podés arrastrarla acá. </span>JPG, PNG o WebP · Hasta 15 MB
        </p>}
      </div>
      {photo && <>
        <div className="reference-crop">
          <Image ref={image} src={photo.url} alt="Foto de referencia para recortar" width={photo.width} height={photo.height} unoptimized />
          <i aria-hidden="true" style={{ left: crop.x / 10 + "%", top: crop.y / 10 + "%", width: crop.width / 10 + "%", height: crop.height / 10 + "%" }} />
        </div>
        <fieldset disabled={busy} className="reference-crop-controls">
          <legend>Recortá la estampa</legend>
          {(Object.keys(cropFields) as (keyof ReferenceBox)[]).map(key => <label key={key}>{cropFields[key]}
            <input type="range" step={10} min={key === "width" || key === "height" ? 50 : 0}
              max={key === "width" ? 1000 - crop.x : key === "height" ? 1000 - crop.y : 950}
              value={crop[key]} onChange={event => setCrop(current => fitReferenceBox({ ...current, [key]: +event.target.value }))} />
          </label>)}
        </fieldset>
        <label className="reference-file">Cómo importar el diseño
          <select disabled={busy} value={mode} onChange={event => {
            setMode(event.target.value === "layers" ? "layers" : "reconstruct");
            setError("");
          }}>
            <option value="reconstruct">Reconstruir estampa · ilustraciones y escudos</option>
            <option value="layers">Extraer capas · textos y formas simples</option>
          </select>
        </label>
      </>}
      {photo && <><p>Utilizamos solo el recorte para analizarlo.{" "}
        <Link className="text-link" href={privacyPolicyHref + "#fotos"} target="_blank" rel="noopener noreferrer">Política de privacidad</Link>
      </p>
        <button className="button" type="button" disabled={busy || loadingPhoto} onClick={() => void analyze()}>
          {mode === "reconstruct" ? "Reconstruir estampa" : (busy ? "Analizando foto…" : "Analizar foto")}
        </button>
        {busy && <p role="status">Estamos preparando las capas del diseño.</p>}
      </>}
    </>}
    {error && <div className="warning-notice" role="alert"><PieceIcon name="Advertencia" /><span>{error}</span></div>}
  </div>;
}
