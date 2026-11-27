import {type ImageRequest,type ImageReply,type ImageResult,type Progress} from "./types";
import {prepareRaster} from "./validation";

export async function runImageJob(request:ImageRequest,progress:Progress,signal:AbortSignal):Promise<ImageResult>{
  const image=await prepareRaster(request.image);
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    if(typeof Worker==="undefined"||typeof OffscreenCanvas==="undefined"){
      reject(new Error("Este navegador no admite el procesamiento local. Podés usar la imagen original."));
      return;
    }
    const worker=new Worker(new URL("./image.worker.ts",import.meta.url),{type:"module"});
    const finish=()=>{
      clearTimeout(timeout);
      signal.removeEventListener("abort",abort);
      worker.terminate();
    };
    const abort=()=>{finish();reject(signal.reason);};
    const timeout=setTimeout(()=>{
      finish();
      reject(new Error("El procesamiento tardó demasiado. Probá una imagen menor o una ampliación de 2×."));
    },90000);
    signal.addEventListener("abort",abort,{once:true});
    worker.onmessage=({data}:MessageEvent<ImageReply>)=>{
      if("progress" in data){progress(data.progress,data.stage);return;}
      finish();
      if("result" in data)resolve(data.result);
      else reject(new Error(data.error));
    };
    worker.onerror=()=>{
      finish();
      reject(new Error("No se pudo iniciar el procesamiento local. La imagen original sigue disponible."));
    };
    worker.postMessage({...request,image});
  });
}
