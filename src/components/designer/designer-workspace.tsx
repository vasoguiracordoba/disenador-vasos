"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { modelVector } from "@/lib/model-vectors";
import { applyTemplate, templateEdition, templates } from "@/lib/templates";
import { DetailCatalog } from "./detail-catalog";
import { ColorChoice, InkContext } from "./color-choice";
import { PieceIcon } from "./piece-icon";
import { PieceAdjustment } from "./piece-adjustment";
import { PhoneCountryPicker } from "./phone-country-picker";
import { nameRowLabel, rowsWithDetails, type NameRow } from "@/lib/name-details";
import { OrderNames, OrderQuantity } from "./order-fields";
import { loadArtworkFonts, loadCanvasFont } from "./designer-fonts";
import { artworkFonts, artworkFontStack, freeTextFont } from "@/lib/artwork-fonts";
import { useImageAssets, type EditableImage } from "./use-image-assets";
import { runImageJob } from "@/lib/image-processing/client";
import { checkDimensions, validateUpload } from "@/lib/image-processing/validation";
import { imageSizeOnCanvas } from "@/lib/image-processing/types";
import { EditorTour } from "./editor-tour";
import { printStrip, sheetWidth, sideMargin } from "@/lib/print-layout";
import { contactPhoneFields, defaultPhoneCountry, internationalContactPhone, queryContactPhoneFields } from "@/lib/contact-phone";
import { encodeOrderLayers } from "@/lib/order-layers";
import { sendOrderPayload } from "@/lib/order-transfer-client";
import { privacyPolicyHref, privacyPolicyVersion } from "@/lib/privacy-policy";
import type { StoredImage } from "@/lib/image-processing/draft-images";
import { discardSubmittedDraft, resumeSubmittedDraftCleanup } from "@/lib/submitted-draft";
import { ReplaceReference } from "./replace-reference";
import { ReplaceAdminTemplate } from "./replace-admin-template";
import { composeReconstructedDraft } from "@/lib/reference-design";
import { OrderReceipt, OrderSending } from "./order-receipt";
import { artworkInk, createPieceId, defaultPieceFont, designPalette, removePaletteColor, withPalette, orderedPieces, textKey, textLabels, type PieceStyle, createDetail, EMPTY_DRAFT, DRAFT_STORAGE_KEY, type DesignDraft, type DetailKind, formatName, getNames, hasStudentNamePlacement, isContactComplete, isCupQuantity, minCupQuantity, nameFields, orderNamesDraft, maxPieceScale, minPieceScale, parseStoredDraft, restoreDraftStartMode } from "@/lib/design";


function nextPieceOrder(draft: DesignDraft) {
  return Object.values(draft.pieces).reduce((top, piece) => Math.max(top, piece.order ?? 0), 0) + 1;
}

// At the print aspect ratio this fits in the server's 4 MiB PNG limit, even at four bytes per pixel.
const adminPreviewWidth = 1100;

function readContactQuery(): Partial<Pick<DesignDraft, "customerName" | "customerPhone" | "customerPhoneCountry" | "customerPhoneFromLink">> {
  const url = new URL(window.location.href);
  const name = formatName(url.searchParams.get("nombre") ?? "").slice(0, 100).trimEnd();
  const rawPhone = url.searchParams.get("telefono");
  if (url.searchParams.has("nombre") || rawPhone !== null) {
    url.searchParams.delete("nombre");
    url.searchParams.delete("telefono");
    window.history.replaceState(window.history.state, "", url);
  }

  const contact: ReturnType<typeof readContactQuery> = name ? { customerName: name } : {};
  const phone = queryContactPhoneFields(rawPhone ?? "");
  return phone ? {
    ...contact,
    customerPhone: phone.number,
    customerPhoneCountry: phone.country,
    customerPhoneFromLink: Boolean(internationalContactPhone(phone.number, phone.country)),
  } : contact;
}

