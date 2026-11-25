"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "@fontsource/barlow-condensed/latin-400.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/courier-prime/latin-400.css";
import "@fontsource/courier-prime/latin-700.css";
import { modelVector } from "@/lib/model-vectors";
import { applyTemplate, templates } from "@/lib/templates";
import { ImageImport } from "./image-import";
import { ColorChoice } from "./color-choice";
import { PieceIcon } from "./piece-icon";
import { PieceAdjustment } from "./piece-adjustment";
import { createPieceId, designPalette, removePaletteColor, withPalette, orderedPieces, textKey, textLabels, type PieceStyle, createDetail, EMPTY_DRAFT, DRAFT_STORAGE_KEY, type DesignDraft, type DetailKind, getNames, isContactComplete, parseStoredDraft } from "@/lib/design";

const bundledFonts = ["Barlow Condensed", "Playfair Display", "Courier Prime"];
const designFonts = [...bundledFonts, "Impact, Arial Black", "Arial", "Georgia", "Verdana", "Courier New"];
function focusDesktopText(input: HTMLInputElement | null) {
  if (input && window.matchMedia("(min-width:1101px) and (pointer:fine) and (hover:hover)").matches) {
    input.focus({ preventScroll: true });
  }
}
async function loadCanvas() {
  const [module] = await Promise.all([
    import("./design-canvas"),
    Promise.allSettled(bundledFonts.flatMap(family =>
      [400, 700].map(weight => document.fonts.load(weight + ' 16px "' + family + '"'))
    )),
  ]);
  return module;
}
const DesignCanvas = dynamic(async () => (await loadCanvas()).DesignCanvas, { ssr: false });
const TemplatePreview = memo(dynamic(async () => (await loadCanvas()).TemplatePreview, { ssr: false }));
const CupViewer = dynamic(() => import("./cup-viewer"), { ssr: false });
const DETAILS: Record<DetailKind, Array<[string, string]>> = {
  line: [["Franja recta", "straight"], ["Franja en V", "v"], ["Franja en W", "w"], ["Línea ondulada", "wave"], ["Pincel ancho", "straight"], ["Pincel irregular", "wave"], ["Tres líneas en zigzag", "w"], ["Rayado diagonal", "v"]],
  laurel: [["Laurel clásico", "❧"], ["Ramas con frutos", "❦"], ["Corona de hojas finas", "❨❩"], ["Ramas de olivo", "☙"], ["Corona floral", "✾"], ["Ramas minimalistas", "⌇"]],
  emoji: [["Cara sonriendo", "😀"], ["Cara de fiesta", "🥳"], ["Lentes de sol", "😎"], ["Fuego", "🔥"], ["Corazón", "❤️"], ["Rayo", "⚡"], ["Birrete", "🎓"], ["Estrella", "⭐"], ["Tambor", "🥁"], ["Manos arriba", "🙌"]],
  flag: [["Bandera argentina", "🇦🇷"], ["Malvinas", "✦ MALVINAS ✦"], ["Bandera Córdoba", "☀"],],
};
const DETAIL_TABS: Array<[DetailKind, string]> = [["line", "Franjas y trazos"], ["laurel", "Laureles"], ["emoji", "Emoticones"], ["flag", "Banderas"]];

