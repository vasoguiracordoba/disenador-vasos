"use client";

import dynamic from "next/dynamic";
import { useId, useRef, useState } from "react";
import { PieceIcon } from "./piece-icon";
import type { DesignDraft } from "@/lib/design";
import type { StoredImage } from "@/lib/image-processing/draft-images";

const ReferenceDesignUpload = dynamic(() => import("../reference-design-upload").then(module => module.ReferenceDesignUpload), {
  ssr: false, loading: () => <p role="status">Cargando el asistente…</p>,
});

export function ReplaceReference({ disabled, onApply }: {
  disabled: boolean;
  onApply?: (draft: DesignDraft, assets: Record<string, StoredImage>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  return <>
    <button type="button" className="replace-reference-trigger" aria-haspopup="dialog" disabled={disabled} onClick={() => dialog.current?.showModal()}>
      <PieceIcon name="Imagen" /> Cambiar foto
    </button>
    <dialog ref={dialog} className="design-start-dialog" aria-labelledby={title} closedby={busy ? "none" : "closerequest"}
      onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => { setConfirmed(false); setBusy(false); }}>
      <header className="design-start-header">
        <h2 id={title}>{confirmed ? "Diseñá desde otra foto" : "¿Reemplazar el diseño?"}</h2>
        {!busy && <form method="dialog"><button type="submit" aria-label="Cerrar"><PieceIcon name="Cerrar" /></button></form>}
      </header>
      {confirmed ? <ReferenceDesignUpload replaceDraft onApply={onApply} onReconstructionChange={setBusy}
        onOpenEditor={() => { if (onApply) dialog.current?.close(); else window.location.reload(); }} /> :
        <div className="design-start-options">
          <p className="warning-notice"><PieceIcon name="Advertencia" /><span>{onApply
            ? "La nueva estampa reemplazará el diseño abierto, incluidas sus imágenes, textos y cambios. El pedido se actualizará cuando guardes."
            : "Al aplicar la nueva estampa se descartará todo el borrador actual, incluidas sus imágenes, textos y cambios."}</span></p>
          <div className="reference-actions design-start-draft-actions">
            <button type="button" className="button" onClick={() => setConfirmed(true)}><PieceIcon name="Siguiente" /> Continuar</button>
            <button type="button" className="reference-secondary" onClick={() => dialog.current?.close()}><PieceIcon name="Volver" /> Conservar borrador</button>
          </div>
        </div>}
    </dialog>
  </>;
}
