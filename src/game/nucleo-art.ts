import type { MapDef } from "../data/map-types";
import type { timeline } from "../data/timeline";

// El mismo recuerdo queda grabado en el fósforo del CRT y en el bus del suelo.
const memories = {
  legacy: [
    "#a090c8",
    "...###...",
    "..#...#..",
    "......#..",
    ".....#...",
    "....#....",
    ".........",
    "....#....",
  ],
  closed: [
    "#f87858",
    "...###...",
    "..#...#..",
    "..#...#..",
    ".#######.",
    ".###.###.",
    ".###.###.",
    ".#######.",
  ],
  open: [
    "#68e0b0",
    ".#######.",
    "#.......#",
    "#.#.#.#.#",
    "#.......#",
    ".##..###.",
    "..#.#....",
    "..##.....",
  ],
  copy: [
    "#f8b850",
    "...#####.",
    "...#...#.",
    ".#####.#.",
    ".#...#.#.",
    ".#...###.",
    ".#...#...",
    ".#####...",
  ],
  trace: [
    "#68c8f8",
    "..###....",
    ".#...#...",
    ".#.#.#...",
    ".#...#...",
    "..####...",
    "......##.",
    ".......##",
  ],
} as const;

const ink = "#101028";
const deep = "#181838";
const seam = "#283050";
const steel = "#384868";
const rim = "#6888a0";
const pale = "#a0c0c8";
const orbit = Array.from({ length: 360 }, (_, i) => {
  const angle = (i * Math.PI) / 180;
  return { dx: Math.cos(angle), dy: Math.sin(angle) };
});

// Una superficie en coordenadas de mundo por recuerdo (cinco como máximo).
type Layers = Partial<Record<keyof typeof memories, HTMLCanvasElement>>;
const cache = new WeakMap<MapDef, Layers>();

export function drawNucleo(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  route: ReturnType<typeof timeline>,
  cx: number,
  cy: number,
) {
  const doc = ctx.canvas?.ownerDocument;
  if (!doc || typeof ctx.drawImage !== "function") return paint(ctx, map, route, cx, cy);

  const key = route ?? "legacy";
  const layers = cache.get(map) ?? {};
  let layer = layers[key];
  if (!layer) {
    layer = doc.createElement("canvas");
    layer.width = (map.ground[0]?.length ?? 0) * 16;
    layer.height = map.ground.length * 16;
    const surface = layer.getContext("2d");
    if (!surface) return paint(ctx, map, route, cx, cy);
    paint(surface, map, route, 0, 0);
    layers[key] = layer;
    cache.set(map, layers);
  }
  ctx.drawImage(layer, -cx, -cy);
}

