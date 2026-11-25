"use client";

import {useRef,useState} from "react";
import type {PieceStyle} from "@/lib/design";

export type ExtractedShape = {color:string;path:string};

// Quantize a small print area and join adjacent pixels into horizontal runs.
// One compound vector per ink keeps the result editable without storing the photo.
export function traceColors(data:ImageData, count:number):ExtractedShape[] {
  const bins=new Map<number,{r:number;g:number;b:number;n:number}>();
  const {width,height,data:px}=data;
  for(let i=0;i<px.length;i+=4){
    if(px[i+3]<64)continue;
    const key=(px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4);
    const bin=bins.get(key) ?? {r:0,g:0,b:0,n:0};
    bin.r+=px[i];bin.g+=px[i+1];bin.b+=px[i+2];bin.n++;bins.set(key,bin);
  }
  const samples=Array.from(bins.values(),v=>({rgb:[v.r/v.n,v.g/v.n,v.b/v.n],n:v.n})).sort((a,b)=>b.n-a.n);
  if(!samples.length)return [];
  const distance=(a:number[],b:number[])=>a.reduce((sum,v,i)=>sum+(v-b[i])**2,0);
  const centers=[samples[0].rgb];
  while(centers.length<count){
    let best=0,chosen=samples[0];
    for(const s of samples){
      const score=s.n*Math.min(...centers.map(c=>distance(s.rgb,c)));
      if(score>best){best=score;chosen=s;}
    }
    if(best===0)break;
    centers.push(chosen.rgb);
  }
  function nearest(rgb:number[]){
    let k=0,best=Infinity;
    for(let i=0;i<centers.length;i++){const d=distance(rgb,centers[i]);if(d<best){best=d;k=i;}}
    return k;
  }
  for(let pass=0;pass<4;pass++){
    const sums=centers.map(()=>[0,0,0,0]);
    for(const s of samples){const sum=sums[nearest(s.rgb)];for(let i=0;i<3;i++)sum[i]+=s.rgb[i]*s.n;sum[3]+=s.n;}
    sums.forEach((s,k)=>{if(s[3])centers[k]=s.slice(0,3).map(v=>v/s[3]);});
  }
  const paths=centers.map(()=>"");
  const unit=240/Math.max(width,height);
  const pos=(n:number)=>Number((n*unit).toFixed(2));
  for(let y=0;y<height;y++){
    let start=0,prev=-1;
    for(let x=0;x<=width;x++){
      const i=(y*width+x)*4;
      const k=x===width||px[i+3]<64 ? -1 : nearest([px[i],px[i+1],px[i+2]]);
      if(k!==prev){if(prev>=0) paths[prev]+=`M${pos(start)} ${pos(y)}H${pos(x)}V${pos(y+1)}H${pos(start)}Z`;
        prev=k;start=x;}
    }
  }
  return centers.map((rgb,k)=>({color:"#"+rgb.map(n=>Math.round(n).toString(16).padStart(2,"0")).join(""),path:paths[k]})).filter(v=>v.path);
}

export function ImageImport({onApply,onClose}:{onApply:(layers:PieceStyle[])=>void;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const image=useRef<ImageBitmap|null>(null);
  const generation=useRef(0);
  const [error,setError]=useState("");
  const [count,setCount]=useState(5);
  const [crop,setCrop]=useState({x:0,y:0,w:100,h:100});
  const [ready,setReady]=useState(false);
  function close(){generation.current++;image.current?.close();image.current=null;onClose();}
  function extract(){
    const bitmap=image.current;if(!bitmap)return;
    const w=bitmap.width*crop.w/100,h=bitmap.height*crop.h/100;
    const scale=Math.min(1,96/Math.max(w,h));
    const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
    const ctx=c.getContext("2d")!;
    ctx.drawImage(bitmap,bitmap.width*crop.x/100,bitmap.height*crop.y/100,w,h,0,0,c.width,c.height);
    const shapes=traceColors(ctx.getImageData(0,0,c.width,c.height),count);
    if(!shapes.length){setError("La zona elegida es transparente.");return;}
    onApply(shapes.map(s=>({color:s.color,vectorPath:s.path,x:65,y:135})));close();
  }
  return <dialog className="names-dialog image-import" ref={node=>{dialog.current=node;if(node&&!node.open)node.showModal();}} onCancel={close}>
    <h2>Extraer diseño de una imagen</h2><p>Encuadrá la estampa. Cada color se convierte en una pieza editable.</p>
    <label>Imagen de referencia<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
      const id=++generation.current;const file=e.target.files?.[0];setReady(false);setError("");image.current?.close();image.current=null;
      if(!file)return;
      try{
        const bmp=await createImageBitmap(file);if(id!==generation.current){bmp.close();return;}
        image.current=bmp;const c=canvas.current!;const ratio=360/Math.max(bmp.width,bmp.height);c.width=Math.max(1,Math.round(bmp.width*ratio));c.height=Math.max(1,Math.round(bmp.height*ratio));c.getContext("2d")!.drawImage(bmp,0,0,c.width,c.height);
        setCrop({x:0,y:0,w:100,h:100});setReady(true);
      }catch{setError("Elegí un PNG, JPG o WebP válido.");}
    }}/></label>
    <div className="crop-preview" hidden={!ready}><canvas ref={canvas}/><i style={{left:crop.x+"%",top:crop.y+"%",width:crop.w+"%",height:crop.h+"%"}}/></div>
    {ready && <>{([["x","Izquierda"],["y","Arriba"],["w","Ancho"],["h","Alto"]] as const).map(([key,label])=>
      <label key={key}>{label}<input type="range" value={crop[key]} min={key==="w"||key==="h"?1:0} max={key==="w"?100-crop.x:key==="h"?100-crop.y:99}
        onChange={e=>{const next={...crop,[key]:+e.target.value};next.w=Math.min(next.w,100-next.x);next.h=Math.min(next.h,100-next.y);setCrop(next);}}/></label>)}
      <label>Colores a extraer <input type="number" min={2} max={10} value={count} onChange={e=>setCount(Math.max(2,Math.min(10,+e.target.value)))}/></label></>}
    {error&&<p role="alert">{error}</p>}
    <div><button onClick={close}>Cancelar</button><button className="button" disabled={!ready} onClick={extract}>Agregar al lienzo</button></div>
  </dialog>;
}
