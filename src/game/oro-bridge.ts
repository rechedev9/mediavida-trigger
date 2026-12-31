import type { MapDef } from "../data/map-types";
import { TILE } from "../engine/tilemap";
import type { GameState } from "./state";

// Paleta de la Edad de Oro (art/src/tiles/oro.ts), sin colores nuevos.
const DARK = "#201810";
const DEEP = "#603018";
const WOOD = "#985830";
const LIGHT = "#d09050";
const SHINE = "#f8f0d8";
const BLUE_DARK = "#305888";

type Cell = { x: number; y: number };
type Pond = { x: number; y: number; w: number; h: number };
type Inner = { x0: number; y0: number; x1: number; y1: number };
type Layout = { ponds: Pond[]; inner: Inner[]; bridgeX: number; bridgeW: number; top: number };

// Margen interior de la orilla: los reflejos y ondas nunca pisan la orilla ni el puente.
const SHORE = 5;

function isWater(map: MapDef, x: number, y: number): boolean {
  const c = map.ground[y]?.[x] ?? "";
  return map.legend[c]?.tile === "water";
}

/** Agrupa las casillas de agua contiguas en rectángulos (los dos estanques del puente). */
function pondsOf(map: MapDef): Pond[] {
  const seen = new Set<string>();
  const ponds: Pond[] = [];
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (!isWater(map, x, y) || seen.has(`${x},${y}`)) continue;
      const stack: Cell[] = [{ x, y }];
      seen.add(`${x},${y}`);
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      while (stack.length) {
        const cell = stack.pop();
        if (!cell) continue;
        minX = Math.min(minX, cell.x);
        maxX = Math.max(maxX, cell.x);
        minY = Math.min(minY, cell.y);
        maxY = Math.max(maxY, cell.y);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = cell.x + dx;
          const ny = cell.y + dy;
          const key = `${nx},${ny}`;
          if (!isWater(map, nx, ny) || seen.has(key)) continue;
          seen.add(key);
          stack.push({ x: nx, y: ny });
        }
      }
      ponds.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    }
  }
  return ponds;
}

/** Detecta los dos estanques y el hueco transitable del puente que los separa. */
export function bridgeWaterLayout(map: MapDef): Layout | null {
  if (map.id !== "oro") return null;
  const ponds = pondsOf(map).toSorted((a, b) => a.x - b.x || a.y - b.y);
  let pair: [Pond, Pond] | null = null;
  for (let i = 0; i < ponds.length && !pair; i++) {
    const left = ponds[i];
    if (!left) continue;
    for (let j = i + 1; j < ponds.length; j++) {
      const right = ponds[j];
      if (!right) continue;
      if (left.y !== right.y || left.h !== right.h) continue;
      const gap = right.x - (left.x + left.w);
      if (gap < 1 || gap > 4) continue;
      pair = [left, right];
      break;
    }
  }
  if (!pair) return null;
  const [left, right] = pair;
  const inner = ponds.map((pond) => ({
    x0: pond.x * TILE + SHORE,
    y0: pond.y * TILE + SHORE,
    x1: (pond.x + pond.w) * TILE - SHORE,
    y1: (pond.y + pond.h) * TILE - SHORE,
  }));
  return {
    ponds,
    inner,
    bridgeX: left.x + left.w,
    bridgeW: right.x - (left.x + left.w),
    top: left.y,
  };
}

