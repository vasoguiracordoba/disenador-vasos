"use client";

import { useId, useState } from "react";
import { isCupQuantity, maxCupQuantity, maxOrderNames, maxOrderNamesLength, minimumCupQuantity, parseOrderNameEntry, type orderNamesDraft } from "@/lib/design";
import { PieceIcon } from "./piece-icon";

export function OrderQuantity({ value, onChange, disabled, nameCount }: {
  value: string; onChange: (value: string) => void; disabled: boolean; nameCount: number;
}) {
  const labelId = useId();
  const hintId = labelId + "-hint";
  const minimum = minimumCupQuantity(nameCount);
  const invalid = !isCupQuantity(Number(value), nameCount);
  return <label className="field order-quantity">
    <span id={labelId}>Cantidad de vasos</span>
    <input type="number" min={minimum} max={maxCupQuantity} step={1} required inputMode="numeric"
      value={value} disabled={disabled} aria-labelledby={labelId} aria-invalid={invalid} aria-describedby={invalid || nameCount > 0 ? hintId : undefined}
      onChange={event => onChange(event.target.value)} />
    {(invalid || nameCount > 0) && <small id={hintId} className={invalid ? undefined : "order-quantity-hint"}>
      {invalid ? `Ingresá una cantidad entera entre ${minimum} y ${maxCupQuantity}.`
        : `Mínimo ${minimum} por los nombres cargados. Podés pedir vasos adicionales sin nombre.`}
    </small>}
  </label>;
}

const namesLimitMessage = `Podés cargar hasta ${maxOrderNames} nombres y ${maxOrderNamesLength} caracteres en total.`;

export function OrderNames({ model, entry, onEntryChange, onChange, disabled, unavailable = false, unavailableDescription, initiallyOpen = false }: {
  model: ReturnType<typeof orderNamesDraft>;
  entry: string;
  onEntryChange: (value: string) => void;
  onChange: (value: string) => void;
  disabled: boolean;
  unavailable?: boolean;
  unavailableDescription?: string;
  initiallyOpen?: boolean;
}) {
  const helpId = useId();
  const entryId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [bulk, setBulk] = useState(false);
  const [overLimit, setOverLimit] = useState(false);
  const { names, pending, invalid } = model;

  function add(entries: string[]) {
    if (disabled || unavailable || !entries.length) return;
    const next = [...names, ...entries];
    const value = next.join("\n");
    if (next.length > maxOrderNames || value.length > maxOrderNamesLength) {
      setOverLimit(true);
      return;
    }
    onChange(value);
    onEntryChange("");
    setOverLimit(false);
  }

  if (unavailable) return <section className="order-names order-names-unavailable" role="group"
    aria-label="Nombres para los vasos" aria-describedby={helpId} aria-disabled="true">
    <div className="order-names-unavailable-title">
      <strong>Nombres para los vasos</strong>
      <small><PieceIcon name="Bloqueado" /> Deshabilitado</small>
    </div>
    <p id={helpId}>{unavailableDescription ?? "Ubicá el nombre del alumno en el diseño para habilitar la lista."}</p>
    {!!names.length && <ul aria-label="Nombres cargados">{names.map((name, index) => <li key={index}><span>{name}</span></li>)}</ul>}
  </section>;

  return <details className="order-names" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span>Nombres para los vasos <small>Opcional</small></span>{names.length > 0 && <span>{names.length}</span>}</summary>
    <div className="order-names-entry-heading">
      <label htmlFor={entryId}>{bulk ? "Lista de nombres" : "Nombre para el vaso"}</label>
      <button className="order-names-mode" type="button" disabled={disabled} onClick={() => {
        if (bulk) onEntryChange(pending.join(", "));
        setBulk(!bulk);
      }}>
        <PieceIcon name={bulk ? "Editar" : "Documento"} />{bulk ? "Cargar de a uno" : "Pegar lista"}
      </button>
    </div>
    <p id={helpId}>{bulk ? "Pegá nombres por línea o separados por comas, punto y coma o tabulaciones. Podés incluir números o viñetas." : "Escribí un nombre o elegí Pegar lista para cargar varios juntos."}</p>
    <div className={`order-name-entry${bulk ? " order-name-entry-bulk" : ""}`}>
      {bulk ? <textarea id={entryId} aria-describedby={helpId} rows={4} placeholder={"1. Valentina Ríos\n2. Mateo Luna\n3. Sofía Pérez"}
        value={entry} disabled={disabled} onChange={event => { setOverLimit(false); onEntryChange(event.target.value); }} /> :
      <input id={entryId} aria-describedby={helpId} placeholder="Ej.: Valentina"
        value={entry} maxLength={maxOrderNamesLength} disabled={disabled}
        onChange={event => { setOverLimit(false); onEntryChange(event.target.value); }}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); add(pending); }
        }}
        onPaste={event => {
          const pasted = parseOrderNameEntry(event.clipboardData.getData("text"));
          if (pasted.length > 1) { event.preventDefault(); add([...pending, ...pasted]); }
        }} />}
      <button type="button" disabled={disabled || !pending.length || invalid} onClick={() => add(pending)}>
        <PieceIcon name="Agregar" />{bulk ? "Agregar nombres" : "Agregar"}
      </button>
    </div>
    {(overLimit || invalid) && <p className="order-names-error" role="alert">{namesLimitMessage}</p>}
    {!!names.length && <ul aria-label="Nombres cargados">{names.map((name, index) => <li key={index}>
      <span>{name}</span>
      <button type="button" disabled={disabled} aria-label={`Quitar a ${name}`} onClick={() => {
        setOverLimit(false);
        onChange(names.filter((_, position) => position !== index).join("\n"));
      }}><PieceIcon name="Cerrar" /></button>
    </li>)}</ul>}
  </details>;
}
