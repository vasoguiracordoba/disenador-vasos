"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PieceIcon } from "@/components/designer/piece-icon";
import { hasStudentNamePlacement, nameFields, orderNamesDraft, restoreDraftStartMode, type DesignDraft } from "@/lib/design";
import { rowsWithDetails } from "@/lib/name-details";
import { NameRowPreview } from "@/components/designer/name-details-picker";
import { OrderNames } from "@/components/designer/order-fields";
import { decodeOrderLayers, orderLayerIds, orderLayerPath } from "@/lib/order-layers";
import { sendOrderPayload } from "@/lib/order-transfer-client";
import { adjustmentError, type Adjustment, type ProductionState } from "@/lib/production-adjustments";

type Order = { id: string; status: string; design: DesignDraft; image_path: string };

type AdjustmentResult = ProductionState & { confirmedId?: string; confirmedKind?: Adjustment["kind"]; canceledId?: string; reopened?: boolean };

async function responseState(response: Response): Promise<AdjustmentResult> {
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.message ?? "No pudimos consultar los vasos del pedido.");
  return result;
}

async function sessionHeaders(db: SupabaseClient) {
  const { data } = await db.auth.getSession();
  if (!data.session) throw new Error("Ingresá de nuevo al panel.");
  return { Authorization: "Bearer " + data.session.access_token };
}

