import {maxFileBytes,maxPixels,maxSide} from "./types";

export function checkDimensions(width:number,height:number){
  if(!width||!height||Math.max(width,height)>maxSide||width*height>maxPixels)
    throw new Error("La imagen supera el máximo de 12 megapíxeles o 6000 píxeles por lado.");
}

export async function validateUpload(file:File){
  if(file.size>maxFileBytes)throw new Error("La imagen supera el máximo de 15 MB.");
  const data=new DataView(await file.slice(0,262144).arrayBuffer());
  if(data.byteLength<12)throw new Error("El archivo está vacío o incompleto.");
  const ascii=(offset:number,count:number)=>Array.from({length:count},(_,i)=>String.fromCharCode(data.getUint8(offset+i))).join("");
  if(data.byteLength>=24 && data.getUint32(0)===0x89504e47&&data.getUint32(4)===0x0d0a1a0a){
    checkDimensions(data.getUint32(16),data.getUint32(20));return "image/png";
  }
  if(data.getUint16(0)===0xffd8){
    for(let i=2;i+9<data.byteLength;){
      if(data.getUint8(i)!==0xff)break;
      const marker=data.getUint8(++i);
      if(marker===0xff)continue;
      if(marker===0xda||marker===0xd9)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
        checkDimensions(data.getUint16(i+6),data.getUint16(i+4));return "image/jpeg";
      }
      i+=1+data.getUint16(i+1);
    }
    throw new Error("No se pudieron leer las dimensiones del JPEG.");
  }
  if(ascii(0,4)==="RIFF"&&ascii(8,4)==="WEBP"&&data.byteLength>=30){
    const chunk=ascii(12,4);
    if(chunk==="VP8X"){
      const u24=(offset:number)=>data.getUint8(offset)+data.getUint8(offset+1)*256+data.getUint8(offset+2)*65536;
      checkDimensions(1+u24(24),1+u24(27));
    }else if(chunk==="VP8L"){
      const bits=data.getUint32(21,true);
      checkDimensions(1+(bits&0x3fff),1+((bits>>>14)&0x3fff));
    }else if(chunk==="VP8 "){
      checkDimensions(data.getUint16(26,true)&0x3fff,data.getUint16(28,true)&0x3fff);
    }else throw new Error("No se pudieron leer las dimensiones del WebP.");
    return "image/webp";
  }
  if(file.type==="image/svg+xml"||/\.svg$/i.test(file.name)){
    const markup=await file.text();
    if(/<!DOCTYPE|<!ENTITY/i.test(markup))throw new Error("El SVG contiene una declaración no admitida.");
    const svg=new DOMParser().parseFromString(markup,"image/svg+xml").documentElement;
    if(svg.localName==="svg"&&svg.namespaceURI==="http://www.w3.org/2000/svg")return "image/svg+xml";
  }
  throw new Error("Elegí un archivo PNG, JPEG, WebP o SVG válido.");
}

export async function prepareRaster(file:Blob):Promise<Blob>{
  if(file.type!=="image/svg+xml")return file;
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    checkDimensions(image.naturalWidth,image.naturalHeight);
    // Render the vector at print resolution instead of enlarging a low-resolution raster.
    const ratio=1600/Math.max(image.naturalWidth,image.naturalHeight);
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    canvas.getContext("2d")!.drawImage(image,0,0,canvas.width,canvas.height);
    const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!png)throw new Error("No se pudo exportar el SVG a PNG.");
    return png;
  }finally{URL.revokeObjectURL(url);}
}
