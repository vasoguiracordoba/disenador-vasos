"use client";

import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PieceIcon } from "@/components/designer/piece-icon";
import { restoreDraftStartMode, type DesignDraft } from "@/lib/design";
import { decodeOrderLayers, orderLayerIds, orderLayerPath } from "@/lib/order-layers";
import { productionNameRows } from "@/lib/production-layout";
import { sendOrderPayload } from "@/lib/order-transfer-client";

type Order = { id: string; updated_at: string; cup_quantity: number; design: DesignDraft; image_path: string };
type Connection = { state: "configuration" | "connect" | "folder" | "ready"; pickerReady?: boolean; folderUrl?: string };
type PickerConfig = { token: string; pickerKey: string; projectNumber: string; folderId: string };
type PickerEvent = { action: string; docs?: Array<{ id: string }> };
type PickerView = {
  setIncludeFolders(value: boolean): PickerView;
  setSelectFolderEnabled(value: boolean): PickerView;
};
type PickerBuilder = {
  setAppId(value: string): PickerBuilder;
  setOAuthToken(value: string): PickerBuilder;
  setDeveloperKey(value: string): PickerBuilder;
  setOrigin(value: string): PickerBuilder;
  addView(view: PickerView): PickerBuilder;
  setCallback(callback: (event: PickerEvent) => void): PickerBuilder;
  build(): { setVisible(value: boolean): void };
};
type PickerWindow = Window & {
  gapi?: { load: (module: string, options: { callback: () => void; onerror: () => void; ontimeout: () => void; timeout: number }) => void };
  google?: { picker?: { DocsView: new (id: string) => PickerView; PickerBuilder: new () => PickerBuilder; ViewId: { FOLDERS: string } } };
};
let pickerLoading: Promise<void> | undefined;

async function loadPicker() {
  const browser = window as PickerWindow;
  if (browser.google?.picker) return browser.google.picker;
  pickerLoading ??= new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error("No pudimos cargar el selector de Google Drive."));
    const load = () => browser.gapi ? browser.gapi.load("picker", { callback: resolve, onerror: fail, ontimeout: fail, timeout: 15_000 }) : fail();
    if (browser.gapi) load();
    else {
      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.onload = load;
      script.onerror = () => { script.remove(); fail(); };
      document.head.append(script);
    }
  }).catch(error => { pickerLoading = undefined; throw error; });
  await pickerLoading;
  if (!browser.google?.picker) throw new Error("El selector de Google Drive no está disponible.");
  return browser.google.picker;
}

async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return new Error(body?.message ?? fallback);
}

type ProductionActionProps = { db: SupabaseClient; disabled: boolean } & (
  | { order: Order; hasChanges: () => boolean; onUploaded: (cleanupPending: boolean) => void; onPickerVisibilityChange?: (open: boolean) => void }
  | { order?: undefined; hasChanges?: undefined; onUploaded?: undefined; onPickerVisibilityChange?: undefined }
);

