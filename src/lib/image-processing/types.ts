export const printPpi = 300;
export const maxFileBytes = 15 * 1024 * 1024;
export const maxPixels = 12_000_000;
export const maxSide = 6000;
export const imageSizeOnCanvas = 130;

export type ImageAction = "analyze" | "auto" | "sharpen" | "background" | "2x" | "4x" | "resize2x" | "resize4x";
export type ImageAnalysis = {width:number;height:number;transparent:boolean;soft:boolean;pixelated:boolean;noisy:boolean};
export type ImageResult = {analysis:ImageAnalysis; png?:Blob; note?:string; scaleFallback?:2|4};
export type ImageRequest = {image:Blob; action:ImageAction; longestPrintCm:number};
export type ImageReply = {progress:number;stage:string}|{result:ImageResult}|{error:string};
export type Progress = (progress:number,stage:string)=>void;

export function effectivePpi(analysis:ImageAnalysis,longestPrintCm:number){
  return Math.round(Math.max(analysis.width,analysis.height)*2.54/longestPrintCm);
}
export function canScale(analysis:ImageAnalysis,scale:number){
  return Math.max(analysis.width,analysis.height)*scale<=maxSide&&analysis.width*analysis.height*scale*scale<=maxPixels;
}
