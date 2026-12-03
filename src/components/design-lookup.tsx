"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { parsePublicDesignCode, publicDesignHref } from "@/lib/order-reference";
import { PieceIcon } from "./designer/piece-icon";

const missingDesign = "El código ingresado no corresponde a un diseño.";

export function DesignLookup() {
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching) return;
    const input = new FormData(event.currentTarget).get("codigo");
    const lookup = typeof input === "string" ? parsePublicDesignCode(input) : null;
    if (!lookup) { setError(missingDesign); return; }
    setError("");
    setSearching(true);
    try {
      const response = await fetch(`/api/designs/view/${lookup.code}`, { method: "HEAD", cache: "no-store" });
      if (response.status === 204) {
        router.push(publicDesignHref(lookup.code));
        return;
      }
      setError(response.status === 404 ? missingDesign : "No pudimos consultar el diseño. Volvé a intentarlo.");
    } catch {
      setError("No pudimos consultar el diseño. Volvé a intentarlo.");
    }
    setSearching(false);
  }

  return <form action="/ver-diseno" method="get" className="design-lookup-form" onSubmit={search}>
    <label htmlFor="design-lookup-code">Código de diseño</label>
    <div className="design-lookup-controls">
      <input id="design-lookup-code" name="codigo" placeholder="Ej. VG-1037" autoComplete="off" spellCheck={false}
        maxLength={45} required readOnly={searching} aria-describedby={error ? "design-lookup-error" : undefined}
        onChange={() => setError("")} />
      <button className="button button-primary" type="submit" disabled={searching}>
        <PieceIcon name={searching ? "Actualizar" : "Buscar"} />{searching ? "Buscando…" : "Buscar diseño"}
      </button>
    </div>
    {searching && <span className="sr-only" role="status">Buscando diseño…</span>}
    {error && <p id="design-lookup-error" className="design-lookup-alert" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
  </form>;
}
