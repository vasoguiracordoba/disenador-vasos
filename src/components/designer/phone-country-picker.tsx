"use client";

import Image from "next/image";
import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js/min";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { PieceIcon } from "./piece-icon";

const regionNames = new Intl.DisplayNames(["es-AR"], { type: "region" });
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es-AR").trim();
const countries = getCountries().map(code => {
  const name = regionNames.of(code) ?? code;
  return { code, name, term: normalize(name), prefix: "+" + getCountryCallingCode(code) };
}).sort((a, b) => a.name.localeCompare(b.name, "es-AR"));
const byCode = new Map(countries.map(country => [country.code, country]));

function CountryFlag({ code }: { code: CountryCode }) {
  const source = code === "AC" ? "/emojis/1f1e6-1f1e8" :
    code === "TA" ? "/emojis/1f1f9-1f1e6" : `/flags/${code.toLowerCase()}`;
  return <Image className="order-country-flag" src={source} alt="" width={24} height={18} unoptimized />;
}

export function PhoneCountryPicker({ country, onSelect }: { country: CountryCode; onSelect: (country: CountryCode) => void }) {
  const selected = byCode.get(country)!;
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const supportsPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
  const keyword = normalize(query);
  const matches = keyword ? countries.filter(item => item.term.includes(keyword)) :
    [selected, ...countries.filter(item => item.code !== country)];

  useEffect(() => {
    const dialog = trigger.current?.closest("dialog");
    const close = () => setOpen(false);
    dialog?.addEventListener("close", close);
    return () => dialog?.removeEventListener("close", close);
  }, []);

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = panel.current;
    if (!open || !button || !menu) return;
    const field = button.closest(".order-phone") ?? button;
    const viewport = window.visualViewport;

    const position = () => {
      const anchor = button.getBoundingClientRect();
      const frame = field.getBoundingClientRect();
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const gap = 6;
      const below = viewportBottom - anchor.bottom - gap;
      const above = anchor.top - viewportTop - gap;
      const openAbove = below < 230 && above > below;
      menu.style.left = `${frame.left}px`;
      menu.style.width = `${frame.width}px`;
      menu.style.top = openAbove ? "auto" : `${anchor.bottom + gap}px`;
      menu.style.bottom = openAbove ? `${window.innerHeight - anchor.top + gap}px` : "auto";
      menu.style.maxHeight = `${Math.max(0, (openAbove ? above : below) - gap)}px`;
    };

    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !menu.contains(event.target)) position();
    };
    const onToggle = (event: ToggleEvent) => {
      if (event.newState === "closed") setOpen(false);
    };

    position();
    menu.addEventListener("toggle", onToggle);
    if (menu.showPopover && !menu.matches(":popover-open")) menu.showPopover();
    search.current?.focus({ preventScroll: true });
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      menu.removeEventListener("toggle", onToggle);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(item: typeof selected) {
    onSelect(item.code);
    close();
  }

  return <div className="order-country-picker" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }}>
    <div className="field order-country-field">
      <span>País</span>
      <button ref={trigger} className="order-country-trigger" type="button" aria-expanded={open} aria-controls={panelId}
        aria-label={`País del WhatsApp: ${selected.name} (${selected.prefix})`} onClick={() => {
          setQuery("");
          setOpen(!open);
        }}>
        <CountryFlag code={country} />
        <span>{selected.prefix}</span>
        <PieceIcon name="Siguiente" />
      </button>
    </div>
    {open && <div ref={panel} id={panelId} className="order-country-panel" popover={supportsPopover ? "auto" : undefined}>
      <input ref={search} type="search" aria-label="Buscar país" placeholder="Buscar país…" value={query}
        onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (matches[0]) choose(matches[0]);
          }
        }} />
      {matches.length ? <ul aria-label="Países disponibles">{matches.map(item => <li key={item.code}>
        <button type="button" aria-label={`${item.name} ${item.prefix}`} aria-pressed={item.code === country} onClick={() => choose(item)}>
          <CountryFlag code={item.code} />
          <span>{item.name}</span>
          <span>{item.prefix}</span>
        </button>
      </li>)}</ul> : <p role="status">No encontramos ese país.</p>}
    </div>}
  </div>;
}
