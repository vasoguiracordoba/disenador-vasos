import type { ModelVector } from "./legacy-model-vectors";

// A cut is drawn once across the entire 720 × 560 print. Its adjacent inks
// share the exact same boundary, including Bézier tangents.
type Point = [number, number];
type Segment = Point | [number, number, number, number, number, number];
type Cut = { start: number; segments: Segment[] };
const cut = (start: number, ...segments: Segment[]): Cut => ({start, segments});
const ink = (label: string, slot: number, data: string): ModelVector =>
  ({kind:"path", x:0, y:0, label, slot, data});

function edge(c: Cut, offset: number, reverse = false) {
  let last: Point = [0, c.start];
  const segments = c.segments.map(segment => {
    const end = segment.slice(-2) as Point;
    const controls = segment.length === 6 ? segment.slice(0, 4) : [];
    const coords = reverse ? [...controls.slice(2), ...controls.slice(0, 2), ...last] : segment;
    last = end;
    return (controls.length ? "C" : "L") + coords.map((v,i) => i % 2 ? v + offset : v).join(" ");
  });
  return (reverse ? segments.reverse() : segments).join(" ");
}

function band(c: Cut, top: number, bottom: number, slot: number, name: string) {
  const end = c.segments.at(-1)!.slice(-2);
  return ink(name, slot, `M0 ${c.start+top} ${edge(c,top)} L720 ${end[1]+bottom} ${edge(c,bottom,true)}Z`);
}
function field(c: Cut, slot: number, name: string, up = false, offset = 0) {
  const limit = up ? 0 : 560;
  return ink(name, slot, `M0 ${c.start+offset} ${edge(c,offset)} V${limit}H0Z`);
}
function disc(x:number,y:number,r:number,slot:number,name:string) {
  return ink(name,slot,`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`);
}
function wrap(c: Cut, pieces: ModelVector[], trimOffset = 0) {
  return {c, pieces, trimOffset};
}

const shirt = cut(133,[180,245],[360,133],[540,245],[720,133]);
const lightning = cut(363,[278,260],[241,323],[467,182],[438,235],[720,122]);
const orbit = cut(394,[144,513,302,477,392,363],[480,253,612,260,720,304]);
const poster = cut(348,[292,348],[403,237],[720,237]);
const tide = cut(374,[98,224,174,251,275,373],[405,531,563,526,720,348]);
const light = cut(454,[275,380],[368,306],[454,342],[720,261]);
const track = cut(149,[249,149],[365,149,393,206,503,206],[720,206]);
const arcade = cut(357,[0,160,62,74,180,74],[294,74,335,174,360,357],[385,174,426,74,540,74],[658,74,720,160,720,357]);
const foam = cut(402,[50,402,45,341,99,341],[153,341,151,401,202,401],[254,401,244,312,316,312],[382,312,367,389,426,389],[478,389,469,341,528,341],[593,341,581,399,641,399],[676,399,690,372,720,372]);
const route = cut(421,[250,421],[322,349],[438,349],[507,280],[720,280]);
const binding = cut(397,[720,397]);
const tail = cut(479,[162,474,275,446,379,317],[456,222,555,130,720,76]);
const peaks = cut(428,[114,300],[163,347],[278,196],[402,371],[512,263],[594,340],[647,295],[720,379]);
const rings = cut(393,[130,499,260,488,360,378],[473,249,598,257,720,360]);
const shield = cut(290,[108,290],[180,341],[252,290],[466,290],[540,341],[614,290],[720,290]);
const flag = cut(245,[720,175]);
const stadium = cut(380,[112,380],[180,403],[247,380],[470,380],[540,403],[608,380],[720,380]);
const facet = cut(424,[160,342],[287,396],[424,275],[554,362],[720,263]);
const spill = cut(396,[73,311,157,492,244,385],[329,280,394,468,473,365],[551,261,626,440,720,339]);
const terrace = cut(401,[90,401],[90,375],[209,375],[209,349],[327,349],[327,323],[446,323],[446,297],[566,297],[566,271],[720,271]);
const fold = cut(448,[302,355],[412,240],[720,138]);
const horizon = cut(328,[135,289,237,386,357,358],[489,321,576,286,720,320]);
const curtain = cut(87,[93,180,216,162,322,83],[351,59,369,59,398,83],[504,162,627,180,720,87]);

