"use client";
import {useEffect,useState} from "react";
import Image from "next/image";
import "@fontsource/noto-emoji/400.css";
import {detailArt,detailOptions,flags,loadEmoji,type DetailOption} from "@/lib/detail-catalog";
import {emojiArtworkUrl} from "@/lib/emoji-artwork";
import type {DetailKind} from "@/lib/design";
import {PieceIcon} from "./piece-icon";

const tabs: [DetailKind,string][]=[["line","Franjas y trazos"],["laurel","Laureles"],["emoji","Emoticones"],["flag","Banderas"]];
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function EmojiTile({symbol}:{symbol:string}) {
  const [failed,setFailed]=useState(false);
  return failed
    ? <b className="detail-emoji-fallback" aria-hidden="true">{symbol}</b>
    : <Image src={emojiArtworkUrl(symbol)} alt="" width={42} height={42} unoptimized onError={()=>setFailed(true)}/>;
}

export function DetailCatalog({add,close}:{add:(kind:DetailKind,label:string,symbol:string)=>void;close:()=>void}) {
  const [tab,setTab]=useState<DetailKind>("line");
  const [limit,setLimit]=useState(8);
  const [query,setQuery]=useState("");
  const [emoji,setEmoji]=useState<DetailOption[]>([]);
  useEffect(()=>{if(tab!=="emoji")return;let active=true;loadEmoji().then(items=>{if(active)setEmoji(items);});return()=>{active=false;};},[tab]);
  const catalog:DetailOption[]=tab==="emoji"?emoji:tab==="flag"?flags:detailOptions[tab];
  const filtered=catalog.filter(([name,symbol])=>normalize(name).includes(normalize(query))||symbol===query);
  return <dialog className="details-tray" aria-label="Catálogo de detalles" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={close}>
    <header><strong>Agregar detalles</strong><button type="button" onClick={close} aria-label="Cerrar detalles"><PieceIcon name="Cerrar"/></button></header>
    <div className="detail-tabs" role="tablist">{tabs.map(([id,label])=><button key={id} role="tab" type="button" aria-selected={tab===id} onClick={()=>{setTab(id);setQuery("");setLimit(id==="emoji"?60:id==="flag"?24:8);}}>{label}</button>)}</div>
    {(tab==="flag"||tab==="emoji")&&<input className="detail-search" aria-label={tab==="flag"?"Buscar país":"Buscar emoticón"} placeholder={tab==="flag"?"Buscar país…":"Buscar emoticón…"} type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(60);}}/>}
    <div className="detail-grid" data-vectors={tab==="line"||tab==="laurel"?true:undefined} key={tab+query}>{filtered.slice(0,limit).map(([label,symbol])=>{
      const art=detailArt(tab,symbol);
      return <button type="button" className="detail-card" key={symbol} aria-label={label} onClick={()=>add(tab,label,symbol)}>
        {art&&<svg aria-hidden="true" className="detail-vector" viewBox={tab==="line"?"-74 -32 148 64":"-72 -70 144 132"}>
          <path d={art.path} fill={art.filled?"currentColor":"none"} stroke={art.filled?"none":"currentColor"} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
        {tab==="emoji"&&<EmojiTile symbol={symbol}/>}
        {tab==="flag"&&<><div aria-hidden="true" className="flag-sample" style={{backgroundImage:`url(/flags/${symbol.slice(5)})`}}/><span>{label}</span></>}
      </button>;
    })}
      {filtered.length>limit&&<button className="detail-more" type="button" onClick={()=>setLimit(n=>n+(tab==="emoji"?60:tab==="flag"?24:8))}>Cargar más</button>}
      {query&&!filtered.length&&<p>Sin resultados</p>}
    </div>
  </dialog>;
}
