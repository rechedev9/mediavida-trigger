import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import type { Sheet } from "../engine/assets";
import { TILE } from "../engine/tilemap";
import type { GameState } from "./state";

// Tonos de la paleta de la LAN (art/src/tiles/lan.ts), igual que V44.
const SHADOW = "rgba(16, 8, 24, 0.3)";
const AMBER = "#f88820";
const GREEN = "#58e8a8";
const WHITE = "#f0f0f8";

type LightProfile = {
  color: string;
  core: string;
  floor: number;
  /** Opacidad máxima del borde iluminado del sprite; 0 si la fuente está apagada. */
  rimMax: number;
  standby?: boolean;
};

// Mismos estados que drawLanLight (lan-light.ts) sin modificar su módulo.
const STANDBY: LightProfile = {
  color: AMBER,
  core: AMBER,
  floor: 0.035,
  rimMax: 0,
  standby: true,
};
const LIVE: LightProfile = { color: GREEN, core: WHITE, floor: 0.11, rimMax: 0.34 };
const COPY: LightProfile = { color: AMBER, core: WHITE, floor: 0.085, rimMax: 0.3 };
const TRACE: LightProfile = { color: WHITE, core: WHITE, floor: 0.095, rimMax: 0.2 };
const LINKED: LightProfile = { color: GREEN, core: WHITE, floor: 0.12, rimMax: 0.35 };

function lightProfile(
  route: ReturnType<typeof timeline>,
  linked: boolean,
  t: number,
): LightProfile {
  if (linked) return LINKED;
  switch (route) {
    case "closed":
      return STANDBY;
    case "open":
      return LIVE;
    case "copy":
      return COPY;
    case "trace":
      return TRACE;
    default: {
      // El monitor original anima su texto a 3 fps; el borde lo acompaña sin saltos.
      const frame = ((Math.floor(t * 3) % 4) + 4) % 4;
      return {
        color: GREEN,
        core: WHITE,
        floor: 0.09 + frame * 0.0025,
        rimMax: 0.3 + frame * 0.012,
      };
    }
  }
}

/** Primera celda de suelo bajo la mesa; misma regla que V44. */
function floorBelow(ground: string[], x: number, y: number): number {
  for (let dy = 1; dy <= 3; dy++) {
    const cell = ground[y + dy]?.[x];
    if (cell === "." || cell === "f") return y + dy;
  }
  return -1;
}

type LanSource = {
  /** Centro del cristal del CRT en coordenadas de mundo. */
  sx: number;
  sy: number;
  /** Reflejo nítido sobre la mesa. */
  tableY: number;
  /** Charco de luz en el suelo, si existe. */
  poolY: number;
};

const sourceCache = new WeakMap<MapDef, readonly LanSource[]>();

function lightSources(map: MapDef): readonly LanSource[] {
  const cached = sourceCache.get(map);
  if (cached) return cached;
  const sources: LanSource[] = [];
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "P") continue;
      const fy = floorBelow(map.ground, x, y);
      sources.push({
        sx: x * TILE + TILE / 2,
        sy: y * TILE + 6,
        tableY: y * TILE + 10,
        poolY: fy < 0 ? Number.NaN : fy * TILE + 2,
      });
    }
  }
  sourceCache.set(map, sources);
  return sources;
}

