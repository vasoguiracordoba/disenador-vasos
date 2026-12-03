"use client";

import Image from "next/image";
import {useEffect,useId,useRef,useState} from "react";
import {canScale,effectivePpi,printPpi,type ImageAction,type ImageAnalysis,type ImageResult} from "@/lib/image-processing/types";
import {PieceIcon} from "./piece-icon";
import {useImageJob} from "./use-image-job";
import type {EditableImage} from "./use-image-assets";

function usePreview(blob:Blob|undefined){
  const [preview,setPreview]=useState<{blob:Blob;url:string}>();
  useEffect(()=>{
    if(!blob)return;
    const url=URL.createObjectURL(blob);
    // Any replaced preview is revoked when its source changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview({blob,url});
    return ()=>URL.revokeObjectURL(url);
  },[blob]);
  return preview&&preview.blob===blob?preview.url:undefined;
}

export function ImageEditor({current,original,longestPrintCm,close,apply,storageError}:{
  current:EditableImage;original:EditableImage;longestPrintCm:number;close:()=>void;storageError:boolean;
  apply:(change:{png:Blob;analysis:ImageAnalysis}|{restore:true})=>Promise<void>;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const {run,cancel,progress,error,setError}=useImageJob();
  const [result,setResult]=useState<ImageResult>();
  const [restore,setRestore]=useState(false);
  const [showOriginal,setShowOriginal]=useState(false);
  const [confirmBackground,setConfirmBackground]=useState(false);
  const [applying,setApplying]=useState(false);
  const staging=usePreview(result?.png);
  const base=restore?original:current;
  const blob=result?.png??base.blob;
  const stats=result?.analysis??base.analysis;
  const ppi=stats?effectivePpi(stats,longestPrintCm):null;
  const preview=showOriginal?original.url:staging??base.url;
  const hasChanges=!!result?.png||restore;
  const hasComparison=hasChanges||current.blob!==original.blob;

  useEffect(()=>{
    const element=dialog.current!;
    element.showModal();
    return ()=>element.close();
  },[]);

  async function edit(action:ImageAction){
    setConfirmBackground(false);
    const next=await run({image:blob,action,longestPrintCm});
    if(!next)return;
    setShowOriginal(false);
    setResult(previous=>next.png||!previous?.png?next:{...previous,note:next.note,scaleFallback:next.scaleFallback});
  }
  async function applyChanges() {
    if (applying || progress || !hasChanges) return;
    setApplying(true);
    try {
      if(result?.png) await apply({png:result.png,analysis:result.analysis});
      else if(restore) await apply({restore:true});
    } finally {
      setApplying(false);
    }
  }
  return <dialog ref={dialog} className="image-editor" aria-labelledby={titleId} onCancel={event=>{event.preventDefault();if(!applying)close();}}>
    <header>
      <h2 id={titleId}>Mejorar imagen</h2>
      <button type="button" className="image-editor-close" disabled={applying} aria-label="Cerrar editor de imagen" onClick={close}><PieceIcon name="Cerrar"/></button>
    </header>
    <div className="image-editor-preview"><Image src={preview} alt={showOriginal?"Imagen original":"Vista previa de la imagen"} width={520} height={300} unoptimized/></div>
    {hasComparison&&<div className="image-editor-compare" role="group" aria-label="Comparar antes y después">
      <button type="button" aria-pressed={showOriginal} onClick={()=>setShowOriginal(true)}>Antes</button>
      <button type="button" aria-pressed={!showOriginal} onClick={()=>setShowOriginal(false)}>Después</button>
    </div>}
    {stats&&<div className="image-editor-analysis">
      <p><strong>{stats.width} × {stats.height} px</strong> · {stats.transparent?"Con transparencia":"Sin transparencia"}</p>
      <p>{ppi} ppp al tamaño de la pieza ({longestPrintCm.toFixed(1)} cm en su lado mayor).</p>
      {ppi!==null&&ppi<printPpi&&<p>Resolución baja para este tamaño. Objetivo de impresión: {printPpi} ppp.</p>}
      {!canScale(stats,4)&&<p>Las ampliaciones respetan un máximo de 12 megapíxeles y 6000 px por lado.</p>}
      {(stats.soft||stats.pixelated||stats.noisy)&&<p>Posibles problemas: {[stats.soft&&"desenfoque",stats.pixelated&&"pixelación",stats.noisy&&"ruido"].filter(Boolean).join(", ")}.</p>}
    </div>}
    <fieldset className="image-editor-tools" aria-label="Mejoras de imagen" disabled={applying}>
      <button type="button" disabled={!!progress} onClick={()=>void edit("auto")}>Mejora automática</button>
      <button type="button" disabled={!!progress} onClick={()=>void edit("sharpen")}>Mejorar nitidez</button>
      <button type="button" disabled={!!progress} onClick={()=>setConfirmBackground(true)}>Eliminar fondo</button>
      <button type="button" disabled={!!progress||!!stats&&!canScale(stats,2)} onClick={()=>void edit("2x")}>Aumentar resolución 2×</button>
      <button type="button" disabled={!!progress||!!stats&&!canScale(stats,4)} onClick={()=>void edit("4x")}>Aumentar resolución 4×</button>
      <button type="button" disabled={!!progress||!hasComparison} onClick={()=>{setResult(undefined);setRestore(current.blob!==original.blob);setError("");setShowOriginal(false);}}>Restaurar imagen original</button>
    </fieldset>
    {confirmBackground&&<div className="image-editor-confirm">
      <p>Si el fondo forma parte del diseño, conservalo. Podés revisar el recorte antes de aplicarlo.</p>
      <button type="button" onClick={()=>setConfirmBackground(false)}>Conservar fondo</button>
      <button type="button" onClick={()=>void edit("background")}>Confirmar eliminación</button>
    </div>}
    {progress&&<div className="image-editor-progress" role="status">
      <progress aria-label={progress.stage} value={progress.value} max={100}/><span>{progress.stage} · {progress.value}%</span>
      <button type="button" onClick={cancel}>Cancelar proceso</button>
    </div>}
    {result?.note&&<p role="status">{result.note}</p>}
    {result?.scaleFallback&&<button type="button" disabled={!!progress} onClick={()=>void edit(result.scaleFallback===2?"resize2x":"resize4x")}>Ampliar sin IA</button>}
    {error&&<p className="image-editor-error" role="alert">{error}</p>}
    {storageError&&<p role="status">El navegador solo pudo conservar esta imagen durante la sesión.</p>}
    <div className="image-editor-actions">
      <button type="button" className="image-editor-primary" disabled={!hasChanges||!!progress||applying}
        onClick={()=>void applyChanges()}>{applying?"Aplicando…":"Aplicar al diseño"}</button>
    </div>
  </dialog>;
}
