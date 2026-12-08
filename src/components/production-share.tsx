"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PieceIcon } from "@/components/designer/piece-icon";
import { productionComboLabels, type ProductionCombo } from "@/lib/production-combo";

type ShareMessage = { code: string; message: string };
type Preparation = ShareMessage | { error: string };
const prepareError = "No pudimos preparar el mensaje. Volvé a intentarlo.";
// Leave room for the different caption limits enforced by WhatsApp clients.
const maxCaptionLength = 900;

export function ProductionShare({ db, id, disabled, image, imagePending, savedCombo, canChooseCombo, onSaved, onCopied }: {
  db: SupabaseClient;
  id: string;
  disabled: boolean;
  image: { url: string; blob: Blob } | null;
  imagePending: boolean;
  savedCombo: ProductionCombo | null;
  canChooseCombo: boolean;
  onSaved: (combo: ProductionCombo | null) => void;
  onCopied: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const [preparation, setPreparation] = useState<Preparation>();
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [combo, setCombo] = useState<ProductionCombo | null>(null);
  const [step, setStep] = useState<"choice" | "manual" | "confirm">("choice");
  const [openedWhatsApp, setOpenedWhatsApp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const endpoint = `/api/admin/production/${id}/share`;

  useEffect(() => {
    const controller = new AbortController();
    async function prepare() {
      try {
        const { data } = await db.auth.getSession();
        if (!data.session) throw new Error();
        const response = await fetch(endpoint, {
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
  }, [db, endpoint, attempt]);

  const ready = preparation && "message" in preparation ? preparation : undefined;
  const loading = !preparation || (Boolean(ready) && imagePending);
  const messageFor = (selected: ProductionCombo | null) => {
    if (!ready) return "";
    return selected ? ready.message.replace(/\n|$/, `\nCombo: ${productionComboLabels[selected]}$&`) : ready.message;
  };
  const message = messageFor(combo);
  const canConfirm = canChooseCombo && (combo !== null || Boolean(savedCombo)) && (step === "confirm" || openedWhatsApp);

  function showDialog() {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    element.querySelector<HTMLElement>(".orders-share-title")?.focus();
  }

  useEffect(() => {
    if (dialog.current?.open) dialog.current.querySelector<HTMLElement>("[data-share-step-heading]")?.focus();
  }, [step]);

  function open() {
    setCombo(savedCombo ?? null);
    setOpenedWhatsApp(false);
    setCopied(false);
    setSaveError("");
    if (canChooseCombo || !ready) {
      setStep("choice");
      showDialog();
    } else {
      void share(savedCombo);
    }
  }

  async function share(selected: ProductionCombo | null) {
    const text = messageFor(selected);
    if (ready && image && text.length <= maxCaptionLength && navigator.share && navigator.canShare) {
      const file = new File([image.blob], `${ready.code}-plantilla.png`, { type: "image/png" });
      const files = [file];
      if (navigator.canShare({ files }) && navigator.canShare({ text }) && navigator.canShare({ files, text })) {
        setSharing(true);
        try {
          await navigator.share({ files, text });
          if (canChooseCombo && (selected || savedCombo)) setStep("confirm");
          else dialog.current?.close();
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
        } finally {
          setSharing(false);
        }
      }
    }
    setStep("manual");
    showDialog();
  }

  async function copyMessage() {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onCopied();
    } catch {
      messageField.current?.focus();
      messageField.current?.select();
    }
  }

  async function confirmSent() {
    if (!canConfirm || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new Error("Ingresá de nuevo al panel.");
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ combo }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "No pudimos guardar el combo. Volvé a intentarlo.");
      }
      onSaved(combo);
      dialog.current?.close();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "No pudimos guardar el combo.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button type="button" className="orders-button orders-share-trigger" onClick={open}
      disabled={disabled || loading || sharing} aria-busy={loading || sharing}>
      {loading || sharing ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Compartir" />}
      {loading ? "Preparando WhatsApp…" : "Compartir por WhatsApp"}
    </button>
    <dialog ref={dialog} className="orders-delete-dialog orders-share-dialog" aria-labelledby="orders-share-title"
      onCancel={event => { if (saving || sharing) event.preventDefault(); }}>
      <header className="orders-share-header">
        <span className="orders-share-icon"><PieceIcon name="Compartir" /></span>
        <div>
          <h3 id="orders-share-title" className="orders-share-title" tabIndex={-1}>Compartir por WhatsApp</h3>
          {ready && <p>Pedido <strong>{ready.code}</strong></p>}
        </div>
        <form method="dialog">
          <button className="orders-button orders-share-close" type="submit" aria-label="Cerrar" disabled={saving || sharing}>
            <PieceIcon name="Cerrar" />
          </button>
        </form>
      </header>
      <div className="orders-share-content">
      {ready ? step === "choice" ?
        <fieldset className="orders-share-combos" disabled={sharing} aria-describedby="orders-share-combo-hint">
          <legend>¿Querés agregar un combo?</legend>
          <p id="orders-share-combo-hint">Podés compartir el pedido sin combo.</p>
          <label><input type="radio" name="production-combo" checked={combo === null} onChange={() => setCombo(null)} />Sin combo</label>
          {(Object.keys(productionComboLabels) as ProductionCombo[]).map(option =>
            <label key={option}><input type="radio" name="production-combo" checked={combo === option}
              onChange={() => setCombo(option)} />{productionComboLabels[option]}</label>)}
        </fieldset>
      : step === "confirm" ? <>
        <h4 tabIndex={-1} data-share-step-heading>Confirmá el envío</h4>
        <p className="orders-share-selection"><PieceIcon name="Confirmado" />{combo ? productionComboLabels[combo] : "Sin combo"}</p>
        <p>Registrá la selección en el pedido después de enviar el mensaje en WhatsApp.</p>
      </> : <>
        <h4 tabIndex={-1} data-share-step-heading>Prepará el mensaje</h4>
        <p>Copiá el mensaje y pegalo en el chat de WhatsApp. {image && "Descargá la plantilla para adjuntarla."}</p>
        {!image && <p className="orders-share-warning" role="status">
          <PieceIcon name="Advertencia" /> No se pudo recuperar la plantilla plana de este pedido.
        </p>}
        <label>Mensaje del pedido
          <textarea ref={messageField} readOnly value={message} rows={6} />
        </label>
        <div className="orders-share-actions">
          <button type="button" className="orders-button" onClick={() => void copyMessage()}>
            <PieceIcon name={copied ? "Confirmado" : "Duplicar"} />{copied ? "Mensaje copiado" : "Copiar mensaje"}
          </button>
          {image && <a className="orders-button" href={image.url} download={`${ready.code}-plantilla.png`}>
            <PieceIcon name="Descargar" />Descargar plantilla
          </a>}
        </div>
      </> : <>
        <p className="orders-share-warning" role="alert">
          <PieceIcon name="Advertencia" />{preparation && "error" in preparation ? preparation.error : prepareError}
        </p>
      </>}
      {saveError && <p className="orders-share-warning" role="alert"><PieceIcon name="Advertencia" />{saveError}</p>}
      </div>
      <footer className="orders-share-footer">
        {!ready ? <button type="button" className="orders-button orders-primary" onClick={() => {
          dialog.current?.close();
          setPreparation(undefined);
          setAttempt(value => value + 1);
        }}><PieceIcon name="Actualizar" />Reintentar</button>
        : step === "choice" ? <button type="button" className="orders-button orders-primary" disabled={sharing} aria-busy={sharing}
          onClick={() => void share(combo)}>
          {sharing ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Compartir" />}
          {sharing ? "Abriendo opciones…" : "Continuar a WhatsApp"}
        </button> : null}
        {ready && step === "manual" && <a className={canConfirm ? "orders-button" : "orders-button orders-primary"}
          href="https://wa.me/?text=Pedido%20de%20producci%C3%B3n" target="_blank" rel="noopener noreferrer"
          onClick={event => { if (saving) event.preventDefault(); else setOpenedWhatsApp(true); }} aria-disabled={saving || undefined}>
          <PieceIcon name="Compartir" />Abrir WhatsApp
        </a>}
        {canConfirm && <button type="button" className="orders-button orders-primary" disabled={saving} aria-busy={saving}
          onClick={() => void confirmSent()}>
          {saving ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Confirmado" />}
          {saving ? "Guardando…" : "Confirmar envío"}
        </button>}
      </footer>
    </dialog>
  </>;
}
