import type { MapDef } from "../data/map-types";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { flag, type GameState } from "./state";

// V58 (#161): capa propia de la cueva. Separar las rejillas secas de los canales
// húmedos, reflejar la luz de la IA Suprema solo dentro del agua y alterar las
// ondas cuando el grupo se acerca al puente. No usa azar ni toca la lógica.

type Ctx = Pick<CanvasRenderingContext2D, "fillStyle" | "globalAlpha" | "fillRect">;
type Style = CanvasRenderingContext2D["fillStyle"];
type Rect = { x: number; y: number; w: number; h: number };

export type CuevaGroup = { x: number; y: number };

export type CuevaWaterRect = Rect & { tx: number; ty: number };
type WaterSpot = CuevaWaterRect;
type GrateSpot = { tx: number; ty: number; inner: boolean };

type CaveLayout = {
  water: WaterSpot[];
  grates: GrateSpot[];
  bridge: Rect | null;
};

// Paleta de cueva (art/src/tiles/cueva.ts). Todos los tonos son BGR555.
const DARK = "#081008";
const STONE_HI = "#808878";
const STONE_LO = "#586050";
const STEEL_HI = "#a07840";
const AMBER = "#d8b040";
const WATER = "#206858";
const WAVE = "#50c8a0";
const FOAM = "#e8f8e0";

// Paleta de la IA Suprema (art/src/enemies/ia-suprema.ts).
const AI_CYAN = "#48d8e8";
const AI_PALE = "#a8f8f8";
const AI_WHITE = "#f8f8f8";
const AI_MAGENTA = "#e050d0";

// El borde de la orilla (bank-*) ocupa 3 px de piedra, 1 de contorno y 1 de
// remate oscuro: 5 px de margen dejan una zona de agua limpia donde recortar.
const BANK_SAFE = 5;
const NEAR_RANGE = 56;
const REFLECT_RANGE = 168;

const layouts = new WeakMap<MapDef, CaveLayout>();

function isTile(map: MapDef, x: number, y: number, name: string): boolean {
  const ch = map.ground[y]?.[x];
  if (ch === undefined) return false;
  return map.legend[ch]?.tile === name;
}

function isWater(map: MapDef, x: number, y: number): boolean {
  return isTile(map, x, y, "sewer");
}