export function ProductionAdjustments({ db, order, disabled, refresh, onSaved }: {
  db: SupabaseClient;
  order: Order;
  disabled: boolean;
  refresh: number;
  onSaved: (kind: Adjustment["kind"], reopened: boolean) => void;
}) {
  const endpoint = `/api/admin/production/${order.id}/adjustments`;
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const attemptedId = useRef<string>(null);
  const [state, setState] = useState<ProductionState>();
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [kind, setKind] = useState<Adjustment["kind"]>("add");
  const [quantity, setQuantity] = useState("1");
  const [nameEntry, setNameEntry] = useState("");
  const [addedRows, setAddedRows] = useState<ReturnType<typeof rowsWithDetails>>([]);
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [canceled, setCanceled] = useState(false);
  const completed = order.status === "completado";
  const draft = restoreDraftStartMode(order.design);
  const hasPlacement = hasStudentNamePlacement(draft);
  const currentRows = rowsWithDetails(state?.names ?? [], state?.nameDetails);
  const staged = nameFields(addedRows);
  const addition = orderNamesDraft(addedRows.map(row => row.name), nameEntry, staged.nameDetails);
  const retained = currentRows.filter((_, index) => !removed.has(index));
  const candidate = kind === "add" ? { names: [...addition.rows, ...addition.pendingRows].map(row => row.name), nameDetails: addition.nameDetails }
    : { names: retained.map(row => row.name), nameDetails: nameFields(retained).nameDetails };
  const change: Adjustment = state?.pending
    ? { ...state.pending, nameDetails: state.pending.name_details ?? undefined }
    : { kind, quantity: Number(quantity), ...candidate };
  const names = change.names;
  const invalid = state && adjustmentError(state, change, hasPlacement);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const headers = await sessionHeaders(db);
        const next = await responseState(await fetch(endpoint, { headers, signal: controller.signal }));
        if (!controller.signal.aborted) setState(next);
      } catch (error) {
        if (!controller.signal.aborted) setLoadError((error as Error).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [db, endpoint, loadAttempt, refresh]);

  function choose(next: Adjustment["kind"]) {
    setKind(next);
    setQuantity(String(next === "add" ? 1 : state?.quantity ?? 1));
    setNameEntry("");
    setAddedRows([]);
    setRemoved(new Set());
    setError("");
  }

  function confirm(result: AdjustmentResult, savedKind: Adjustment["kind"]) {
    attemptedId.current = null;
    setState(result);
    dialog.current?.close();
    onSaved(result.confirmedKind ?? savedKind, completed || result.reopened === true);
  }

  async function save() {
    if (!state || invalid || running.current || (completed && change.kind !== "add")) return;
    running.current = true;
    setError("");
    setProgress("Preparando la estampa…");
    const previousId = attemptedId.current;
    const operationId = state.pending?.id ?? previousId ?? crypto.randomUUID();
    let auth: Awaited<ReturnType<typeof sessionHeaders>> | undefined;
    try {
      auth = await sessionHeaders(db);
      const headers = { ...auth, "X-Production-Adjustment": operationId };
      if (previousId) {
        const latest = await responseState(await fetch(endpoint, { headers }));
        if (latest.confirmedId === operationId) {
          confirm(latest, change.kind);
          return;
        }
        if (latest.canceledId === operationId) {
          finishCancellation(latest);
          return;
        }
        if (latest.pending?.id !== state.pending?.id || latest.revision !== state.revision) {
          setState(latest);
          setError("El pedido cambió. Revisá la cantidad y los nombres antes de volver a guardar.");
          return;
        }
      }
      let assets = {};
      if (orderLayerIds(draft).length) {
        if (!orderLayerPath(order.image_path)) throw new Error("Faltan capas de imagen de la estampa.");
        const response = await fetch(`/api/admin/designs/${order.id}/image?layers=1`, { headers: auth });
        if (!response.ok) throw new Error("No pudimos recuperar las imágenes de la estampa.");
        assets = decodeOrderLayers(draft, await response.json());
      }
      const { generateProductionPdf } = await import("@/components/designer/production-pdf");
      const pdf = await generateProductionPdf(draft, assets,
        rowsWithDetails(Array.from({ length: change.quantity }, (_, index) => change.names[index] ?? ""), change.nameDetails),
        pages => setProgress(`Preparando PDF · ${pages} de ${change.quantity} páginas…`));

      attemptedId.current = operationId;
      setProgress("Guardando el PDF en Google Drive…");
      if (!state.pending) {
        const reserved = await responseState(await fetch(endpoint, {
          method: "POST", headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ ...change, id: operationId, revision: state.revision }),
        }));
        if (reserved.confirmedId === operationId) {
          confirm(reserved, change.kind);
          return;
        }
      }
      const response = await sendOrderPayload(endpoint, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/pdf" },
        body: new Blob([Uint8Array.from(pdf)], { type: "application/pdf" }),
      });
      const result = await responseState(response);
      confirm(result, change.kind);
    } catch (error) {
      setError(error instanceof TypeError ? "Se interrumpió la conexión. Reintentá para comprobar el mismo ajuste." : (error as Error).message);
      if (auth) {
        try {
          const latest = await responseState(await fetch(endpoint, { headers: { ...auth, "X-Production-Adjustment": operationId } }));
          if (latest.confirmedId === operationId) {
            confirm(latest, change.kind);
            return;
          }
          if (latest.canceledId === operationId) {
            finishCancellation(latest);
            return;
          }
          setState(latest);
        } catch { /* Keep the same ID for the next attempt. */ }
      }
    } finally {
      running.current = false;
      setProgress("");
    }
  }

  function finishCancellation(latest: ProductionState) {
    setState(latest);
    attemptedId.current = null;
    dialog.current?.close();
    setCanceled(true);
  }

  async function cancelAdjustment() {
    const pending = state?.pending;
    if (running.current || pending?.drive_write_started !== false) return;
    running.current = true;
    setError("");
    setProgress("Cancelando el ajuste…");
    let headers: HeadersInit | undefined;
    try {
      headers = { ...await sessionHeaders(db), "X-Production-Adjustment": pending.id };
      finishCancellation(await responseState(await fetch(endpoint, { method: "DELETE", headers })));
    } catch (error) {
      setError(error instanceof TypeError ? "Se interrumpió la conexión al cancelar. Volvé a comprobar el ajuste." : (error as Error).message);
      if (headers) {
        try {
          const latest = await responseState(await fetch(endpoint, { headers }));
          if (latest.confirmedId === pending.id) {
            confirm(latest, pending.kind);
            return;
          }
          if (latest.canceledId === pending.id) {
            finishCancellation(latest);
            return;
          }
          setState(latest);
        } catch { /* Keep the last confirmed summary visible. */ }
      }
    } finally {
      running.current = false;
      setProgress("");
    }
  }

  return <>
    {!state && (loadError ? <>
      <p className="orders-feedback" role="alert">{loadError}</p>
      <button type="button" className="orders-button" onClick={() => { setLoadError(""); setLoadAttempt(value => value + 1); }}>
        <PieceIcon name="Actualizar" />Reintentar
      </button>
    </> : <p className="order-history-loading" role="status"><span className="orders-action-spinner" />Consultando vasos…</p>)}
    {state && <>
      <dl className="production-summary" aria-label="Vasos del pedido">
        <div><dt>Total</dt><dd>{state.quantity}</dd></div>
        <div><dt>Con nombre</dt><dd>{state.names.length}</dd></div>
        <div><dt>Sin nombre</dt><dd>{state.quantity - state.names.length}</dd></div>
      </dl>
      {state.names.length > 0 && <details className="production-adjustment-list">
        <summary>Nombres para los vasos</summary>
        <ol>{currentRows.map((row, index) => <li key={index}><NameRowPreview row={row} /></li>)}</ol>
      </details>}
      {canceled && <p role="status" className="order-history-help">Ajuste cancelado. Los PDFs del pedido se conservaron.</p>}
      <button type="button" className="orders-button" aria-haspopup="dialog" disabled={disabled}
        onClick={() => { setCanceled(false); choose("add"); dialog.current?.showModal(); }}>
        <PieceIcon name="Editar" />{state.pending ? "Continuar ajuste pendiente" : completed ? "Agregar vasos" : "Ajustar vasos y nombres"}
      </button>
    </>}
    <dialog ref={dialog} className="production-dialog" aria-labelledby="production-adjustment-title"
      onCancel={event => { if (running.current) event.preventDefault(); }}>
      <header className="production-heading">
        <span className="production-document-icon"><PieceIcon name="Producción" /></span>
        <div><h2 id="production-adjustment-title">{completed ? "Agregar vasos a un pedido completado" : "Ajustar vasos y nombres"}</h2><p>Usá la misma estampa del pedido en producción.</p></div>
      </header>
      {state && <div className="production-body">
        {state.pending ? <p className="production-adjustment-notice">
          Hay un ajuste pendiente de guardar. Se reintentará la misma operación en Google Drive.
          {state.pending.drive_write_started === false && " Todavía podés cancelarlo porque la escritura en Drive no empezó."}
        </p> : !completed && <div className="production-adjustment-options" role="group" aria-label="Tipo de ajuste">
          <button type="button" className="orders-button" aria-pressed={kind === "add"} disabled={!!progress}
            onClick={() => choose("add")}><PieceIcon name="Agregar" />Agregar vasos</button>
          <button type="button" className="orders-button" aria-pressed={kind === "reduce"} disabled={!!progress}
            onClick={() => choose("reduce")}><PieceIcon name="Eliminar" />Quitar vasos o nombres</button>
        </div>}
        <p className="production-adjustment-notice">
          {change.kind === "add" ? "Se creará un PDF con los vasos adicionales en la misma carpeta de Drive." :
            "Se reemplazará el PDF principal con los vasos y nombres que conserves."}
          {completed && " El pedido volverá a En producción cuando se guarde el PDF."}
          {change.kind === "reduce" && state.additions.length > 0 && " Los PDFs adicionales anteriores pasarán a la papelera de Drive. Los vasos que conserves quedarán en el PDF principal."}
        </p>
        {state.pending ? <p>{change.quantity} vasos · {change.names.length} con nombre</p> : <>
          <label className="production-adjustment-field">{kind === "add" ? "Vasos adicionales" : "Vasos que quedan en total"}
            <input type="number" min={Math.max(1, names.length)} max={kind === "add" ? Math.max(0, 400 - state.quantity) : state.quantity}
              value={quantity} disabled={!!progress} onChange={event => setQuantity(event.target.value)} />
          </label>
          {kind === "add" && hasPlacement && <OrderNames model={addition} entry={nameEntry} onEntryChange={setNameEntry}
            onChange={setAddedRows} disabled={!!progress} initiallyOpen />}
          {kind === "add" && !hasPlacement && <p className="order-history-help">Los adicionales irán sin nombre porque el diseño no tiene una ubicación para imprimirlos.</p>}
          {kind === "reduce" && state.names.length > 0 && <fieldset className="production-adjustment-names" disabled={!!progress}>
            <legend>Nombres que querés conservar</legend>
            <div>{currentRows.map((row, index) => <label key={index}>
              <input type="checkbox" checked={!removed.has(index)} onChange={event => {
                const next = new Set(removed);
                if (event.target.checked) next.delete(index);
                else next.add(index);
                setRemoved(next);
              }} /><NameRowPreview row={row} />
            </label>)}</div>
          </fieldset>}
        </>}
        {invalid && <p className="production-adjustment-notice" role="status">{invalid}</p>}
        {error && <p className="orders-feedback" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
        {progress && <p className="order-history-loading" role="status"><span className="orders-action-spinner" />{progress}</p>}
      </div>}
      <div className="production-actions">
        <button type="button" className="orders-button" disabled={!!progress} onClick={() => dialog.current?.close()}><PieceIcon name="Cerrar" />Cerrar</button>
        {state?.pending?.drive_write_started === false && <button type="button" className="orders-button orders-delete-trigger" disabled={!!progress}
          onClick={() => void cancelAdjustment()}><PieceIcon name="Cerrar" />Cancelar ajuste</button>}
        <button type="button" className="orders-button orders-primary" disabled={!state || !!invalid || !!progress}
          onClick={() => void save()}><PieceIcon name="Guardar" />{state?.pending ? "Reintentar guardado" : completed ? "Confirmar adicionales" : "Confirmar ajuste"}</button>
      </div>
    </dialog>
  </>;
}