type TeamEdit = { draft: DesignDraft; code: string; cancel: () => void; save: (draft: DesignDraft, image: string) => Promise<void> };
export function DesignerWorkspace({ teamEdit }: { teamEdit?: TeamEdit } = {}) {
  const [importOpen, setImportOpen] = useState(false);
  const [visibleModels, setVisibleModels] = useState(3);
  const [mobilePanel, setMobilePanel] = useState("Editor");
  const paletteDialog = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const geometryRef = useRef<((patch: PieceStyle) => PieceStyle) | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const captureCup = useRef<(() => string) | null>(null);
  const registerCapture = useCallback((snapshot: (() => string) | null) => { captureCup.current = snapshot; }, []);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [receipt, setReceipt] = useState("");
  const namesDialog = useRef<HTMLDialogElement>(null);
  const [collectContact, setCollectContact] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pastRef = useRef<DesignDraft[]>([]);
  const futureRef = useRef<DesignDraft[]>([]);
  const interactionStartRef = useRef<DesignDraft | null>(null);
  const [draft, setDraft] = useState<DesignDraft>(EMPTY_DRAFT);
  const [gestureDraft, setGestureDraft] = useState<DesignDraft | null>(null);
  const galleryDraft = gestureDraft ?? draft;
  const gallery = useMemo(() => templates.slice(0, visibleModels).map((template, index) => {
    const model = index + 1;
    const applied = galleryDraft.edition === 1 && galleryDraft.modelId === model && !!galleryDraft.templateApplied;
    return { template, model, applied, composition: applied ? galleryDraft : applyTemplate(galleryDraft, model) };
  }), [galleryDraft, visibleModels]);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState<"idle" | "success" | "error">("idle");
  const [detailTab, setDetailTab] = useState<DetailKind>("line");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const imageUrls = useRef<string[]>([]);
  const logoUrl = images.logo ?? null;
  const [preview] = useState(() => {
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
        // The editor paints every frame. Coalesce texture uploads during a gesture.
        const wait = interactionStartRef.current ? 50 - (performance.now() - lastPaint) : 0;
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
    };
  });
  const [zoom, setZoom] = useState(100);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  useLayoutEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setDraft(teamEdit?.draft ?? parseStoredDraft(window.localStorage.getItem(DRAFT_STORAGE_KEY)));
    setHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [teamEdit?.draft]);
  useEffect(() => {
    if (!hydrated) return;
    if (!teamEdit && !gestureDraft) window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    mainRef.current?.setAttribute("data-ready", "true");
  }, [draft, hydrated, teamEdit, gestureDraft]);
  useEffect(() => { const urls = imageUrls.current; return () => urls.forEach(url => URL.revokeObjectURL(url)); }, []);

  function commit(next: DesignDraft) {
    pastRef.current.push(draft);
    futureRef.current = [];
    setDraft(next);
    setHistoryState({ canUndo: true, canRedo: false }); setNotice("idle");
  }
  function update<K extends keyof DesignDraft>(key: K, value: DesignDraft[K]) { commit({ ...draft, [key]: value }); }
  function undo() { const previous = pastRef.current.pop(); if (!previous) return; futureRef.current.push(draft); setDraft(previous); setHistoryState({ canUndo: pastRef.current.length > 0, canRedo: true }); }
  function redo() { const next = futureRef.current.pop(); if (!next) return; pastRef.current.push(draft); setDraft(next); setHistoryState({ canUndo: true, canRedo: futureRef.current.length > 0 }); }
  const palette = designPalette(draft);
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
  function addDetail(kind: DetailKind, label: string, symbol: string) { const detail = createDetail(kind, label, symbol, draft.printColor); commit({ ...draft, details: [...draft.details, detail] }); selectPiece(detail.id); setDetailsOpen(false); }
  function selectPiece(id: string | null, editText = false) {
    if (inspectorRef.current) delete inspectorRef.current.dataset.pinned;
    setSelectedDetailId(id);
    setMenu(editText ? "Editar pieza" : null);
  }
  function beginInteraction() {
    if (interactionStartRef.current) return;
    interactionStartRef.current = draft;
    setGestureDraft(draft);
  }
  function updatePieceLive(id: string, patch: PieceStyle) {
    setDraft(current => ({ ...current, pieces: { ...current.pieces, [id]: { ...current.pieces[id], ...patch } } }));
  }
  function endInteraction() {
    const initial = interactionStartRef.current;
    if (!initial) return;
    pastRef.current.push(initial);
    futureRef.current = [];
    interactionStartRef.current = null;
    setGestureDraft(null);
    setHistoryState({ canUndo: true, canRedo: false });
    setNotice("idle");
  }
  function prepareDesign() {
    if (!isContactComplete(draft)) { setNotice("error"); return; }
    setCollectContact(false);
    setNotice("idle");
    namesDialog.current?.showModal();
  }
  async function submitDesign() {
    if (sending) return;
    setSending(true); setSendError("");
    try {
      const image = captureCup.current?.();
      if (!image) throw new Error("Esperá a que cargue la vista del vaso.");
      if (Object.values(draft.pieces).some(piece => piece.asset && !piece.hidden && !images[piece.asset])) {
        throw new Error("Volvé a cargar los logos de este borrador antes de enviarlo.");
      }
      const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(draft)))), n => n.toString(16).padStart(2, "0")).join("");
      const key = "vasoguira:envio:" + fingerprint;
      const token = localStorage.getItem(key) ?? crypto.randomUUID();
      localStorage.setItem(key, token);
      const res = await fetch("/api/designs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ draft, image, token }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setReceipt(data.code); setNotice("success"); namesDialog.current?.close();
    } catch (error) { setSendError(error instanceof Error ? error.message : "Error de envío. Reintentá."); }
    finally { setSending(false); }
  }
  const missingLogos = Object.entries(draft.pieces).filter(([, p]) => p.asset && !p.hidden && !images[p.asset]);
  async function saveTeamDesign() {
    if (!teamEdit || sending) return;
    setSendError(""); setSending(true);
    try {
      if (missingLogos.length) throw new Error("Reponé los logos originales antes de guardar la nueva muestra.");
      const snapshot = captureCup.current?.();
      if (!snapshot) throw new Error("Esperá a que cargue el vaso.");
      await teamEdit.save(draft, snapshot);
    } catch (error) { setSendError(error instanceof Error ? error.message : "No pudimos guardar el diseño."); }
    finally { setSending(false); }
  }
  function selectLogo(file: File | undefined) {
    if (!file) return;
    const missing = missingLogos[0];
    const asset = missing?.[1].asset ?? createPieceId();
    const pieceId = missing?.[0] ?? (logoUrl ? "logo:" + asset : "logo");
    const url = URL.createObjectURL(file);
    imageUrls.current.push(url);
    setImages(current => ({ ...current, logo: current.logo ?? url, [asset]: url }));
    if (!missing) update("pieces", { ...draft.pieces, [pieceId]: { asset } });
    selectPiece(pieceId);
    if (fileRef.current) fileRef.current.value = "";
  }

  const names = getNames(draft.names);
  const selectedDetail = draft.details.find((item) => item.id === selectedDetailId) ?? null;
  const id = selectedDetailId;
  const vector = id ? modelVector(id, draft.modelId, draft.additionalColors.length, draft.edition) : undefined;
  const key = id ? textKey(id) : undefined;
  const piece = (id && draft.pieces[id]) || {};
  const isLogo = id?.split(":")[0] === "logo" && !!logoUrl;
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
    if (selectedDetail) update("details", draft.details.filter(d => d.id !== id));
    else editPiece({ hidden: true });
    selectPiece(null);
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
          ...piece, x: (piece.x ?? origin[0]) + 16, y: (piece.y ?? origin[1]) + 16,
          asset: isLogo ? piece.asset ?? "logo" : undefined, text: key ? piece.text ?? draft[key] : undefined
        }
      }
    });
    selectPiece(copyId);
  }
  const previewStyle = { "--cup-color": draft.cupColor, "--secondary-color": draft.secondaryColor, "--print-color": draft.printColor, "--extra-color": draft.extraColor } as CSSProperties;

  return (
    <main className="designer-page" ref={mainRef}>
      <header className="designer-topbar">
        <Link href="/" aria-label="Volver al inicio"><Image src="/logo-vasoguira.png" alt="Vaso Güira" width={110} height={48} /></Link>
        <div><h1>Mesa de diseño · Plantilla 27 × 21 cm</h1><span>Todo el proyecto en una sola vista</span></div>
        <span className="save-state">{teamEdit ? teamEdit.code : "● Borrador local guardado"}</span>
      </header>

      <nav className="panel-switcher" aria-label="Panel del diseñador">
        {["Editor", "Diseños prearmados"].map(panel => (
          <button key={panel} type="button" aria-pressed={mobilePanel === panel}
            onClick={() => setMobilePanel(panel)}>{panel}</button>
        ))}
      </nav>
      <div className="designer-layout designer-layout-pro" data-panel={mobilePanel}>
        <aside className="control-panel control-panel-pro">
          <div className="template-gallery" aria-label="Modelos disponibles">
            {gallery.map(({ template, model, applied, composition }) => {
              return <button type="button" key={model} aria-label={`Elegir modelo ${model}: ${template.name}`}
                aria-pressed={applied} onClick={() => {
                  if (!applied) { commit(composition); selectPiece(null); }
                  setMobilePanel("Editor");
                }}>
                <TemplatePreview draft={composition} images={images} logoUrl={logoUrl} />
                <span className="template-number">{String(model).padStart(2, "0")}</span>
              </button>;
            })}
          </div>
          {visibleModels < templates.length && <button type="button" className="inline-action template-more"
            onClick={() => setVisibleModels(n => Math.min(n + 3, templates.length))}>Cargar más</button>}
        </aside>

        <section className="editor-stage" aria-label="Editor del diseño">
          <div className="editor-toolbar">
            <div className="zoom-controls"><button type="button" onClick={() => setZoom(Math.max(60, zoom - 10))}>−</button><strong>{zoom}%</strong><button type="button" onClick={() => setZoom(Math.min(130, zoom + 10))}>＋</button></div>
            <button type="button" className="palette-trigger" aria-haspopup="dialog" onClick={() => paletteDialog.current?.showModal()}>Colores</button>
            <dialog ref={paletteDialog} className="names-dialog palette-dialog" aria-labelledby="palette-title">
              <header><h2 id="palette-title">Colores del diseño</h2><button type="button" className="color-close" onClick={() => paletteDialog.current?.close()} aria-label="Cerrar colores"><PieceIcon name="Cerrar" /></button></header>
              <div className="palette-list">{palette.map((color, index) => {
                if (draft.paletteLinks?.[index] !== undefined) return null;
                const label = ["Principal", "Secundario", "Nombres", "Extra"][index] ?? "Color " + (index + 1);
                return <div key={index}><ColorChoice label={label} name={`Color de paleta · ${label}`} value={color} onChange={value => changeColor(index, value)} />
                  <button type="button" disabled={palette.length - Object.keys(draft.paletteLinks ?? {}).length <= 1} aria-label={`Quitar ${label}`} onClick={() => { commit(removePaletteColor(draft, index)); selectPiece(null); }}>Quitar</button></div>;
              })}</div>
              <footer><button type="button" onClick={addColor}><PieceIcon name="Agregar" />Agregar color</button><button type="button" onClick={shuffleColors}><PieceIcon name="Mezclar" />Cambiar combinación</button></footer>
            </dialog>
            <div className="history-controls"><button type="button" disabled={!historyState.canUndo} onClick={undo} aria-label="Deshacer">↶</button><button type="button" disabled={!historyState.canRedo} onClick={redo} aria-label="Rehacer">↷</button></div>
          </div>
          <div className="canvas-zone canvas-zone-pro"><div className="canvas-frame" style={{ width: `${zoom}%` }}><div className="canvas-label"><span>Tocá un texto o una figura para editar</span>
            <select aria-label="Elegir un texto del lienzo" value="" onChange={e => selectPiece(e.target.value, true)}>
              <option disabled value="">Elegir texto…</option>
              {layers.map(pieceId => {
                const field = textKey(pieceId);
                return field && <option key={pieceId} value={pieceId}>{draft.pieces[pieceId]?.text || draft[field] || textLabels[field]}</option>;
              })}
            </select></div><DesignCanvas images={images} geometryRef={geometryRef} inspectorRef={inspectorRef} draft={draft} logoUrl={logoUrl} onSelectDetail={selectPiece} selected={id} onPieceFinish={updatePieceLive} onInteractionStart={() => { setMenu(null); beginInteraction(); }} onInteractionEnd={endInteraction} onPreviewChange={preview.publish} /></div></div>
          <div className="piece-actions" role="group" aria-label="Herramientas del diseño">
            <button type="button" onClick={() => {
              const newId = "slogan:" + createPieceId();
              const offset = Object.values(draft.pieces).filter(piece => piece.text !== undefined).length % 8;
              update("pieces", { ...draft.pieces, [newId]: { x: 180 + offset * 12, y: 160 + offset * 26, text: "Nuevo texto" } });
              setDetailsOpen(false);
              selectPiece(newId); setMenu("Editar pieza");
            }}><PieceIcon name="Texto" /><span>Agregar texto</span></button>
            <button type="button" title={missingLogos.length ? "Volver a cargar la imagen" : "Agregar imagen"} onClick={() => fileRef.current?.click()}><PieceIcon name="Imagen" /><span>Imagen</span></button>
            <button type="button" className={detailsOpen ? "active" : ""} aria-label="Agregar detalles" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}><PieceIcon name="Detalles" /><span>Detalles</span></button>
            <button type="button" className="extract-tool" onClick={() => setImportOpen(true)}><PieceIcon name="Extraer" /><span>Extraer diseño</span></button>
            <button type="button" className="dock-only" aria-haspopup="dialog" onClick={() => paletteDialog.current?.showModal()}><PieceIcon name="Color" /><span>Colores</span></button>
            <button type="button" className="dock-only dock-primary" disabled={sending} onClick={() => {
              if (teamEdit) { void saveTeamDesign(); return; }
              setCollectContact(true); setSendError(""); namesDialog.current?.showModal();
            }}>{teamEdit ? "Guardar diseño" : "Preparar diseño"} <PieceIcon name="Siguiente" /></button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(event) => selectLogo(event.target.files?.[0])} />
          </div>
          {importOpen && <ImageImport onClose={() => setImportOpen(false)} onApply={layers => {
            const pieces = { ...draft.pieces };
            let selected = "";
            for (const layer of layers) { selected = "import:" + createPieceId(); pieces[selected] = layer; }
            commit({ ...draft, pieces }); selectPiece(selected); setDetailsOpen(false);
          }} />}
          {detailsOpen && <dialog className="details-tray" aria-label="Catálogo de detalles"
            ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}
            onCancel={() => setDetailsOpen(false)}><header><div><strong>Agregar detalles</strong></div><button type="button" onClick={() => setDetailsOpen(false)} aria-label="Cerrar detalles"><PieceIcon name="Cerrar" /></button></header><div className="detail-tabs" role="tablist">{DETAIL_TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={detailTab === key} onClick={() => setDetailTab(key)}>{label}</button>)}</div><div className="detail-grid" key={detailTab}>{DETAILS[detailTab].map(([label, symbol]) => <button type="button" key={label} onClick={() => addDetail(detailTab, label, symbol)}><b>{detailTab === "line" ? <span className={`detail-line ${symbol}`} /> : symbol}</b><span>{label}</span></button>)}</div></dialog>}
          {id && !piece.hidden && !detailsOpen && (key || isLogo || selectedDetail || vector || piece.vectorPath) && <aside ref={inspectorRef} data-open={!!menu} title={key ? textLabels[key] : selectedDetail?.label ?? vector?.label ?? (piece.vectorPath ? "Color extraído" : "Imagen o logo")} className="selection-bar piece-inspector" aria-label="Editar pieza">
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
                {key && <label className="piece-content">Texto <input key={id} ref={focusDesktopText} enterKeyHint="done" onFocus={e => e.currentTarget.select()} onKeyDown={e => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                }} placeholder="Ej.: Juntos hasta el final" aria-label="Contenido de la pieza" maxLength={key === "specialty" ? 50 : key === "slogan" ? 80 : 36} value={piece.text ?? draft[key]} onChange={e => id === key ? update(key, e.target.value) : editPiece({ text: e.target.value })} /></label>}
                {["Color", ...(key ? ["Orientación", "Curva", "Fuente"] : []), "Capa", "Tamaño", ...(selectedDetail?.kind === "line" || vector?.kind === "line" ? ["Grosor"] : []), "Giro"].map(label => <button className="piece-option" key={label} onClick={() => setMenu(label)}><PieceIcon name={label} />{label}<PieceIcon name="Siguiente" /></button>)}
                <button className="piece-duplicate" onClick={duplicatePiece}><PieceIcon name="Duplicar" />Duplicar</button>
              </>}
              {menu === "Orientación" && <><label>Alineación <select value={piece.align ?? "center"} onChange={e => editPiece({ align: e.target.value as PieceStyle["align"] })}><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select></label>{["Horizontal", "Vertical"].map((name, i) => <button key={name} aria-pressed={!!piece.vertical === !!i} onClick={() => editPiece({ vertical: !!i })}>{name}</button>)}</>}
              {menu === "Fuente" && <div className="piece-fonts" role="group" aria-label="Familia tipográfica">
                {designFonts.map(font => <button key={font} aria-pressed={font === (piece.font ?? (key === "headline" ? "Impact, Arial Black" : "Arial"))}
                  style={{ fontFamily: font }} onClick={() => editPiece({ font })}>{font === "Impact, Arial Black" ? "Impact" : font}</button>)}
              </div>}
              {menu === "Capa" && <><button disabled={layers.at(-1) === id} onClick={() => moveLayer(1)}>Mover capa hacia arriba</button><button disabled={layers[0] === id} onClick={() => moveLayer(-1)}>Mover capa hacia abajo</button></>}
              {menu === "Color" && <>{!isLogo && <><ColorChoice label="Relleno" value={piece.color ?? selectedDetail?.color ?? palette[vector?.slot ?? 2]} onChange={color => editPiece({ color, paletteIndex: undefined })} />
                <div>{palette.map((color, index) => <button key={index} aria-label={`Aplicar color ${color}`} style={{ background: color, height: 24 }} onClick={() => editPiece({ color, paletteIndex: index })} />)}</div></>}
                {key && <><ColorChoice label="Borde" value={piece.border ?? "#000000"} onChange={border => editPiece({ border, borderWidth: piece.borderWidth || 1 })} />
                  <label>Grosor del borde <input type="range" min="0" max="50" value={piece.borderWidth ?? 0} onChange={e => editPiece({ border: piece.border ?? "#000000", borderWidth: +e.target.value })} /></label>
                </>}
                <ColorChoice label="Sombra" value={piece.shadow ?? "#000000"} onChange={shadow => editPiece({ shadow, shadowOffset: piece.shadowOffset || 2 })} />
                {([["Horizontal", "shadowOffset", -30, 30, 0], ["Vertical", "shadowY", -30, 30, piece.shadowOffset ?? 0], ["Opacidad", "shadowOpacity", 0, 100, 65], ["Desenfoque", "shadowBlur", 0, 30, 0]] as const).map(([label, field, min, max, initial]) =>
                  <label key={field}>{label} <input type="range" min={min} max={max} value={piece[field] ?? initial}
                    onChange={e => editPiece({ shadow: piece.shadow ?? "#000000", [field]: +e.target.value })} /></label>)}
                <button onClick={() => editPiece({ shadow: undefined, shadowOffset: 0, shadowY: 0, shadowBlur: 0 })}>Quitar sombra</button>
              </>}
              {menu === "Tamaño" && <PieceAdjustment label={menu} value={(piece.scale ?? 1) * 100} min={10} max={600} initial={100} unit="%" change={v => editPiece({ scale: v / 100 })} start={beginInteraction} end={endInteraction} />}
              {menu === "Giro" && <PieceAdjustment label={menu} value={piece.rotation ?? selectedDetail?.rotation ?? 0} min={-180} max={180} initial={0} unit="°" change={v => editPiece({ rotation: v })} start={beginInteraction} end={endInteraction} />}
              {menu === "Curva" && <PieceAdjustment label={menu} value={piece.curve ?? 0} min={-100} max={100} initial={0} change={v => editPiece({ curve: v })} start={beginInteraction} end={endInteraction} />}
              {menu === "Grosor" && <PieceAdjustment label={menu} value={piece.thickness ?? (vector?.kind === "line" ? vector.thickness : 12)} min={1} max={vector ? 160 : 42} initial={vector?.kind === "line" ? vector.thickness : 12} change={v => editPiece({ thickness: v })} start={beginInteraction} end={endInteraction} />}
            </>}
          </aside>}
        </section>

        <aside className="preview-panel preview-panel-pro">
          <div className="preview-heading"><div><p className="panel-kicker">Vista oficial</p><h2 className="panel-title">Así queda tu vaso</h2></div><span>● EN VIVO</span></div>
          <CupViewer capture={registerCapture} subscribe={preview.subscribe}>{previewTexture => <div className="dual-preview" style={previewStyle}>
            <CupPreview side="front" texture={previewTexture} />
            <CupPreview side="back" texture={previewTexture} />
          </div>}</CupViewer>
          {teamEdit ? <><button className="button full-button" disabled={sending} onClick={saveTeamDesign}>Guardar diseño del equipo</button>
            <button className="inline-action" onClick={teamEdit.cancel}>Volver al pedido</button>
            {sendError && <p role="alert">{sendError}</p>}</> : <><details className="contact-block"><summary>Datos para enviar el diseño</summary><label className="field"><span>Tu nombre</span><input name="customerName" placeholder="Ej.: Lucía Pérez" aria-label="Tu nombre" value={draft.customerName} onChange={(event) => update("customerName", event.target.value)} /></label><label className="field"><span>WhatsApp</span><input name="customerPhone" placeholder="Ej.: 351 555 0123" aria-label="WhatsApp" inputMode="tel" value={draft.customerPhone} onChange={(event) => update("customerPhone", event.target.value)} /></label></details>
            <button className="button full-button" type="button" onClick={prepareDesign}>Preparar diseño <span>→</span></button>
            <dialog ref={namesDialog} className="names-dialog" aria-labelledby="names-title">
              <h2 id="names-title">{collectContact ? "Preparar diseño" : "Nombres para los vasos"}</h2>
              {collectContact && <>
                <label className="field"><span>Tu nombre</span><input autoComplete="name" value={draft.customerName} placeholder="Ej.: Lucía Pérez" onChange={e => update("customerName", e.target.value)} /></label>
                <label className="field"><span>WhatsApp</span><input autoComplete="tel" type="tel" value={draft.customerPhone} placeholder="Ej.: 351 555 0123" onChange={e => update("customerPhone", e.target.value)} /></label>
              </>}
              <label className="field"><span>Lista de nombres · uno por línea</span>
                <textarea name="names" aria-label="Lista de nombres" maxLength={8000} placeholder={"Valentina\nMateo\nSofía"} value={draft.names} onChange={event => update("names", event.target.value)} />
              </label>
              <p>{names.length} de 400 nombres</p>
              {sendError && <p role="alert">{sendError}</p>}
              <div>
                <button type="button" onClick={() => namesDialog.current?.close()}>Volver al diseño</button>
                <button type="button" className="button button-primary" disabled={sending || !isContactComplete(draft) || !names.length || names.length > 400} onClick={submitDesign}>{sending ? "Enviando…" : "Confirmar lista"}</button>
              </div>
            </dialog>
            {notice === "error" && <p className="notice error" role="alert">Completá tu nombre y un teléfono válido para continuar.</p>}
            {notice === "success" && <p className="notice success" role="status">Diseño listo. Código de seguimiento: <strong>{receipt}</strong>. El equipo recibió la confirmación.</p>}</>}
        </aside>
      </div>
    </main>
  );
}

function CupPreview({ side, texture }: { side: "front" | "back"; texture: string | null }) {
  const textureStyle = texture ? { backgroundImage: `url(${texture})` } : undefined;
  return <figure className={`physical-preview ${side}`} aria-label={`Previsualización fiel del ${side === "front" ? "frente" : "dorso"}`}>
    <div className="cup-hardware">
      <div className="metal-handle" aria-hidden="true" />
      <div className="metal-leg" aria-hidden="true" />
      <div className="cup-vessel">
        <div className="cup-texture" data-testid={`cup-texture-${side}`} style={textureStyle} />
        <div className="cup-dimples" aria-hidden="true" />
        <div className="cup-gloss" aria-hidden="true" />
      </div>
    </div>
    <figcaption>{side === "front" ? "Frente" : "Atrás"}</figcaption>
  </figure>;
}
