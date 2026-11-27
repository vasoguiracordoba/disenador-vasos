import {analyze,draw,refine} from "./pixels";
import {canScale,effectivePpi,printPpi,type ImageRequest,type ImageResult,type Progress} from "./types";
import {checkDimensions} from "./validation";

export async function processImage(request:ImageRequest,progress:Progress):Promise<ImageResult> {
  const {image,action,longestPrintCm}=request;
  progress(3,"Abriendo imagen");
  const bitmap=await createImageBitmap(image);
  try {
    checkDimensions(bitmap.width,bitmap.height);
    let surface=draw(bitmap,bitmap.width,bitmap.height);
    bitmap.close();
    const source=analyze(surface.canvas,surface.ctx,progress);
    if(action==="analyze")return {analysis:source};
    const ppi=effectivePpi(source,longestPrintCm);
    const autoScale=ppi<printPpi?(ppi*2<printPpi&&canScale(source,4)?4:canScale(source,2)?2:undefined):undefined;
    const factor=action==="2x"||action==="resize2x"?2:action==="4x"||action==="resize4x"?4:action==="auto"?autoScale:undefined;
    const sharpen=action==="sharpen"||action==="auto"&&!source.transparent&&(source.soft||source.noisy);
    if(action==="auto"&&!factor&&!sharpen)return {analysis:source,note:ppi>=printPpi?"La imagen ya tiene resolución suficiente para el tamaño previsto.":"La imagen ya ocupa el máximo de memoria permitido para ampliar."};
    if(action==="background"){
      progress(21,"Cargando el modelo de fondo");
      await (await import("./neural")).removeBackground(surface.canvas,surface.ctx,progress);
    }
    if(factor){
      if(!canScale(source,factor))throw new Error("Esa ampliación supera 12 megapíxeles o 6000 píxeles por lado. Probá un aumento menor.");
      const original=surface.canvas;
      if(action==="resize2x"||action==="resize4x"){
        progress(55,"Ampliando con interpolación suave");
        surface=draw(original,source.width*factor,source.height*factor);
      }else {
        progress(21,"Cargando el modelo de superresolución");
        try {
          surface=await (await import("./neural")).upscale(original,surface.ctx,factor,progress);
        }catch {
          return {analysis:source,scaleFallback:factor,note:"La IA no pudo ampliar esta imagen. Podés usar una ampliación suave en este dispositivo."};
        }
      }
      original.width=1;
    }
    if(sharpen)refine(surface.canvas,surface.ctx,action==="auto"&&source.noisy,progress);
    progress(95,"Preparando PNG");
    const analysis=analyze(surface.canvas,surface.ctx,()=>{});
    const png=await surface.canvas.convertToBlob({type:"image/png"});
    surface.canvas.width=1;
    return {analysis,png};
  }finally{bitmap.close();}
}