export function ProductionAction({ db, order, disabled, hasChanges, onUploaded, onPickerVisibilityChange }: ProductionActionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const [progress, setProgress] = useState("");
  const [preparedPages, setPreparedPages] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<Connection | null>(null);
  const [summary, setSummary] = useState({ total: 0, named: 0 });
  const [pickerOpen, setPickerOpen] = useState(false);

  async function headers() {
    const { data } = await db.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Ingresá de nuevo al panel.");
    return { Authorization: "Bearer " + token };
  }

  async function action(message: string, run: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError("");
    setProgress(message);
    try { await run(); }
    catch (error) { setError(error instanceof Error ? error.message : "No pudimos preparar la producción."); }
    finally { running.current = false; setProgress(""); setPreparedPages(null); }
  }

  async function refreshConnection() {
    const response = await fetch("/api/admin/drive", { headers: await headers(), cache: "no-store" });
    if (!response.ok) throw await responseError(response, "No pudimos comprobar Google Drive.");
    setConnection(await response.json());
  }

  function open() {
    setConnection(null);
    setSummary({ total: 0, named: 0 });
    dialog.current?.showModal();
    void action("Comprobando Google Drive…", async () => {
      if (hasChanges?.()) throw new Error("Guardá los datos del pedido antes de pasarlo a producción.");
      if (order) {
        const names = productionNameRows(restoreDraftStartMode(order.design), order.cup_quantity);
        setSummary({ total: names.length, named: names.filter(row => row.name).length });
      }
      await refreshConnection();
    });
  }

  async function authorizeFolder() {
    const response = await fetch("/api/admin/drive", { method: "PATCH", headers: await headers() });
    if (!response.ok) throw await responseError(response, "No pudimos abrir Google Picker.");
    const config: PickerConfig = await response.json();
    const picker = await loadPicker();
    const view = new picker.DocsView(picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true);
    const widget = new picker.PickerBuilder().setAppId(config.projectNumber).setDeveloperKey(config.pickerKey).setOAuthToken(config.token)
      .setOrigin(window.location.origin).addView(view).setCallback(event => {
        if (event.action !== "picked" && event.action !== "cancel") return;
        setPickerOpen(false);
        onPickerVisibilityChange?.(false);
        dialog.current?.showModal();
        if (event.action === "cancel") return;
        if (event.docs?.[0]?.id !== config.folderId) { setError("Elegí la carpeta de destino configurada."); return; }
        void action("Verificando el permiso de la carpeta…", refreshConnection);
      }).build();
    // A modal dialog would trap input before it reached Google's picker iframe.
    dialog.current?.close();
    onPickerVisibilityChange?.(true);
    try { widget.setVisible(true); setPickerOpen(true); }
    catch (error) {
      onPickerVisibilityChange?.(false);
      dialog.current?.showModal();
      throw error;
    }
  }

  async function produce() {
    if (!order) return;
    if (hasChanges?.()) throw new Error("Guardá los datos del pedido antes de pasarlo a producción.");
    const draft = restoreDraftStartMode(order.design);
    const names = productionNameRows(draft, order.cup_quantity);
    const auth = await headers();
    let assets = {};
    if (orderLayerIds(draft).length) {
      if (!orderLayerPath(order.image_path)) throw new Error("Faltan capas de imagen. Abrí el diseño y volvé a guardarlo con sus imágenes.");
      const response = await fetch(`/api/admin/designs/${order.id}/image?layers=1`, { headers: auth });
      if (!response.ok) throw new Error("No pudimos recuperar las imágenes de la estampa.");
      assets = decodeOrderLayers(draft, await response.json());
    }
    const { generateProductionPdf } = await import("@/components/designer/production-pdf");
    setPreparedPages(0);
    const pdf = await generateProductionPdf(draft, assets, names, pages => {
      setPreparedPages(pages);
      setProgress(`Preparando PDF · ${pages} de ${names.length} páginas…`);
    });
    setPreparedPages(null);
    setProgress("Subiendo el PDF a Google Drive…");
    const response = await sendOrderPayload(`/api/admin/production/${order.id}`, {
      method: "POST", headers: { ...auth, "Content-Type": "application/pdf", "X-Order-Revision": order.updated_at },
      body: new Blob([Uint8Array.from(pdf)], { type: "application/pdf" }),
    });
    if (!response.ok) throw await responseError(response, "No pudimos guardar el PDF en Google Drive.");
    const result = await response.json().catch(() => null);
    dialog.current?.close();
    onUploaded?.(result?.cleanupPending === true);
  }

  return <>
    <button type="button" className={order ? "orders-button orders-design-production" : "orders-button"} aria-haspopup="dialog" disabled={disabled || pickerOpen} onClick={open}>
      <PieceIcon name={order ? "Producción" : "Carpeta"} />{order ? "Pasar a producción" : "Google Drive"}
    </button>
    <dialog ref={dialog} className="production-dialog" aria-labelledby={order ? "production-title" : "drive-settings-title"}
      aria-describedby={order ? "production-description" : "drive-settings-description"}
      onCancel={event => { if (running.current) event.preventDefault(); }}>
      <header className="production-heading">
        <span className="production-document-icon"><PieceIcon name="Documento" /></span>
        <div>
          <h2 id={order ? "production-title" : "drive-settings-title"}>{order ? "Pasar a producción" : "Configurar Google Drive"}</h2>
          <p id={order ? "production-description" : "drive-settings-description"}>{order
            ? "El pedido pasa a «En producción» cuando el PDF se guarda en Drive."
            : "Conectá la cuenta del equipo y autorizá la carpeta donde se guardan los PDF."}</p>
        </div>
      </header>
      <div className="production-body">
        {order && <p className="order-history-help">Se conservará el diseño vigente y se eliminarán sus versiones anteriores al pasar a producción.</p>}
        {summary.total > 0 && <dl className="production-summary" aria-label="Resumen del PDF">
          <div><dt>{summary.total === 1 ? "Página" : "Páginas"}</dt><dd>{summary.total}</dd></div>
          <div><dt>Con nombre</dt><dd>{summary.named}</dd></div>
          <div><dt>Sin nombre</dt><dd>{summary.total - summary.named}</dd></div>
        </dl>}
        {connection && <div className="production-destination">
          <PieceIcon name="Carpeta" />
          <div>
            <strong>Google Drive</strong>
            {connection.state === "configuration" && <p>Falta configurar las credenciales de Google Drive en el servidor.</p>}
            {connection.state === "connect" && <p>Conectá la cuenta de Vaso Güira para guardar el PDF.</p>}
            {connection.state === "folder" && <p>Autorizá <a href={connection.folderUrl} target="_blank" rel="noopener noreferrer">la carpeta de destino</a> en el selector.
              {!connection.pickerReady && " Falta configurar Google Picker en el servidor."}</p>}
            {connection.state === "ready" && <p>{order ? "Una estampa de 27 × 21 cm por vaso." :
              <>La <a href={connection.folderUrl} target="_blank" rel="noopener noreferrer">carpeta de destino</a> está lista para recibir PDFs.</>}</p>}
          </div>
        </div>}
        {error && <p className="orders-feedback" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
        {progress && <div className="production-progress">
          <p role="status"><span className="orders-action-spinner" aria-hidden="true" />{progress}</p>
          {preparedPages !== null && <progress value={preparedPages} max={summary.total} aria-label="Páginas preparadas del PDF" />}
        </div>}
      </div>
      <div className="production-actions">
        <button type="button" className="orders-button" disabled={!!progress} onClick={() => dialog.current?.close()}><PieceIcon name="Cerrar" />Cerrar</button>
        {connection?.state === "connect" && <button type="button" className="orders-button orders-primary" disabled={!!progress}
          onClick={() => void action("Conectando Google Drive…", async () => {
            const response = await fetch("/api/admin/drive", { method: "POST", headers: await headers() });
            if (!response.ok) throw await responseError(response, "No pudimos conectar Google Drive.");
            const { authorizationUrl } = await response.json();
            window.location.assign(authorizationUrl);
          })}><PieceIcon name="Siguiente" />Conectar Google Drive</button>}
        {connection?.state === "folder" && connection.pickerReady && <button type="button" className="orders-button orders-primary"
          disabled={!!progress} onClick={() => void action("Abriendo selector…", authorizeFolder)}><PieceIcon name="Carpeta" />Autorizar carpeta</button>}
        {order && connection?.state === "ready" && <button type="button" className="orders-button orders-primary" disabled={!!progress}
          onClick={() => void action("Preparando estampa…", produce)}><PieceIcon name="Subir" />Generar PDF y enviar</button>}
      </div>
    </dialog>
  </>;
}
