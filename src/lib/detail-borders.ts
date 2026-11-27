// Each silhouette is a compound SVG path, shared by the picker and the canvas.
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({length: count}, (_, i) => draw(i)).join(" ");

export const bands = [
  ["Cinta plegada", "M-66 -7h19v16h-19l6-8z M-45 -12h90v20h-90z M47 -7h19l-6 8 6 8H47z"],
  ["Pincel seco", "M-65 -4Q-35 -13 62 -11L42 -8 66 -8 51 -4 65 -5 47 0 64 -1 40 3 57 3Q15 12 -66 11l21 -5 -18 1 25 -6 -26 3 19 -6Z M-39 14q35 -5 74 -6l-23 4z"],
  ["Espuma de mar", repeat(6,i => `M${-66+i*22} 9q8 -1 10 -12t12 -8q-7 0 -5 8t5 6v8h-22Z`)],
  ["Damero de carrera", repeat(12,i => `M${-66+i*11} ${i%2?-11:0}h11v11h-11z`)],
  ["Banda de rombos", repeat(6,i => `M${-66+i*22} 0l11 -11 11 11 -11 11z m6 0 5 5 5 -5 -5 -5z`)],
  ["Cerdas de tinta", repeat(19,i => `M${-67+6.7*i} ${8+i%3*2}q3 -8 13 -22l3 -1q-2 8 -12 23z`)],
  ["Greca escalonada", repeat(4,i => `M${-64+i*32} 12v-24h27V5h-17v-9h5v4h7v-7H${-59+i*32}v19Z`)],
  ["Encaje festoneado", repeat(8,i => `M${-64+i*16} -8h16v6q-8 22 -16 0z m4 5q4 12 8 0v-1h-8z`)],
  ["Pulso de sonido", repeat(19,i => {const h=[4,7,11,17,10,5,8,13,20,15,8,4,6,10,14,18,12,7,4][i];return `M${-65+7*i} ${-h}h4v${2*h}h-4z`;})],
] as const;

type Point = [number, number];
function contour(points: Point[]) {
  return "M"+points.map(p=>p.map(n=>Number(n.toFixed(2))).join(" ")).join("L")+"Z";
}

// Leaflets follow the tangent of the stem, so the crown reads as a growing branch.
export function botanical(style: "fern"|"wheat"|"palm"|"oak"|"fan"|"willow") {
  const count = {fern:12,wheat:9,palm:8,oak:5,fan:6,willow:7}[style];
  return [-1,1].map(side=>{
    const stem=(t:number):Point=>{
      const angle=t*(style==="wheat"?1.68:2.48);
      return [side*(4+44*Math.sin(angle)),44-83*t];
    };
    const points=Array.from({length:28},(_,i)=>stem(i/27));
    let path=contour([...points,...points.map(([x,y],i):Point=>[x-side*(2.1-1.6*i/27),y]).reverse()]);
    for(let i=0;i<count;i++){
      const t=(i+.4)/count;
      const [x,y]=stem(t),[nx,ny]=stem(t+.01);
      const norm=Math.hypot(nx-x,ny-y), ux=(nx-x)/norm, uy=(ny-y)/norm;
      for(const dir of [-1,1]){
        const length=({fern:19,wheat:14,palm:30,oak:18,fan:13,willow:24}[style])*(1-.38*t);
        const point=(a:number,b:number):Point=>[x+length*(ux*a-uy*b*dir),y+length*(uy*a+ux*b*dir)];
        const outline:Point[]=style==="oak"?[[0,0],[.24,.04],[.42,.13],[.48,.07],[.57,.28],[.68,.25],[.72,.47],[.83,.54],[.74,.69],[.52,.65],[.48,.71],[.34,.47],[.27,.51],[.19,.29]]:
          style==="fan"?[[0,0],[.14,.42],[.33,.72],[.55,.86],[.48,.57],[.68,.73],[.76,.63],[.77,.4],[.66,.21]]:
          style==="wheat"?[[0,0],[.35,.04],[.7,.17],[1.28,.51],[.8,.42],[.59,.49],[.32,.36]]:
          style==="willow"?[[0,0],[.24,.35],[.24,.66],[.05,.96],[-.15,1.14],[.02,.82],[.08,.46]]:
          style==="palm"?[[0,0],[.32,.18],[.59,.45],[.8,.91],[.47,.56],[.2,.32]]:
          [[0,0],[.29,.16],[.52,.46],[.65,.92],[.37,.57],[.13,.34]];
        path+=contour(outline.map(([a,b])=>point(a,b)));
      }
    }
    return path;
  }).join(" ");
}
