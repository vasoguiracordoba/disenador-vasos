import {draw} from "./pixels";
import type {Progress} from "./types";

async function loadModel(file:string){
  const ort=await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={
    mjs:new URL("/image-runtime/ort-wasm-simd-threaded.mjs",self.location.origin).href,
    wasm:new URL("/image-runtime/ort-wasm-simd-threaded.wasm",self.location.origin).href,
  };
  const model=await ort.InferenceSession.create(new URL("/modelos/"+file,self.location.origin).href,{executionProviders:["wasm"]});
  return {ort,model};
}

function rgbTensor(data:ImageData,transform:(value:number,channel:number)=>number){
  const area=data.width*data.height;
  const rgb=new Float32Array(area*3);
  for(let c=0;c<3;c++)for(let i=0;i<area;i++)rgb[c*area+i]=transform(data.data[i*4+c],c);
  return rgb;
}

export async function removeBackground(source:OffscreenCanvas,ctx:OffscreenCanvasRenderingContext2D,progress:Progress){
  const size=320;
  const {ort,model}=await loadModel("u2netp.onnx");
  try {
    progress(38,"Detectando el fondo");
    const rgb=draw(source,size,size).ctx.getImageData(0,0,size,size);
    const mean=[.485,.456,.406],std=[.229,.224,.225];
    const tensor=new ort.Tensor("float32",rgbTensor(rgb,(value,c)=>(value/255-mean[c])/std[c]),[1,3,size,size]);
    try {
      const name=model.outputNames[0];
      const output=(await model.run({[model.inputNames[0]]:tensor},[name]))[name];
      try {
        const values=output.data as Float32Array;
        let min=1,max=0;
        for(const value of values){min=Math.min(min,value);max=Math.max(max,value);}
        if(max-min<.12)throw new Error("La IA no encontró un contorno claro. El original se conservó.");
        const mask=new OffscreenCanvas(size,size);
        const maskCtx=mask.getContext("2d")!;
        const image=maskCtx.createImageData(size,size);
        let retained=0;
        for(let i=0;i<size*size;i++){
          const value=Math.max(0,Math.min(1,((values[i]-min)/(max-min)-.14)/.76));
          const alpha=value*value*(3-2*value);
          image.data[i*4+3]=Math.round(alpha*255);
          retained+=alpha;
        }
        if(retained/(size*size)<.018)throw new Error("El recorte quitaba casi toda la imagen. El original se conservó.");
        maskCtx.putImageData(image,0,0);
        progress(80,"Preservando bordes y transparencia");
        ctx.save();
        ctx.globalCompositeOperation="destination-in";
        ctx.imageSmoothingQuality="high";
        ctx.drawImage(mask,0,0,source.width,source.height);
        ctx.restore();
      }finally{output.dispose();}
    }finally{tensor.dispose();}
  }finally{await model.release();}
}

export async function upscale(source:OffscreenCanvas,ctx:OffscreenCanvasRenderingContext2D,factor:2|4,progress:Progress){
  const {ort,model}=await loadModel("realesr-animevideov3.onnx");
  try {
    const {width,height}=source;
    const target=draw(source,width*factor,height*factor);
    const tile=96,pad=12;
    const total=Math.ceil(width/tile)*Math.ceil(height/tile);
    let completed=0;
    for(let y=0;y<height;y+=tile){
      for(let x=0;x<width;x+=tile){
        const left=Math.max(0,x-pad),top=Math.max(0,y-pad);
        const w=Math.min(width,x+tile+pad)-left,h=Math.min(height,y+tile+pad)-top;
        const patch=ctx.getImageData(left,top,w,h);
        const input=new ort.Tensor("float32",rgbTensor(patch,value=>value/255),[1,3,h,w]);
        try {
          const output=(await model.run({[model.inputNames[0]]:input}))[model.outputNames[0]];
          try {
            const modelWidth=Number(output.dims[3]),modelHeight=Number(output.dims[2]);
            if(modelWidth!==w*4||modelHeight!==h*4)throw new Error("El modelo devolvió dimensiones inesperadas.");
            const values=output.data as Float32Array, area=modelWidth*modelHeight;
            const b=Math.min(tile,width-x)*factor,d=Math.min(tile,height-y)*factor;
            const targetPatch=target.ctx.getImageData(x*factor,y*factor,b,d);
            const luma=[.213,.715,.072];
            for(let row=0;row<d;row++){
              for(let col=0;col<b;col++){
                const i=(row*b+col)*4;
                const blend=.58*(targetPatch.data[i+3]/255)**3;
                const sx=(x-left)*4+col*4/factor,sy=(y-top)*4+row*4/factor;
                const p=sy*modelWidth+sx;
                let detail=0;
                for(let c=0;c<3;c++){
                  const offset=c*area+p;
                  const value=factor===4?values[offset]:(values[offset]+values[offset+1]+values[offset+modelWidth]+values[offset+modelWidth+1])/4;
                  detail+=(Math.min(255,Math.max(0,value*255))-targetPatch.data[i+c])*luma[c];
                }
                // Apply only bounded luminance detail and retain the original chroma and alpha.
                const correction=Math.max(-26,Math.min(26,detail*blend));
                for(let c=0;c<3;c++)targetPatch.data[i+c]+=correction;
              }
            }
            target.ctx.putImageData(targetPatch,x*factor,y*factor);
          }finally{output.dispose();}
        }finally{input.dispose();}
        progress(25+Math.round(49*++completed/total),"Aumentando resolución con IA");
      }
    }
    return target;
  }finally{await model.release();}
}
