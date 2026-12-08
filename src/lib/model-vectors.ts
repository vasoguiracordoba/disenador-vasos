import {modelVector as legacyVector,vectorIds as legacyIds,type ModelVector} from "./legacy-model-vectors";
import { continuousMotifs, creativeAccent, creativeMotifs } from "./creative-motifs";
import {wraps, wrapInlay} from "./wrap-motifs";
import {catalogEdition, egresadosModels} from "./egresados-catalog";
export type {ModelVector} from "./legacy-model-vectors";

type Profile = "level"|"chevron"|"arc"|"sweep"|"wave"|"relief";
type Seam = {axis:"across"|"upright"; profile:Profile; amplitude:number};
type Uniform = {panels:ModelVector[];binding:(face:number,start:number,end:number,slot:number)=>ModelVector;edge:number};

function deviation(profile:Profile,t:number) {
  switch(profile) {
    case "chevron": return 1-Math.abs(2*t-1);
    case "arc": return Math.sin(Math.PI*t);
    case "sweep": return (1-Math.cos(Math.PI*t))/2;
    case "wave": return Math.sin(2*Math.PI*t);
    case "relief": return .55*Math.cos(2*Math.PI*t)+.32*Math.sin(6*Math.PI*t)+.13*Math.cos(10*Math.PI*t);
    default: return 0;
  }
}

// Each panel is the area between two parallel cut lines on the flat wrap.
// A horizontal cut returns to the same height at each face boundary.
function panel(seam:Seam,face:number,start:number,end:number,slot:number):ModelVector {
  const upright=seam.axis==="upright";
  const steps=seam.profile==="level"?1:seam.profile==="relief"?96:32;
  const edge=(offset:number,i:number)=>{
    const t=i/steps;
    const v=offset+seam.amplitude*deviation(seam.profile,t);
    return upright ? [Math.max(0,Math.min(360,v)),t*560] : [t*360,Math.max(0,Math.min(560,v))];
  };
  const points:number[]=[];
  for(let i=0;i<=steps;i++) points.push(...edge(start,i));
  for(let i=steps;i>=0;i--) points.push(...edge(end,i));
  return {kind:"polygon",x:face*360,y:0,slot,points,thickness:0,label:"Franja del modelo"};
}

type Field = readonly [from:number,to:number,slot:number];
function uniform(axis:Seam["axis"],profile:Profile,amplitude:number,fields:Field[],edge:number):Uniform {
  const binding=(face:number,start:number,end:number,slot:number)=>panel({axis,profile,amplitude},face,start,end,slot);
  const panels=fields.flatMap(([start,end,slot])=>[0,1].map(face=>binding(face,start,end,slot)));
  return {panels,binding,edge};
}
const across=(profile:Profile,depth:number,fields:Field[],edge:number)=>uniform("across",profile,depth,fields,edge);
const upright=(profile:Profile,depth:number,fields:Field[],edge:number)=>uniform("upright",profile,depth,fields,edge);

