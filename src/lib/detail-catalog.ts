import countries from "flag-icons/country.json";
import {type DetailKind} from "./design";
import {branchVariant, strokeVariants} from "./detail-variants";
import {bands, botanical} from "./detail-borders";
import {emojiArtworkUrl} from "./emoji-artwork";
import {teamArtworkUrl} from "./team-catalog";

export type DetailOption = readonly [name:string,symbol:string,aliases?:string];

export function detailImageUrl(kind: DetailKind, symbol: string) {
  if (symbol.startsWith("flag:")) return "/flags/" + symbol.slice(5);
  if (kind === "emoji") return emojiArtworkUrl(symbol);
  if (kind === "team") return teamArtworkUrl(symbol);
}
export const strokes = [
  ["Franja recta","M-64 0H64"],["Franja en V","M-64 -20 0 25 64 -20"],["Franja en W","M-64 -20 -22 25 22 -20 64 25"],
  ["Línea ondulada","M-64 0Q-48 -33 -32 0T0 0T32 0T64 0"],["Pincel ancho","M-64 2Q-30 -5 5 0T64 -2"],
  ["Zigzag","M-64 9 -48 -9 -32 9 -16 -9 0 9 16 -9 32 9 48 -9 64 9"],["Arco","M-64 12Q0 -46 64 12"],
  ["Doble franja","M-64 -10H64M-64 10H64"],["Pulso","M-64 0H-20l10 -20L2 23 13 -8 20 0H64"],
  ["Escalera","M-64 22h32v-12h32V-2h32v-12h32"],["Curva en S","M-64 16C-30 16 -25 -20 0 -6S32 19 64 -16"],
  ["Olas suaves","M-64 0Q-32 -32 0 0T64 0"],["Costura","M-64 0h14m14 0h14m14 0h14m14 0h14m14 0h14"],
  ["Cordón","M-64 0Q-48 -24 -32 0T0 0T32 0T64 0M-64 0Q-48 24 -32 0T0 0T32 0T64 0"],
  ["Ángulo","M-64 20H0L25 -12H64"],["Rampa","M-64 18 -28 18 30 -18 64 -18"],["Triple línea","M-64 -18H64M-64 0H64M-64 18H64"],
  ["Flecha abierta","M-64 0H58M39 -18 60 0 39 18"],["Audio","M-60 0v8m15 -22v29m15 -37v45m15 -29v18m15 -31v41m15 -48v51m15 -35v22m15 -20v16"],
  ["Guirnalda","M-64 -10q16 40 32 0 16 40 32 0 16 40 32 0 16 40 32 0"],["Riel","M-64 -12H64M-64 12H64M-48 -12v24m32 -24v24m32 -24v24m32 -24v24"],
  ["Picos","M-64 12 -42 -12 -21 12 0 -22 21 12 42 -12 64 12"],["Lazo","M-64 0C5 -50 24 38 0 8S-18 -26 14 -9 48 8 64 0"],
  ["Radial","M-62 18 0 -18 62 18M-40 18 0 -6 40 18"],["Cinta","M-64 6 -45 -6H45L64 6H-64"],
] as const;
const laurelNames=["Laurel clásico","Corona abierta","Corona alta","Rama de olivo","Hojas largas","Laurel doble","Media corona","Laurel ovalado","Laurel de punta","Brote joven","Corona circular","Guirnalda baja","Rama ascendente","Olivo con frutos","Laurel ancho","Corona fina","Espiga corta","Espiga larga","Palma abierta","Palma alta","Ramo lateral","Ramas cruzadas","Corona con fruto","Hojas de sauce","Corona envolvente"];
const laurelProfiles = [
  [56,53,7,12,1.02],[63,40,6,13,.82],[40,65,9,11,1.2],[54,48,8,8,1],[49,55,6,17,1.12],
  [54,48,10,14,1.15],[63,33,5,15,.72],[63,45,9,11,1.1],[45,64,6,16,1.25],[36,50,4,15,.95],
  [54,53,11,8,1.48],[63,32,11,7,.93],[46,52,6,11,.95],[58,48,7,9,1.22],[64,42,6,16,1.06],
  [60,56,12,6,1.38],[42,40,5,11,.8],[44,65,12,10,1.11],[62,38,5,19,1.15],[48,62,7,18,1.15],
  [55,45,8,11,.87],[43,57,7,12,1.34],[59,52,9,11,1.35],[49,54,8,16,1.2],[54,58,11,9,1.55],
];
function laurelPath(index:number) {
  const [width,height,count,leaf,arc]=laurelProfiles[index];
  const point=(angle:number,side:number)=>[side*width*Math.sin(angle),height*(Math.cos(angle)-.4)];
  const paths:string[]=[];
  for(const side of [-1,1]) {
    const end=arc*Math.PI/2;
    const twig=Array.from({length:18},(_,i)=>point(end*i/17,side));
    const inner=twig.map(([x,y])=>[x*.96,y-1.4]).reverse();
    paths.push("M"+[...twig,...inner].map(p=>p.join(" ")).join("L")+"Z");
    for(let i=1;i<=count;i++){
      const t=end*i/(count+1), [x,y]=point(t,side);
      for(const sign of [-1,1]){
        const dx=side*(Math.cos(t)*.64+sign*Math.sin(t)*.76)*leaf;
        const dy=(-Math.sin(t)*.64+sign*Math.cos(t)*.76)*leaf;
        paths.push(`M${x} ${y}q${dx*.8-dy*.28} ${dy*.8+dx*.28} ${dx} ${dy}q${-dx*.2+dy*.28} ${-dy*.2-dx*.28} ${-dx} ${-dy}Z`);
      }
      if([3,13,22].includes(index)&&i%2===0)paths.push(`M${x-3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z`);
    }
  }
  return paths.join(" ");
}
export const laurels=laurelNames.map((name,i)=>[name,laurelPath(i)] as const);
const newStrokes: readonly (readonly [string,string,boolean?])[] = [
  strokes[0], strokes[1], strokes[3], strokeVariants[0], strokeVariants[1], strokeVariants[2], strokeVariants[4], strokeVariants[5],
  strokes[2], strokes[5], strokes[6], strokes[7], strokes[8], strokes[9], strokes[10], strokes[12], strokes[13], strokes[16],
  strokes[17], strokes[20], strokes[22], strokeVariants[3], strokeVariants[6], strokeVariants[7], strokeVariants[8],
];
const laurelVariantNames=["Laurel clásico","Hojas redondeadas","Ramas con frutos","Hojas delineadas","Corona floral","Ramas con brotes","Corona ancha","Hojas espaciadas"];
const newLaurels=laurelNames.map((name,i)=>[laurelVariantNames[i]??name,branchVariant(i)] as const);
const curatedStrokes: readonly (readonly [string,string,boolean?])[] = [
  strokes[0],
  ...bands.map(([name,path])=>[name,path,true] as const),
  strokes[1], ...strokeVariants,
];
const curatedLaurels = [
  newLaurels[0], ["Helechos",botanical("fern")], newLaurels[2], ["Espigas con aristas",botanical("wheat")],
  newLaurels[3], ["Hojas de roble",botanical("oak")], newLaurels[4], ["Palmas",botanical("palm")],
  newLaurels[1], ["Corona de ginkgo",botanical("fan")], newLaurels[5], ["Sauce llorón",botanical("willow")],
] as const;
export const detailOptions = {
  line:curatedStrokes.map(([name],i)=>[name,"art3:"+i] as const),
  laurel:curatedLaurels.map(([name],i)=>[name,"art3:"+i] as const),
};
const regionNames=new Intl.DisplayNames(["es"],{type:"region"});
export const flags:DetailOption[] = [
  ["Malvinas","flag:fk"] as const,
  ...countries.filter(c=>(c.iso||c.code==="xk")&&c.code!=="fk").map(c=>[regionNames.of(c.code.toUpperCase())??c.name,"flag:"+c.code] as const)
].sort((a,b)=>a[0].localeCompare(b[0],"es"));
export async function loadEmoji():Promise<DetailOption[]> {
  const {default:data}=await import("emojibase-data/es/compact.json");
  return data.filter(e=>"order" in e).flatMap(e=>[e,...(e.skins??[])].map(item=>[item.label,item.unicode] as const));
}
export function detailArt(kind:DetailKind,symbol:string) {
  const match=/^(art[23]?):(\d+)$/.exec(symbol);
  if(!match)return;
  if(match[1]==="art3"){
    const i=Number(match[2]);
    if(kind==="laurel"&&curatedLaurels[i])return {path:curatedLaurels[i][1],filled:true};
    if(kind==="line"&&curatedStrokes[i])return {path:curatedStrokes[i][1],filled:curatedStrokes[i][2]===true};
    return;
  }
  const modern=match[1]==="art2";
  const set=kind==="line"?(modern?newStrokes:strokes):kind==="laurel"?(modern?newLaurels:laurels):[];
  const art=set[Number(match[2])];
  if(art)return {path:art[1],filled:kind==="laurel"||art[2]===true};
}
