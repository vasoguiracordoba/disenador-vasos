import {processImage} from "./processor";
import type {ImageReply,ImageRequest} from "./types";

const send=(message:ImageReply)=>self.postMessage(message);
self.addEventListener("message",async({data}:MessageEvent<ImageRequest>)=>{
  try{
    const result=await processImage(data,(progress,stage)=>send({progress,stage}));
    send({result});
  }catch(error){
    send({error:error instanceof Error?error.message:"No se pudo procesar la imagen."});
  }
});