/** Distancia del punto emisor al rectángulo del sprite (0 si cae dentro). */
function gapToRect(
  px: number,
  py: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number {
  const dx = px < left ? left - px : px > right ? px - right : 0;
  const dy = py < top ? top - py : py > bottom ? py - bottom : 0;
  return Math.hypot(dx, dy);
}

const LIGHT_RANGE = 18;

function hexRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** BGR555: cada canal queda en múltiplo de 8 (máximo 248). */
function bgr555(value: number): number {
  return Math.max(0, Math.min(248, Math.round(value / 8) * 8));
}

function rgbHex(r: number, g: number, b: number): string {
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

function hexByte(v: number): string {
  return bgr555(v).toString(16).padStart(2, "0");
}

function mixHex(a: string, b: string, k: number): [number, number, number] {
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  return [ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k];
}

export type ActorLight = {
  /** Dirección normalizada (pantalla/mundo, y hacia abajo) desde el actor al CRT. */
  dx: number;
  dy: number;
  color: string;
  alpha: number;
};

/**
 * Luz combinada que recibe un personaje de los CRT activos de la LAN.
 * Cada foco se queda con su máximo (sin sumar focos vecinos) y el resultado se
 * limita a la opacidad del perfil: dos monitores juntos no blanquean el sprite.
 */
export function lanActorLight(
  map: MapDef,
  s: GameState,
  actor: { x: number; y: number; width?: number; height?: number },
  t: number,
): ActorLight | undefined {
  if (map.id !== "lan") return undefined;
  const route = timeline(s);
  const linked = Boolean(s.flags.repaired) && (route === "trace" || route === "copy");
  const profile = lightProfile(route, linked, s.settings.reducedMotion ? 0 : t);
  if (profile.standby || profile.rimMax <= 0) return undefined;
  const width = actor.width ?? 16;
  const height = actor.height ?? 32;
  const left = actor.x - width / 2;
  const right = actor.x + width / 2;
  const top = actor.y - height;
  const bottom = actor.y;
  const cx = actor.x;
  const cy = actor.y - height / 2;
  const power = 0.75 + 0.25 * Math.min(1, profile.floor / 0.12);
  let maxWeight = 0;
  let totalWeight = 0;
  let vx = 0;
  let vy = 0;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const src of lightSources(map)) {
    let gap = gapToRect(src.sx, src.tableY, left, top, right, bottom);
    if (Number.isFinite(src.poolY)) {
      gap = Math.min(gap, gapToRect(src.sx, src.poolY, left, top, right, bottom));
    }
    if (gap >= LIGHT_RANGE) continue;
    const k = 1 - gap / LIGHT_RANGE;
    const near = k * k * (3 - 2 * k);
    const weight = near * power;
    if (weight <= 0.005) continue;
    const lx = src.sx - cx;
    const ly = src.sy - cy;
    const len = Math.hypot(lx, ly);
    const [r, g, b] = mixHex(profile.color, profile.core, near * 0.3);
    maxWeight = Math.max(maxWeight, weight);
    totalWeight += weight;
    vx += (len > 0 ? lx / len : 0) * weight;
    vy += (len > 0 ? ly / len : -1) * weight;
    red += r * weight;
    green += g * weight;
    blue += b * weight;
  }
  const alpha = profile.rimMax * maxWeight;
  if (totalWeight <= 0 || alpha < 0.012) return undefined;
  const len = Math.hypot(vx, vy);
  return {
    dx: len > 0 ? vx / len : 0,
    dy: len > 0 ? vy / len : -1,
    color: rgbHex(red / totalWeight, green / totalWeight, blue / totalWeight),
    alpha,
  };
}

// Máscaras de opacidad por fotograma, cacheadas por imagen (solo navegador).
type FrameRect = Sheet["frames"][number];
const maskCache = new WeakMap<object, Map<string, Uint8Array | null>>();

function frameMask(sheet: Sheet, rect: FrameRect): Uint8Array | null {
  if (typeof document === "undefined") return null;
  let frames = maskCache.get(sheet.image);
  if (!frames) {
    frames = new Map();
    maskCache.set(sheet.image, frames);
  }
  const key = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  if (frames.has(key)) return frames.get(key) ?? null;
  let mask: Uint8Array | null = null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = rect.w;
    canvas.height = rect.h;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (g) {
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet.image, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      const data = g.getImageData(0, 0, rect.w, rect.h).data;
      const next = new Uint8Array(rect.w * rect.h);
      for (let i = 0; i < next.length; i++) {
        next[i] = (data[i * 4 + 3] ?? 0) >= 128 ? 1 : 0;
      }
      mask = next;
    }
  } catch {
    mask = null;
  }
  frames.set(key, mask);
  return mask;
}

export type RimPixel = { x: number; y: number; weight: number };

/**
 * Píxeles opacos del borde del sprite que miran a la luz. Solo devuelve píxeles
 * del propio sprite (nunca fuera de su silueta): sin halo.
 */
export function rimPixels(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  dx: number,
  dy: number,
): RimPixel[] {
  const sx = Math.abs(dx) > 0.18 ? Math.sign(dx) : 0;
  const sy = Math.abs(dy) > 0.18 ? Math.sign(dy) : 0;
  if (sx === 0 && sy === 0) return [];
  const out: RimPixel[] = [];
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      let weight = 0;
      if (sx !== 0) {
        const nx = x + sx;
        if (nx < 0 || nx >= w || !mask[y * w + nx]) weight = Math.max(weight, ax);
      }
      if (sy !== 0) {
        const ny = y + sy;
        if (ny < 0 || ny >= h || !mask[ny * w + x]) weight = Math.max(weight, ay);
      }
      if (weight > 0) out.push({ x, y, weight });
    }
  }
  return out;
}

