import type { ModelVector } from "./legacy-model-vectors";

const path = (label: string, slot: number, data: string, x = 0, y = 0): ModelVector =>
  ({ kind: "path", label, slot, data, x, y });

const medal = (x: number, y: number, r: number, slot: number) =>
  path("Medallón", slot, `M-${r} 0a${r} ${r} 0 1 0 ${r*2} 0a${r} ${r} 0 1 0 -${r*2} 0Z`, x, y);
const tile = (x: number, y: number, width: number, height: number, slot: number): ModelVector =>
  ({kind:"rect", label:"Bloque de color", x, y, width, height, slot});
const sparkle = (x: number, y: number, size: number, slot: number) =>
  path("Destello", slot, `M0 -${size} Q0 0 ${size} 0 Q0 0 0 ${size} Q0 0 -${size} 0 Q0 0 0 -${size}Z`, x, y);
const arc = (x: number, y: number, slot: number) =>
  path("Arco", slot, "M-120 100V0a120 120 0 0 1 240 0v100h-23V0a97 97 0 0 0-194 0v100Z", x, y);
const badge = (x: number, y: number, slot: number) =>
  path("Escudo", slot, "M-105-105Q0-140 105-105V25Q96 92 0 128Q-96 92-105 25Z", x, y);
const checker = (x: number, y: number, slot: number) =>
  Array.from({length:6}, (_, i) => tile(x + ((i % 3) * 2 + Math.floor(i / 3)) * 40, y + Math.floor(i / 3)*40,40,40,slot));

export const creativeMotifs: ModelVector[][] = [
  [badge(180,216,1), badge(540,226,3), sparkle(180,68,20,3), tile(82,373,196,12,3)],
  [path("Rayo",3,"M290 0 55 292h121L97 560 326 220H207Z"),tile(380,48,320,136,1),path("Rayo pequeño",3,"M620 364h60l-90 134 18-83h-52Z")],
  [medal(180,245,146,1),medal(180,245,118,0),medal(540,231,105,3),sparkle(537,410,47,1),sparkle(632,373,20,3)],
  [tile(24,36,312,130,1),tile(24,171,312,188,3),tile(385,262,310,266,1),tile(405,109,275,22,3)],
  [path("Olas",1,"M0 370Q120 175 278 389T720 337V560H0Z"),path("Ola clara",3,"M0 444Q120 303 275 446T720 403V560H0Z"),medal(555,114,72,3)],
  [sparkle(183,235,167,1),sparkle(523,221,122,3),sparkle(613,365,49,1),sparkle(123,398,34,3)],
  [...checker(53,34,3),...checker(418,409,1),tile(18,142,342,207,1),tile(393,147,291,18,3)],
  [arc(180,164,1),arc(540,199,3),tile(47,397,266,93,1),tile(432,76,217,9,1)],
  [medal(74,112,88,3),medal(272,362,105,1),medal(518,261,151,1),medal(649,57,40,3)],
  [path("Flechas",1,"M32 38h118l75 78-75 78H32l75-78ZM149 359h118l76 78-76 78H149l75-78Z"),path("Flecha grande",3,"M376 157h202l111 117-111 117H376l110-117Z")],
  [tile(54,66,250,406,1),tile(68,85,222,364,0),tile(493,67,94,404,3),sparkle(181,110,24,3),sparkle(540,420,31,1)],
  [path("Cometa",3,"M30 522 202 23l-33 203 162-108-112 218 81-45Z"),medal(518,208,120,1),sparkle(651,416,30,3)],
  [path("Montañas",1,"M0 454 122 241l52 94 111-210 128 258 133-181 174 244v114H0Z"),path("Cima",3,"m261 170 24-45 35 71-35-16-29 14Z"),medal(561,103,60,3)],
  [medal(180,205,132,3),medal(180,205,96,1),medal(470,339,91,1),medal(614,161,79,3),tile(76,403,208,58,1)],
  [badge(180,248,3),badge(180,237,1),tile(104,357,152,11,3),sparkle(540,305,131,1),sparkle(622,110,41,3)],
  [tile(0,0,115,560,1),tile(265,0,95,560,3),tile(360,0,149,560,3),tile(601,0,119,560,1),tile(410,180,261,171,0)],
  [path("Marco escalonado",3,"M37 68h286v99h-15V86H52v81H37ZM37 375h15v85h256v-85h15v104H37Z"),tile(63,176,234,153,1),badge(540,244,1)],
  [path("Diamante",1,"M180 62 335 254 180 446 25 254Z"),path("Diamante pequeño",3,"M540 86 626 174 540 262 454 174Z"),tile(404,351,272,66,1)],
  [path("Mancha",1,"M45 186C17 97 122 60 171 96C226 21 358 142 303 230C364 310 251 392 184 352C99 414 29 327 66 274Z"),medal(516,263,136,3),medal(570,293,99,1)],
  [...checker(45,389,3),path("Diagonal ancha",1,"M0 179 347 39v162L0 341Z"),path("Diagonal dorsal",3,"M361 286 720 130v190L361 475Z")],
  [tile(32,79,171,350,1),tile(205,99,123,104,3),tile(207,298,120,150,3),tile(392,86,295,354,1),medal(540,223,111,0)],
  [path("Amanecer",3,"M30 303a150 150 0 0 1 300 0Z"),tile(24,318,312,98,1),path("Horizonte dorsal",1,"M360 386Q553 170 720 369v191H360Z"),medal(560,176,83,3)],
  [arc(180,145,3),arc(540,147,1),sparkle(180,390,66,1),sparkle(540,392,66,3),tile(92,468,176,12,3)],
];