function layoutOf(map: MapDef): CaveLayout {
  const cached = layouts.get(map);
  if (cached) return cached;
  const water: WaterSpot[] = [];
  const grates: GrateSpot[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (isWater(map, x, y)) {
        const insetL = isWater(map, x - 1, y) ? 0 : BANK_SAFE;
        const insetR = isWater(map, x + 1, y) ? 0 : BANK_SAFE;
        const insetT = isWater(map, x, y - 1) ? 0 : BANK_SAFE;
        const insetB = isWater(map, x, y + 1) ? 0 : BANK_SAFE;
        const w = TILE - insetL - insetR;
        const h = TILE - insetT - insetB;
        if (w > 0 && h > 0) {
          water.push({
            tx: x,
            ty: y,
            x: x * TILE + insetL,
            y: y * TILE + insetT,
            w,
            h,
          });
        }
      }
      if (isTile(map, x, y, "grate")) {
        const inner =
          isTile(map, x - 1, y, "grate") &&
          isTile(map, x + 1, y, "grate") &&
          isTile(map, x, y - 1, "grate") &&
          isTile(map, x, y + 1, "grate");
        grates.push({ tx: x, ty: y, inner });
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  const bridge =
    Number.isFinite(minX) && Number.isFinite(minY)
      ? {
          x: minX * TILE,
          y: minY * TILE,
          w: (maxX - minX + 1) * TILE,
          h: (maxY - minY + 1) * TILE,
        }
      : null;
  const layout = { water, grates, bridge };
  layouts.set(map, layout);
  return layout;
}

function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393);
  h = Math.imul(h ^ (y | 0), 668265263);
  h = Math.imul(h ^ (salt | 0), 1274126177);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function mod(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function visible(r: Rect, cx: number, cy: number): boolean {
  return r.x + r.w > cx && r.y + r.h > cy && r.x < cx + SCREEN_W && r.y < cy + SCREEN_H;
}

function distanceToRect(px: number, py: number, r: Rect): number {
  const dx = px < r.x ? r.x - px : px > r.x + r.w ? px - r.x - r.w : 0;
  const dy = py < r.y ? r.y - py : py > r.y + r.h ? py - r.y - r.h : 0;
  return Math.hypot(dx, dy);
}

/**
 * La IA Suprema sigue en pie mientras su encuentro real de la cueva siga
 * visible: ni `ia-boss` ni el acuerdo la han retirado y se cumple `requires`.
 */
export function cuevaAiActive(map: MapDef, s: GameState): boolean {
  if (map.id !== "cueva") return false;
  const spawn = map.spawns.find((v) => v.show === "ia-suprema");
  if (!spawn) return false;
  if (flag(s, "ia-boss") > 0) return false;
  if (flag(s, `agreement:${map.id}:${spawn.id}`) > 0) return false;
  if (spawn.flag && flag(s, spawn.flag) > 0) return false;
  if (spawn.requires && flag(s, spawn.requires) <= 0) return false;
  return true;
}

/** Distancia del grupo al puente de rejillas; 0 si pisa la rejilla. */
export function cuevaBridgeDistance(map: MapDef, group: CuevaGroup | null | undefined): number {
  const bridge = layoutOf(map).bridge;
  if (!bridge) return Infinity;
  if (!group || !Number.isFinite(group.x) || !Number.isFinite(group.y)) return Infinity;
  return distanceToRect(group.x, group.y, bridge);
}

function paint(ctx: Ctx, color: string, alpha: number, x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

/** Zona estrictamente de agua de una casilla, en coordenadas de mundo. */
export function cuevaWaterRects(map: MapDef): readonly CuevaWaterRect[] {
  return layoutOf(map).water;
}

/**
 * Rejillas secas: limpia los destellos húmedos de las rendijas y añade brillos
 * secos de hierro/llave sobre la rejilla. No pinta fuera de celdas `grate`.
 */
function drawDryGrates(
  ctx: Ctx,
  map: MapDef,
  cx: number,
  cy: number,
  prevStyle: Style,
  prevAlpha: number,
): void {
  const { grates } = layoutOf(map);
  for (const g of grates) {
    const cell = { x: g.tx * TILE, y: g.ty * TILE, w: TILE, h: TILE };
    if (!visible(cell, cx, cy)) continue;
    const px = cell.x - cx;
    const py = cell.y - cy;
    // Rendijas: cubre los glint cian (#206858/#50c8a0) que hacían parecer
    // mojada la rejilla. En el interior también las rendijas exteriores.
    paint(ctx, DARK, 1, px + 6, py + 2, 2, 5);
    paint(ctx, DARK, 1, px + 10, py + 2, 2, 5);
    paint(ctx, DARK, 1, px + 6, py + 10, 2, 4);
    paint(ctx, DARK, 1, px + 10, py + 10, 2, 4);
    if (g.inner) {
      paint(ctx, DARK, 1, px + 2, py + 2, 2, 11);
      paint(ctx, DARK, 1, px + 14, py + 2, 2, 11);
      paint(ctx, DARK, 1, px + 6, py + 7, 2, 1);
      paint(ctx, DARK, 1, px + 10, py + 7, 2, 1);
      paint(ctx, DARK, 1, px + 6, py + 14, 2, 2);
      paint(ctx, DARK, 1, px + 10, py + 14, 2, 2);
    }
    // Rejilla seca: hierro con brillo cálido y remaches espaciados. Nada de
    // destellos cian sobre el metal (eran los que lo hacían parecer mojado).
    const bars = g.inner ? [0, 4, 8, 12] : [4, 8, 12];
    for (const bx of bars) {
      paint(ctx, STONE_HI, 0.42, px + bx, py + 2, 1, 6);
      paint(ctx, STONE_HI, 0.42, px + bx, py + 10, 1, 4);
    }
    // Viga superior y central: filo seco y un remache cada dos casillas.
    paint(ctx, STONE_HI, 0.38, px + 0, py + 0, TILE, 1);
    paint(ctx, STONE_HI, 0.28, px + 0, py + 8, TILE, 1);
    if ((g.tx + g.ty) % 2 === 0) {
      paint(ctx, AMBER, 0.62, px + 1, py + 0, 2, 1);
      paint(ctx, STEEL_HI, 0.65, px + 9, py + 8, 2, 1);
    } else {
      paint(ctx, STEEL_HI, 0.65, px + 5, py + 0, 2, 1);
      paint(ctx, AMBER, 0.55, px + 13, py + 8, 2, 1);
    }
    // Sombra seca del canto inferior.
    paint(ctx, STONE_LO, 0.55, px + 0, py + 1, TILE, 1);
  }
  ctx.fillStyle = prevStyle;
  ctx.globalAlpha = prevAlpha;
}

/** Ondas y bordes mojados, siempre dentro del agua y congelados en F2. */
function drawWater(
  ctx: Ctx,
  layout: CaveLayout,
  cx: number,
  cy: number,
  time: number,
  near: number,
  reduced: boolean,
): void {
  const clock = reduced ? 0 : time;
  const moving = reduced ? 0 : Math.floor(clock * (4 + near * 3));
  const phase = Math.floor(near * 9);
  for (const spot of layout.water) {
    if (!visible(spot, cx, cy)) continue;
    const sx = spot.x - cx;
    const sy = spot.y - cy;
    const w = spot.w;
    const h = spot.h;
    // Unifica el agua bajo la textura animada para que los destellos de la IA
    // y las ondas propias se lean sin competir con el brillo de la base.
    paint(ctx, WATER, 0.3, sx, sy, w, h);
    // Borde mojado fijo: contorno interior y una cresta de espuma por casilla.
    // Mantiene la orilla legible aunque la animación esté detenida.
    paint(ctx, DARK, 0.28, sx, sy + h - 1, w, 1);
    paint(ctx, WAVE, 0.26, sx, sy + h - 2, w, 1);
    const crest = 1 + Math.floor(hash(spot.tx, spot.ty, 5) * Math.max(1, w - 5));
    paint(ctx, FOAM, 0.42, sx + crest, sy, 3, 1);
    // Ondas ambientales; cerca del puente hay más, más cortas y más vivas.
    const bridgeNear =
      layout.bridge === null
        ? 0
        : clamp(1 - distanceToRect(spot.x + w / 2, spot.y + h / 2, layout.bridge) / 72, 0, 1);
    const churn = clamp(near * (0.6 + 0.4 * bridgeNear), 0, 1);
    const count = churn > 0.55 && bridgeNear > 0.25 ? 3 : churn > 0.4 ? 2 : 1;
    const maxY = Math.max(1, h - 5);
    for (let i = 0; i < count; i++) {
      const seed = hash(spot.tx, spot.ty, i * 17 + 3);
      const ySeed = hash(spot.tx, spot.ty, i * 31 + 7);
      const len = clamp(
        Math.round((churn > 0.4 ? 3 : 5) + seed * (churn > 0.4 ? 3 : 4) - churn * 1.2),
        2,
        Math.max(2, w - 2),
      );
      const span = Math.max(1, w - 2 - len);
      const speed = i % 2 === 0 ? 1 : -1;
      const x = 1 + mod(Math.floor(seed * (span + 1)) + speed * moving + phase, span + 1);
      const y = 2 + Math.floor(ySeed * maxY);
      const bright = churn > 0.55 && i === 0 && !reduced;
      paint(ctx, bright ? FOAM : WAVE, bright ? 0.58 : 0.2 + churn * 0.26, sx + x, sy + y, len, 1);
      if (churn > 0.55 && i === 0) {
        paint(ctx, WAVE, 0.3, sx + Math.max(1, x - 1), sy + y + 1, Math.max(1, len - 2), 1);
      }
    }
    // Cerca del puente, ondas circulares discretas desde la orilla que mira al puente.
    if (layout.bridge !== null && near > 0.35 && bridgeNear > 0.22) {
      const bx = layout.bridge.x + layout.bridge.w / 2;
      const by = layout.bridge.y + layout.bridge.h / 2;
      const cwx = clamp(bx, spot.x + 2, spot.x + w - 3);
      const cwy = clamp(by, spot.y + 2, spot.y + h - 3);
      const step = reduced ? 0 : Math.floor(clock * 3);
      const rings = reduced ? 1 : 2;
      for (let j = 0; j < rings; j++) {
        const radius = 2 + mod(step + j * 2, 4) * 2;
        const alpha = (0.52 - j * 0.16) * clamp(near * 0.8 + 0.2, 0, 1);
        for (let a = 0; a < 32; a += 2) {
          const angle = (a / 32) * Math.PI * 2;
          const wx = Math.round(cwx + Math.cos(angle) * radius);
          const wy = Math.round(cwy + Math.sin(angle) * radius);
          if (wx <= spot.x || wx >= spot.x + w - 1) continue;
          if (wy <= spot.y || wy >= spot.y + h - 1) continue;
          paint(ctx, j === 0 ? FOAM : WAVE, alpha, wx - cx, wy - cy, 1, 1);
        }
      }
    }
  }
}

/** Reflejo de la IA Suprema recortado a las casillas de agua visibles. */
function drawAiReflection(
  ctx: Ctx,
  map: MapDef,
  s: GameState,
  layout: CaveLayout,
  cx: number,
  cy: number,
  time: number,
  reduced: boolean,
): void {
  if (!cuevaAiActive(map, s)) return;
  const spawn = map.spawns.find((v) => v.show === "ia-suprema");
  if (!spawn) return;
  const sourceX = spawn.x * TILE + TILE / 2;
  const sourceY = spawn.y * TILE + TILE - 8;
  const clock = reduced ? 0 : time;
  const step = reduced ? 0 : Math.floor(clock * 5);
  for (const spot of layout.water) {
    if (!visible(spot, cx, cy)) continue;
    const dist = distanceToRect(sourceX, sourceY, spot);
    if (dist >= REFLECT_RANGE) continue;
    const k = clamp(1 - dist / REFLECT_RANGE, 0, 1);
    if (k <= 0.06) continue;
    const sx = spot.x - cx;
    const sy = spot.y - cy;
    const w = spot.w;
    const h = spot.h;
    const pulse = reduced ? 1 : 0.86 + 0.14 * Math.sin(clock * 2.4 + spot.tx * 0.7 + spot.ty * 0.5);
    const alpha = clamp(0.24 + k * 0.7, 0, 0.9) * pulse;
    // Baño de luz cian sobre el agua (recortado a la casilla): da el volumen del
    // reflejo y se apaga con la distancia a la IA.
    paint(ctx, AI_CYAN, clamp((0.04 + k * 0.85) * pulse, 0, 0.48), sx, sy, w, h);
    // La luz entra desde el lado de la casilla que mira a la IA: los destellos
    // se anclan a esa orilla y se acortan al alejarse por el canal.
    const dir = sourceX >= spot.x + spot.w / 2 ? 1 : -1;
    const seed = hash(spot.tx, spot.ty, 23);
    const maxLen = Math.max(2, w - 4);
    const len = clamp(Math.round(maxLen * (0.34 + 0.58 * k) + seed * 2 - 1), 2, maxLen);
    const free = Math.max(0, w - 2 - len);
    const inward = mod(step * dir + spot.tx + spot.ty, 3) - 1;
    const anchor = dir > 0 ? w - 2 - len : 2;
    const x = sx + clamp(anchor + inward, 0, free);
    const ySeed = hash(spot.tx, spot.ty, 41);
    const maxY = Math.max(0, spot.h - 6);
    const y = sy + 2 + Math.floor(ySeed * (maxY + 1));
    paint(ctx, AI_CYAN, alpha, x, y, len, 1);
    const innerW = Math.max(1, Math.round(len * 0.6));
    const innerX = dir > 0 ? x + len - innerW : x;
    paint(ctx, AI_PALE, Math.min(0.9, alpha * 0.7), innerX, y + 1, innerW, 1);
    const coreW = Math.max(1, Math.round(len * 0.28));
    const coreX = dir > 0 ? x + len - coreW : x;
    paint(ctx, AI_WHITE, Math.min(0.92, alpha * 0.88), coreX, y, coreW, 1);
    if (seed > 0.45) {
      const tailX = dir > 0 ? x : x + len - 2;
      paint(ctx, AI_MAGENTA, Math.min(0.68, alpha * 0.55), tailX, y + 2, 2, 1);
    }
  }
}

/**
 * Capa V58 de la cueva. Se llama justo después de drawScenery en FieldScene y
 * usa la posición del grupo para modular las ondas del puente. Devuelve true si
 * es la cueva y tiene alguna capa que dibujar.
 */
export function drawCuevaArt(
  ctx: Ctx,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
  group?: CuevaGroup | null,
): boolean {
  if (map.id !== "cueva") return false;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return false;
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  const layout = layoutOf(map);
  if (!layout.water.length && !layout.grates.length) return false;
  const time = Number.isFinite(t) ? Math.max(0, t) : 0;
  const reduced = s.settings?.reducedMotion ?? false;
  const near =
    layout.bridge === null || !group || !Number.isFinite(group.x) || !Number.isFinite(group.y)
      ? 0
      : clamp(1 - distanceToRect(group.x, group.y, layout.bridge) / NEAR_RANGE, 0, 1);
  const prevStyle = ctx.fillStyle;
  const prevAlpha = ctx.globalAlpha;
  drawDryGrates(ctx, map, ox, oy, prevStyle, prevAlpha);
  drawWater(ctx, layout, ox, oy, time, near, reduced);
  drawAiReflection(ctx, map, s, layout, ox, oy, time, reduced);
  ctx.fillStyle = prevStyle;
  ctx.globalAlpha = prevAlpha;
  return true;
}
