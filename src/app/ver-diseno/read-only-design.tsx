"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicArtwork } from "@/lib/design";
import { PieceIcon } from "@/components/designer/piece-icon";
import { customerEditApi } from "@/lib/order-edit";
import Link from "next/link";

const CupViewer = dynamic(() => import("@/components/designer/cup-viewer"), {
  ssr: false,
  loading: () => <p className="design-view-message" role="status">Cargando visor 3D…</p>,
});
const TemplatePreview = dynamic(() => import("@/components/designer/design-canvas").then(module => module.TemplatePreview), { ssr: false });
const CustomerDesignEditor = dynamic(() => import("./customer-design-editor").then(module => module.CustomerDesignEditor), {
  ssr: false, loading: () => <p className="design-view-message" role="status">Cargando editor…</p>,
});
const noImages = {};

export function ReadOnlyDesign({ code }: { code: string }) {
  const [editing, setEditing] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const closeEditor = useCallback((message = "") => {
    setNotice(message);
    setRefresh(value => value + 1);
    setEditing("");
  }, []);
  if (editing) return <CustomerDesignEditor code={editing} close={closeEditor} />;
  return <DesignPreview key={refresh} code={code} notice={notice} openEditor={setEditing} />;
}

function DesignPreview({ code, notice, openEditor }: { code: string; notice: string; openEditor: (code: string) => void }) {
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [artwork, setArtwork] = useState<PublicArtwork | null>(null);
  const [editCode, setEditCode] = useState<string | null>(null);
  const [linkError, setLinkError] = useState("");
  const latest = useRef<HTMLCanvasElement | null>(null);
  const listeners = useRef(new Set<(canvas: HTMLCanvasElement) => void>());

  const publish = useCallback((canvas: HTMLCanvasElement) => {
    latest.current = canvas;
    listeners.current.forEach(listener => listener(canvas));
    setStatus("ready");
  }, []);

  const subscribe = useCallback((listener: (canvas: HTMLCanvasElement) => void) => {
    const subscribed = listeners.current;
    subscribed.add(listener);
    if (latest.current) listener(latest.current);
    return () => { subscribed.delete(listener); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = `/api/designs/view/${code}`;
    async function refreshPermissions() {
      try {
        const response = await fetch(endpoint, { method: "HEAD", signal: controller.signal, cache: "no-store" });
        if (!controller.signal.aborted) setEditCode(response.ok ? response.headers.get("X-Design-Edit-Code") : null);
      } catch {
        if (!controller.signal.aborted) setEditCode(null);
      }
    }
    async function redeemPrivateLink() {
      const hash = window.location.hash;
      const privateKey = new URLSearchParams(hash.slice(1)).get("editar");
      if (!privateKey) return;
      const grant = await fetch(customerEditApi(code), { method: "POST", headers: { Authorization: "Design " + privateKey },
        signal: controller.signal }).catch(() => null);
      if (controller.signal.aborted || window.location.hash !== hash) return;
      const url = new URL(window.location.href);
      url.hash = "";
      window.history.replaceState(window.history.state, "", url.href);
      setLinkError(grant?.ok ? "" : "El enlace privado no habilita la edición de este diseño.");
    }
    async function onPrivateLink() {
      await redeemPrivateLink();
      if (!controller.signal.aborted) await refreshPermissions();
    }
    async function load() {
      try {
        await redeemPrivateLink();
        if (controller.signal.aborted) return;
        const response = await fetch(endpoint + "?format=3d", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Design unavailable");
        if (!controller.signal.aborted) setEditCode(response.headers.get("X-Design-Edit-Code"));
        if (response.headers.get("content-type")?.startsWith("application/json")) {
          const data: PublicArtwork = await response.json();
          if (!controller.signal.aborted) setArtwork(data);
          return;
        }
        const url = URL.createObjectURL(await response.blob());
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          if (controller.signal.aborted) return;
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas unavailable");
          context.drawImage(image, 0, 0);
          publish(canvas);
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch {
        if (!controller.signal.aborted) setStatus("unavailable");
      }
    }
    void load();
    window.addEventListener("focus", refreshPermissions);
    window.addEventListener("hashchange", onPrivateLink);
    return () => {
      window.removeEventListener("focus", refreshPermissions);
      window.removeEventListener("hashchange", onPrivateLink);
      controller.abort();
    };
  }, [code, publish]);

  return <main className="design-view">
    <Link href="/#design-lookup-title" className="text-link design-view-back"><PieceIcon name="Volver" />Volver al inicio</Link>
    <header className="design-view-header">
      <div><h1>Vista del diseño</h1><span className="design-view-code">{code}</span></div>
      {status === "ready" && editCode && <button className="button design-view-edit" type="button" onClick={() => {
        window.scrollTo(0, 0);
        openEditor(editCode);
      }}><PieceIcon name="Editar" />Editar diseño</button>}
    </header>
    {linkError && <p className="design-lookup-alert" role="alert"><PieceIcon name="Advertencia" />{linkError}</p>}
    {notice && <p className="design-view-notice" role="status"><PieceIcon name={notice === "Cambios guardados." ? "Confirmado" : "Información"} />{notice}</p>}
    {artwork && <div hidden>
      <TemplatePreview draft={{ ...artwork, names: "", customerName: "", customerPhone: "" }}
        images={noImages} logoUrl={null} flatOnly onFlatArtwork={publish} />
    </div>}
    {status === "unavailable" && <p className="design-lookup-alert design-view-message" role="alert"><PieceIcon name="Advertencia" />
      No pudimos cargar la vista del diseño. Volvé al inicio para intentar de nuevo.
    </p>}
    {status === "loading" && <p className="design-view-message design-view-loading" role="status">Cargando diseño…</p>}
    {status === "ready" && <CupViewer subscribe={subscribe} trimmedArtwork collapseLabel="Salir de pantalla completa" />}
  </main>;
}
