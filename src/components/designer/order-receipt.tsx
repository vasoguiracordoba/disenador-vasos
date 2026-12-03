"use client";

import { useRef, useState } from "react";
import { publicDesignHref } from "@/lib/order-reference";
import { PieceIcon } from "./piece-icon";

const focusHeading = (element: HTMLHeadingElement | null) => { element?.focus(); };

export function OrderSending() {
  return <section className="order-sending" role="status">
    <span className="order-sending-spinner" aria-hidden="true" />
    <h2 id="names-title" tabIndex={-1} ref={focusHeading}>Enviando tu diseño…</h2>
    <p>Estamos guardando la solicitud y preparando el enlace de la vista 3D.</p>
  </section>;
}

export function OrderReceipt({ code, viewCode, onFinish }: { code: string; viewCode: string; onFinish: () => Promise<void> }) {
  const codeText = useRef<HTMLElement>(null);
  const [codeCopyState, setCodeCopyState] = useState<"copied" | "manual">();
  const [copyState, setCopyState] = useState<"copied" | "manual">();
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState(false);
  const url = new URL(publicDesignHref(viewCode), window.location.origin).href;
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

  async function shareLink() {
    setCopyState(undefined);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `Mi diseño ${code}`, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch { setCopyState("manual"); }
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
      <button type="button" className="button order-dialog-back" disabled={finishing} onClick={shareLink}>
        <PieceIcon name="Compartir" /> Compartir diseño
      </button>
      {copyState === "copied" && <p role="status">Enlace copiado.</p>}
      {copyState === "manual" && <label className="field"><span>Enlace para copiar</span><input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>}
    </div>

    <div className="order-receipt-finish">
      {finishError && <p className="warning-notice" role="alert"><PieceIcon name="Advertencia" />Tu solicitud ya se envió. No pudimos borrar el borrador de este dispositivo. Volvé a intentar.</p>}
      <button type="button" className="button button-primary" disabled={finishing} onClick={finish}>
        <PieceIcon name="Confirmado" /> {finishing ? "Finalizando…" : "Finalizar"}
      </button>
    </div>
  </section>;
}
