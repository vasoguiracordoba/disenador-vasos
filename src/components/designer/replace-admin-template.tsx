"use client";

import { useId, useRef, useState } from "react";
import { maxFileBytes } from "@/lib/image-processing/types";
import { checkDimensions, validateUpload } from "@/lib/image-processing/validation";
import { PieceIcon } from "./piece-icon";

type TemplateImage = { blob: Blob; width: number; height: number };
const fileSizeFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export function ReplaceAdminTemplate({ disabled, hasNames, onApply }: {
  disabled: boolean;
  hasNames: boolean;
  onApply: (image: TemplateImage) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = useId();
  const description = useId();
  const formats = useId();
  const fileError = useId();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function replace() {
    if (!file || disabled || busy) return;
    setError("");
    setBusy(true);
    let url: string | undefined;
    try {
      const type = await validateUpload(file);
      if (type === "image/svg+xml") throw new Error("Elegí una plantilla en PNG, JPG o WebP.");
      const blob = file.type === type ? file : new Blob([file], { type });
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode().catch(() => { throw new Error("No pudimos abrir la plantilla. Revisá el archivo y volvé a intentarlo."); });
      const { naturalWidth: width, naturalHeight: height } = image;
      checkDimensions(width, height);
      onApply({ blob, width, height });
      dialog.current?.close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "No pudimos cargar la plantilla.");
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="replace-reference-trigger" aria-haspopup="dialog" disabled={disabled} onClick={() => dialog.current?.showModal()}>
      <PieceIcon name="Subir" /> Cargar plantilla
    </button>
    <dialog ref={dialog} className="design-start-dialog admin-template-dialog" aria-labelledby={title} aria-describedby={description}
      closedby={busy ? "none" : "closerequest"} onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => form.current?.reset()}>
      <header className="design-start-header admin-template-header">
        <span className="admin-template-heading-icon"><PieceIcon name="Capa" /></span>
        <div>
          <h2 id={title}>Reemplazar plantilla</h2>
          <p id={description}>La imagen sustituirá todas las capas del diseño actual.</p>
        </div>
        <button type="button" aria-label="Cerrar" disabled={busy} onClick={() => dialog.current?.close()}><PieceIcon name="Cerrar" /></button>
      </header>
      <form ref={form} className="admin-template-form" onSubmit={event => { event.preventDefault(); void replace(); }}
        onReset={() => { setFile(undefined); setError(""); }}>
        <div className="admin-template-upload">
          <label className="admin-template-file" data-selected={Boolean(file)} data-invalid={Boolean(error)}>
            <span className="admin-template-file-icon"><PieceIcon name={file ? "Documento" : "Subir"} /></span>
            <span className="admin-template-file-copy">
              <strong title={file?.name}>{file?.name ?? "Elegir archivo"}</strong>
              <span>{file ? fileSizeFormat.format(file.size / 1024) + " KB" : "Seleccioná la plantilla desde tu dispositivo"}</span>
            </span>
            {file && <span className="admin-template-file-change">Cambiar</span>}
            <input type="file" aria-label="Archivo de plantilla" aria-invalid={Boolean(error)}
              aria-describedby={error ? `${formats} ${fileError}` : formats}
              accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => {
                setFile(event.target.files?.[0]);
                setError("");
              }} />
          </label>
          <p id={formats} className="admin-template-formats">PNG, JPG o WebP · Hasta {maxFileBytes / 1024 ** 2} MB</p>
          {error && <p id={fileError} className="admin-template-note admin-template-error" role="alert"><PieceIcon name="Error" />{error}</p>}
        </div>
        <div className="admin-template-notes">
          <p className="admin-template-note"><PieceIcon name="Deshacer" /><span>Podés deshacer el reemplazo desde el editor. El pedido se actualiza al guardar.</span></p>
          {hasNames && <p className="warning-notice admin-template-note"><PieceIcon name="Información" /><span>La lista de nombres se conserva. Volvé a ubicar el texto «Nombre del alumno» para imprimirlos.</span></p>}
        </div>
        <div className="admin-template-actions">
          <button type="button" className="reference-secondary" disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" className="button button-primary" disabled={!file || busy || disabled}>
            {busy ? <span className="order-sending-spinner" aria-hidden="true" /> : <PieceIcon name="Subir" />}
            {busy ? "Cargando plantilla…" : "Reemplazar diseño"}
          </button>
        </div>
      </form>
    </dialog>
  </>;
}