export const wraps = [
  wrap(shirt,[field(shirt,1,"Pechera de camiseta",true),band(shirt,0,24,3,"Ribete del escote")],24),
  wrap(lightning,[field(lightning,1,"Tormenta"),band(lightning,-24,0,3,"Relámpago quebrado")]),
  wrap(orbit,[disc(545,128,66,3,"Planeta"),band(orbit,-26,22,1,"Cinturón orbital"),band(orbit,35,40,3,"Órbita exterior")],22),
  wrap(poster,[field(poster,1,"Pliego a dos alturas"),band(poster,-44,-6,3,"Cabecera de edición"),band(poster,7,10,2,"Filete editorial")],-44),
  wrap(tide,[disc(555,111,67,3,"Sol sobre el agua"),field(tide,1,"Cresta de la ola"),field(tide,3,"Agua bajo la cresta",false,32)]),
  wrap(light,[ink("Haz de luz",1,"M0 394 368 306 720 94 720 265 368 339 0 496Z"),band(light,-8,2,3,"Arista luminosa")]),
  wrap(track,[band(track,0,165,1,"Asfalto del circuito"),band(track,9,14,3,"Carril interior"),band(track,147,152,3,"Carril exterior")],14),
  wrap(arcade,[field(arcade,1,"Bóvedas de la galería",true),band(arcade,0,14,3,"Moldura del arco")],14),
  wrap(foam,[field(foam,1,"Espuma"),band(foam,17,115,3,"Baño de color")]),
  wrap(route,[band(route,-29,29,1,"Carretera"),band(route,-3,3,3,"Eje de la ruta")],8),
  wrap(binding,[band(binding,-325,-317,3,"Filete de portada"),band(binding,-311,-309,1,"Contrafilete superior"),field(binding,1,"Pie de imprenta"),band(binding,7,12,3,"Filete de pie")],12),
  wrap(tail,[disc(618,115,38,3,"Núcleo del cometa"),band(tail,-9,5,3,"Estela exterior"),band(tail,12,44,1,"Cola del cometa")],44),
  wrap(peaks,[disc(551,115,52,3,"Sol de altura"),field(peaks,1,"Cordillera"),ink("Ladera iluminada",3,"M278 196 402 371 365 350 308 311Z")]),
  wrap(rings,[band(rings,-44,-14,1,"Anillo principal"),band(rings,-5,7,3,"Anillo interior"),disc(363,362,22,3,"Satélite en tránsito")],7),
  wrap(shield,[field(shield,1,"Canesú de insignia",true),band(shield,0,25,3,"Galón del escudo"),band(shield,32,37,1,"Pespunte")],25),
  wrap(flag,[field(flag,1,"Paño superior",true),band(flag,0,118,3,"Paño central")],118),
  wrap(stadium,[field(stadium,1,"Tribuna inferior"),band(stadium,-30,-21,3,"Baranda superior"),band(stadium,-15,-10,3,"Baranda inferior")]),
  wrap(facet,[field(facet,1,"Cristal tallado"),ink("Cara iluminada",3,"M160 342 287 396 424 275 350 486Z"),ink("Faceta dorsal",3,"M554 362 720 263 720 450Z")]),
  wrap(spill,[field(spill,1,"Tinta corrida"),band(spill,15,31,3,"Veta de tinta"),band(spill,43,47,3,"Veta fina")]),
  wrap(terrace,[field(terrace,1,"Gradas escalonadas"),band(terrace,12,32,3,"Huella de los escalones")]),
  wrap(fold,[field(fold,1,"Hoja plegada"),ink("Reverso del papel",3,"M302 355 412 240 720 138 720 212Z")]),
  wrap(horizon,[disc(530,286,83,3,"Sol poniente"),field(horizon,1,"Horizonte costero"),band(horizon,26,32,3,"Reflejo del sol")],32),
  wrap(curtain,[field(curtain,1,"Telón de gala",true),band(curtain,1,13,3,"Galón del telón"),band(curtain,22,25,3,"Bordado del galón")],13),
];

// Added inks pick up the cut of their own print as narrow, editable inlays.
export function wrapInlay(model:number, index:number, count:number) {
  const {c,trimOffset} = wraps[model-1];
  const width = Math.min(9, 32 / count);
  const start = trimOffset + index * width;
  return band(c,start,start + width,4 + index,"Incrustación de color");
}
