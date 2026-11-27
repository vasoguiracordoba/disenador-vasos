"use client";

import {createContext,useContext,useEffect,useId,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {PieceIcon} from "./piece-icon";
import {fromHex,toHex,mixTone,mayPrintBlack,type RGB} from "@/lib/print-color";

export const InkContext=createContext<{used:string[];sample:(x:number,y:number,radius:number)=>ImageData|null}>({used:[],sample:()=>null});
const lensRadius=4;
const lensPixels=lensRadius*2+1;
type HSV={h:number;s:number;v:number};
function toHSV({r,g,b}:RGB,fallback=0):HSV {
  const max=Math.max(r,g,b),delta=max-Math.min(r,g,b);
  const sector=max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta;
  return {h:delta?(sector*60+360)%360:fallback,s:max?delta/max:0,v:max/255};
}
function toRGB({h,s,v}:HSV):RGB {
  function channel(n:number){
    const k=(n+h/60)%6;
    return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1))));
  }
  return {r:channel(5),g:channel(3),b:channel(1),a:255};
}
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const toneSteps = [
  ["Más claro", 255, .42],
  ["Claro", 255, .20],
  ["Actual", 0, 0],
  ["Oscuro", 0, .22],
  ["Más oscuro", 0, .46],
] as const;

function Drop({color}:{color:string}) {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill={color} stroke="#718096" strokeWidth=".8" d="M12 2C10 6 4 11 4 15a8 8 0 0 0 16 0c0-4-6-9-8-13Z"/></svg>;
}
export function ColorChoice({label,name=label,value,onChange}:{label:string;name?:string;value:string;onChange:(value:string)=>void}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="ink-choice" aria-label={name} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
    <i className="ink-sample" aria-hidden="true"><i style={{background:value}}/></i>{label}
  </button>{open && createPortal(<Picker label={label} initial={value} close={()=>setOpen(false)} apply={onChange}/>,document.body)}</>;
}
function Picker({label,initial,close,apply}:{label:string;initial:string;close:()=>void;apply:(value:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const lens=useRef<HTMLDivElement>(null);
  const lensCanvas=useRef<HTMLCanvasElement>(null);
  const hueId=useId();
  const {used,sample}=useContext(InkContext);
  const [tone,setTone]=useState(()=>toHSV(fromHex(initial)));
  const ink=toRGB(tone);
  const [sampling,setSampling]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  function setPoint(next:HSV){setTone(next);setMessage("");}
  function change(next:RGB){setPoint(toHSV(next,tone.h));}
  function point(e:React.PointerEvent<HTMLDivElement>){
    const r=e.currentTarget.getBoundingClientRect();
    setPoint({...tone,s:clamp((e.clientX-r.left)/r.width),v:clamp(1-(e.clientY-r.top)/r.height)});
  }
  const showPrintWarning=mayPrintBlack(ink);
  function moveLens(event:React.PointerEvent<HTMLDialogElement>){
    const preview=lens.current;
    if(!preview)return;
    const {clientX:x,clientY:y}=event;
    const patch=event.target===event.currentTarget ? sample(x,y,lensRadius) : null;
    preview.hidden=!patch;
    if(!patch)return;
    preview.style.left=x+"px";
    preview.style.top=y+"px";
    lensCanvas.current?.getContext("2d")?.putImageData(patch,0,0);
  }
  function pick(x:number,y:number){
    const pixel=sample(x,y,0)?.data;
    if(!pixel){setMessage("Tocá dentro de la plantilla.");return;}
    change({r:pixel[0],g:pixel[1],b:pixel[2],a:255});
    setSampling(false);
  }
  return <dialog ref={dialog} className={"ink-dialog"+(sampling?" ink-sampling":"")} aria-label={"Editar color · "+label}
    onCancel={e=>{if(sampling){e.preventDefault();setSampling(false);}else close();}}
    onPointerDown={sampling?moveLens:undefined}
    onPointerMove={sampling?moveLens:undefined}
    onPointerLeave={()=>{if(lens.current)lens.current.hidden=true;}}
    onClick={e=>{if(sampling&&e.target===e.currentTarget)pick(e.clientX,e.clientY);}}>
    {sampling ? <>
      <div ref={lens} className="ink-sampling-lens" aria-hidden="true" hidden>
        <canvas ref={lensCanvas} width={lensPixels} height={lensPixels}/>
      </div>
      <div className="ink-sampling-tip"><span>{message||"Tocá un color de la plantilla"}</span><button type="button" onClick={()=>setSampling(false)}>Cancelar</button></div>
    </> : <>
    <header><h2>{label}</h2><button type="button" className="color-close" aria-label="Cancelar edición de color" onClick={close}><PieceIcon name="Cerrar"/></button></header>
    <div className="ink-tones" role="group" aria-label="Variaciones del color">
      {toneSteps.map(([name,target,amount])=>{
        if(amount===0) return <span key={name} className="ink-current-tone" aria-label="Color seleccionado">
          <i style={{background:toHex(ink)}}/><small>{name}</small>
        </span>;
        const next=mixTone(ink,target,amount);
        return <button type="button" key={name}
          title={name} onClick={()=>change(next)}><i style={{background:toHex(next)}}/><small>{name}</small></button>;
      })}
    </div>
    <div className="ink-pad" role="group" tabIndex={0} aria-label="Saturación y brillo" title="Arrastrá para elegir un color o usá las flechas"
      style={{backgroundColor:"hsl("+tone.h+" 100% 50%)"}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);point(e);}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))point(e);}}
      onKeyDown={e=>{
        const step=e.shiftKey ? 0.1 : 0.01;
        if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
        e.preventDefault();
        setPoint({...tone,s:clamp(tone.s+(e.key==="ArrowRight"?step:e.key==="ArrowLeft"?-step:0)),v:clamp(tone.v+(e.key==="ArrowUp"?step:e.key==="ArrowDown"?-step:0))});
      }}><i style={{left:tone.s*100+"%",top:(1-tone.v)*100+"%"}}/></div>
    <label htmlFor={hueId} className="ink-hue-label">Tono</label>
    <div className="ink-hue-row">
      <input id={hueId} className="ink-hue" type="range" min="0" max="360" value={Math.round(tone.h)} onChange={e=>setPoint({...tone,h:+e.target.value})}/>
      <button type="button" aria-label="Cuentagotas de la plantilla" title="Copiar color de la plantilla" onClick={()=>{setMessage("");setSampling(true);}}><PieceIcon name="Cuentagotas"/></button>
    </div>
    <p className="ink-print-warning" role="status">
      <span style={{visibility:showPrintWarning?"visible":"hidden"}}>Colores muy oscuros suelen imprimirse en negro, te recomendamos aclararlo, para que no se pierda</span>
    </p>
    {used.length>0&&<section className="ink-used-section"><h3>Colores que se están usando</h3><div className="ink-used">{[...new Set(used.map(color=>color.slice(0,7)))].map(color=><button type="button" key={color} aria-label={"Copiar "+color} title={color} onClick={()=>change(fromHex(color))}><Drop color={color}/></button>)}</div></section>}
    <button className="ink-apply" type="button" onClick={()=>{apply(toHex(ink));close();}}>Aplicar color</button></>}
  </dialog>;
}
