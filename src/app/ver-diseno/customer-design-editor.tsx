"use client";

import { useEffect, useState } from "react";
import { DesignerWorkspace } from "@/components/designer/designer-workspace";
import { PieceIcon } from "@/components/designer/piece-icon";
import { createPieceId, type DesignDraft } from "@/lib/design";
import { customerEditApi } from "@/lib/order-edit";
import { decodeOrderLayers, orderLayerIds, orderLayerPath } from "@/lib/order-layers";
import type { StoredImage } from "@/lib/image-processing/draft-images";
import { composeReconstructedDraft } from "@/lib/reference-design";
import { sendOrderPayload } from "@/lib/order-transfer-client";

type Revision = { id: string; previous: string; updatedAt: string; draft: DesignDraft };
type EditableDesign = Revision & { assets?: Record<string, StoredImage>; flattened?: boolean };

export function CustomerDesignEditor({ code, close }: { code: string; close: (message?: string) => void }) {
  const [design, setDesign] = useState<EditableDesign | null>(null);
  const [error, setError] = useState("");
  const endpoint = customerEditApi(code);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: "no-store", signal: controller.signal } as const;
    async function load() {
      try {
        const response = await fetch(endpoint, options);
        if (response.status === 403) return close("Este diseño ya no está disponible para edición.");
        if (!response.ok) throw new Error();
        const revision: Revision = await response.json();
        if (!orderLayerIds(revision.draft).length) {
          if (!controller.signal.aborted) setDesign(revision);
          return;
        }
        const bundled = Boolean(orderLayerPath(revision.previous));
        const artwork = await fetch(endpoint + "?arte=" + encodeURIComponent(revision.updatedAt), options);
        if (!artwork.ok) throw new Error();
        if (bundled) {
          const assets = decodeOrderLayers(revision.draft, await artwork.json());
          if (!controller.signal.aborted) setDesign({ ...revision, assets });
        } else {
          const asset = createPieceId();
          const blob = await artwork.blob();
          const { pieces } = composeReconstructedDraft(asset, revision.draft.cupColor);
          if (!controller.signal.aborted) setDesign({
            ...revision, draft: { ...revision.draft, startMode: "reference", pieces, details: [] },
            assets: { [asset]: { blob } }, flattened: true,
          });
        }
      } catch {
        if (!controller.signal.aborted) setError("No pudimos cargar los elementos del diseño. Volvé a la vista 3D y reintentá.");
      }
    }
    void load();
    return () => controller.abort();
  }, [close, endpoint]);

  if (!design) return <div className="design-view">
    <button type="button" className="text-link design-view-back" onClick={() => close()}><PieceIcon name="Volver" />Volver a la vista 3D</button>
    <p className="design-view-message" role={error ? "alert" : "status"}>{error || "Cargando editor…"}</p>
  </div>;

  return <>
    {error && <p className="design-edit-error design-lookup-alert" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
    <DesignerWorkspace teamEdit={{
      customer: true, code, draft: design.draft, assets: design.assets, flattened: design.flattened,
      cancel: () => close(), onSaveError: setError,
      save: async (draft, image, layers) => {
        setError("");
        const response = await sendOrderPayload("/api/designs", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          customerCode: code,
          body: JSON.stringify({
            id: design.id, previous: design.previous, updatedAt: design.updatedAt, customerCode: code,
            draft, image, imageKind: "template", layers,
            personalizarNombres: draft.names !== design.draft.names ||
              JSON.stringify(draft.nameDetails ?? []) !== JSON.stringify(design.draft.nameDetails ?? []),
          }),
        });
        if (!response.ok) {
          const status = await fetch(`/api/designs/view/${code}`, { method: "HEAD", cache: "no-store" }).catch(() => null);
          if (status && (status.status === 404 || (status.ok && !status.headers.has("X-Design-Edit-Code")))) {
            close("Este diseño ya no está disponible para edición.");
            return;
          }
          throw new Error((await response.json().catch(() => null))?.message ?? "No pudimos guardar los cambios.");
        }
        close("Cambios guardados.");
      },
    }} />
  </>;
}