function drawWater(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function clipped(
  ctx: CanvasRenderingContext2D,
  clip: Inner,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  const x0 = Math.max(clip.x0, x);
  const y0 = Math.max(clip.y0, y);
  const x1 = Math.min(clip.x1, x + w);
  const y1 = Math.min(clip.y1, y + h);
  drawWater(ctx, x0, y0, x1 - x0, y1 - y0, color);
}

// Patrón discreto de cada fila del reflejo: [desplazamiento, ancho, color].
const REFLECTION: readonly (readonly [number, number, string])[] = [
  [0, 5, DEEP],
  [1, 3, WOOD],
  [0, 4, DEEP],
  [-1, 2, BLUE_DARK],
  [0, 3, DEEP],
  [1, 2, WOOD],
  [0, 2, BLUE_DARK],
  [-1, 1, BLUE_DARK],
];
const WAVE_X = [0, -1, 0, 1] as const;
// Ondas leves: [fracción x, fracción y, ancho, color, desfase].
const RIPPLES: readonly (readonly [number, number, number, string, number])[] = [
  [0.12, 0.2, 3, SHINE, 0],
  [0.58, 0.12, 2, BLUE_DARK, 1],
  [0.34, 0.42, 2, SHINE, 2],
  [0.68, 0.52, 3, BLUE_DARK, 3],
  [0.18, 0.7, 2, BLUE_DARK, 2],
  [0.5, 0.82, 3, SHINE, 1],
];

function pillar(ctx: CanvasRenderingContext2D, clip: Inner, x: number, y0: number, frame: number) {
  // Pilar de madera del puente: remate, fuste y sombra, siempre dentro del agua.
  drawWater(ctx, x - 1, y0, 7, 4, DARK);
  drawWater(ctx, x, y0 + 1, 5, 1, LIGHT);
  drawWater(ctx, x, y0 + 2, 5, 1, WOOD);
  drawWater(ctx, x + 1, y0 + 3, 3, 1, DEEP);
  drawWater(ctx, x, y0 + 4, 5, 8, DARK);
  drawWater(ctx, x + 1, y0 + 4, 3, 7, WOOD);
  drawWater(ctx, x + 1, y0 + 4, 1, 5, LIGHT);
  drawWater(ctx, x + 3, y0 + 5, 1, 5, DEEP);
  drawWater(ctx, x, y0 + 12, 5, 2, DEEP);

  // Línea de agua y ondas alrededor de la base, recortadas al interior del estanque.
  clipped(ctx, clip, x - 3, y0 + 12, 3, 1, SHINE);
  clipped(ctx, clip, x + 5, y0 + 13, 2, 1, SHINE);
  clipped(ctx, clip, x - 1 - (frame % 2), y0 + 14, 2, 1, WOOD);

  // Reflejo roto por ondas discretas que baja hasta la orilla y se corta en ella.
  let row = 0;
  for (let y = y0 + 15; y < clip.y1; y++, row++) {
    if (y < clip.y0) continue;
    const spec = REFLECTION[row % REFLECTION.length];
    if (!spec) continue;
    const [dx, w, color] = spec;
    const wave = WAVE_X[(row + frame) % WAVE_X.length] ?? 0;
    clipped(ctx, clip, x + dx + wave, y, w, 1, color);
  }
}

function drawRipples(ctx: CanvasRenderingContext2D, clip: Inner, pond: Pond, frame: number) {
  const width = clip.x1 - clip.x0;
  const height = clip.y1 - clip.y0;
  if (width < 8 || height < 8) return;
  for (const [rx, ry, w, color, offset] of RIPPLES) {
    const step = WAVE_X[(frame + offset) % WAVE_X.length] ?? 0;
    const x = clip.x0 + Math.floor(rx * (width - w)) + step;
    const y = clip.y0 + Math.floor(ry * (height - 1)) + ((pond.x + pond.y) % 2);
    clipped(ctx, clip, x, y, w, 1, color);
  }
}

function view(clip: Inner, cx: number, cy: number): Inner {
  return { x0: clip.x0 - cx, y0: clip.y0 - cy, x1: clip.x1 - cx, y1: clip.y1 - cy };
}

/**
 * Puente de 2011: pilares de madera junto al puente y su reflejo en los dos estanques,
 * con ondas discretas recortadas al agua. Con movimiento reducido se congela el fotograma.
 */
export function drawOroBridge(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  const layout = bridgeWaterLayout(map);
  if (!layout) return;
  const still = s.settings.reducedMotion;
  const frame = still ? 0 : Math.floor(t * 3) % 4;
  const y0 = layout.top * TILE + SHORE - cy;
  const leftX = layout.bridgeX * TILE - 11 - cx;
  const rightX = (layout.bridgeX + layout.bridgeW) * TILE + 6 - cx;
  layout.inner.forEach((clip, i) => {
    const pond = layout.ponds[i];
    if (!pond) return;
    drawRipples(ctx, view(clip, cx, cy), pond, frame);
  });
  layout.inner.forEach((clip, i) => {
    const pond = layout.ponds[i];
    if (!pond) return;
    const shape = view(clip, cx, cy);
    if (leftX >= shape.x0 && leftX < shape.x1) pillar(ctx, shape, leftX, y0, frame);
    if (rightX >= shape.x0 && rightX < shape.x1) pillar(ctx, shape, rightX, y0, frame);
  });
}
