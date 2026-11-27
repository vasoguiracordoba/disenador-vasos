import {modelVector,vectorIds} from "./model-vectors";
import { z } from "zod";

export const DRAFT_STORAGE_KEY = "vaso-guira:draft:v3";
export function createPieceId():string {
  if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
  // HTTP LAN previews expose getRandomValues but not randomUUID.
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&0x0f)|0x40;
  bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
export const detailKinds = ["line", "laurel", "emoji", "flag"] as const;
export type DetailKind = (typeof detailKinds)[number];

const designDetailSchema = z.object({
  id: z.string(), kind: z.enum(detailKinds), label: z.string().max(160), symbol: z.string().max(20),
  color: z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i), x: z.number(), y: z.number(),
  size: z.number().min(18).max(180), rotation: z.number().min(-180).max(180),
});
export type DesignDetail = z.infer<typeof designDetailSchema>;
const pieceStyle = z.object({
  vectorPath:z.string().max(360000).optional(),
  paletteIndex:z.number().int().nonnegative().optional(),
  asset:z.string().optional(), originalAsset:z.string().optional(), shadowOpacity:z.number().optional(), shadowBlur:z.number().optional(), shadowY:z.number().optional(),
  vertical:z.boolean().optional(), border:z.string().optional(), borderWidth:z.number().optional(),
  shadow:z.string().optional(), shadowOffset:z.number().optional(), thickness:z.number().optional(),
  curve:z.number().min(-100).max(100).optional(),
  x:z.number().optional(), y:z.number().optional(), scale:z.number().min(.1).max(6).optional(),
  rotation:z.number().optional(), color:z.string().optional(), font:z.string().optional(),
  align:z.enum(["left","center","right"]).optional(), order:z.number().optional(),
  hidden:z.boolean().optional(), text:z.string().max(80).optional(),
});
export type PieceStyle = z.infer<typeof pieceStyle>;
export const textLabels = {headline:"Texto principal",studentName:"Nombre del alumno",slogan:"Frase secundaria",specialty:"Especialidad"};
export type TextKey = keyof typeof textLabels;
export function textKey(id:string): TextKey | undefined {
  const key=id.split(":")[0];
  return Object.hasOwn(textLabels,key) ? key as TextKey : undefined;
}

export const designDraftSchema = z.object({
  initialTemplate: z.object({
    modelId: z.number().int().min(1).max(23),
    colors: z.array(z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i)).min(4),
    paletteLinks: z.record(z.string(), z.number().int().nonnegative()).optional(),
  }).optional(),
  additionalColors:z.array(z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i)).default([]),
  paletteLinks:z.record(z.string(),z.number().int().nonnegative()).optional(),
  edition:z.literal([1, 2, 3, 4]).optional(),
  templateApplied:z.boolean().optional(),
  promoYear: z.string().max(4), studentName: z.string().max(36), specialty: z.string().max(50),
  modelId: z.number().int().min(1).max(23), headline: z.string().max(36), slogan: z.string().max(80),
  cupColor: z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i), secondaryColor: z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i),
  printColor: z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i), extraColor: z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i),
  fontSize: z.number().min(28).max(100), headlineX: z.number().min(-100).max(650),
  headlineY: z.number().min(0).max(500), sloganX: z.number().min(-100).max(650),
  sloganY: z.number().min(0).max(500), names: z.string().max(8000),
  customerName: z.string().max(100), customerPhone: z.string().max(30),
  details: z.array(designDetailSchema).max(80),
  pieces:z.record(z.string(),pieceStyle).default({}),
});
export type DesignDraft = z.infer<typeof designDraftSchema>;

export function designPalette(draft:DesignDraft) {
  return [draft.cupColor,draft.secondaryColor,draft.printColor,draft.extraColor,...draft.additionalColors];
}

export function artworkInk(draft: DesignDraft, slot: number) {
  const color = designPalette(draft)[slot];
  if (!draft.edition || draft.edition === 1 || slot === 0 || slot > 3 || color !== draft.cupColor) return color;
  const [r, g, b] = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const light = .213 * r + .715 * g + .072 * b > 135;
  if (slot === 2) return light ? "#182536" : "#ffffff";
  const accents = draft.additionalColors.filter(ink => ink !== draft.cupColor);
  return slot === 1 ? accents[0] ?? (light ? "#b2bfce" : "#35465e") : accents[1] ?? (light ? "#405977" : "#879fbd");
}