// Slots: base fabric 0, secondary panel 1, lettering/piping 2, accent 3.
const uniforms=[
  across("level",0,[[0,310,1],[310,336,3],[341,345,2]],310),
  across("chevron",83,[[-90,192,1],[197,211,3],[216,221,2]],197),
  upright("wave",34,[[-50,62,1],[65,76,3],[302,366,1]],65),
  across("level",0,[[44,56,3],[62,69,2],[175,335,1],[341,352,3],[495,502,2]],335),
  upright("sweep",165,[[-180,4,1],[8,32,3],[40,44,2]],8),
  across("arc",-60,[[0,187,1],[191,210,3],[405,620,1]],191),
  across("chevron",-53,[[20,52,3],[172,353,1],[360,368,2]],353),
  upright("level",0,[[0,83,1],[87,96,2],[100,135,3],[296,360,1]],100),
  across("arc",54,[[-60,128,1],[134,145,3],[383,390,2],[397,575,1]],397),
  upright("sweep",-120,[[194,284,1],[289,314,3],[320,326,2]],289),
  across("level",0,[[0,92,1],[96,104,2],[106,120,3],[393,455,1],[460,470,3]],106),
  upright("wave",-48,[[10,103,1],[107,115,3],[274,325,1],[330,335,2]],107),
  across("chevron",100,[[-105,220,1],[220,242,3],[250,278,1]],220),
  upright("sweep",-190,[[25,83,1],[87,104,3],[374,441,1],[445,458,3]],87),
  across("level",0,[[0,92,1],[92,143,3],[151,171,2],[375,395,2],[403,460,3],[460,560,1]],143),
  across("level",0,[[0,174,1],[350,560,3]],350),
  across("chevron",58,[[-65,139,1],[145,158,3],[320,336,1],[342,560,3]],145),
  upright("level",0,[[44,119,1],[122,131,2],[136,185,3]],136),
  upright("relief",47,Array.from({length:12},(_,i):Field=>{
    const x=i<6 ? i*9-12 : 305+(i-6)*9;
    return [x,x+2,i%3===0?3:1];
  }),30),
  across("chevron",91,[[-95,173,1],[177,221,3],[225,230,2],[234,265,3],[271,276,2]],177),
  upright("level",0,[[0,168,1],[168,180,3],[182,189,2]],168),
  across("chevron",76,[[-80,128,1],[128,305,3],[307,312,1]],128),
  upright("wave",42,[[86,270,1],[273,278,2],[282,302,3]],282),
];

export function vectorIds(model:number,colorCount:number,edition?:number) {
  if (!edition) return legacyIds(model,colorCount);
  if (edition === catalogEdition) return egresadosModels[model - 1].vectors.map((_, index) => `base-${model}-${index}`);
  if (edition === 4) return [
    ...wraps[model-1].pieces.map((_,i) => `base-${model}-${i}`),
    ...Array.from({length:colorCount},(_,i) => `accent-${model}-${2*i}`),
  ];
  const panels = edition === 3 ? continuousMotifs[model-1] : edition === 2 ? creativeMotifs[model-1] : uniforms[model-1].panels;
  return [...panels.map((_,i)=>`base-${model}-${i}`),
    ...Array.from({length:colorCount*2},(_,i)=>`accent-${model}-${i}`)];
}

export function modelVector(id:string,model:number,colorCount:number,edition?:number):ModelVector|undefined {
  if(!edition) return legacyVector(id,model,colorCount);
  const match=/^(base|accent)-(\d+)-(\d+)(?::[\w-]+)?$/.exec(id);
  if(!match || Number(match[2])!==model) return;
  const index=Number(match[3]), uniform=uniforms[model-1];
  if (edition === catalogEdition) {
    if (match[1] !== "base") return;
    const vector = egresadosModels[model - 1].vectors[index];
    return vector?.fallbackSlot !== undefined && vector.slot >= 4 + colorCount
      ? {...vector, slot: vector.fallbackSlot}
      : vector;
  }
  if (edition === 4) {
    if (match[1] === "base") return wraps[model-1].pieces[index];
    if (index % 2 === 0 && index / 2 < colorCount) return wrapInlay(model,index / 2,colorCount);
    return;
  }
  if (edition === 2 || edition === 3) {
    if (match[1] === "base") return (edition === 3 ? continuousMotifs : creativeMotifs)[model-1][index];
    if (index < colorCount * 2) return creativeAccent(index);
    return;
  }
  if(match[1]==="base") return uniform.panels[index];
  const color=Math.floor(index/2), face=index%2;
  if(color>=colorCount) return;
  const width=32/(colorCount+1);
  const start=uniform.edge+(color+0.35)*width;
  return {...uniform.binding(face,start,start+width*0.86,4+color),
    label:`Franja del color ${color+5} · ${face?"dorso":"frente"}`};
}
