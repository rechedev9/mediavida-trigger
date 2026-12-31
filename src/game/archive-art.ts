import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { TILE } from "../engine/tilemap";
import { drawOroBridge } from "./oro-bridge";
import type { GameState } from "./state";

// Paleta de la Edad de Oro (art/src/tiles/oro.ts), sin colores nuevos.
const DARK = "#201810";
const DEEP = "#603018";
const WOOD = "#985830";
const LIGHT = "#d09050";
const PAPER = "#e8d0a0";
const SHINE = "#f8f0d8";
const RED = "#c84030";
const BLUE = "#68a0d0";
const BLUE_DARK = "#305888";
const SHADE = "#786040";

type Point = { x: number; y: number };

function findTile(map: MapDef, tile: string): Point | null {
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (map.legend[row[x] ?? ""]?.tile === tile) return { x, y };
    }
  }
  return null;
}

function isFence(map: MapDef, x: number, y: number): boolean {
  return map.legend[map.ground[y]?.[x] ?? ""]?.tile === "fence";
}

function drawCopy(ctx: CanvasRenderingContext2D, ox: number, oy: number, frame: number) {
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, w, h);
  };

  // Enlace desde el lector (borde derecho, x=0) hasta las cajas.
  px(0, 10, 2, 4, DARK);
  px(1, 11, 1, 2, BLUE);
  px(2, 11, 6, 2, DARK);
  px(2, 11, 5, 1, BLUE);

  // Caja de archivo inferior.
  px(8, 7, 22, 9, DARK);
  px(9, 8, 20, 7, LIGHT);
  px(9, 8, 20, 1, PAPER);
  px(27, 9, 2, 6, WOOD);
  px(10, 14, 18, 1, WOOD);
  px(9, 10, 20, 1, DEEP);
  px(12, 11, 8, 3, PAPER);
  px(13, 12, 5, 1, SHADE);
  px(21, 11, 3, 3, RED);
  px(22, 12, 1, 1, SHINE);

  // Caja superior ligeramente desplazada.
  px(12, 1, 16, 8, DARK);
  px(13, 2, 14, 6, LIGHT);
  px(13, 2, 14, 1, PAPER);
  px(25, 3, 2, 5, WOOD);
  px(14, 7, 12, 1, WOOD);
  px(13, 4, 14, 1, DEEP);
  px(16, 5, 7, 2, PAPER);
  px(17, 5, 4, 1, SHADE);
  px(23, 2, 2, 6, PAPER);

  // Cinta de cables desde la caja hacia hda (arriba a la izquierda).
  px(1, 0, 4, 4, DARK);
  px(2, 1, 2, 2, PAPER);
  px(0, 1, 1, 2, BLUE);
  px(5, 1, 7, 2, DARK);
  px(6, 1, 6, 1, BLUE);

  // Caja baja de archivo a la derecha, con disquetes apilados.
  px(32, 8, 15, 8, DARK);
  px(33, 9, 13, 6, LIGHT);
  px(33, 9, 13, 1, PAPER);
  px(44, 10, 2, 5, WOOD);
  px(34, 14, 10, 1, WOOD);
  px(33, 11, 13, 1, DEEP);
  px(36, 11, 7, 3, PAPER);
  px(37, 12, 4, 1, SHADE);
  px(41, 12, 1, 1, RED);
  px(34, 4, 6, 4, DARK);
  px(35, 5, 4, 2, BLUE);
  px(36, 5, 2, 1, SHINE);
  px(39, 5, 6, 4, DARK);
  px(40, 6, 4, 2, BLUE);
  px(41, 6, 2, 1, SHINE);

  // Actividad del puesto de archivo: la etiqueta avanza por la ranura y parpadean
  // los pilotos de copia. En movimiento reducido (frame 0) quedan fijos y visibles.
  const slide = ((frame % 4) + 4) % 4;
  px(21 + slide, 9, 4, 1, PAPER);
  px(24 + slide, 9, 1, 1, SHINE);
  if (frame % 2 === 0) {
    px(26, 8, 2, 1, RED);
    px(41, 12, 1, 1, RED);
  } else {
    px(26, 8, 2, 1, SHINE);
    px(41, 12, 1, 1, SHINE);
  }
}

