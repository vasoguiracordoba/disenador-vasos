"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { PieceIcon } from "./designer/piece-icon";

const sources = { cliente: "Cliente", equipo: "Equipo", restauracion: "Restauración" };
const dateFormat = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Cordoba",
});
type Version = { id: string; archived_at: string; source: keyof typeof sources | null };
type History = { versions: Version[]; cleanupPending: boolean };

async function requestHistory(db: SupabaseClient, id: string, options?: RequestInit, suffix = "") {
  const { data } = await db.auth.getSession();
  if (!data.session) throw new Error("Volvé a iniciar sesión en el panel.");
  const headers = new Headers(options?.headers);
  headers.set("Authorization", "Bearer " + data.session.access_token);
  const response = await fetch(`/api/admin/designs/${id}/versions${suffix}`, { ...options, headers });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.message ?? "No pudimos recuperar el historial.");
  }
  return response;
}

export async function retryOrderHistoryCleanup(db: SupabaseClient, id: string) {
  const response = await requestHistory(db, id, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cleanup" }),
  });
  return (await response.json()).cleanupPending === false;
}

export function OrderDesignHistory({ db, id, updatedAt, locked, disabled, hasChanges, restored, cleanupFinished }: {
  db: SupabaseClient;
  id: string;
  updatedAt: string;
  locked: boolean;
  disabled: boolean;
  hasChanges: () => boolean;
  restored: (cleanupPending: boolean) => void;
  cleanupFinished: (complete: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [history, setHistory] = useState<History>();
  const [version, setVersion] = useState<string>();
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState<"list" | "restore" | "cleanup">();
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const pendingWrite = busy === "restore" || busy === "cleanup";

  useEffect(() => {
    if (!locked) return;
    const abort = new AbortController();
    void requestHistory(db, id, { signal: abort.signal })
      .then(response => response.json()).then(result => { if (!abort.signal.aborted) setHistory(result); })
      .catch(() => undefined);
    return () => abort.abort();
  }, [db, id, locked, updatedAt]);

  useEffect(() => {
    if (!version) return;
    const abort = new AbortController();
    let objectUrl: string | undefined;
    void requestHistory(db, id, { signal: abort.signal }, `?preview=${encodeURIComponent(version)}`)
      .then(response => response.blob()).then(blob => {
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreview(objectUrl);
      }).catch(() => { if (!abort.signal.aborted) setPreviewError(true); });
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [db, id, version]);

  async function open() {
    setHistory(undefined);
    setError("");
    setBusy("list");
    dialog.current?.showModal();
    try { setHistory(await (await requestHistory(db, id)).json()); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(undefined); }
  }

  async function restore() {
    if (!version || busy || locked) return;
    if (hasChanges()) {
      setError("Guardá los cambios pendientes del pedido antes de restaurar la versión.");
      return;
    }
    setBusy("restore");
    setError("");
    try {
      const response = await requestHistory(db, id, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", version, updatedAt }),
      });
      const result = await response.json();
      dialog.current?.close();
      restored(Boolean(result.cleanupPending));
    } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(undefined); }
  }

  async function retryCleanup() {
    if (busy) return;
    setBusy("cleanup");
    const complete = await retryOrderHistoryCleanup(db, id).catch(() => false);
    if (complete) setHistory(current => current && { ...current, cleanupPending: false });
    cleanupFinished(complete);
    setBusy(undefined);
  }

  const cleanup = <button type="button" className="orders-button" disabled={disabled || Boolean(busy)} onClick={() => void retryCleanup()}>
    {busy === "cleanup" ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Actualizar" />}
    {busy === "cleanup" ? "Limpiando archivos…" : "Reintentar limpieza de versiones"}
  </button>;

  if (locked) return history?.cleanupPending ? cleanup : null;
  return <>
    <button type="button" className="orders-button" aria-haspopup="dialog" disabled={disabled || Boolean(busy)} onClick={() => void open()}>
      <PieceIcon name="Historial" /> Historial de versiones
    </button>
    <dialog ref={dialog} className="production-dialog order-history-dialog" aria-labelledby={title}
      closedby={pendingWrite ? "none" : "closerequest"} onCancel={event => { if (pendingWrite) event.preventDefault(); }}
      onClose={() => { setVersion(undefined); setPreview(undefined); setPreviewError(false); }}>
      <div className="production-heading">
        <span className="production-document-icon"><PieceIcon name="Historial" /></span>
        <div><h2 id={title}>Historial de versiones</h2><p>Se conservan hasta tres versiones anteriores.</p></div>
      </div>
      <div className="order-history-body">
        {busy === "list" && <p className="order-history-loading" role="status"><span className="orders-action-spinner" aria-hidden="true" />Cargando versiones…</p>}
        {history?.versions.length === 0 && <p className="order-history-empty">Todavía no hay versiones anteriores de este diseño.</p>}
        {history && history.versions.length > 0 && <ul className="order-history-list" aria-label="Versiones anteriores">
          {history.versions.map(item => <li key={item.id}>
            <button type="button" className="orders-button" aria-pressed={item.id === version} disabled={pendingWrite}
              onClick={() => { if (item.id !== version) { setVersion(item.id); setPreview(undefined); setPreviewError(false); setError(""); } }}>
              <PieceIcon name="Capa" />
              <span><time dateTime={item.archived_at}>{dateFormat.format(new Date(item.archived_at))}</time>
                {item.source && <small>{sources[item.source]}</small>}</span>
              <PieceIcon name={item.id === version ? "Confirmado" : "Siguiente"} />
            </button>
          </li>)}
        </ul>}
        {version && <div className="order-history-preview">
          {preview ? <Image src={preview} alt="Muestra de la versión seleccionada" width={672} height={560} unoptimized />
            : <p role="status">{previewError ? "No pudimos abrir la muestra." : "Cargando muestra…"}</p>}
        </div>}
        {version && <p className="order-history-help">La versión seleccionada pasará a ser la vigente. La versión actual quedará en el historial.</p>}
        {error && <p className="orders-feedback" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
        {history?.cleanupPending && cleanup}
      </div>
      <div className="production-actions">
        <button type="button" className="orders-button" disabled={pendingWrite} onClick={() => dialog.current?.close()}>
          <PieceIcon name="Cerrar" /> Cerrar
        </button>
        <button type="button" className="orders-button orders-primary" disabled={!version || !preview || Boolean(busy)} onClick={() => void restore()}>
          {busy === "restore" ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Deshacer" />}
          {busy === "restore" ? "Restaurando…" : "Restaurar versión"}
        </button>
      </div>
    </dialog>
  </>;
}
