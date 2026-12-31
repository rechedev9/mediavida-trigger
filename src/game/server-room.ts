import type { MapDef } from "../data/map-types";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";

const ink = "#101820";
const dark = "#182838";
const steel = "#304058";
const edge = "#506880";
const silver = "#8898a8";

// Proyección de cada canal: usuario, autómata, discos, osciloscopio o corte físico.
const channels = {
  human: {
    glow: "#78e8e8",
    shade: "#287888",
    icon: [
      "...###...",
      "..#####..",
      "..#####..",
      "...###...",
      ".........",
      "..#####..",
      ".#######.",
      ".##...##.",
    ],
  },
  bot: {
    glow: "#f87898",
    shade: "#983858",
    icon: [
      "....#....",
      "....#....",
      ".#######.",
      "#########",
      "##..#..##",
      ".#######.",
      "..#.#.#..",
      "..#####..",
    ],
  },
  archive: {
    glow: "#f8c070",
    shade: "#a06038",
    icon: [
      "..#####..",
      ".#######.",
      ".#.....#.",
      "..#####..",
      ".#.....#.",
      "..#####..",
      ".#.....#.",
      "..#####..",
    ],
  },
  idle: {
    glow: "#a0b8d8",
    shade: "#486098",
    icon: [
      "...#.....",
      "...#.....",
      "...#..#..",
      "..#.#.#..",
      "##..#..##",
      "....##...",
      ".....#...",
      ".....#...",
    ],
  },
  off: {
    glow: silver,
    shade: steel,
    icon: [
      ".........",
      ".##...##.",
      "..##.##..",
      "...###...",
      "...###...",
      "..##.##..",
      ".##...##.",
      ".........",
    ],
  },
};

type Channel = keyof typeof channels;
type Paint = (color: string, x: number, y: number, w: number, h: number) => void;

function channel(tile: string, kind: "rack" | "terminal"): Channel | undefined {
  if (tile === kind) return "idle";
  for (const id of ["off", "bot", "archive", "human"] as const) {
    if (tile === `${kind}-${id}`) return id;
  }
  return undefined;
}

function stencil(paint: Paint, rows: string[], x: number, y: number, color: string) {
  for (const [i, row] of rows.entries()) {
    for (const run of row.matchAll(/#+/g)) paint(color, x + run.index, y + i, run[0].length, 1);
  }
}

function consoleBay(paint: Paint, x: number, y: number, id: Channel, tick: number) {
  const { glow, shade, icon } = channels[id];
  const live = id !== "off";
  paint(ink, x, y, 16, 16);
  paint(dark, x + 1, y + 1, 14, 10);
  if (live) {
    // Barrido detrás de la silueta; el contorno nunca parpadea.
    paint(shade, x + 2, y + 1 + (tick % 9), 12, 1);
    paint(shade, x + 5, y + 10, 6, 1);
    paint(glow, x + 7, y + 11, 2, 1);
  } else {
    for (let i = 1; i < 10; i += 3) paint(steel, x + 1, y + i, 14, 1);
  }
  stencil(paint, icon, x + 3, y + 1, glow);
  paint(edge, x + 1, y + 12, 14, 1);
  paint(steel, x + 1, y + 13, 14, 2);
  paint(live ? glow : ink, x + 5, y + 12, 6, 1);
  for (let i = 2; i < 12; i += 3) paint(ink, x + i, y + 14, 2, 1);
}

const blades: [string[], string[]] = [
  [
    "..##.....",
    "..###..#.",
    "...##.###",
    "....####.",
    "..#####..",
    ".####....",
    "###.##...",
    ".#..###..",
    ".....##..",
  ],
  [
    "....###..",
    "....##...",
    "##..##...",
    "###.#....",
    ".#######.",
    "....#.###",
    "...##..##",
    "...##....",
    "..###....",
  ],
];

function cabinet(
  paint: Paint,
  x: number,
  bottom: number,
  height: number,
  id: Channel,
  tick: number,
) {
  const { glow, shade } = channels[id];
  const live = id !== "off";
  const y = bottom - height;
  paint(ink, x, y, 16, height);
  paint(edge, x + 1, y + 1, 14, 4);
  paint(silver, x + 1, y + 1, 10, 1);
  paint(steel, x + 2, y + 3, 12, 2);
  for (let i = 3; i < 14; i += 2) paint(ink, x + i, y + 3, 1, 2);
  paint(edge, x + 1, y + 6, 1, height - 8);
  paint(steel, x + 14, y + 6, 1, height - 8);
  // Bandejas extraíbles con testigos de lectura escalonados.
  for (let i = 0; i < (height - 20) / 4; i++) {
    const row = y + 6 + i * 4;
    paint(steel, x + 3, row, 10, 3);
    paint(edge, x + 3, row, 6, 1);
    paint(ink, x + 4, row + 1, 4, 1);
    paint(live ? ((tick + i) % 3 === 0 ? glow : shade) : ink, x + 10, row + 1, 2, 1);
  }
  const fan = bottom - 12;
  paint(dark, x + 3, fan + 1, 10, 8);
  paint(dark, x + 4, fan, 8, 10);
  stencil(paint, live && tick % 2 ? blades[1] : blades[0], x + 3, fan, edge);
  paint(ink, x + 6, fan + 3, 3, 3);
  paint(live ? glow : steel, x + 7, fan + 4, 1, 1);
  paint(steel, x + 2, bottom - 2, 12, 1);
}

export function drawServerRoom(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  ox: number,
  oy: number,
  tick: number,
  canDraw: (map: MapDef, x: number, y: number) => boolean,
) {
  const paint: Paint = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - ox, y - oy, w, h);
  };
  const tile = (x: number, y: number) => map.legend[map.ground[y]?.[x] ?? ""]?.tile ?? "";
  const visible = (x: number, y: number, rows = 1) =>
    x * TILE < ox + SCREEN_W &&
    (x + 1) * TILE > ox &&
    y * TILE < oy + SCREEN_H &&
    (y + rows) * TILE > oy;

  for (const x of [2, 3, 6, 7, 10, 11, 20, 21, 24, 25]) {
    if (!visible(x, 3, 2) || !canDraw(map, x, 3) || !canDraw(map, x, 4)) continue;
    const id = channel(tile(x, 4), "rack");
    if (!id || channel(tile(x, 3), "rack") !== id) continue;
    const height = x % 2 === 0 ? 32 : x === 7 || x === 21 ? 24 : 28;
    if (height < 32) {
      const left = x * TILE;
      const top = 3 * TILE;
      paint(steel, left, top, TILE, 32 - height);
      paint(ink, left, top + 1, 10, 2);
      paint(ink, left + 8, top + 2, 2, 30 - height);
      paint(edge, left, top + 1, 8, 1);
      paint(dark, left + 12, top, 2, 32 - height);
    }
    cabinet(paint, x * TILE, 5 * TILE, height, id, tick + x);
  }

  // El repetidor de la entrada refleja cada terminal, incluso en rutas mixtas.
  for (let x = 13; x <= 16; x++) {
    const id = channel(tile(x, 7), "terminal");
    if (!id || !canDraw(map, x, 7)) continue;
    if (visible(x, 7)) consoleBay(paint, x * TILE, 7 * TILE, id, tick + x);
    const panel = x + 4;
    if (visible(panel, 19) && tile(panel, 19) === "mwall" && canDraw(map, panel, 19)) {
      consoleBay(paint, panel * TILE, 19 * TILE, id, tick + x);
    }
  }
}