export function drawActorRim(
  ctx: CanvasRenderingContext2D,
  sheet: Sheet,
  frame: number,
  o: { x: number; y: number; flip?: boolean; alpha?: number; light: ActorLight },
): void {
  const rect = sheet.frames[frame % sheet.frames.length];
  if (!rect) return;
  const { light } = o;
  if (!(light.alpha > 0) || (light.dx === 0 && light.dy === 0)) return;
  const mask = frameMask(sheet, rect);
  if (!mask) return;
  const flip = o.flip === true;
  const pixels = rimPixels(mask, rect.w, rect.h, flip ? -light.dx : light.dx, light.dy);
  if (!pixels.length) return;
  const left = Math.round(o.x - rect.w / 2);
  const top = Math.round(o.y - rect.h);
  const prevStyle = ctx.fillStyle;
  const prevAlpha = ctx.globalAlpha;
  const baseAlpha = light.alpha * (o.alpha ?? 1);
  ctx.fillStyle = light.color;
  for (const p of pixels) {
    const px = left + (flip ? rect.w - 1 - p.x : p.x);
    ctx.globalAlpha = Math.min(1, baseAlpha * p.weight);
    ctx.fillRect(px, top + p.y, 1, 1);
  }
  ctx.fillStyle = prevStyle;
  ctx.globalAlpha = prevAlpha;
}

export type FootContact = {
  left: number;
  right: number;
  bottom: number;
  center: number;
  width: number;
};

/**
 * Ancla de la sombra en la fila más baja con píxeles opacos del fotograma actual:
 * el pie apoyado manda en cada paso y la sombra se refleja con `flip`.
 */
export function footContact(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  flip = false,
): FootContact | null {
  let bottom = -1;
  for (let y = h - 1; y >= 0 && bottom < 0; y--) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        bottom = y;
        break;
      }
    }
  }
  if (bottom < 0) return null;
  let left = w;
  let right = -1;
  for (let x = 0; x < w; x++) {
    if (!mask[bottom * w + x]) continue;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  if (right < 0) return null;
  if (flip) {
    const mirroredLeft = w - 1 - right;
    const mirroredRight = w - 1 - left;
    left = mirroredLeft;
    right = mirroredRight;
  }
  return { left, right, bottom, center: (left + right + 1) / 2, width: right - left + 1 };
}

export type ShadowRect = { x: number; y: number; w: number; h: number };

/** Geometría de la sombra de contacto anclada a los pies del fotograma. */
export function contactShadowRects(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  o: { x: number; y: number; flip?: boolean },
): ShadowRect[] {
  const foot = footContact(mask, w, h, o.flip === true);
  if (!foot) return [];
  const drawLeft = Math.round(o.x - w / 2);
  const drawTop = Math.round(o.y - h);
  const footCenter = drawLeft + foot.center;
  const shadowW = Math.max(6, Math.min(14, foot.width + 4));
  const left = Math.round(footCenter - shadowW / 2);
  const base = drawTop + foot.bottom + 1;
  return [
    { x: left + 2, y: base - 3, w: shadowW - 4, h: 1 },
    { x: left, y: base - 2, w: shadowW, h: 2 },
    { x: left + 2, y: base, w: shadowW - 4, h: 1 },
  ];
}

/** Sombra de contacto de un actor de la LAN; devuelve false si no hay máscara. */
export function drawLanContactShadow(
  ctx: CanvasRenderingContext2D,
  o: { sheet: Sheet; frame: number; x: number; y: number; flip?: boolean },
): boolean {
  const rect = o.sheet.frames[o.frame % o.sheet.frames.length];
  if (!rect) return false;
  const mask = frameMask(o.sheet, rect);
  if (!mask) return false;
  const rects = contactShadowRects(mask, rect.w, rect.h, o);
  if (!rects.length) return false;
  const prevStyle = ctx.fillStyle;
  ctx.fillStyle = SHADOW;
  for (const r of rects) ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = prevStyle;
  return true;
}
