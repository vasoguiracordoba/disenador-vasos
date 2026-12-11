"use client";
import {useEffect,useMemo,useState} from "react";
import Image from "next/image";
import "@fontsource/noto-emoji/400.css";
import {detailArt,detailImageUrl,detailOptions,flags,loadEmoji,type DetailOption} from "@/lib/detail-catalog";
import {emojiArtworkUrl} from "@/lib/emoji-artwork";
import {teamOptions} from "@/lib/team-catalog";
import type {DetailKind} from "@/lib/design";
import {PieceIcon} from "./piece-icon";

const tabs: [DetailKind,string][]=[["line","Franjas y trazos"],["laurel","Laureles"],["emoji","Emoticones"],["flag","Banderas"],["team","Equipos"]];
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f'’]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const searchLabels = { flag: "Buscar país", emoji: "Buscar emoticón", team: "Buscar equipo" };
const batchSizes = { line: 8, laurel: 8, emoji: 60, flag: 24, team: 24 };
function searchIndex(catalog: DetailOption[]) {
  return catalog.map(option => ({ option, name: normalize([option[0], option[2]].filter(Boolean).join(" ")) }));
}
const flagIndex = searchIndex(flags);
const teamIndex = searchIndex(teamOptions);
function EmojiTile({symbol}:{symbol:string}) {
  const [failed,setFailed]=useState(false);
  return failed
    ? <b className="detail-emoji-fallback" aria-hidden="true">{symbol}</b>
    : <Image src={emojiArtworkUrl(symbol)} alt="" width={42} height={42} unoptimized onError={()=>setFailed(true)}/>;
}

function ArtworkCard({label,src,team,add}:{label:string;src:string;team:boolean;add:()=>void}) {
  const [status,setStatus]=useState<"loading"|"ready"|"failed">("loading");
  return <button type="button" className="detail-card" aria-label={label} disabled={status!=="ready"} onClick={add}>
    {status==="failed" ? <span>No disponible</span> : <Image
      src={src} alt="" width={56} height={team?56:42} className={team?"team-sample":"flag-sample"}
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
  const keywords = normalize(query).split(" ");
  const index = tab === "team" ? teamIndex : tab === "flag" ? flagIndex : emojiIndex;
  const searchLabel = tab === "line" || tab === "laurel" ? undefined : searchLabels[tab];
  const filtered = tab === "line" || tab === "laurel" ? detailOptions[tab] :
    index.filter(({ option, name }) => option[1] === query || keywords.every(word => name.includes(word))).map(({ option }) => option);
  return <dialog className="details-tray" aria-label="Catálogo de detalles" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={close}>
    <header><strong>Agregar detalles</strong><button type="button" onClick={close} aria-label="Cerrar detalles"><PieceIcon name="Cerrar"/></button></header>
    <div className="detail-tabs" role="tablist">{tabs.map(([id,label])=><button key={id} role="tab" type="button" aria-selected={tab===id} onClick={()=>{setTab(id);setQuery("");setLimit(batchSizes[id]);}}>{label}</button>)}</div>
    {searchLabel&&<input className="detail-search" aria-label={searchLabel} placeholder={tab==="team"?"Buscar por club o apodo…":searchLabel+"…"} type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(batchSizes[tab]);}}/>}
    <div className="detail-grid" data-vectors={tab==="line"||tab==="laurel"?true:undefined} key={tab}>{filtered.slice(0,limit).map(([label,symbol])=>{
      if(tab==="flag"||tab==="team"){
        const src=detailImageUrl(tab,symbol);
        return src&&<ArtworkCard key={symbol} label={label} src={src} team={tab==="team"} add={()=>add(tab,label,symbol)}/>;
      }
      const art=detailArt(tab,symbol);
      return <button type="button" className="detail-card" key={symbol} aria-label={label} onClick={()=>add(tab,label,symbol)}>
        {art&&<svg aria-hidden="true" className="detail-vector" viewBox={tab==="line"?"-74 -32 148 64":"-72 -70 144 132"}>
          <path d={art.path} fill={art.filled?"currentColor":"none"} stroke={art.filled?"none":"currentColor"} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
        {tab==="emoji"&&<EmojiTile symbol={symbol}/>}
      </button>;
    })}
      {filtered.length>limit&&<button className="detail-more" type="button" onClick={()=>setLimit(n=>n+batchSizes[tab])}>Cargar más</button>}
      {query&&!filtered.length&&<p className="detail-empty" role="status">{tab==="team"?"No encontramos equipos con esa búsqueda.":"Sin resultados"}</p>}
    </div>
  </dialog>;
}
