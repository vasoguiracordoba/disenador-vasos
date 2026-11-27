const repeat = (count: number, draw: (index: number) => string) =>
  Array.from({length: count}, (_, index) => draw(index)).join(" ");

export const strokeVariants = [
  ["Pincel desflecado","M-65-8 -40-13 19-12 65-10 44-6 67-5 51 0 64 2 48 6 66 9 10 13-63 11-48 6-66 4-49 0-66-2-45-6Z",true],
  ["Ondas encastradas","M-65-15H65V-4Q57 9 49-4T33-4 17-4 1-4-15-4-31-4-47-4-63-4ZM-65 8Q-57-5-49 8T-33 8-17 8-1 8 15 8 31 8 47 8 63 8L65 16H-65Z",true],
  ["Carbonilla","M-65 2-55-13-45-9-29-15-16-11 3-14 14-10 37-13 65-8 50-4 65-2 59 5 64 10 40 8 18 14-10 10-35 13-65 8Z "+repeat(18,i=>`M${i*7-61} ${i%2?-17:17}l4 -1-1 3Z`),true],
  ["Rayitas dispersas",repeat(21,i=>`M${(i%7)*19-60+(i%3)*3} ${Math.floor(i/7)*15-15+(i%4)*2}l${6+i%4} ${i%2?4:-3}`)],
  ["Fila de cruces",repeat(6,i=>{const x=i*22-60;return `M${x} -5l10 10m0 -10 -10 10`;})],
  ["Rayado diagonal",repeat(13,i=>{const x=i*9-64;return `M${x} 12l18 -24 5 1 -18 24Z`; }),true],
  ["Puntos desgastados",repeat(32,i=>{const x=(i%11)*12-61+(i%3),y=Math.floor(i/11)*12-13;return `M${x} ${y}l4 -2 4 2-1 5-5 1-3-3Z`; }),true],
  ["Tres líneas en zigzag",repeat(3,i=>`M-64 ${i*12-12}l16 -8 16 8 16 -8 16 8 16 -8 16 8 16 -8 16 8`)],
  ["Tres ondas",repeat(3,i=>`M-64 ${i*12-12}q16 -14 32 0t32 0 32 0 32 0`)],
] as const;

type Branch = {spread:number; height:number; leaves:number; leafLength:number; style:"pointed"|"round"|"outline"|"berries"|"flower"|"buds"; gap:number; sweep:number};
const branchProfiles: Branch[] = [
  {spread:40,height:46,leaves:6,leafLength:17,style:"pointed",gap:9,sweep:1},
  {spread:45,height:39,leaves:6,leafLength:13,style:"round",gap:4,sweep:1},
  {spread:31,height:51,leaves:8,leafLength:15,style:"berries",gap:12,sweep:.8},
  {spread:42,height:43,leaves:8,leafLength:13,style:"outline",gap:6,sweep:1},
  {spread:45,height:38,leaves:5,leafLength:14,style:"flower",gap:8,sweep:1},
  {spread:40,height:41,leaves:6,leafLength:12,style:"buds",gap:0,sweep:1},
  {spread:50,height:32,leaves:7,leafLength:17,style:"pointed",gap:6,sweep:1.18},
  {spread:37,height:45,leaves:4,leafLength:19,style:"outline",gap:2,sweep:.87},
];

function circle(x:number,y:number,r:number) {
  return `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
}

export function branchVariant(index:number) {
  const {spread,height,leaves,leafLength,style,gap,sweep}=branchProfiles[index%branchProfiles.length];
  const scale=index<8?1:index<16?.86:1.12;
  const sides=index===12||index===20?[1]:[-1,1];
  return sides.map(side=>{
    const point=(t:number)=>{
      const width=index===16||index===17?3:spread;
      const angle=index===10||index===24?Math.PI:2.55*sweep;
      const x=index===21?-29+59*t:gap+width*Math.sin(t*angle);
      return [side*x-(sides.length===1?spread/2:0),(height-height*2*t)*scale];
    };
    const twig=Array.from({length:20},(_,step)=>point(step/19));
    const stem=[...twig,...twig.map(([x,y])=>[x-side*2,y]).reverse()].map(p=>p.join(" ")).join("L");
    const foliage=repeat(leaves,i=>{
      const t=(i+1)/(leaves+1);
      const [x,y]=point(t);
      const direction=i%2===0?1:-1;
      const dx=side*direction*leafLength*(1-t*.22);
      const dy=-leafLength*(.65+t*.34);
      const width=side*(style==="round"?12:style==="buds"?3:8);
      const leaf=`M${x} ${y}Q${x+dx*.45+width} ${y+dy*.58} ${x+dx} ${y+dy}Q${x+dx*.45-width} ${y+dy*.48} ${x} ${y}Z`;
      const hole=style==="outline"?`M${x+dx*.2} ${y+dy*.2}Q${x+dx*.6-width*.45} ${y+dy*.28} ${x+dx*.77} ${y+dy*.77}Q${x+dx*.45+width*.55} ${y+dy*.5} ${x+dx*.2} ${y+dy*.2}Z`:"";
      const fruit=style==="berries"?circle(x-side*direction*6,y-3,2.5):style==="buds"?circle(x+dx,y+dy,2):
        style==="flower"&&i%2===1?repeat(5,j=>circle(x+dx+4*Math.cos(j*1.2566),y+dy+4*Math.sin(j*1.2566),2.5)):"";
      return leaf+hole+fruit;
    });
    return "M"+stem+"Z"+foliage;
  }).join(" ");
}