// These editable shapes span the centre guide as one piece. The original
// catalog remains available to drafts saved before the wrap was extended.
const bridges = [
  path("Cinta de los escudos", 1, "M180 254C272 254 300 313 362 313S451 258 540 258V294C450 294 432 349 362 349S270 290 180 290Z"),
  path("Estela del rayo", 3, "M214 269 589 84h75L232 313Z"),
  path("Anillos enlazados", 1, "M214 326Q351 150 511 296L500 316Q350 183 224 346Z"),
  path("Papel plegado", 3, "M249 259H317Q340 259 361 286L453 400H407L333 308Q323 293 303 293H249Z"),
  null, // The two waves already span the full wrap.
  path("Estela de luz", 3, "M154 237Q334 102 522 220Q355 143 154 260Z"),
  null, // The track below replaces the original front-only rectangle.
  path("Galería de arcos", 1, "M260 380Q357 181 459 362H439Q358 224 282 380Z"),
  path("Burbuja compartida", 3, "M236 361C236 298 298 264 348 268S465 246 492 304C520 373 420 426 341 421S236 414 236 361Z"),
  path("Ruta quebrada", 1, "M206 350 346 205H459L509 247H363L229 386Z"),
  path("Lomo del marco", 3, "M270 394H550V418H270ZM270 114H550V129H270Z"),
  path("Cola del cometa", 3, "M183 294C290 309 383 215 520 223C384 253 310 362 169 333Z"),
  null, // The mountain range already spans the full wrap.
  path("Órbita elíptica", 3, "M170 333C150 168 546 111 621 249C668 353 301 467 190 367C313 424 663 323 597 253C513 154 188 213 170 333Z"),
  path("Cinta de insignia", 1, "M188 310Q331 384 535 301L553 336Q339 422 193 352Z"),
  null, // The adjoining fields use a single panel below.
  path("Marco de doble página", 3, "M288 91H599V111H395V166H375V111H288ZM288 441H375V388H395V441H599V461H288Z"),
  path("Cadena de diamantes", 3, "M228 249 277 200 326 249 277 298ZM311 249 360 200 409 249 360 298ZM394 249 443 200 492 249 443 298Z"),
  path("Tinta corrida", 1, "M172 185C290 80 348 323 489 172C556 107 663 219 579 326C500 408 416 286 357 325C287 376 194 291 172 185Z"),
  null, // The diagonal is drawn across both faces below.
  path("Pliegue diagonal", 1, "M175 267H276L438 142H538V176H449L286 308H175Z"),
  null, // One horizon across the wrap replaces the split fields below.
  path("Guirnalda", 3, "M183 321C270 411 429 443 545 315C475 439 288 443 183 321Z"),
];

const continuousFields: Record<number, ModelVector[]> = {
  7: [
    path("Pista continua", 1, "M0 142H268C345 142 388 204 456 204H720V336H456C388 336 345 349 268 349H0Z"),
    ...checker(252, 65, 3), ...checker(394, 385, 3),
  ],
  16: [tile(0, 0, 115, 560, 1), tile(265, 0, 244, 560, 3), tile(601, 0, 119, 560, 1), tile(410, 180, 261, 171, 0)],
  20: [path("Diagonal envolvente", 1, "M0 179Q194 82 352 154T720 165V340Q529 403 352 321T0 352Z"), ...checker(45, 389, 3)],
  22: [
    path("Horizonte continuo", 1, "M0 330C152 296 242 410 360 386S552 244 720 369V560H0Z"),
    path("Amanecer", 3, "M30 303a150 150 0 0 1 300 0Z"), medal(560, 176, 83, 3),
  ],
};

export const continuousMotifs = creativeMotifs.map((motifs, index) => {
  const bridge = bridges[index];
  return continuousFields[index + 1] ?? (bridge ? [bridge, ...motifs] : motifs);
});

export function creativeAccent(index: number): ModelVector {
  const color = Math.floor(index / 2), face = index % 2;
  return sparkle((face ? 423 : 68) + color % 5 * 54, 495 - Math.floor(color / 5) % 3 * 35, 15, 4 + color);
}
