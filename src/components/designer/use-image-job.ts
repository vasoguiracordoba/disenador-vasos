"use client";

import {useEffect,useRef,useState} from "react";
import {runImageJob} from "@/lib/image-processing/client";
import type {ImageRequest} from "@/lib/image-processing/types";

export function useImageJob(){
  const controller=useRef<AbortController|null>(null);
  const [progress,setProgress]=useState<{value:number;stage:string}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>()=>controller.current?.abort(),[]);
  function cancel(){
    controller.current?.abort();
    controller.current=null;
    setProgress(null);
  }
  async function run(request:ImageRequest){
    controller.current?.abort();
    const job=new AbortController();
    controller.current=job;
    setError("");
    setProgress({value:0,stage:"Preparando imagen"});
    try{
      const result=await runImageJob(request,(value,stage)=>setProgress({value,stage}),job.signal);
      return job.signal.aborted?undefined:result;
    }catch(reason){
      if(!job.signal.aborted)setError(reason instanceof Error?reason.message:"No se pudo procesar la imagen.");
    }finally{
      if(controller.current===job){
        controller.current=null;
        setProgress(null);
      }
    }
  }
  return {run,cancel,progress,error,setError};
}