export function withPalette(draft:DesignDraft, colors:string[]):DesignDraft {
  colors=colors.map((color,i)=>colors[draft.paletteLinks?.[i] ?? i] ?? color);
  const previous=designPalette(draft);
  function replace(color:string) {
    const slot=previous.findIndex(value=>value.toLowerCase()===color.toLowerCase());
    return colors[slot] ?? color;
  }
  const [cupColor,secondaryColor,printColor,extraColor,...additionalColors]=colors;
  const pieces=Object.fromEntries(Object.entries(draft.pieces).map(([id,style])=>[id,{...style,
    color:style.paletteIndex!==undefined ? colors[style.paletteIndex] : style.color && replace(style.color),
    border:style.border && replace(style.border),shadow:style.shadow && replace(style.shadow),
  }]));
  return {...draft,cupColor,secondaryColor,printColor,extraColor,additionalColors,pieces,
    details:draft.details.map(detail=>({...detail,color:replace(detail.color)}))};
}

// Retired template roles follow a remaining ink so older four-role layouts still render.
export function removePaletteColor(draft:DesignDraft,index:number):DesignDraft {
  const palette=designPalette(draft);
  const fallback=palette.findIndex((_,i)=>i!==index && draft.paletteLinks?.[i]===undefined);
  if(fallback<0 || index<0 || index>=palette.length) return draft;
  const shift=(i:number)=>index>=4 && i>index ? i-1 : i;
  const redirect=(i:number)=>shift(i===index ? fallback : i);
  const links=Object.fromEntries(Object.entries(draft.paletteLinks ?? {}).map(([key,target])=>[key,redirect(target)]));
  if(index<4) links[index]=fallback;
  const recolored=withPalette(draft,palette.map((color,i)=>i===index ? palette[fallback] : color));
  const pieces:Record<string,PieceStyle>={};
  for(const [id,style] of Object.entries(recolored.pieces)){
    let next=id;
    const accent=/^accent-(\d+)-(\d+)(:.*)?$/.exec(id);
    if(index>=4 && accent){
      const part=Number(accent[2]),slot=4+Math.floor(part/2);
      if(slot===index) continue;
      if(slot>index) next="accent-"+accent[1]+"-"+(part-2)+(accent[3] ?? "");
    }
    pieces[next]={...style,paletteIndex:style.paletteIndex===undefined ? undefined : redirect(style.paletteIndex)};
  }
  return {...recolored,pieces,paletteLinks:links,additionalColors:recolored.additionalColors.filter((_,i)=>i+4!==index)};
}

export function orderedPieces(draft: DesignDraft, hasLogo: boolean) {
  const ids = [...vectorIds(draft.modelId,draft.additionalColors.length,draft.edition), ...Object.keys(textLabels), ...(hasLogo && draft.pieces.logo ? ["logo"] : []), ...draft.details.map(d => d.id),
    ...Object.keys(draft.pieces).filter(id => id.includes(":") && ((id.startsWith("import:") && draft.pieces[id]?.vectorPath) || modelVector(id,draft.modelId,draft.additionalColors.length,draft.edition) || textKey(id) || (hasLogo && id.startsWith("logo:"))))];
  const rank = (id:string) => draft.pieces[id]?.order ?? (modelVector(id,draft.modelId,draft.additionalColors.length,draft.edition) ? -1 : 0);
  return ids.filter(id => !draft.pieces[id]?.hidden).sort((a,b) => rank(a)-rank(b));
}

export const EMPTY_DRAFT: DesignDraft = {
  additionalColors:[],
  promoYear: "", studentName: "NOMBRE", specialty: "ESPECIALIDAD", modelId: 1,
  headline: "", slogan: "HACEMOS HISTORIA", cupColor: "#172e50",
  secondaryColor: "#a51b3d", printColor: "#fff4df", extraColor: "#4b8dcc",
  fontSize: 72, headlineX: 40, headlineY: 165, sloganX: 390, sloganY: 350,
  names: "", customerName: "", customerPhone: "", details: [], pieces:{},
};

export function createDefaultDraft(date = new Date()): DesignDraft {
  const year = new Intl.DateTimeFormat("es-AR", {
    year: "2-digit", timeZone: "America/Argentina/Cordoba",
  }).format(date);
  return { ...EMPTY_DRAFT, edition:1, details: [], promoYear: year, headline: `PROMO ${year}` };
}

export function parseStoredDraft(value: string | null): DesignDraft {
  if (!value) return createDefaultDraft();
  try { const parsed = designDraftSchema.safeParse(JSON.parse(value)); return parsed.success ? parsed.data : createDefaultDraft(); }
  catch { return createDefaultDraft(); }
}

export function getNames(value: string): string[] {
  return value.split(/[\n,]/).map((name) => name.trim()).filter(Boolean);
}

export function isContactComplete(draft: DesignDraft): boolean {
  return draft.customerName.trim().length >= 2 && draft.customerPhone.replace(/\D/g, "").length >= 8;
}

export function createDetail(kind: DetailKind, label: string, symbol: string, color: string): DesignDetail {
  return { id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, kind, label, symbol, color,
    x: 285, y: kind === "line" ? 285 : 105, size: kind === "line" ? 130 : 70, rotation: 0 };
}
