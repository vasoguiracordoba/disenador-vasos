import {type ImageAnalysis,type Progress} from "./types";

export function draw(source:CanvasImageSource,width:number,height:number) {
  const canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(source,0,0,width,height);
  return {canvas,ctx};
}

export function analyze(source:OffscreenCanvas,ctx:OffscreenCanvasRenderingContext2D,progress:Progress):ImageAnalysis{
  const {width,height}=source;
  let transparent=false;
  // Scan a strip at a time so large photographs never need a second full-size copy.
  for(let y=0;y<height&&!transparent;y+=128){
    const data=ctx.getImageData(0,y,width,Math.min(128,height-y)).data;
    for(let i=3;i<data.length;i+=4){if(data[i]<255){transparent=true;break;}}
    progress(8+Math.round((y/height)*10),"Revisando transparencia");
  }
  const factor=Math.min(1,320/Math.max(width,height));
  const w=Math.max(1,Math.round(width*factor)),h=Math.max(1,Math.round(height*factor));
  const sample=draw(source,w,h);
  const pixels=sample.ctx.getImageData(0,0,w,h).data;
  const luminance=(i:number)=>(pixels[4*i]*.213+pixels[4*i+1]*.715+pixels[4*i+2]*.072);
  let strong=0,wide=0,isolated=0,samples=0,flat=0;
  for(let y=1;y<h-1;y++){
    for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(pixels[i*4+3]<245||pixels[(i-1)*4+3]<245||pixels[(i-w)*4+3]<245||pixels[(i+1)*4+3]<245||pixels[(i+w)*4+3]<245)continue;
      const value=luminance(i),left=luminance(i-1),right=luminance(i+1),top=luminance(i-w),bottom=luminance(i+w);
      const delta=Math.max(Math.abs(value-left),Math.abs(value-right),Math.abs(value-top),Math.abs(value-bottom));
      if(delta>24)strong++;
      if(delta>5&&delta<=24)wide++;
      if(delta<2)flat++;
      if(delta>14&&Math.abs(left-right)<8&&Math.abs(top-bottom)<8&&Math.abs(value-(left+right+top+bottom)/4)>13)isolated++;
      samples++;
    }
  }
  return {width,height,transparent,soft:wide>samples*.13&&strong*4<wide,
    pixelated:Math.max(width,height)<=380&&flat>samples*.46&&strong>samples*.045,
    noisy:samples>0&&isolated>samples*.025};
}

export function refine(source:OffscreenCanvas,ctx:OffscreenCanvasRenderingContext2D,denoise:boolean,progress:Progress){
  const {width,height}=source;
  // Read a stable source with one row of overlap per band.
  const input=draw(source,width,height);
  const bandHeight=96;
  for(let y=1;y<height-1;y+=bandHeight){
    const rows=Math.min(bandHeight,height-y-1);
    const original=input.ctx.getImageData(0,y-1,width,rows+2).data;
    const band=ctx.getImageData(0,y,width,rows);
    for(let row=0;row<rows;row++){
      for(let x=1;x<width-1;x++){
        const i=((row+1)*width+x)*4;
        const left=i-4,right=i+4,top=i-width*4,bottom=i+width*4;
        if(Math.min(original[i+3],original[left+3],original[right+3],original[top+3],original[bottom+3])<250)continue;
        for(let c=0;c<3;c++){
          const value=original[i+c];
          const delta=value-(original[left+c]+original[right+c]+original[top+c]+original[bottom+c])/4;
          // Threshold small variations and cap the correction to avoid halos.
          if(Math.abs(delta)<3)continue;
          const gain=denoise&&Math.abs(delta)<18?-.24:.29;
          band.data[(row*width+x)*4+c]=value+Math.max(-15,Math.min(15,delta*gain));
        }
      }
    }
    ctx.putImageData(band,0,y);
    progress(76+Math.round(17*y/height),"Ajustando nitidez");
  }
  input.canvas.width=1;
}
