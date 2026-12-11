"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { nameDetailImage, nameDetailLabel, nameDetailSchema, type NameDetail, type NameRow } from "@/lib/name-details";
import { loadEmoji, type DetailOption } from "@/lib/detail-catalog";
import { teamOptions } from "@/lib/team-catalog";
import { PieceIcon } from "./piece-icon";

export function NameRowPreview({ row }: { row: NameRow }) {
  const src = row.detail && nameDetailImage(row.detail);
  const image = src && row.detail ? <Image unoptimized src={src} alt={nameDetailLabel(row.detail)} width={24} height={24} /> : null;
  return <span className="order-name-preview">
    {row.detail?.position === "before" && image}<span>{row.name}</span>{row.detail?.position === "after" && image}
  </span>;
}

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim();

export function NameDetailsPicker({ title, name, current, onChange, onClose }: {
  title: string; name: string; current?: NameDetail; onChange: (detail?: NameDetail) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [kind, setKind] = useState<NameDetail["kind"]>(current?.kind ?? "team");
  const [position, setPosition] = useState(current?.position ?? "after");
  const [chosen, setChosen] = useState(current?.symbol ?? "");
  const [query, setQuery] = useState("");
  const [emoji, setEmoji] = useState<DetailOption[]>();
  const [emojiError, setEmojiError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    if (kind !== "emoji" || emoji) return;
    let active = true;
    void loadEmoji().then(options => { if (active) setEmoji(options); }, () => { if (active) setEmojiError(true); });
    return () => { active = false; };
  }, [kind, emoji, attempt]);
  const search = fold(query);
  const options = (kind === "team" ? teamOptions : emoji ?? []).filter(([label, symbol, aliases]) =>
    fold(label + " " + (aliases ?? "")).includes(search) || symbol === query.trim());
  const proposed = nameDetailSchema.safeParse({ kind, symbol: chosen, position });
  return <dialog ref={ref} className="names-dialog name-details-picker" aria-labelledby={titleId} onClose={onClose}>
    <header><h2 id={titleId}>{title}</h2><button className="name-detail-close" type="button" aria-label="Cerrar selector de detalle" autoFocus
      onClick={() => ref.current?.close()}><PieceIcon name="Cerrar" /></button></header>
    <section className="name-detail-tabs" role="group" aria-label="Tipo de detalle">
      {(["team", "emoji"] as const).map(option => <button type="button" key={option} aria-pressed={kind === option}
        onClick={() => {
          if (option === kind) return;
          setKind(option); setQuery(""); setChosen("");
          if (results.current) results.current.scrollTop = 0;
        }}>
        <PieceIcon name={option === "team" ? "Escudo" : "Emoji"} />
        <span>{option === "team" ? "Escudos" : "Emojis"}</span>
        <span className="name-detail-tab-check" aria-hidden="true">{kind === option && <PieceIcon name="Confirmado" />}</span>
      </button>)}
    </section>
    <label className="name-detail-search">
      <PieceIcon name="Buscar" />
      <input type="search" aria-label={kind === "team" ? "Buscar equipo" : "Buscar emoji"}
        placeholder={kind === "team" ? "Buscar equipo" : "Buscar emoji"} value={query} onChange={event => {
          setQuery(event.target.value);
          if (results.current) results.current.scrollTop = 0;
        }} />
    </label>
    <section className="name-detail-catalog">
      <div ref={results} className="name-detail-results" role="radiogroup" aria-label="Detalles disponibles">
        {options.map(([label, symbol]) => {
          const src = nameDetailImage({ kind, symbol, position });
          return <label className="name-detail-option" key={symbol} title={label}>
            <input type="radio" name={titleId} aria-label={label} checked={chosen === symbol} onChange={() => setChosen(symbol)} />
            {src && <Image unoptimized src={src} alt="" width={24} height={24} loading="lazy" />}
            {chosen === symbol && <span className="name-detail-check"><PieceIcon name="Confirmado" /></span>}
          </label>;
        })}
        {!options.length && (kind === "emoji" && !emoji ? (emojiError
          ? <button type="button" className="name-detail-empty button" onClick={() => { setEmojiError(false); setAttempt(value => value + 1); }}>Reintentar carga de emojis</button>
          : <p className="name-detail-empty" role="status">Cargando emojis…</p>)
          : <p className="name-detail-empty" role="status">No encontramos coincidencias.</p>)}
      </div>
    </section>
    <label className="field name-detail-position"><span>Posición del detalle</span>
      <select value={position} onChange={event => setPosition(event.target.value === "before" ? "before" : "after")}>
        <option value="before">Antes del nombre</option><option value="after">Después del nombre</option>
      </select>
    </label>
    <section className="name-detail-example" aria-label="Vista previa del nombre">
      <NameRowPreview row={{ name, detail: proposed.success ? proposed.data : undefined }} />
    </section>
    <div className="name-detail-footer" role="group" aria-label="Acciones del detalle">
      {current && <button type="button" className="button name-detail-remove" onClick={() => { onChange(undefined); ref.current?.close(); }}>
        <PieceIcon name="Eliminar" /> Quitar detalle
      </button>}
      <button type="button" className="button button-primary" disabled={!proposed.success}
        onClick={() => { if (proposed.success) { onChange(proposed.data); ref.current?.close(); } }}>
        <PieceIcon name="Confirmado" /> Aplicar detalle
      </button>
    </div>
  </dialog>;
}
