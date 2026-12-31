import type { MapDef } from "../data/map-types";
import { getData, getImage } from "../engine/assets";
import { isRecord } from "../engine/guards";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";

type Brush = Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect" | "clearRect">;
type Stamp = (name: string, x: number, y: number) => void;

// Variación espacial: el mismo detalle a ambos lados de cualquier corte de cámara.
function grain(x: number, y: number) {
  const n = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  return (n ^ (n >>> 12)) >>> 0;
}

function patch(g: Brush, color: string, x: number, y: number, w: number, h = 1) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function meadow(g: Brush, x: number, y: number, flower: boolean) {
  patch(g, "#387828", x - 3, y, 7);
  patch(g, "#387828", x - 2, y - 2, 1, 2);
  patch(g, "#387828", x + 1, y - 3, 1, 3);
  patch(g, "#88c858", x - 3, y - 3, 1, 2);
  patch(g, "#88c858", x, y - 2, 1, 2);
  patch(g, "#88c858", x + 2, y - 4, 1, 2);
  if (flower) {
    patch(g, "#387828", x - 1, y - 4, 1, 4);
    patch(g, "#f8f8f0", x - 2, y - 5, 3);
    patch(g, "#f8f8f0", x - 1, y - 6, 1, 3);
    patch(g, "#f88820", x - 1, y - 5, 1);
  }
}

// El centro pisado queda claro. Los cortes de dos píxeles deshacen la
// cuadrícula de losetas sólo en los lados que dan al césped.
function path(g: Brush, map: MapDef, col: number, row: number) {
  if (map.saves.some((s) => s.x === col && s.y === row)) return;
  const x = col * TILE,
    y = row * TILE,
    n = grain(col, row);
  patch(g, "#d8a868", x, y, 16, 16);
  for (let i = 0; i < 4; i++) {
    const bits = n >>> (i * 6);
    const u = x + (bits & 7),
      v = y + i * 4 + ((bits >> 3) & 3);
    patch(g, i === 2 ? "#c89858" : "#e0b070", u, v, 3 + ((bits >> 5) & 3));
    if (i === 2 && n % 3 === 0) {
      patch(g, "#a87840", u + 2, v, 3);
      patch(g, "#f0c888", u + 2, v - 1, 2);
    }
  }
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const next = map.ground[row + dy]?.[col + dx];
    if (next !== "." && next !== ",") continue;
    for (let i = 0; i < 16; i += 2) {
      const u = x + (dx === 0 ? i : dx > 0 ? 15 : 0),
        v = y + (dy === 0 ? i : dy > 0 ? 15 : 0);
      const t = grain(u, v);
      const depth = ((t >> 4) & 3) + ((t >> 8) & 1);
      for (let j = 0; j <= depth + 2; j++) {
        const color = j < depth ? "#58a038" : j === depth ? "#a87840" : "#c89858";
        patch(g, color, u - j * dx, v - j * dy, dx ? 1 : 2, dy ? 1 : 2);
      }
      if (depth >= 2 && t % 3 === 0) patch(g, "#88c858", u - dx, v - dy, 1);
    }
  }
}

const shade = "#18204850";
function tree(g: Brush, stamp: Stamp, x: number, y: number) {
  const n = grain(x, y);
  const spread = 6 + (n % 5);
  patch(g, shade, x + 8, y + 15, 12, 2);
  patch(g, shade, x + 12, y + 17, 10 + spread, 2);
  patch(g, shade, x + 10, y + 19, 14 + spread, 3);
  patch(g, shade, x + 14, y + 22, 6 + spread, 2);
  patch(g, shade, x + 18, y + 24, 4);
  patch(g, "#18204870", x + 6, y + 14, 9, 2);
  // Sólo la copa central (tree-top) queda delante del jugador.
  const fruit = y === 19 * TILE || y === 12 * TILE;
  stamp(fruit ? "fruit-bough" : "bough", x - spread, y - 7 - (fruit ? 0 : (n >> 4) & 7));
  if (n % 3 !== 0) stamp("bough", x + 7, y - 10 + ((n >> 8) & 3));
  if (n & 16) stamp("bough", x + 2, y - 19);
  if (y === 21 * TILE && n % 4 !== 0 && (x < 208 || x >= 272)) {
    stamp("bough", x + 5, y - 19 - (n % 6));
    if (n % 3 === 0) stamp("bough", x - 3, y - 22);
  }
}

function stall(g: Brush, x: number, y: number, width: number) {
  for (let i = 0; i < 10; i++) {
    const offset = Math.floor(i * 1.3);
    patch(g, shade, x + 2 + offset, y + 16 + i, width - 2);
    if (i < 3) patch(g, "#18203848", x + 2 + offset, y + 16 + i, width - 3);
    if (i === 9) for (let k = 0; k < width; k += 8) patch(g, shade, x + offset + k + 3, y + 26, 5);
  }
  for (let i = 0; i < 15; i++) patch(g, shade, x + width, y + 1 + i, 1 + (i >> 1));
}

