"use client";

import {useEffect,useRef,useState,type PointerEvent} from "react";
import {createPortal} from "react-dom";
import {PieceIcon} from "./piece-icon";

const tones=["#ffffff","#111827","#e11d48","#fb923c","#facc15","#22c55e","#06b6d4","#2563eb","#9333ea"];
type Ink={h:number;s:number;v:number;a:number};

function decode(hex:string):Ink{
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const v=Math.max(r,g,b), delta=v-Math.min(r,g,b);
  const sector=!delta?0:v===r?(g-b)/delta:v===g?2+(b-r)/delta:4+(r-g)/delta;
  return {h:(sector*60+360)%360,s:v?delta/v:0,v,a:hex.length===9?parseInt(hex.slice(7),16)/255:1};
}
function encode({h,s,v,a}:Ink){
  const byte=(x:number)=>Math.round(x*255).toString(16).padStart(2,"0");
  const channel=(n:number)=>{
    const k=(n+h/60)%6;
    return byte(v-v*s*Math.max(0,Math.min(k,4-k,1)));
  };
  return "#"+[5,3,1].map(channel).join("")+(a<1?byte(a):"");
}

export function ColorChoice({label,name=label,value,onChange}:{label:string;name?:string;value:string;onChange:(value:string)=>void}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="ink-choice" aria-label={name} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
    <i className="ink-sample" aria-hidden="true"><i style={{background:value}}/></i>{label}
  </button>{open && createPortal(<Picker label={label} initial={value} close={()=>setOpen(false)} apply={onChange}/>,document.body)}</>;
}
function Picker({label,initial,close,apply}:{label:string;initial:string;close:()=>void;apply:(value:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [ink,setInk]=useState(()=>decode(initial));
  const [hex,setHex]=useState(initial);
  const valid=/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(hex);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  function change(next:Ink){setInk(next);setHex(encode(next));}
  function point(e:PointerEvent<HTMLDivElement>){
    const rect=e.currentTarget.getBoundingClientRect();
    const limit=(n:number)=>Math.min(1,Math.max(0,n));
    change({...ink,s:limit((e.clientX-rect.left)/rect.width),v:1-limit((e.clientY-rect.top)/rect.height)});
  }
  return <dialog ref={dialog} className="ink-dialog" aria-label={"Editar color · "+label} onCancel={close}>
    <header><h2>{label}</h2><button type="button" className="color-close" aria-label="Cancelar edición de color" onClick={close}><PieceIcon name="Cerrar"/></button></header>
    <div className="ink-tones">{tones.map(color=><button key={color} type="button" aria-label={"Elegir "+color} onClick={()=>change({...decode(color),a:ink.a})}><i style={{background:color}}/></button>)}</div>
    <div className="ink-pad" aria-label="Saturación y luminosidad" style={{backgroundColor:"hsl("+ink.h+" 100% 50%)"}}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);point(e);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))point(e);}}>
      <i style={{left:100*ink.s+"%",top:100*(1-ink.v)+"%"}}/></div>
    <label>Tono<input className="ink-hue" type="range" min="0" max="360" value={Math.round(ink.h)} onChange={e=>change({...ink,h:+e.target.value})}/></label>
    <label>Opacidad · {Math.round(ink.a*100)} %<input type="range" min="0" max="100" value={Math.round(ink.a*100)} onChange={e=>change({...ink,a:+e.target.value/100})}/></label>
    <label>Hexadecimal<span className="ink-hex"><i className="ink-sample"><i style={{background:encode(ink)}}/></i>
      <input value={hex} spellCheck={false} maxLength={9} aria-invalid={!valid} onChange={e=>{
        const raw=e.target.value;const next=raw.startsWith("#")?raw:"#"+raw;setHex(next);
        if(/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(next))setInk(decode(next));
      }}/></span></label>
    <button className="ink-apply" type="button" disabled={!valid} onClick={()=>{apply(hex.toLowerCase());close();}}>Aplicar color</button>
  </dialog>;
}
