"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PieceIcon } from "@/components/designer/piece-icon";

type ShareMessage = { code: string; message: string };
type Preparation = ShareMessage | { error: string };
const prepareError = "No pudimos preparar el mensaje. Volvé a intentarlo.";
// Leave room for the different caption limits enforced by WhatsApp clients.
const maxCaptionLength = 900;

export function ProductionShare({ db, id, disabled, image, imagePending, onCopied }: {
  db: SupabaseClient;
  id: string;
  disabled: boolean;
  image: { url: string; blob: Blob } | null;
  imagePending: boolean;
  onCopied: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const [preparation, setPreparation] = useState<Preparation>();
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function prepare() {
      try {
        const { data } = await db.auth.getSession();
        if (!data.session) throw new Error();
        const response = await fetch(`/api/admin/production/${id}/share`, {
          headers: { Authorization: "Bearer " + data.session.access_token }, signal: controller.signal,
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        setPreparation(response.ok ? result as ShareMessage : { error: result.message ?? prepareError });
      } catch {
        if (!controller.signal.aborted) setPreparation({ error: prepareError });
      }
    }
    void prepare();
    return () => controller.abort();
  }, [db, id, attempt]);

  const ready = preparation && "message" in preparation ? preparation : undefined;
  const loading = !preparation || (Boolean(ready) && imagePending);

  async function share() {
    if (ready && image && ready.message.length <= maxCaptionLength && navigator.share && navigator.canShare) {
      const file = new File([image.blob], `${ready.code}-plantilla.png`, { type: "image/png" });
      const files = [file];
      const text = ready.message;
      if (navigator.canShare({ files }) && navigator.canShare({ text }) && navigator.canShare({ files, text })) {
        setSharing(true);
        try {
          await navigator.share({ files, text });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
        } finally {
          setSharing(false);
        }
      }
    }
    setCopied(false);
    dialog.current?.showModal();
  }

  async function copyMessage() {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(ready.message);
      setCopied(true);
      onCopied();
    } catch {
      messageField.current?.focus();
      messageField.current?.select();
    }
  }

  return <>
    <button type="button" className="orders-button orders-share-trigger" onClick={() => void share()}
      disabled={disabled || loading || sharing} aria-busy={loading || sharing}>
      {loading || sharing ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Compartir" />}
      {loading ? "Preparando WhatsApp…" : "Compartir por WhatsApp"}
    </button>
    <dialog ref={dialog} className="orders-delete-dialog orders-share-dialog" aria-labelledby="orders-share-title">
      <header>
        <h3 id="orders-share-title">Compartir por WhatsApp</h3>
        <form method="dialog">
          <button className="orders-button orders-share-close" type="submit" aria-label="Cerrar">
            <PieceIcon name="Cerrar" />
          </button>
        </form>
      </header>
      {ready ? <>
        <p>Copiá el mensaje, elegí el chat en WhatsApp y pegalo en lugar del texto inicial. {image && "Descargá la plantilla para adjuntarla."}</p>
        {!image && <p className="orders-share-warning" role="status">
          <PieceIcon name="Advertencia" /> No se pudo recuperar la plantilla plana de este pedido.
        </p>}
        <label>Mensaje del pedido
          <textarea ref={messageField} readOnly value={ready.message} rows={6} />
        </label>
        <div className="orders-share-actions">
          <button type="button" className="orders-button" onClick={() => void copyMessage()}>
            <PieceIcon name={copied ? "Confirmado" : "Duplicar"} />{copied ? "Mensaje copiado" : "Copiar mensaje"}
          </button>
          {image && <a className="orders-button" href={image.url} download={`${ready.code}-plantilla.png`}>
            <PieceIcon name="Descargar" />Descargar plantilla
          </a>}
          <a className="orders-button orders-primary" href="https://wa.me/?text=Pedido%20de%20producci%C3%B3n" target="_blank" rel="noopener noreferrer">
            <PieceIcon name="Compartir" />Abrir WhatsApp
          </a>
        </div>
      </> : <>
        <p className="orders-share-warning" role="alert">
          <PieceIcon name="Advertencia" />{preparation && "error" in preparation ? preparation.error : prepareError}
        </p>
        <button type="button" className="orders-button" onClick={() => {
          dialog.current?.close();
          setPreparation(undefined);
          setAttempt(value => value + 1);
        }}><PieceIcon name="Actualizar" />Reintentar</button>
      </>}
    </dialog>
  </>;
}
