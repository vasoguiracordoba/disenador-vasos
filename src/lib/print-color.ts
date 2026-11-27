export type RGB = {r:number; g:number; b:number; a:number};
export function fromHex(hex:string):RGB {
  const byte=(i:number)=>parseInt(hex.slice(i,i+2),16);
  return {r:byte(1),g:byte(3),b:byte(5),a:hex.length===9?byte(7):255};
}
export function toHex({r,g,b,a}:RGB) {
  return "#"+[r,g,b,...(a===255?[]:[a])].map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
}
// Screen approximation used for the print warning.
const neutral=(r:number,g:number,b:number)=>Math.max(r,g,b)-Math.min(r,g,b)<=10;
const brightness=(r:number,g:number,b:number)=>Math.sqrt(.2126*r*r+.7152*g*g+.0722*b*b);
export function mayPrintBlack({r,g,b}:RGB) {
  return !neutral(r,g,b)&&brightness(r,g,b)<49;
}
export function mixTone(color:RGB,target:number,amount:number):RGB {
  const {r,g,b}=color;
  const mix=(v:number)=>Math.round(v+(target-v)*amount);
  return {r:mix(r),g:mix(g),b:mix(b),a:color.a};
}