function focusDesktopText(input: HTMLTextAreaElement | null) {
  if (input && window.matchMedia("(min-width:1101px) and (pointer:fine) and (hover:hover)").matches) {
    input.focus({ preventScroll: true });
  }
}
async function loadCanvas() {
  const [module] = await Promise.all([
    import("./design-canvas"),
    Promise.all(["Impact", freeTextFont].map(font => loadCanvasFont(font))),
  ]);
  return module;
}
const DesignCanvas = dynamic(async () => (await loadCanvas()).DesignCanvas, { ssr: false });
const TemplatePreview = memo(dynamic(async () => (await loadCanvas()).TemplatePreview, { ssr: false }));
const CupViewer = dynamic(() => import("./cup-viewer"), { ssr: false });
const ImageEditor = dynamic(() => import("./image-editor").then(module => module.ImageEditor), { ssr: false });
type TeamEdit = {
  draft: DesignDraft; assets?: Record<string, StoredImage>; flattened?: boolean; customer?: boolean; code: string; cancel: () => void;
  save: (draft: DesignDraft, image: string, layers?: Record<string, string>) => Promise<void>; onSaveError: (message: string) => void
};
export function DesignerWorkspace({ teamEdit }: { teamEdit?: TeamEdit } = {}) {
  const isTeamEdit = Boolean(teamEdit);
  const canReplaceTemplate = isTeamEdit && !teamEdit?.customer;
  const [visibleModels, setVisibleModels] = useState(3);
  const [mobilePanel, setMobilePanel] = useState("Editor");
  const paletteDialog = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const geometryRef = useRef<((patch: PieceStyle) => PieceStyle) | null>(null);
  const drawForSaveRef = useRef<((minimumWidth?: number) => HTMLCanvasElement | null) | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const saveLabel = sending ? "Guardando…" : "Guardar cambios";
  const [sendError, setSendError] = useState("");
  const [receipt, setReceipt] = useState<{ code: string; viewCode: string; image: string; names: string[]; quantity: number }>();
  const namesDialog = useRef<HTMLDialogElement>(null);
  const textDialog = useRef<HTMLDialogElement>(null);
  const studentNameDialog = useRef<HTMLDialogElement>(null);
  const [studentNameMode, setStudentNameMode] = useState<"start" | "add" | "remove" | null>(null);
  const [studentNameEntry, setStudentNameEntry] = useState("");
  const [nameEntry, setNameEntry] = useState("");
  const [invalidQuantityEntry, setInvalidQuantityEntry] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [past, setPast] = useState<DesignDraft[]>([]);
  const [future, setFuture] = useState<DesignDraft[]>([]);
  const interactionStartRef = useRef<DesignDraft | null>(null);
  const [draft, setDraft] = useState<DesignDraft>(EMPTY_DRAFT);
  const contactPrefill = useRef<ReturnType<typeof readContactQuery> | null>(null);
  const untouchedDraft = useRef<string | null>(null);
  const latestDraft = useRef(draft);
  useLayoutEffect(() => { latestDraft.current = draft; }, [draft]);
  const [gestureDraft, setGestureDraft] = useState<DesignDraft | null>(null);
  const galleryDraft = gestureDraft ?? draft;
  const [hydrated, setHydrated] = useState(false);
  const [thumbnailDraft, setThumbnailDraft] = useState(draft);
  const showTemplates = draft.startMode !== "reference";
  useEffect(() => {
    if (!showTemplates || !hydrated) return;
    const timer = setTimeout(() => setThumbnailDraft(galleryDraft), 180);
    return () => clearTimeout(timer);
  }, [galleryDraft, hydrated, showTemplates]);
  const gallery = useMemo(() => showTemplates ? templates.slice(0, visibleModels).map((template, index) => {
    const model = index + 1;
    const applied = thumbnailDraft.edition === templateEdition && thumbnailDraft.modelId === model && !!thumbnailDraft.templateApplied;
    if (applied) return { template, model, composition: thumbnailDraft };
    const composition = applyTemplate(thumbnailDraft, model);
    if (!hasStudentNamePlacement(thumbnailDraft)) {
      composition.studentName = EMPTY_DRAFT.studentName;
      composition.pieces.studentName = {...composition.pieces.studentName, hidden: false};
    }
    return { template, model, composition };
  }) : [], [thumbnailDraft, showTemplates, visibleModels]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const { assets: imageAssets, images, registerImage, replaceImages, saveImage, storageError } = useImageAssets(galleryDraft, !teamEdit && !receipt, teamEdit?.assets);
  const [replacedReference, setReplacedReference] = useState(false);
  const uploadController = useRef<AbortController | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const [editingImage, setEditingImage] = useState<string | null>(null);
  const logoUrl = images.logo ?? null;
  const [preview] = useState(() => {
    const touch = typeof window !== "undefined" && matchMedia("(pointer: coarse)").matches;
    let latest: HTMLCanvasElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastPaint = 0;
    const listeners = new Set<(canvas: HTMLCanvasElement) => void>();
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      const canvas = latest;
      if (!canvas) return;
      lastPaint = performance.now();
      listeners.forEach(listener => listener(canvas));
    }
    return {
      publish(canvas: HTMLCanvasElement) {
        latest = canvas;
        // Keep the canvas responsive while grouping texture uploads in the live preview.
        const interval = touch ? 100 : interactionStartRef.current ? 80 : 42;
        const wait = interval - (performance.now() - lastPaint);
        if (wait <= 0) flush();
        else if (timer === undefined) timer = setTimeout(flush, wait);
      },
      subscribe(listener: (canvas: HTMLCanvasElement) => void) {
        listeners.add(listener);
        if (latest) listener(latest);
        return () => {
          listeners.delete(listener);
          if (!listeners.size) { clearTimeout(timer); timer = undefined; }
        };
      },
      captureTemplate(source = latest, maxSize = 1024) {
        if (!source?.height) return null;
        const strip = printStrip(source.width);
        if (!strip.width) return null;
        const scale = Math.min(1, maxSize / Math.max(strip.width, source.height));
        const output = document.createElement("canvas");
        output.width = Math.max(1, Math.round(strip.width * scale));
        output.height = Math.max(1, Math.round(source.height * scale));
        const context = output.getContext("2d");
        if (!context) return null;
        context.imageSmoothingQuality = "high";
        context.drawImage(source, strip.x, 0, strip.width, source.height, 0, 0, output.width, output.height);
        return output.toDataURL("image/png");
      },
    };
  });

  useLayoutEffect(() => {
    if (!teamEdit?.draft) void resumeSubmittedDraftCleanup().catch(() => undefined);
    const stored = teamEdit?.draft ? null : window.localStorage.getItem(DRAFT_STORAGE_KEY);
    const savedDraft = teamEdit?.draft ? restoreDraftStartMode(teamEdit.draft) : parseStoredDraft(stored);
    untouchedDraft.current = stored === null ? JSON.stringify(savedDraft) : null;
    if (!isTeamEdit) contactPrefill.current ??= readContactQuery();
    const initialDraft = { ...savedDraft, ...contactPrefill.current };
    if (initialDraft.customerPhoneFromLink) {
      const phone = contactPhoneFields(initialDraft.customerPhone, initialDraft.customerPhoneCountry);
      initialDraft.customerPhoneFromLink = Boolean(internationalContactPhone(phone.number, phone.country));
    }
    setDraft(initialDraft);
    if (!teamEdit?.draft && (!stored || savedDraft.studentNamePlacementPrompted === false)) setStudentNameMode("start");
    setInvalidQuantityEntry(undefined);
    setPast([]); setFuture([]);
    setHydrated(true);
  }, [isTeamEdit, teamEdit?.draft]);
  useEffect(() => {
    const dialog = studentNameDialog.current;
    if (studentNameMode && dialog && !dialog.open) dialog.showModal();
  }, [studentNameMode]);
  useEffect(() => {
    if (!hydrated) return;
    if (!teamEdit && !gestureDraft && !receipt) {
      const serialized = JSON.stringify(draft);
      if (serialized !== untouchedDraft.current) window.localStorage.setItem(DRAFT_STORAGE_KEY, serialized);
    }
    mainRef.current?.setAttribute("data-ready", "true");
  }, [draft, hydrated, teamEdit, gestureDraft, receipt]);
  useEffect(() => () => uploadController.current?.abort(), []);

  function commit(next: DesignDraft, previous = draft) {
    setPast(items => [...items, previous]);
    setFuture([]);
    setDraft(next);
  }
  function update<K extends keyof DesignDraft>(key: K, value: DesignDraft[K]) { commit({ ...draft, [key]: value }); }
  function updateOrderNames(rows: NameRow[]) {
    const next = { ...draft, ...nameFields(rows) };
    const addedNames = rows.length > orderNames.rows.length;
    if (!teamEdit || (!teamEdit.customer && addedNames)) next.cupQuantity = Math.max(orderQuantity, rows.length);
    if (!teamEdit && addedNames && Number(quantityEntry) < rows.length) setInvalidQuantityEntry(undefined);
    commit(next);
  }
  function undo() {
    const previous = past.at(-1);
    if (!previous || gestureDraft) return;
    setPast(past.slice(0, -1)); setFuture(items => [...items, draft]);
    setDraft(previous); selectPiece(null);
  }
  function redo() {
    const next = future.at(-1);
    if (!next || gestureDraft) return;
    setFuture(future.slice(0, -1)); setPast(items => [...items, draft]);
    setDraft(next); selectPiece(null);
  }
  const palette = designPalette(draft);
  const usedInks = useMemo(() => {
    const inks = new Set(galleryDraft.edition === templateEdition
      ? designPalette(galleryDraft).filter((_, index) => galleryDraft.paletteLinks?.[index] === undefined)
      : [galleryDraft.cupColor]);
    for (const id of orderedPieces(galleryDraft, !!logoUrl)) {
      const style = galleryDraft.pieces[id];
      const vector = modelVector(id, galleryDraft.modelId, galleryDraft.additionalColors.length, galleryDraft.edition);
      const detail = galleryDraft.details.find(d => d.id === id);
      if (vector || textKey(id) || style?.vectorPath || detail?.kind === "line" || detail?.kind === "laurel")
        inks.add(style?.color ?? detail?.color ?? vector?.ink ?? artworkInk(galleryDraft, style?.paletteIndex ?? vector?.slot ?? 2));
      if (style?.border && style.borderWidth) inks.add(style.border);
      if (style?.shadow) inks.add(style.shadow);
    }
    return [...inks];
  }, [galleryDraft, logoUrl]);
  function sampleArtwork(x: number, y: number, radius: number) {
    const canvas = mainRef.current?.querySelector<HTMLCanvasElement>(".konva-wrap canvas");
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) return null;
    const pixelX = Math.floor((x - box.left) * canvas.width / box.width);
    const pixelY = Math.floor((y - box.top) * canvas.height / box.height);
    const size = radius * 2 + 1;
    return canvas.getContext("2d")?.getImageData(pixelX - radius, pixelY - radius, size, size) ?? null;
  }
  const baseSlot = draft.paletteLinks?.[0] ?? 0;
  const visibleColors = palette.map((color, index) => ({ color, index }))
    .filter(({ index }) => draft.paletteLinks?.[index] === undefined)
    .sort((a, b) => Number(b.index === baseSlot) - Number(a.index === baseSlot));
  function changeColor(index: number, color: string) {
    commit(withPalette(draft, palette.map((current, i) => i === index ? color : current)));
  }
  function addColor() {
    const suggestions = ["#e3a62f", "#269c91", "#9064bc", "#ed7959"];
    const color = suggestions.find(value => !palette.includes(value)) ??
      "#" + ((palette.length * 2654435761) % 0x1000000).toString(16).padStart(6, "0");
    update("additionalColors", [...draft.additionalColors, color]);
  }
  function shuffleColors() {
    const slots = palette.map((_, i) => i).filter(i => draft.paletteLinks?.[i] === undefined && i !== 2);
    const colors = [...palette];
    slots.forEach((slot, i) => { colors[slot] = palette[slots[(i + 1) % slots.length]]; });
    commit(withPalette(draft, colors));
  }
  function addDetail(kind: DetailKind, label: string, symbol: string) {
    const detail = createDetail(kind, label, symbol, draft.printColor);
    commit({
      ...draft,
      details: [...draft.details, detail],
      pieces: { ...draft.pieces, [detail.id]: { order: nextPieceOrder(draft) } },
    });
    selectPiece(detail.id);
    setDetailsOpen(false);
  }
  const selectPiece = useCallback((id: string | null) => {
    if (inspectorRef.current) delete inspectorRef.current.dataset.pinned;
    setSelectedDetailId(id);
    setMenu(null);
  }, []);
  const beginInteraction = useCallback(() => {
    if (interactionStartRef.current) return;
    interactionStartRef.current = latestDraft.current;
    setGestureDraft(latestDraft.current);
  }, []);
  const startCanvasInteraction = useCallback(() => {
    setMenu(null);
    beginInteraction();
  }, [beginInteraction]);
  const updatePieceLive = useCallback((id: string, patch: PieceStyle) => {
    setDraft(current => ({ ...current, pieces: { ...current.pieces, [id]: { ...current.pieces[id], ...patch } } }));
  }, [setDraft]);
  const endInteraction = useCallback(() => {
    const initial = interactionStartRef.current;
    if (!initial) return;
    setPast(items => [...items, initial]);
    setFuture([]);
    interactionStartRef.current = null;
    setGestureDraft(null);

  }, []);
  function prepareDesign() {
    setSendError("");
    setPrivacyAccepted(false);
    namesDialog.current?.showModal();
  }
  async function submitDesign() {
    if (sending || receipt || uploadingImage || !canConfirmDesign || !contactPhone || !privacyAccepted) return;
    const cupQuantity = Number(quantityEntry);
    const submission = { ...draft, names: orderNames.submitted, nameDetails: orderNames.nameDetails, cupQuantity, customerPhone: contactPhone, customerPhoneCountry: phoneFields.country };
    delete submission.customerPhoneFromLink;
    setSending(true); setSendError("");
    try {
      if (Object.values(draft.pieces).some(piece => piece.asset && !piece.hidden && !images[piece.asset])) {
        throw new Error("Volvé a cargar los logos de este borrador antes de enviarlo.");
      }
      await loadArtworkFonts(submission);
      const image = preview.captureTemplate();
      if (!image) throw new Error("Esperá a que cargue la plantilla.");
      const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(submission)))), n => n.toString(16).padStart(2, "0")).join("");
      const key = "vasoguira:envio:" + fingerprint;
      const token = localStorage.getItem(key) ?? crypto.randomUUID();
      localStorage.setItem(key, token);
      const layers = await encodeOrderLayers(submission, imageAssets);
      const res = await sendOrderPayload("/api/designs", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ draft: submission, image, imageKind: "template", token, layers, privacyVersion: privacyPolicyVersion })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || typeof data?.code !== "string" || !data.code) {
        throw new Error(data?.message || "No pudimos confirmar el diseño. Volvé a intentar.");
      }
      setReceipt({
        code: data.code, viewCode: typeof data.viewCode === "string" && data.viewCode ? data.viewCode : data.code,
        image, names: rowsWithDetails(getNames(submission.names), submission.nameDetails).map(nameRowLabel), quantity: cupQuantity,
      });
      void discardSubmittedDraft(key).catch(() => undefined);
    } catch (error) { setSendError(error instanceof Error ? error.message : "Error de envío. Reintentá."); }
    finally { setSending(false); }
  }
  async function finishDesign() {
    if (!receipt) return;
    await resumeSubmittedDraftCleanup();
    window.location.replace("/");
  }
  const missingLogos = Object.entries(draft.pieces).filter(([, p]) => p.asset && !p.hidden && !images[p.asset]);
  async function saveTeamDesign() {
    if (!teamEdit || sending || uploadingImage || gestureDraft) return;
    const namesChanged = !!nameEntry.trim() || draft.names !== teamEdit.draft.names ||
      JSON.stringify(draft.nameDetails ?? []) !== JSON.stringify(teamEdit.draft.nameDetails ?? []);
    if (hasNamePlacement && namesChanged && (orderNames.invalid || !isCupQuantity(draft.cupQuantity ?? minCupQuantity, orderNames.count))) {
      namesDialog.current?.showModal();
      return;
    }
    setSending(true);
    try {
      if (missingLogos.length) throw new Error("Reponé los logos originales antes de guardar la nueva muestra.");
      await loadArtworkFonts(draft);
      const maxPreviewWidth = canReplaceTemplate ? adminPreviewWidth : undefined;
      const canvas = drawForSaveRef.current?.(maxPreviewWidth && Math.ceil(maxPreviewWidth / (1 - sideMargin * 2)));
      if (!canvas) throw new Error("Esperá a que cargue la plantilla.");
      const snapshot = preview.captureTemplate(canvas, maxPreviewWidth);
      if (!snapshot) throw new Error("Esperá a que cargue la plantilla.");
      const submitted = hasNamePlacement ? { ...draft, names: orderNames.submitted, nameDetails: orderNames.nameDetails } : draft;
      await teamEdit.save(submitted, snapshot, await encodeOrderLayers(submitted, imageAssets));
    } catch (error) { teamEdit.onSaveError(error instanceof Error ? error.message : "No pudimos guardar el diseño."); }
    finally { setSending(false); }
  }
  function applyAdminTemplate({ blob, width, height }: { blob: Blob; width: number; height: number }) {
    const current = latestDraft.current;
    const asset = createPieceId();
    const pieceId = "logo:" + asset;
    const template = composeReconstructedDraft(asset, "#ffffff");
    const fit = Math.min(720 / width, 560 / height);
    const horizontalScale = 1 - sideMargin * 2;
    const strip = printStrip(720);
    // A shared template already excludes the lateral margins. Allow for rounding on export and resize.
    const sharedTemplate = Math.abs(width - height * strip.width / 560) <= width * 0.01;
    const artworkWidth = width * fit * horizontalScale;
    const artworkHeight = height * fit;
    template.pieces[pieceId] = {
      asset, label: "Plantilla cargada",
      ...(sharedTemplate ? { x: strip.x, y: 0, imageSize: strip.width, scaleY: 560 * width / (strip.width * height) } : {
        x: (720 - artworkWidth) / 2, y: (560 - artworkHeight) / 2,
        imageSize: Math.min(720, Math.max(width, height) * fit), scale: horizontalScale, scaleY: 1,
      }),
    };
    // History retains the previous assets and the save only includes assets used by the active draft.
    registerImage(asset, blob);
    commit({
      ...template, customerName: current.customerName, customerPhone: current.customerPhone,
      customerPhoneCountry: current.customerPhoneCountry, names: current.names, nameDetails: current.nameDetails, cupQuantity: current.cupQuantity,
    }, current);
    selectPiece(null);
    setEditingImage(null);
  }
  function applyTeamReference(composition: DesignDraft, assets: Record<string, StoredImage>) {
    replaceImages(assets);
    setDraft({
      ...composition, customerName: draft.customerName, customerPhone: draft.customerPhone,
      customerPhoneCountry: draft.customerPhoneCountry, names: draft.names, nameDetails: draft.nameDetails, cupQuantity: draft.cupQuantity
    });
    setPast([]);
    setFuture([]);
    selectPiece(null);
    setEditingImage(null);
    setReplacedReference(true);
  }
  async function selectLogo(file: File | undefined) {
    if (!file) return;
    if (fileRef.current) fileRef.current.value = "";
    uploadController.current?.abort();
    const controller = new AbortController();
    uploadController.current = controller;
    setImageError("");
    setUploadingImage(true);
    try {
      const type = await validateUpload(file);
      const blob = file.type === type ? file : new Blob([file], { type });
      controller.signal.throwIfAborted();
      let analysis: EditableImage["analysis"];
      try {
        analysis = (await runImageJob({ image: blob, action: "analyze", longestPrintCm: sheetWidth * imageSizeOnCanvas / 720 }, () => { }, controller.signal)).analysis;
      } catch {
        controller.signal.throwIfAborted();
        const url = URL.createObjectURL(blob);
        try {
          const image = new window.Image();
          image.src = url;
          await image.decode();
          checkDimensions(image.naturalWidth, image.naturalHeight);
        } finally { URL.revokeObjectURL(url); }
      }
      controller.signal.throwIfAborted();
      const missing = Object.entries(latestDraft.current.pieces).find(([, piece]) => piece.asset && !piece.hidden && !imageAssets[piece.asset]);
      const asset = missing?.[1].asset ?? createPieceId();
      await saveImage(asset, blob, analysis);
      controller.signal.throwIfAborted();
      const current = latestDraft.current;
      const stillMissing = missing && current.pieces[missing[0]]?.asset === asset && !current.pieces[missing[0]].hidden;
      const pieceId = stillMissing ? missing[0] : (Object.hasOwn(current.pieces, "logo") ? "logo:" + asset : "logo");
      registerImage(asset, blob, analysis);
      if (!stillMissing) commit({
        ...current,
        pieces: { ...current.pieces, [pieceId]: { asset, order: nextPieceOrder(current) } },
      }, current);
      selectPiece(pieceId);
    } catch (error) {
      if (!controller.signal.aborted) setImageError(error instanceof Error ? error.message : "No se pudo abrir la imagen.");
    } finally {
      if (uploadController.current === controller) { uploadController.current = null; setUploadingImage(false); }
    }
  }

  const names = useMemo(() => getNames(draft.names), [draft.names]);
  const hasNamePlacement = hasStudentNamePlacement(draft);
  const orderNames = hasNamePlacement ? orderNamesDraft(names, nameEntry, draft.nameDetails) : orderNamesDraft([], "");
  const orderQuantity = Math.max(draft.cupQuantity ?? minCupQuantity, orderNames.rows.length);
  const quantityEntry = invalidQuantityEntry ?? String(orderQuantity);
  const phoneFields = contactPhoneFields(draft.customerPhone, draft.customerPhoneCountry);
  const contactPhone = internationalContactPhone(phoneFields.number, phoneFields.country);
  const invalidLinkedPhone = draft.customerPhoneFromLink === false && !contactPhone;
  const canConfirmDesign = !!contactPhone && isContactComplete({ ...draft, customerPhone: contactPhone }) &&
    isCupQuantity(Number(quantityEntry), orderNames.count) && !orderNames.invalid;
  const selectedDetail = draft.details.find((item) => item.id === selectedDetailId) ?? null;
  const id = selectedDetailId;
  const vector = id ? modelVector(id, draft.modelId, draft.additionalColors.length, draft.edition) : undefined;
  const key = id ? textKey(id) : undefined;
  const piece = (id && draft.pieces[id]) || {};
  const isLogo = id?.split(":")[0] === "logo" && !!logoUrl;
  const hasInk = !isLogo && selectedDetail?.kind !== "emoji" && selectedDetail?.kind !== "team" && !selectedDetail?.symbol.startsWith("flag:");
  const imagePiece = editingImage ? draft.pieces[editingImage] : undefined;
  const currentImage = imagePiece?.asset ? imageAssets[imagePiece.asset] : undefined;
  const originalId = imagePiece?.originalAsset && imageAssets[imagePiece.originalAsset] ? imagePiece.originalAsset : imagePiece?.asset;
  const originalImage = originalId ? imageAssets[originalId] : undefined;
  async function commitImage(change: { png: Blob; analysis: NonNullable<EditableImage["analysis"]> } | { restore: true }) {
    if (!editingImage || !imagePiece || !originalId) return;
    const asset = "restore" in change ? originalId : createPieceId();
    if ("png" in change) {
      await saveImage(asset, change.png, change.analysis);
      registerImage(asset, change.png, change.analysis);
    }
    const current = latestDraft.current;
    commit({ ...current, pieces: { ...current.pieces, [editingImage]: { ...current.pieces[editingImage], asset, originalAsset: originalId } } }, current);
    setEditingImage(null);
  }
  function editPiece(patch: PieceStyle) {
    if (!id) return;
    const adjusted = geometryRef.current?.(patch) ?? patch;
    if (interactionStartRef.current) updatePieceLive(id, adjusted);
    else update("pieces", { ...draft.pieces, [id]: { ...piece, ...adjusted } });
  }
  const layers = orderedPieces(draft, !!logoUrl).filter(item => !item.startsWith("logo") || images[draft.pieces[item]?.asset ?? "logo"]);
  function moveLayer(direction: number) {
    if (!id) return;
    const index = layers.indexOf(id);
    const next = index + direction;
    if (next < 0 || next >= layers.length) return;
    const order = [...layers];
    [order[index], order[next]] = [order[next], order[index]];
    const pieces = { ...draft.pieces };
    order.forEach((item, rank) => { pieces[item] = { ...pieces[item], order: rank }; });
    update("pieces", pieces);
  }
  function removeSelected() {
    if (!id) return;
    if (id === "studentName" && hasNamePlacement) {
      setStudentNameMode("remove");
      return;
    }
    if (selectedDetail) {
      const pieces = { ...draft.pieces };
      delete pieces[id];
      commit({ ...draft, pieces, details: draft.details.filter(d => d.id !== id) });
    } else editPiece({ hidden: true });
    selectPiece(null);
  }
  function finishStudentName() {
    studentNameDialog.current?.close();
    setStudentNameMode(null);
  }
  function skipStudentName() {
    setDraft({
      ...draft, studentNamePlacementPrompted: true,
      pieces: { ...draft.pieces, studentName: { ...draft.pieces.studentName, hidden: true } },
    });
    finishStudentName();
  }
  function editStudentNamePlacement() {
    if (hasNamePlacement) {
      selectPiece("studentName");
      setMenu("Editar pieza");
      return;
    }
    setStudentNameEntry("");
    setStudentNameMode("add");
  }
  function placeStudentName() {
    const value = studentNameEntry.trim();
    if (!value) return;
    const student = draft.pieces.studentName;
    const visibility = draft.startMode === "reference" && !student?.color
      ? { color: "#ffffff", border: "#182536", borderWidth: 1 } : {};
    const previous = { ...draft, studentNamePlacementPrompted: true };
    commit({
      ...previous, studentName: value,
      pieces: {
        ...draft.pieces, studentName: {
          font: freeTextFont, ...visibility, ...student, text: undefined, hidden: false,
          order: nextPieceOrder(draft),
        }
      },
    }, previous);
    setMobilePanel("Editor");
    setDetailsOpen(false);
    finishStudentName();
    selectPiece("studentName");
  }
  function addFreeText() {
    const newId = "slogan:" + createPieceId();
    const offset = Object.values(draft.pieces).filter(piece => piece.text !== undefined).length % 8;
    update("pieces", { ...draft.pieces, [newId]: {
      x: 180 + offset * 12, y: 160 + offset * 26, text: "Nuevo texto", font: freeTextFont, order: nextPieceOrder(draft),
    } });
    setDetailsOpen(false);
    selectPiece(newId); setMenu("Editar pieza");
  }
  function duplicatePiece() {
    if (!id) return;
    const duplicate = selectedDetail ? { ...selectedDetail, id: createPieceId() } : null;
    const copyId = duplicate?.id ?? id.split(":")[0] + ":" + createPieceId();
    const origin = key === "headline" ? [draft.headlineX, draft.headlineY] : key === "slogan" ? [draft.sloganX, draft.sloganY]
      : key === "studentName" ? [80, 435] : key === "specialty" ? [430, 435] : [vector?.x ?? selectedDetail?.x ?? 510, vector?.y ?? selectedDetail?.y ?? 75];
    commit({
      ...draft, details: duplicate ? [...draft.details, duplicate] : draft.details,
      pieces: {
        ...draft.pieces, [copyId]: {
          ...piece, x: (piece.x ?? origin[0]) + 16, y: (piece.y ?? origin[1]) + 16, order: nextPieceOrder(draft),
          asset: isLogo ? piece.asset ?? "logo" : undefined, text: key ? piece.text ?? draft[key] : undefined
        }
      }
    });
    selectPiece(copyId);
  }

  return (
    <InkContext.Provider value={{ used: usedInks, sample: sampleArtwork }}><main className="designer-page" ref={mainRef}>
      <header className="designer-topbar">
        <Link href="/" aria-label="Volver al inicio"><Image src="/logo-vasoguira.png" alt="Vaso Güira" width={110} height={48} /></Link>
        <div><span>Diseña con imaginación</span></div>
        <span className="save-state">{teamEdit ? teamEdit.code : "● Borrador local guardado"}</span>
      </header>
      {teamEdit?.flattened && !replacedReference && <p className="warning-notice"><PieceIcon name="Información" /> Este pedido conserva una estampa plana. Podés editarla como una imagen y agregar elementos encima.</p>}

      {showTemplates && <nav className="panel-switcher" aria-label="Panel del diseñador">
        {["Editor", "Diseños prearmados"].map(panel => (
          <button key={panel} type="button" aria-pressed={mobilePanel === panel} data-tour-target={panel === "Diseños prearmados" ? "presets" : undefined}
            onClick={() => setMobilePanel(panel)}>{panel}</button>
        ))}
      </nav>}
      <div className="designer-layout designer-layout-pro" data-panel={showTemplates ? mobilePanel : "Editor"} data-templates={showTemplates}>
        {showTemplates && <aside className="control-panel control-panel-pro" data-tour-target="presets">
          <div className="template-gallery" aria-label="Modelos disponibles">
            {gallery.map(({ template, model, composition }) => {
              const applied = draft.edition === templateEdition && draft.modelId === model && !!draft.templateApplied;
              return <button type="button" key={model} aria-label={`Elegir modelo ${model}: ${template.name}`}
                aria-pressed={applied} onClick={() => {
                  if (!applied) { commit(applyTemplate(draft, model)); selectPiece(null); }
                  setMobilePanel("Editor");
                }}>
                <TemplatePreview draft={composition} images={images} logoUrl={logoUrl} lazy />
                <span className="template-number">{String(model).padStart(2, "0")}</span>
              </button>;
            })}
          </div>
          {visibleModels < templates.length && <button type="button" className="inline-action template-more"
            onClick={() => setVisibleModels(n => Math.min(n + 3, templates.length))}>Cargar más</button>}
        </aside>}

        <section className="editor-stage" aria-label="Editor del diseño" tabIndex={0} onKeyDown={event => {
          if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey ||
            (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable], dialog:modal"))) return;
          const key = event.key.toLowerCase();
          if (key !== "z" && key !== "y") return;
          event.preventDefault();
          if (key === "y" || event.shiftKey) redo();
          else undo();
        }}>
          <dialog ref={paletteDialog} className="names-dialog palette-dialog" aria-labelledby="palette-title">
            <header><h2 id="palette-title">Colores del diseño</h2><button type="button" className="color-close" onClick={() => paletteDialog.current?.close()} aria-label="Cerrar colores"><PieceIcon name="Cerrar" /></button></header>
            <div className="palette-list">{visibleColors.map(({ color, index }, position) => {
              const label = position === 0 ? "Fondo o Base" : `Color ${position}`;
              return <div key={index}><ColorChoice label={label} name={`Color de paleta · ${label}`} value={color} onChange={value => changeColor(index, value)} />
                <button type="button" className="palette-remove" disabled={visibleColors.length <= 1}
                  aria-label={`Quitar ${label}`} onClick={() => { commit(removePaletteColor(draft, index)); selectPiece(null); }}>
                  <span aria-hidden="true">−</span>
                </button></div>;
            })}</div>
            <footer><button type="button" onClick={addColor}><PieceIcon name="Agregar" />Agregar color</button><button type="button" onClick={shuffleColors}><PieceIcon name="Mezclar" />Cambiar combinación</button></footer>
          </dialog>
          <div className="canvas-history"><div role="group" aria-label="Historial del diseño" data-tour-target="history">
            <button type="button" aria-label="Deshacer" title="Deshacer" disabled={!past.length || !!gestureDraft || sending} onClick={undo}><PieceIcon name="Deshacer" /></button>
            <button type="button" aria-label="Rehacer" title="Rehacer" disabled={!future.length || !!gestureDraft || sending} onClick={redo}><PieceIcon name="Rehacer" /></button>
          </div>{!showTemplates && <ReplaceReference disabled={sending || uploadingImage || !!gestureDraft}
            onApply={teamEdit ? applyTeamReference : undefined} />}
            {canReplaceTemplate && <ReplaceAdminTemplate disabled={!hydrated || sending || uploadingImage || !!gestureDraft}
              hasNames={names.length > 0} onApply={applyAdminTemplate} />}
            {(!teamEdit || teamEdit.customer) && <EditorTour root={mainRef} revising={teamEdit?.customer} ready={hydrated && !studentNameMode && (!showTemplates || mobilePanel === "Editor")} />}</div>
          <div className="canvas-zone canvas-zone-pro" data-tour-target="canvas"><div className="canvas-frame"><DesignCanvas images={images} geometryRef={geometryRef} drawForSaveRef={isTeamEdit ? drawForSaveRef : undefined} inspectorRef={inspectorRef} inspectorOpen={!!menu} inspectorVisible={!detailsOpen} draft={draft} logoUrl={logoUrl} onSelectDetail={selectPiece} selected={id} onPieceFinish={updatePieceLive} onInteractionStart={startCanvasInteraction} onInteractionEnd={endInteraction} onPreviewChange={preview.publish} /></div></div>
          <div className="piece-actions" role="group" aria-label="Herramientas del diseño" data-tour-target="tools">
            <button type="button" aria-haspopup="dialog" onClick={() => textDialog.current?.showModal()}><PieceIcon name="Texto" /><span>Agregar texto</span></button>
            <button type="button" disabled={uploadingImage} title={missingLogos.length ? "Volver a cargar la imagen" : "Agregar imagen"} onClick={() => fileRef.current?.click()}><PieceIcon name="Imagen" /><span>{uploadingImage ? "Analizando…" : "Imagen"}</span></button>
            <button type="button" className={detailsOpen ? "active" : ""} aria-label="Agregar detalles" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}><PieceIcon name="Detalles" /><span>Detalles</span></button>
            <button type="button" aria-haspopup="dialog" onClick={() => paletteDialog.current?.showModal()}><PieceIcon name="Color" /><span>Colores</span></button>
            <button type="button" className={teamEdit ? "dock-only dock-primary team-save-action" : "dock-only dock-primary"} data-tour-target="prepare" disabled={sending}
              aria-haspopup={teamEdit ? undefined : "dialog"} onClick={teamEdit ? saveTeamDesign : prepareDesign}>
              {teamEdit ? <><PieceIcon name="Guardar" />{saveLabel}</> : <>Preparar diseño <PieceIcon name="Siguiente" /></>}
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(event) => selectLogo(event.target.files?.[0])} />
          </div>
          {imageError && <p className="image-upload-error" role="alert">{imageError}<button type="button" onClick={() => setImageError("")} aria-label="Cerrar error de imagen"><PieceIcon name="Cerrar" /></button></p>}
          {currentImage && originalImage && imagePiece && <ImageEditor current={currentImage} original={originalImage}
            longestPrintCm={sheetWidth * (imagePiece.imageSize ?? imageSizeOnCanvas) / 720 * Math.max(imagePiece.scale ?? 1, imagePiece.scaleY ?? imagePiece.scale ?? 1)}
            close={() => setEditingImage(null)} apply={commitImage} storageError={storageError} />}
          {detailsOpen && <DetailCatalog add={addDetail} close={() => setDetailsOpen(false)} />}
          {id && !piece.hidden && !detailsOpen && (key || isLogo || selectedDetail || vector || piece.vectorPath) && <aside ref={inspectorRef} data-open={!!menu} title={piece.label ?? (key ? textLabels[key] : selectedDetail?.label ?? vector?.label ?? (piece.vectorPath ? "Color extraído" : "Imagen o logo"))} className="selection-bar piece-inspector" aria-label="Editar pieza">
            {!menu ? <div><button onClick={() => setMenu("Editar pieza")} className="edit-trigger"><PieceIcon name="Editar" />Editar</button><button onClick={removeSelected} title="Eliminar pieza" aria-label="Eliminar pieza"><PieceIcon name="Eliminar" /></button></div> : <>
              <header><button aria-label="Mover panel" className="panel-grip" onKeyDown={e => {
                const moves: Record<string, [number, number]> = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
                const step = moves[e.key]; if (!step) return;
                e.preventDefault(); const panel = inspectorRef.current!, parent = panel.offsetParent as HTMLElement;
                panel.dataset.pinned = "true";
                panel.style.left = Math.max(0, Math.min(parent.clientWidth - panel.offsetWidth, panel.offsetLeft + step[0])) + "px";
                panel.style.top = Math.max(0, Math.min(parent.clientHeight - panel.offsetHeight, panel.offsetTop + step[1])) + "px";
              }} onPointerDown={e => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const panel = inspectorRef.current!;
                panel.dataset.pinned = "true";
                panel.dataset.dx = String(e.clientX - panel.offsetLeft);
                panel.dataset.dy = String(e.clientY - panel.offsetTop);
              }} onPointerMove={e => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const panel = inspectorRef.current!, parent = panel.offsetParent as HTMLElement;
                panel.style.left = Math.max(0, Math.min(parent.clientWidth - panel.offsetWidth, e.clientX - Number(panel.dataset.dx))) + "px";
                panel.style.top = Math.max(0, Math.min(parent.clientHeight - panel.offsetHeight, e.clientY - Number(panel.dataset.dy))) + "px";
              }}><PieceIcon name="Mover" /></button><strong>{menu}</strong><button aria-label="Cerrar menú" onClick={() => { if (inspectorRef.current) delete inspectorRef.current.dataset.pinned; setMenu(null); }}><PieceIcon name="Cerrar" /></button></header>
              {menu !== "Editar pieza" && <button onClick={() => setMenu("Editar pieza")} className="inspector-back"><PieceIcon name="Volver" />Volver</button>}
              {menu === "Editar pieza" && <>
                {isLogo && id && piece.asset && imageAssets[piece.asset] && <button type="button" className="piece-option"
                  onClick={() => setEditingImage(id)}><PieceIcon name="Imagen" />Mejorar imagen<PieceIcon name="Siguiente" /></button>}
                {key && <label className="piece-content">Texto <textarea key={id} ref={focusDesktopText} rows={2} wrap="off" enterKeyHint="enter"
                  onFocus={e => e.currentTarget.select()} placeholder="Ej.: Juntos hasta el final" aria-label="Contenido de la pieza"
                  maxLength={key === "specialty" ? 50 : key === "slogan" ? 80 : 36}
                  value={piece.text ?? draft[key]} onChange={e => id === key ? update(key, e.target.value) : editPiece({ text: e.target.value })} /></label>}
                {["Color", ...(key ? ["Orientación", "Curva", "Fuente"] : []), "Capa", "Tamaño", ...(selectedDetail?.kind === "line" || vector?.kind === "line" ? ["Grosor"] : []), "Giro"].map(label => <button className="piece-option" key={label} onClick={() => setMenu(label)}><PieceIcon name={label} />{label}<PieceIcon name="Siguiente" /></button>)}
                <button className="piece-duplicate" onClick={duplicatePiece}><PieceIcon name="Duplicar" />Duplicar</button>
              </>}
              {menu === "Orientación" && <><label>Alineación <select value={piece.align ?? "center"} onChange={e => editPiece({ align: e.target.value as PieceStyle["align"] })}><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select></label>{["Horizontal", "Vertical"].map((name, i) => <button key={name} aria-pressed={!!piece.vertical === !!i} onClick={() => editPiece({ vertical: !!i })}>{name}</button>)}</>}
              {menu === "Fuente" && <div className="piece-fonts" role="group" aria-label="Familia tipográfica">
                {artworkFonts.map(({family, label}) => {
                  const selected = family === (piece.font ?? defaultPieceFont(key ?? "slogan", draft.edition));
                  return <button type="button" key={family} aria-pressed={selected}
                    onClick={() => { if (!selected) editPiece({ font: family, fontStretch: undefined }); }}>
                    <span>{label}</span>
                    <span aria-hidden="true" className="piece-font-sample" style={{ fontFamily: artworkFontStack(family) }}>Tu texto</span>
                  </button>;
                })}
              </div>}
              {menu === "Capa" && <><button disabled={layers.at(-1) === id} onClick={() => moveLayer(1)}>Mover capa hacia arriba</button><button disabled={layers[0] === id} onClick={() => moveLayer(-1)}>Mover capa hacia abajo</button></>}
              {menu === "Color" && <>{hasInk && <>
                <ColorChoice label="Relleno" value={piece.color ?? selectedDetail?.color ?? vector?.ink ?? artworkInk(draft, piece.paletteIndex ?? vector?.slot ?? 2)} onChange={color => editPiece({ color, paletteIndex: undefined })} />
                <hr className="piece-color-divider" />
                <ColorChoice label="Borde" value={piece.border ?? "#000000"} onChange={border => editPiece({ border, borderWidth: piece.borderWidth || 1 })} />
                <label>Grosor del borde <input type="range" min="0" max="50" value={piece.borderWidth ?? 0} onChange={e => editPiece({ border: piece.border ?? "#000000", borderWidth: +e.target.value })} /></label>
                <hr className="piece-color-divider" />
              </>}
                <ColorChoice label="Sombra" value={piece.shadow ?? "#000000"} onChange={shadow => editPiece({ shadow, shadowOffset: piece.shadowOffset || 2 })} />
                {([["Horizontal", "shadowOffset", -30, 30, 0], ["Vertical", "shadowY", -30, 30, piece.shadowOffset ?? 0], ["Opacidad", "shadowOpacity", 0, 100, 65], ["Desenfoque", "shadowBlur", 0, 30, 0]] as const).map(([label, field, min, max, initial]) =>
                  <label key={field}>{label} <input type="range" min={min} max={max} value={piece[field] ?? initial}
                    onChange={e => editPiece({ shadow: piece.shadow ?? "#000000", [field]: +e.target.value })} /></label>)}
                <button type="button" className="piece-remove-shadow" onClick={() => editPiece({ shadow: undefined, shadowOffset: 0, shadowY: 0, shadowBlur: 0 })}>Quitar sombra</button>
              </>}
              {menu === "Tamaño" && <PieceAdjustment label={menu} value={(piece.scale ?? 1) * 100} min={10} max={600} initial={100} unit="%"
                change={value => {
                  const scale = value / 100;
                  const scaleY = piece.scaleY === undefined ? undefined :
                    Math.max(minPieceScale, Math.min(maxPieceScale, piece.scaleY * scale / (piece.scale ?? 1)));
                  editPiece({ scale, scaleY });
                }} start={beginInteraction} end={endInteraction} />}
              {menu === "Giro" && <PieceAdjustment label={menu} value={piece.rotation ?? selectedDetail?.rotation ?? 0} min={-180} max={180} initial={0} unit="°" change={v => editPiece({ rotation: v })} start={beginInteraction} end={endInteraction} />}
              {menu === "Curva" && <PieceAdjustment label={menu} value={piece.curve ?? 0} min={-100} max={100} initial={0} change={v => editPiece({ curve: v })} start={beginInteraction} end={endInteraction} />}
              {menu === "Grosor" && <PieceAdjustment label={menu} value={piece.thickness ?? (vector?.kind === "line" ? vector.thickness : 12)} min={1} max={vector ? 160 : 42} initial={vector?.kind === "line" ? vector.thickness : 12} change={v => editPiece({ thickness: v })} start={beginInteraction} end={endInteraction} />}
            </>}
          </aside>}
        </section>

        <aside className="preview-panel preview-panel-pro">
          <div className="preview-heading" data-tour-target="preview"><div><p className="panel-kicker">Vista oficial</p><h2 className="panel-title">Así queda tu vaso</h2></div><span>● EN VIVO</span></div>
          <CupViewer subscribe={preview.subscribe} />
          {teamEdit ? <>
            <button type="button" className="button full-button" aria-haspopup="dialog" disabled={sending} onClick={() => namesDialog.current?.showModal()}>
              <PieceIcon name="Editar" /> Personalizar nombres
            </button>
            <dialog ref={namesDialog} className="names-dialog" aria-labelledby="edit-order-names-title">
              <h2 id="edit-order-names-title">Personalizar los vasos</h2>
              <p>{draft.cupQuantity ?? minCupQuantity} vasos en el pedido.</p>
              <OrderNames model={orderNamesDraft(names, nameEntry, draft.nameDetails)} entry={nameEntry} onEntryChange={setNameEntry}
                onChange={updateOrderNames} disabled={sending} unavailable={!hasNamePlacement} initiallyOpen />
              {orderNames.count > (draft.cupQuantity ?? minCupQuantity) && <p className="warning-notice" role="alert">Hay más nombres que vasos. Quitá los nombres excedentes antes de guardar.</p>}
              <div className="name-detail-actions"><button type="button" className="button button-primary" onClick={() => namesDialog.current?.close()}>Volver al diseño</button></div>
            </dialog>
            <button type="button" className="button full-button team-save-action" data-tour-target="prepare" disabled={sending} onClick={saveTeamDesign}><PieceIcon name="Guardar" />{saveLabel}</button>
            <button type="button" className="inline-action team-return-action" disabled={sending} onClick={teamEdit.cancel}><PieceIcon name="Volver" />{teamEdit.customer ? "Volver a la vista 3D" : "Volver al pedido"}</button></> : <>
            <button className="button full-button" type="button" data-tour-target="prepare" aria-haspopup="dialog"
              disabled={sending} onClick={prepareDesign}>Preparar diseño <span aria-hidden="true">→</span></button>
            <dialog ref={namesDialog} className="names-dialog" aria-labelledby="names-title"
              closedby={sending || receipt ? "none" : "closerequest"}
              onCancel={event => { if (sending || receipt) event.preventDefault(); }}>
              {receipt ? <OrderReceipt {...receipt} onFinish={finishDesign} /> : sending ? <OrderSending /> : <>
                <h2 id="names-title">Preparar diseño</h2>
                {!hasNamePlacement && <section className="warning-notice name-placement-warning" aria-label="Nombre del alumno sin ubicar">
                  <PieceIcon name="Advertencia" />
                  <div>
                    <p>Los nombres no aparecerán en los vasos hasta que ubiques el texto de referencia. Podés confirmar el diseño sin nombres.</p>
                    <button type="button" disabled={sending} onClick={() => {
                      namesDialog.current?.close();
                      editStudentNamePlacement();
                    }}>Agregar nombre del alumno</button>
                  </div>
                </section>}
                <label className="field"><span>Tu nombre</span><input name="customerName" autoComplete="name" value={draft.customerName} placeholder="Ej.: Lucía Pérez" onChange={e => update("customerName", e.target.value)} /></label>
                <fieldset className="order-phone" disabled={draft.customerPhoneFromLink}
                  aria-describedby={draft.customerPhoneFromLink || invalidLinkedPhone ? "order-phone-from-link" : undefined}>
                  <legend>WhatsApp</legend>
                  <PhoneCountryPicker country={phoneFields.country} onSelect={country => {
                    if (country !== phoneFields.country) commit({ ...draft, customerPhoneCountry: country, customerPhone: phoneFields.number });
                  }} />
                  <label className="field order-phone-number"><span>Número con código de área</span>
                    <input name="customerPhone" autoComplete="tel-national" type="tel" maxLength={30} value={phoneFields.number}
                      aria-invalid={invalidLinkedPhone || undefined}
                      aria-describedby={invalidLinkedPhone ? "order-phone-from-link" : undefined}
                      placeholder={phoneFields.country === defaultPhoneCountry ? "Ej.: 9 351 555 0123" : undefined}
                      onChange={e => update("customerPhone", e.target.value)}
                      onPaste={e => {
                        const value = e.clipboardData.getData("text").trim();
                        if (!/^(?:\+|00)/.test(value)) return;
                        const pasted = contactPhoneFields(value);
                        if (pasted.number === value) return;
                        e.preventDefault();
                        commit({ ...draft, customerPhoneCountry: pasted.country, customerPhone: pasted.number });
                      }} />
                  </label>
                  {invalidLinkedPhone ? <div id="order-phone-from-link" className="warning-notice order-phone-warning" role="alert">
                    <PieceIcon name="Advertencia" />
                    <div>
                      <strong>El número de WhatsApp del enlace no es válido</strong>
                      <p>Revisá el país y corregí el número con código de área para confirmar el diseño.</p>
                    </div>
                  </div> : draft.customerPhoneFromLink && <p id="order-phone-from-link" className="order-phone-from-link">
                    <PieceIcon name="Bloqueado" />WhatsApp completado desde el enlace.
                  </p>}
                </fieldset>
                <OrderQuantity value={quantityEntry} disabled={sending} nameCount={orderNames.count} onChange={value => {
                  const quantity = Number(value);
                  if (isCupQuantity(quantity, orderNames.count)) {
                    setInvalidQuantityEntry(undefined);
                    setDraft({ ...draft, cupQuantity: quantity });
                  } else {
                    setInvalidQuantityEntry(value);
                  }
                }} />
                <OrderNames model={orderNames} entry={nameEntry} onEntryChange={setNameEntry}
                  onChange={updateOrderNames} disabled={sending} unavailable={!hasNamePlacement} />
                <div className="order-privacy">
                  <label className="order-privacy-check">
                    <input type="checkbox" checked={privacyAccepted} required aria-describedby="order-privacy-help"
                      onChange={event => setPrivacyAccepted(event.target.checked)} />
                    <span>Acepto la política de privacidad</span>
                  </label>
                  <p id="order-privacy-help">
                    Usamos tus datos para gestionar el pedido y contactarte.
                    {" "}<Link href={privacyPolicyHref} target="_blank" rel="noopener noreferrer">Leer la política</Link>
                  </p>
                </div>
                {sendError && <p className="warning-notice order-send-error" role="alert"><PieceIcon name="Advertencia" />{sendError}</p>}
                <div className="order-dialog-actions">
                  <button type="button" className="button order-dialog-back" onClick={() => namesDialog.current?.close()}>
                    <PieceIcon name="Volver" />Volver al diseño
                  </button>
                  <button type="button" className="button button-primary" disabled={uploadingImage || !canConfirmDesign || !privacyAccepted}
                    aria-describedby={invalidLinkedPhone ? "order-phone-from-link" : undefined} onClick={submitDesign}>Confirmar diseño</button>
                </div>
              </>}
            </dialog>
          </>}
        </aside>
      </div>
      <dialog ref={textDialog} className="names-dialog name-placement-dialog" aria-labelledby="text-options-title">
        <h2 id="text-options-title">Agregar texto</h2>
        <div className="name-placement-options">
          <button type="button" className="button" onClick={() => { textDialog.current?.close(); addFreeText(); }}>Texto libre</button>
          <button type="button" className="button" onClick={() => { textDialog.current?.close(); editStudentNamePlacement(); }}>Nombre del alumno</button>
        </div>
        <button type="button" className="text-link" onClick={() => textDialog.current?.close()}>Cancelar</button>
      </dialog>
      <dialog ref={studentNameDialog} className="names-dialog name-placement-dialog" aria-labelledby="student-name-placement-title"
        onClose={() => setStudentNameMode(null)} onCancel={event => {
          if (studentNameMode === "start") { event.preventDefault(); skipStudentName(); }
        }}>
        {studentNameMode === "remove" ? <>
          <h2 id="student-name-placement-title">¿Quitar el nombre del alumno?</h2>
          <p className="warning-notice"><PieceIcon name="Advertencia" />Si quitás este texto, los nombres cargados no se imprimirán en los vasos.</p>
          <div className="name-placement-options">
            <button type="button" onClick={finishStudentName}>Conservar nombre</button>
            <button type="button" className="button name-placement-remove" onClick={() => {
              editPiece({ hidden: true }); selectPiece(null); finishStudentName();
            }}>Quitar nombre</button>
          </div>
        </> : <>
          <h2 id="student-name-placement-title">Nombre del alumno</h2>
          <p>Escribí un nombre de ejemplo para marcar dónde se imprimirá el nombre de cada alumno. Después podés moverlo y cambiar su estilo.</p>
          <label className="field"><span>Nombre de ejemplo</span><input value={studentNameEntry} maxLength={36} placeholder="Ej.: Valentina"
            onChange={event => setStudentNameEntry(event.target.value)} onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); placeStudentName(); }
            }} /></label>
          <div className="name-placement-options">
            <button type="button" onClick={studentNameMode === "start" ? skipStudentName : finishStudentName}>
              {studentNameMode === "start" ? "Omitir por ahora" : "Cancelar"}
            </button>
            <button type="button" className="button" disabled={!studentNameEntry.trim()} onClick={placeStudentName}>Colocar nombre</button>
          </div>
        </>}
      </dialog>
    </main></InkContext.Provider>
  );
}
