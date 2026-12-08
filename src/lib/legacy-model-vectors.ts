type Rectangle = {kind:"rect";width:number;height:number};
type Path = {kind:"line"|"polygon";points:number[];thickness:number};
export type ModelVector = {x:number;y:number;label:string;slot:number;ink?:string} & (Rectangle|Path|{kind:"path";data:string});

function band(x:number,y:number,width:number,height:number):ModelVector {
  return {kind:"rect",label:"Franja del modelo",slot:1,x,y,width,height};
}
function line(x:number,y:number,points:number[],thickness:number,slot=3):ModelVector {
  return {kind:"line",label:"Trazo del modelo",slot,x,y,points,thickness};
}

const chevron=[0,0,180,100,360,0,540,100,720,0];
const steps=[0,0,220,0,310,160,490,160,570,320,720,320];
const layouts:ModelVector[][]=[
  [band(0,245,720,90),line(0,355,[0,0,720,0],16)],
  [line(0,210,chevron,70,1),line(0,225,chevron,7)],
  [band(0,0,48,560),band(672,0,48,560),line(0,170,[0,0,720,0],10)],
  [band(0,0,720,48),band(0,512,720,48),line(0,280,[0,0,120,-45,240,0,360,-45,480,0,600,-45,720,0],24)],
  [line(0,120,steps,95,1),line(0,135,steps,6)],
  [line(0,210,[0,0,180,0,260,90,460,90,540,0,720,0],60,1),line(0,380,[0,0,180,0,260,-80,460,-80,540,0,720,0],22)],
  [band(0,180,720,180),line(0,180,[0,0,720,0],12),line(0,360,[0,0,720,0],12)],
  [band(210,0,300,560),line(210,0,[0,0,0,560],8),line(510,0,[0,0,0,560],8)],
];
const motifs=[
  [-32,0,0,-24,32,0,0,24],
  [-34,16,-13,-16,34,-16,13,16],
  [-32,-18,0,0,32,-18,32,-2,0,18,-32,-2],
  [0,-28,8,-8,30,0,8,8,0,28,-8,8,-30,0,-8,-8],
];

export function vectorIds(model:number,colorCount:number) {
  const base=layouts[(model-1)%layouts.length];
  return [...base.map((_,i)=>`base-${model}-${i}`),
    ...Array.from({length:colorCount*2},(_,i)=>`accent-${model}-${i}`)];
}

// A color adds a separate motif on each face, both independently editable.
export function modelVector(id:string,model:number,colorCount:number):ModelVector | undefined {
  const match=/^(base|accent)-(\d+)-(\d+)(?::[\w-]+)?$/.exec(id);
  if(!match || Number(match[2])!==model) return;
  const index=Number(match[3]);
  if(match[1]==="base") return layouts[(model-1)%layouts.length][index];
  const color=Math.floor(index/2);
  if(color>=colorCount) return;
  const face=index%2;
  const x=60+face*360+((color*91+model*29)%246);
  const y=(color+model)%2 ? 68+(color*37)%60 : 395+(color*31)%105;
  return {kind:"polygon",x,y,points:motifs[(model-1+color)%motifs.length],thickness:0,slot:4+color,
    label:`Figura del color ${color+5} · ${face?"dorso":"frente"}`};
}