// Adobe gastado en las dos ramas que enlazan la entrada con el mercado y la Sede.
function paving(g: Brush, map: MapDef, x: number, y: number, w: number) {
  for (let row = Math.floor(y / TILE); row * TILE < y + 5; row++) {
    for (let col = Math.floor(x / TILE); col * TILE < x + w; col++) {
      if (map.ground[row]?.[col] !== ":") return;
    }
  }
  patch(g, "#b88048", x + 1, y + 1, w - 2, 4);
  patch(g, "#e8b878", x, y + 1, w, 2);
  patch(g, "#f0c888", x + 1, y, w - 3);
  patch(g, "#d09858", x + 2, y + 3, w - 3);
}

export function paintPlaza(g: Brush, map: MapDef, stamp: Stamp) {
  map.ground.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const c = line[col],
        x = col * TILE,
        y = row * TILE,
        n = grain(col, row);
      if (c === ":") path(g, map, col, row);
      const below = map.ground[row + 1]?.[col];
      if (
        c === "." &&
        below !== "C" &&
        below !== "T" &&
        n % 4 === 0 &&
        !map.chests.some((p) => p.x === col && p.y === row)
      ) {
        meadow(g, x + 5, y + 9, n % 12 === 0);
        meadow(g, x + 11, y + 12, false);
      }
    }
  });
  for (const [x, y, w] of [
    [228, 302, 9],
    [240, 300, 6],
    [246, 282, 10],
    [237, 284, 6],
    [232, 266, 10],
    [245, 265, 8],
    [228, 251, 7],
    [239, 248, 11],
    [245, 235, 7],
    [241, 220, 10],
    [243, 207, 8],
    [235, 190, 10],
    [217, 182, 8],
    [208, 186, 6],
    [190, 179, 9],
    [168, 174, 7],
    [164, 157, 8],
    [170, 140, 6],
    [165, 119, 9],
    [151, 103, 7],
    [137, 106, 9],
  ] as const)
    paving(g, map, x, y, w);

  map.ground.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const c = line[col],
        x = col * TILE,
        y = row * TILE;
      if (c === "T" && row > 0) tree(g, stamp, x, y);
      if (c === "C" && line[col - 1] !== "C") stall(g, x, y, 48);
      if (c === "K") stall(g, x, y, 16);
      if (c === "L" || c === "S") {
        for (let i = 0; i < 6; i++) patch(g, shade, x + 7 + i * 2, y + 15 + i, i < 4 ? 5 : 10);
      }
    }
  });
  // El cartel y el estandarte se alzan por delante de las sombras de los toldos.
  g.clearRect(7 * TILE + 1, 14 * TILE + 2, 14, 8);
  g.clearRect(7 * TILE + 6, 14 * TILE + 10, 4, 5);
  g.clearRect(22 * TILE + 2, 14 * TILE, 12, 14);
  for (const chest of map.chests) g.clearRect(chest.x * TILE, chest.y * TILE, TILE, TILE);
  for (const [x, y] of [
    [147, 291],
    [314, 274],
    [183, 237],
    [275, 229],
    [93, 156],
    [368, 151],
    [74, 274],
    [407, 290],
  ] as const) {
    meadow(g, x - 5, y - 2, false);
    meadow(g, x, y, true);
    meadow(g, x + 5, y - 4, true);
    meadow(g, x + 10, y - 1, false);
  }
  patch(g, shade, 190, 132, 11, 2);
  patch(g, shade, 204, 122, 10, 2);
  stamp("dove", 187, 120);
  stamp("peck", 200, 110);
}

// Una sola capa estática por imagen: sin reloj, animación ni consumo de RNG.
let layer: { image: HTMLImageElement; canvas: HTMLCanvasElement } | undefined;
export function drawPlaza(ctx: CanvasRenderingContext2D, map: MapDef, cx: number, cy: number) {
  const image = getImage("tiles/plaza");
  if (!image || typeof document === "undefined") return;
  if (layer?.image !== image) {
    const data = getData("tiles/plaza.tiles.json");
    if (!isRecord(data) || !isRecord(data.tiles)) return;
    const tiles = data.tiles;
    const canvas = document.createElement("canvas");
    canvas.width = (map.ground[0]?.length ?? 0) * TILE;
    canvas.height = map.ground.length * TILE;
    const g = canvas.getContext("2d");
    if (!g) return;
    g.imageSmoothingEnabled = false;
    paintPlaza(g, map, (name, x, y) => {
      const tile = tiles[name];
      if (isRecord(tile) && typeof tile.index === "number") {
        g.drawImage(
          image,
          (tile.index % 16) * TILE,
          Math.floor(tile.index / 16) * TILE,
          TILE,
          TILE,
          x,
          y,
          TILE,
          TILE,
        );
      }
    });
    layer = { image, canvas };
  }
  ctx.drawImage(layer.canvas, cx, cy, SCREEN_W, SCREEN_H, 0, 0, SCREEN_W, SCREEN_H);
}
