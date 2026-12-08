"use client";

import { useRef, useState } from "react";
import { publicDesignHref } from "@/lib/order-reference";
import { PieceIcon } from "./piece-icon";

const focusHeading = (element: HTMLHeadingElement | null) => { element?.focus(); };
// Leave room for WhatsApp clients with shorter attachment captions.
const maxCaptionLength = 900;

export function OrderSending() {
  return <section className="order-sending" role="status">
    <span className="order-sending-spinner" aria-hidden="true" />
    <h2 id="names-title" tabIndex={-1} ref={focusHeading}>Enviando tu diseño…</h2>
    <p>Estamos guardando la solicitud y preparando el enlace de la vista 3D.</p>
  </section>;
}

export function OrderReceipt({ code, viewCode, image, names, quantity, onFinish }: {
  code: string; viewCode: string; image: string; names: string[]; quantity: number; onFinish: () => Promise<void>;
}) {
  const codeText = useRef<HTMLElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const [codeCopyState, setCodeCopyState] = useState<"copied" | "manual">();
  const [shareFallback, setShareFallback] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState(false);
  const url = new URL(publicDesignHref(viewCode), window.location.origin).href;
  const fileName = `${code}-plantilla.png`;
  const summary = [
    `Código de diseño: ${code}`,
    `Ver diseño en 3D: ${url}`,
    "",
    `Vasos en total: ${quantity}`,
    `Con nombre: ${names.length}`,
    `Sin nombre: ${quantity - names.length}`,
  ].join("\n");
  const message = names.length
    ? `${summary}\n\nLista de nombres\n${names.map((name, index) => `${index + 1}. ${name}`).join("\n")}`
    : summary;
  const longMessage = message.length > maxCaptionLength;
  const whatsAppHref = `https://wa.me/?text=${encodeURIComponent(longMessage ? summary : message)}`;
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCodeCopyState("copied");
    } catch {
      const selection = window.getSelection();
      if (selection && codeText.current) {
        selection.selectAllChildren(codeText.current);
        setCodeCopyState("manual");
      }
    }
  }

  async function shareDesign() {
    setCopied(false);
    if (!longMessage && navigator.share && navigator.canShare) {
      setSharing(true);
      try {
        const bytes = Uint8Array.from(atob(image.slice(image.indexOf(",") + 1)), char => char.charCodeAt(0));
        const data = { text: message, files: [new File([bytes], fileName, { type: "image/png" })] };
        if (navigator.canShare(data)) {
          await navigator.share(data);
          setShareFallback(false);
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      } finally {
        setSharing(false);
      }
    }
    setShareFallback(true);
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      messageField.current?.focus();
      messageField.current?.select();
    }
  }

  async function finish() {
    if (finishing) return;
    setFinishing(true);
    setFinishError(false);
    try { await onFinish(); }
    catch { setFinishError(true); setFinishing(false); }
  }

  return <section className="order-receipt">
    <header className="order-receipt-heading">
      <span><PieceIcon name="Confirmado" /></span>
      <h2 id="names-title" tabIndex={-1} ref={focusHeading}>Solicitud de diseño enviada</h2>
      <p>Recibimos tu diseño. Si necesitamos confirmar algún dato, te vamos a contactar por WhatsApp.</p>
    </header>

    <div className="order-receipt-reference">
      <span>Código de diseño</span>
      <div className="order-receipt-code">
        <strong ref={codeText}>{code}</strong>
        <button type="button" aria-label="Copiar código de diseño" title="Copiar código de diseño" disabled={finishing} onClick={copyCode}>
          <PieceIcon name={codeCopyState === "copied" ? "Confirmado" : "Duplicar"} />
        </button>
      </div>
      <p>Guardalo para buscar la vista 3D desde el inicio.</p>
      {codeCopyState && <p role="status">{codeCopyState === "copied" ? "Código copiado." : "Código seleccionado para copiar."}</p>}
    </div>

    <div className="order-receipt-share">
      <button type="button" className="button order-dialog-back" disabled={finishing || sharing} aria-busy={sharing}
        onClick={shareDesign}>
        <PieceIcon name="Compartir" /> Compartir diseño
      </button>
      {shareFallback && <div className="order-receipt-share-fallback" role="group" aria-label="Compartir por WhatsApp">
        <p>{longMessage
          ? "Copiá el mensaje completo y pegalo en el chat de WhatsApp. Descargá la plantilla para adjuntarla."
          : "Descargá la plantilla y adjuntala en el chat de WhatsApp. El mensaje ya está preparado."}</p>
        <label className="field">
          <span>Mensaje del diseño</span>
          <textarea ref={messageField} readOnly value={message} rows={4} />
        </label>
        <button type="button" className="button order-dialog-back" disabled={finishing} onClick={copyMessage}>
          <PieceIcon name="Duplicar" /> Copiar mensaje
        </button>
        {copied && <p role="status">Mensaje copiado.</p>}
        <a className="button order-dialog-back" href={image} download={fileName}>
          <PieceIcon name="Descargar" /> Descargar plantilla
        </a>
        <a className="button order-dialog-back" href={whatsAppHref} target="_blank" rel="noopener noreferrer">
          <PieceIcon name="Compartir" /> Abrir WhatsApp
        </a>
      </div>}
    </div>

    <div className="order-receipt-finish">
      {finishError && <p className="warning-notice" role="alert"><PieceIcon name="Advertencia" />Tu solicitud ya se envió. No pudimos borrar el borrador de este dispositivo. Volvé a intentar.</p>}
      <button type="button" className="button button-primary" disabled={finishing} onClick={finish}>
        <PieceIcon name="Confirmado" /> {finishing ? "Finalizando…" : "Finalizar"}
      </button>
    </div>
  </section>;
}