function paint(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  route: ReturnType<typeof timeline>,
  cx: number,
  cy: number,
) {
  const [light, ...glyph] = memories[route ?? "legacy"];
  function box(color: string, x: number, y: number, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x - cx, y - cy, w, h);
  }
  function mark(x: number, y: number, scale: number) {
    glyph.forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === "#") box(light, x + i * scale, y + j * scale, scale, scale);
    });
  }

  // El vacío ocupa exclusivamente los antiguos muros y armarios sólidos.
  function deck(x: number, y: number) {
    return ".-hKD".includes(map.ground[y]?.[x] ?? " ");
  }
  map.ground.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const x = i * 16;
      const y = j * 16;
      if (!deck(i, j)) {
        box("#080820", x, y, 16, 16);
        const n = i * 37 + j * 71 + i * j;
        box(seam, x + (n % 13), y + (n % 11), 2);
        box(n % 4 ? steel : pale, x + (n % 15), y + 15 - (n % 9));
        if (deck(i, j - 1)) {
          box(deep, x, y, 16, 7);
          box(seam, x + 1, y, 13, 4);
          box(steel, x + 2, y, 1, 6);
          box(light, x + 5, y + 1, 4);
        }
        continue;
      }
      if (row[i] === "K" || row[i] === "D" || map.saves.some((s) => s.x === i && s.y === j))
        continue;
      box(seam, x, y, 16, 16);
      box((i + j) % 3 ? steel : "#384060", x, y, 15, 15);
      box("#485878", x + 1, y, 13);
      box(seam, x + 2, y + 2);
      box(seam, x + 12, y + 12);
      if ((i * 3 + j * 7) % 11 === 0) {
        for (let k = 0; k < 4; k++) box(seam, x + 4, y + 4 + k * 2, 7);
      }
      if (!deck(i, j - 1)) {
        box(ink, x, y, 16, 3);
        box(pale, x, y + 1, 15);
      }
      if (!deck(i, j + 1)) box(rim, x, y + 14, 15, 2);
      for (const side of [-1, 1]) {
        if (deck(i + side, j)) continue;
        const edge = x + (side < 0 ? 0 : 13);
        box(ink, edge, y, 3, 16);
        box(rim, edge + 1, y, 1, 15);
      }
    }
  });

  // Pistas de cobre: llevan la señal del bus a las cuatro terminales.
  for (const x of [56, 264]) {
    const side = x < 160 ? 1 : -1;
    for (const y of [88, 184]) {
      const direction = y < 152 ? 1 : -1;
      const join = y + direction * 16;
      const end = x + side * 48;
      box(seam, side > 0 ? x + 8 : x - 32, y - 2, 24, 5);
      box(rim, side > 0 ? x + 8 : x - 32, y, 24);
      box(seam, end - 2, Math.min(152, join), 5, Math.abs(152 - join));
      box(rim, end, Math.min(152, join), 1, Math.abs(152 - join));
      for (let k = 0; k <= 16; k++) {
        const px = x + side * (32 + k),
          py = y + direction * k;
        box(seam, px, py - 2, 1, 5);
        box(rim, px, py);
      }
      box(ink, end - 3, join - 3, 7, 7);
      box(steel, end - 2, join - 2, 5, 5);
      box(light, end - 1, join - 1, 3, 3);
    }
  }
  for (const x of [136, 184]) {
    box(seam, x - 2, 166, 5, 58);
    box(rim, x, 166, 1, 58);
    for (let i = 0; i < 3; i++) {
      box(ink, x - 2, 178 + i * 16, 5, 8);
      box(light, x, 180 + i * 16, 1, 4);
    }
  }
  for (const [x, y] of [
    [55, 7],
    [120, 21],
    [212, 10],
    [277, 23],
    [284, 45],
    [34, 53],
  ] as const) {
    box(rim, x - 2, y, 5);
    box(rim, x, y - 2, 1, 5);
    box(pale, x, y);
    box(steel, x + 4, y - 4, 2, 2);
  }

  // Reliquias suspendidas: carcasa biselada del PC, cable roto y piloto.
  for (let i = 0; i < 13; i++) {
    box(steel, 53 + i * 2, 15 + Math.round(6 * Math.sin(i / 3)), 2, 2);
    box(seam, 101 + i * 2, 9 + Math.round(4 * Math.cos(i / 3)), 2);
  }
  box(steel, 71, 5, 37, 21);
  box(seam, 73, 7, 37, 16);
  for (let i = 0; i < 4; i++) box(ink, 102, 9 + i * 3, 6);
  box(rim, 67, 3, 33, 24);
  box(pale, 68, 3, 30);
  box(pale, 67, 4, 1, 20);
  box(steel, 69, 5, 29, 19);
  box(deep, 70, 6, 27, 17);
  box(ink, 71, 7, 25, 15);
  box(light, 94, 25, 3);
  box(steel, 73, 25, 8);
  mark(75, 8, 2);

  // Toldo de feria desgajado por la derecha; las lamas cuelgan a distinta altura.
  const rust = "#984048";
  const orange = "#f88820";
  const linen = "#f8d898";
  box("#582838", 224, 8, 3, 20);
  box(rust, 224, 9, 1, 18);
  box("#582838", 250, 7, 3, 15);
  for (let i = 0; i < 7; i++) {
    const x = 219 + i * 6 + (i === 6 ? 4 : 0);
    const y = 4 + Math.floor(i / 3) + (i === 6 ? 4 : 0);
    const cloth = i % 2 ? orange : linen;
    for (let k = 0; k < 4; k++) box(cloth, x - k, y + k * 2, 6, 2);
    box(i % 2 ? rust : "#c08058", x - 3, y + 8, 6, 3);
    box(cloth, x - 2, y + 11, 4);
    box(i % 2 ? linen : pale, x, y, 6);
  }
  box(rust, 230, 18, 3, 5);
  box(orange, 229, 19, 5, 3);
  box(linen, 230, 19, 2, 2);

  // Bandejas de 2036 arrancadas de sus guías, con las fibras al aire.
  for (const x of [25, 274]) {
    for (let i = 0; i < 4; i++) {
      const left = x + i;
      const y = 113 + i * 6;
      box(steel, left, y, 17, 5);
      box(rim, left, y, 14);
      box(ink, left + 1, y + 1, 14, 3);
      box(i === 2 ? orange : light, left + 2, y + 2, 2);
      box(seam, left + 6, y + 2, 7);
    }
    box(steel, x + 5, 137, 2, 5);
    box(rust, x + 10, 137, 1, 3);
  }

  // Corona concéntrica soldada a las placas, con muescas de reloj.
  for (let dy = -44; dy <= 44; dy++) {
    const half = Math.round(49 * Math.sqrt(1 - (dy / 44) ** 2));
    box(seam, 160 - half, 88 + dy, half * 2 + 1);
    if (dy % 8 === 0) box(steel, 160 - half, 88 + dy, half * 2 + 1);
  }
  orbit.forEach(({ dx, dy }, i) => {
    function arc(radius: number, color: string, size: number) {
      box(color, 159 + Math.round(radius * dx), 87 + Math.round((radius - 5) * dy), size, size);
    }
    arc(49, ink, 2);
    if (i % 90 < 80) arc(46, rim, 2);
    if (i % 30 < 7) arc(42, light, 2);
    if (i % 30 === 0) arc(38, rim, 2);
  });
  for (const x of [16, 176]) {
    box(ink, x + 3, 150, 122, 5);
    box(rim, x + 3, 155, 122);
    box(light, x + 3, 151, 122);
    for (let i = 12; i < 122; i += 32) box(steel, x + i, 149, 4, 7);
  }
  for (let y = -13; y <= 13; y++) {
    const w = Math.min(16, 23 - Math.abs(y));
    box(rim, 160 - w, 152 + y, w * 2);
    if (Math.abs(y) < 12) box(deep, 162 - w, 152 + y, w * 2 - 4);
  }
  mark(151, 145, 2);
}