function drawTrace(ctx: CanvasRenderingContext2D, ox: number, oy: number, phase: number) {
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, w, h);
  };

  // Cable rastreable: sale del puesto (x=0), recorre la valla y sube a la mesa.
  px(0, 11, 7, 2, DARK);
  px(1, 11, 5, 1, BLUE);
  px(5, 4, 2, 11, DARK);
  px(5, 4, 1, 9, BLUE);
  px(5, 13, 20, 2, DARK);
  px(6, 13, 19, 1, BLUE);
  px(23, 9, 2, 6, DARK);
  px(23, 9, 1, 5, BLUE);
  px(23, 9, 4, 2, DARK);
  px(24, 9, 2, 1, BLUE);

  // Sonda orientada hacia hda (esquina superior izquierda).
  px(0, 0, 2, 2, DARK);
  px(1, 0, 1, 1, SHINE);
  px(2, 1, 4, 3, DARK);
  px(3, 2, 2, 1, PAPER);
  px(4, 2, 1, 1, BLUE);
  px(4, 4, 3, 1, DARK);
  px(5, 4, 1, 1, BLUE);

  // Mesa de trabajo con patas abiertas.
  px(27, 8, 3, 8, DARK);
  px(28, 8, 2, 7, WOOD);
  px(29, 8, 1, 7, DEEP);
  px(41, 8, 3, 8, DARK);
  px(42, 8, 2, 7, WOOD);
  px(43, 8, 1, 7, DEEP);
  px(29, 11, 13, 2, DARK);
  px(30, 11, 11, 1, WOOD);
  px(26, 6, 20, 3, DARK);
  px(27, 7, 18, 1, LIGHT);
  px(27, 6, 18, 1, WOOD);

  // Bobina de cable sobre la mesa.
  px(31, 0, 3, 1, DARK);
  px(30, 1, 5, 1, DARK);
  px(29, 2, 7, 3, DARK);
  px(30, 5, 5, 1, DARK);
  px(31, 6, 3, 1, DARK);
  px(31, 1, 3, 1, BLUE);
  px(30, 2, 5, 3, BLUE);
  px(31, 5, 3, 1, BLUE);
  px(31, 2, 3, 3, PAPER);
  px(32, 3, 1, 1, DARK);
  px(33, 2, 1, 1, BLUE_DARK);
  px(31, 4, 1, 1, BLUE_DARK);

  // Medidor de señal junto a la bobina: barras discretas que suben y reinician.
  px(36, 1, 9, 5, DARK);
  px(37, 2, 7, 3, PAPER);
  const bars = 1 + (((phase % 3) + 3) % 3);
  for (let i = 0; i < 3; i++) {
    px(38 + i * 2, 2, 1, 2, i < bars ? BLUE : DEEP);
    px(38 + i * 2, 2, 1, 1, i < bars ? SHINE : BLUE_DARK);
  }
  px(42, 4, 1, 1, DEEP);
  px(42, 2, 1, 1, RED);

  // Sonda emitiendo hacia hda: uno, dos o tres pulsos según el instante.
  const waves = (((phase % 3) + 3) % 3) + 1;
  for (let i = 0; i < waves; i++) px(6 + i, i, 2, 1, i === 0 ? SHINE : BLUE);

  // Pulso del cable: un único brillo que avanza; con movimiento reducido queda fijo.
  const points: readonly [number, number][] = [
    [2, 11],
    [10, 13],
    [17, 13],
    [23, 11],
  ];
  const point = points[((phase % points.length) + points.length) % points.length];
  if (point) px(point[0], point[1], 2, 1, SHINE);
}

/** Motivos de archivo e investigación en la valla de 2011, junto al lector. */
export function drawArchive(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (map.id !== "oro") return;
  const route = timeline(s);
  if (route !== "copy" && route !== "trace") return;
  drawOroBridge(ctx, map, s, cx, cy, t);
  const reader = findTile(map, "disk-reader");
  if (!reader) return;
  let anchor = reader.x + 1;
  while (anchor < reader.x + 5 && !isFence(map, anchor, reader.y)) anchor++;
  if (!isFence(map, anchor, reader.y)) return;
  if (!isFence(map, anchor + 1, reader.y) || !isFence(map, anchor + 2, reader.y)) return;
  const ox = anchor * TILE - cx;
  const oy = reader.y * TILE - cy;
  const still = s.settings.reducedMotion;
  const frame = still ? 0 : Math.floor(t / 0.4);
  if (route === "copy") drawCopy(ctx, ox, oy, frame);
  else drawTrace(ctx, ox, oy, frame);
}
