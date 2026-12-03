"use client";

import {useEffect,useMemo,useRef,useState} from "react";
import {readDraftImages,storeDraftImage,writeDraftImages,type StoredImage} from "@/lib/image-processing/draft-images";
import type {DesignDraft} from "@/lib/design";

export type EditableImage=StoredImage&{url:string};

export function useImageAssets(draft:DesignDraft,persist:boolean,seed?:Record<string,StoredImage>){
  const [assets,setAssets]=useState<Record<string,EditableImage>>({});
  const [ready,setReady]=useState(false);
  const [storageError,setStorageError]=useState(false);
  const urls=useRef(new Set<string>());
  const storedIds=JSON.stringify([...new Set(Object.values(draft.pieces)
    .flatMap(piece=>[piece.asset,piece.originalAsset]).filter(Boolean))].sort());
  useEffect(()=>{
    const owned=urls.current;
    return ()=>{owned.forEach(url=>URL.revokeObjectURL(url));owned.clear();};
  },[]);
  useEffect(()=>{
    let active=true;
    if(persist || seed) (persist ? readDraftImages() : Promise.resolve(seed ?? {})).then(saved=>{
      if(!active)return;
      const restored=Object.fromEntries(Object.entries(saved).map(([id,image])=>{
        const url=URL.createObjectURL(image.blob);
        urls.current.add(url);
        return [id,{...image,url}];
      }));
      setAssets(current=>({...restored,...current}));
      setReady(true);
    },()=>{
      if(active){setStorageError(true);setReady(true);}
    });
    return ()=>{active=false;};
  },[persist,seed]);
  useEffect(()=>{
    if(!persist||!ready||storageError)return;
    const snapshot:Record<string,StoredImage>={};
    for(const id of JSON.parse(storedIds) as string[]){
      if(assets[id])snapshot[id]={blob:assets[id].blob,analysis:assets[id].analysis};
    }
    let active=true;
    void writeDraftImages(snapshot).catch(()=>{if(active)setStorageError(true);});
    return ()=>{active=false;};
  },[storedIds,assets,persist,ready,storageError]);

  const images=useMemo(()=>{
    const entries=Object.entries(assets);
    const mapped=Object.fromEntries(entries.map(([id,image])=>[id,image.url]));
    return entries.length?{...mapped,logo:entries[0][1].url}:mapped;
  },[assets]);

  function registerImage(id:string,blob:Blob,analysis?:StoredImage["analysis"]){
    const url=URL.createObjectURL(blob);
    urls.current.add(url);
    setAssets(current=>({...current,[id]:{blob,url,analysis}}));
  }
  function replaceImages(images:Record<string,StoredImage>){
    urls.current.forEach(url=>URL.revokeObjectURL(url));
    urls.current.clear();
    setAssets(Object.fromEntries(Object.entries(images).map(([id,image])=>{
      const url=URL.createObjectURL(image.blob);
      urls.current.add(url);
      return [id,{...image,url}];
    })));
  }
  async function saveImage(id:string,blob:Blob,analysis?:StoredImage["analysis"]){
    if(!persist||storageError)return;
    try { await storeDraftImage(id,{blob,analysis}); }
    catch { setStorageError(true); }
  }
  return {assets,images,registerImage,replaceImages,saveImage,storageError};
}
