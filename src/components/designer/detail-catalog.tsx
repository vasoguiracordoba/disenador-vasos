"use client";
import {useEffect,useMemo,useState} from "react";
import Image from "next/image";
import "@fontsource/noto-emoji/400.css";
import {detailArt,detailOptions,flags,loadEmoji,type DetailOption} from "@/lib/detail-catalog";
import {emojiArtworkUrl} from "@/lib/emoji-artwork";
import type {DetailKind} from "@/lib/design";
import {PieceIcon} from "./piece-icon";

const tabs: [DetailKind,string][]=[["line","Franjas y trazos"],["laurel","Laureles"],["emoji","Emoticones"],["flag","Banderas"]];
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function searchIndex(catalog: DetailOption[]) {
  return catalog.map(option => ({ option, name: normalize(option[0]) }));
}
const flagIndex = searchIndex(flags);
function EmojiTile({symbol}:{symbol:string}) {
  const [failed,setFailed]=useState(false);
  return failed
    ? <b className="detail-emoji-fallback" aria-hidden="true">{symbol}</b>
    : <Image src={emojiArtworkUrl(symbol)} alt="" width={42} height={42} unoptimized onError={()=>setFailed(true)}/>;
}

function FlagCard({label,symbol,add}:{label:string;symbol:string;add:()=>void}) {
  const [status,setStatus]=useState<"loading"|"ready"|"failed">("loading");
  return <button type="button" className="detail-card" aria-label={label} disabled={status!=="ready"} onClick={add}>
    {status==="failed" ? <span>No disponible</span> : <Image
      src={`/flags/${symbol.slice(5)}`} alt="" width={56} height={42} className="flag-sample"
      unoptimized onLoad={()=>setStatus("ready")} onError={()=>setStatus("failed")}
    />}
    <span>{label}</span>
  </button>;
}

export function DetailCatalog({add,close}:{add:(kind:DetailKind,label:string,symbol:string)=>void;close:()=>void}) {
  const [tab,setTab]=useState<DetailKind>("line");
  const [limit,setLimit]=useState(8);
  const [query,setQuery]=useState("");
  const [emoji,setEmoji]=useState<DetailOption[]>([]);
  useEffect(()=>{if(tab!=="emoji")return;let active=true;loadEmoji().then(items=>{if(active)setEmoji(items);});return()=>{active=false;};},[tab]);
  const emojiIndex = useMemo(() => searchIndex(emoji), [emoji]);
  const keyword = normalize(query);
  const filtered = tab === "emoji" || tab === "flag"
    ? (tab === "emoji" ? emojiIndex : flagIndex).filter(({ option, name }) =>
      name.includes(keyword) || option[1] === query).map(({ option }) => option)
    : detailOptions[tab];
  return <dialog className="details-tray" aria-label="Catálogo de detalles" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={close}>
    <header><strong>Agregar detalles</strong><button type="button" onClick={close} aria-label="Cerrar detalles"><PieceIcon name="Cerrar"/></button></header>
    <div className="detail-tabs" role="tablist">{tabs.map(([id,label])=><button key={id} role="tab" type="button" aria-selected={tab===id} onClick={()=>{setTab(id);setQuery("");setLimit(id==="emoji"?60:id==="flag"?24:8);}}>{label}</button>)}</div>
    {(tab==="flag"||tab==="emoji")&&<input className="detail-search" aria-label={tab==="flag"?"Buscar país":"Buscar emoticón"} placeholder={tab==="flag"?"Buscar país…":"Buscar emoticón…"} type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(60);}}/>}
    <div className="detail-grid" data-vectors={tab==="line"||tab==="laurel"?true:undefined} key={tab}>{filtered.slice(0,limit).map(([label,symbol])=>{
      if(tab==="flag")return <FlagCard key={symbol} label={label} symbol={symbol} add={()=>add("flag",label,symbol)}/>;
      const art=detailArt(tab,symbol);
      return <button type="button" className="detail-card" key={symbol} aria-label={label} onClick={()=>add(tab,label,symbol)}>
        {art&&<svg aria-hidden="true" className="detail-vector" viewBox={tab==="line"?"-74 -32 148 64":"-72 -70 144 132"}>
          <path d={art.path} fill={art.filled?"currentColor":"none"} stroke={art.filled?"none":"currentColor"} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
        {tab==="emoji"&&<EmojiTile symbol={symbol}/>}
      </button>;
    })}
      {filtered.length>limit&&<button className="detail-more" type="button" onClick={()=>setLimit(n=>n+(tab==="emoji"?60:tab==="flag"?24:8))}>Cargar más</button>}
      {query&&!filtered.length&&<p>Sin resultados</p>}
    </div>
  </dialog>;
}
