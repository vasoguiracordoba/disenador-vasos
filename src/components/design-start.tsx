"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DRAFT_STORAGE_KEY } from "@/lib/design";
import { writeDraftImages } from "@/lib/image-processing/draft-images";
import { PieceIcon } from "./designer/piece-icon";
import { resumeSubmittedDraftCleanup } from "@/lib/submitted-draft";

const ReferenceDesignUpload = dynamic(() => import("./reference-design-upload").then(module => module.ReferenceDesignUpload), {
  ssr: false, loading: () => <p role="status">Cargando el asistente…</p>,
});
type StartMode = "manual" | "reference";

const LinkedStart = createContext<(() => void) | null>(null);

export function LinkedDesignStart({ landing, editor }: { landing: ReactNode; editor: ReactNode }) {
  const [entered, setEntered] = useState(false);
  if (entered) return editor;
  return <LinkedStart.Provider value={() => setEntered(true)}>{landing}</LinkedStart.Provider>;
}

export function DesignStart({ label, className, primary = false }: { label: string; className: string; primary?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const enterLinkedEditor = useContext(LinkedStart);
  const autoOpen = primary && Boolean(enterLinkedEditor);
  const titleId = useId();
  const [reference, setReference] = useState(false);
  const [pendingMode, setPendingMode] = useState<StartMode>();
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState("");
  const [reconstructing, setReconstructing] = useState(false);
  const busy = reconstructing || discarding;

  useEffect(() => { void resumeSubmittedDraftCleanup().catch(() => undefined); }, []);
  useEffect(() => {
    if (autoOpen && !dialog.current?.open) dialog.current?.showModal();
  }, [autoOpen]);

  function openSavedDesign() {
    dialog.current?.close();
    if (enterLinkedEditor) {
      enterLinkedEditor();
      return;
    }
    // The editor must load the just-saved draft and its assets instead of resuming a cached workspace.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/disenar");
  }

  function startDesign(mode: StartMode) {
    if (mode === "reference") setReference(true);
    else openSavedDesign();
  }

  function chooseMode(mode: StartMode) {
    if (localStorage.getItem(DRAFT_STORAGE_KEY) !== null) setPendingMode(mode);
    else startDesign(mode);
  }

  async function discardDraft(mode: StartMode) {
    if (discarding) return;
    setDiscarding(true);
    setError("");
    try {
      await writeDraftImages({});
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setPendingMode(undefined);
      startDesign(mode);
    } catch {
      setError("No pudimos descartar el borrador de este dispositivo. Volvé a intentarlo.");
    } finally {
      setDiscarding(false);
    }
  }

  return <>
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {label}
    </button>
    <dialog ref={dialog} className="design-start-dialog" aria-labelledby={titleId}
      closedby={busy ? "none" : "closerequest"}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => {
        setReference(false);
        setPendingMode(undefined);
        setError("");
        setReconstructing(false);
      }}>
      <header className="design-start-header">
        <h2 id={titleId}>{reference ? "Diseñá desde una foto" : pendingMode ? "Tenés un borrador local" : "¿Cómo querés diseñar tu vaso?"}</h2>
        {!reconstructing && <form method="dialog">
          <button type="submit" disabled={discarding} aria-label="Cerrar opciones"><PieceIcon name="Cerrar" /></button>
        </form>}
      </header>
      {reference ? <ReferenceDesignUpload onReconstructionChange={setReconstructing} onOpenEditor={openSavedDesign} /> : pendingMode ?
        <div className="design-start-options" aria-busy={discarding}>
          <div className="warning-notice">
            <PieceIcon name="Advertencia" />
            <span>Podés retomar el borrador guardado en este dispositivo. Si empezás de cero, se eliminará junto con sus imágenes.</span>
          </div>
          {error && <p className="warning-notice" role="alert">{error}</p>}
          <div className="reference-actions design-start-draft-actions">
            <button type="button" className="button" disabled={discarding} onClick={openSavedDesign}>
              <PieceIcon name="Siguiente" /> Continuar con el borrador
            </button>
            <button type="button" className="reference-secondary" disabled={discarding} onClick={() => void discardDraft(pendingMode)}>
              <PieceIcon name="Eliminar" /> {discarding ? "Descartando…" : "Comenzar de cero"}
            </button>
          </div>
        </div> :
        <div className="design-start-options">
          <button type="button" className="design-start-option design-start-option-manual" onClick={() => chooseMode("manual")}
            aria-labelledby={`${titleId}-manual`} aria-describedby={`${titleId}-manual-description`}>
            <span className="design-start-option-icon"><PieceIcon name="Editar" /></span>
            <span className="design-start-option-copy">
              <strong id={`${titleId}-manual`}>Diseñar a mano</strong>
              <span id={`${titleId}-manual-description`}>Elegí una plantilla y personalizá los colores, textos y detalles.</span>
            </span>
            <span className="design-start-option-arrow"><PieceIcon name="Siguiente" /></span>
          </button>
          <button type="button" className="design-start-option" onClick={() => chooseMode("reference")}
            aria-labelledby={`${titleId}-photo`} aria-describedby={`${titleId}-photo-description`}>
            <span className="design-start-option-icon"><PieceIcon name="Imagen" /></span>
            <span className="design-start-option-copy">
              <strong id={`${titleId}-photo`}>Empezar con una foto de referencia</strong>
              <span id={`${titleId}-photo-description`}>Subí una foto de la campera, remera o bandera del curso y recreá su estampa con IA.</span>
            </span>
            <span className="design-start-option-arrow"><PieceIcon name="Siguiente" /></span>
          </button>
        </div>}
    </dialog>
  </>;
}
