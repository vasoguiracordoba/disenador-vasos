import type {ImageAnalysis} from "./types";

export type StoredImage={blob:Blob;analysis?:ImageAnalysis};
const store="imagenes";
let opening:Promise<IDBDatabase>|undefined;

function database(){
  opening??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open("vaso-guira-recursos",1);
    request.onupgradeneeded=()=>request.result.createObjectStore(store);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>{db.close();opening=undefined;};
      resolve(db);
    };
  });
  return opening;
}

export async function readDraftImages():Promise<Record<string,StoredImage>>{
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction(store).objectStore(store).get("borrador");
    request.onsuccess=()=>resolve(request.result??{});
    request.onerror=()=>reject(request.error);
  });
}

export async function writeDraftImages(images:Record<string,StoredImage>){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction(store,"readwrite");
    transaction.objectStore(store).put(images,"borrador");
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error);
    transaction.onerror=()=>reject(transaction.error);
  });
}

export async function storeDraftImage(id:string,image:StoredImage){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction(store,"readwrite");
    const entries=transaction.objectStore(store);
    const current=entries.get("borrador");
    current.onsuccess=()=>entries.put({...current.result,[id]:image},"borrador");
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error);
    transaction.onerror=()=>reject(transaction.error);
  });
}
