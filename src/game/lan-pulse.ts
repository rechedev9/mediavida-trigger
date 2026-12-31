import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import type { GameState } from "./state";

type PulseState = "idle" | "closed" | "open" | "copy" | "trace" | "linked";

type Run = { readonly row: number; readonly start: number; readonly end: number };

type Layout = { readonly x: number; readonly runs: readonly Run[] };

type Pending = { readonly px: number; readonly py: number };

// El LED del bisel ocupa la misma celda en todas las variantes del monitor.
const LED_X = 12;
const LED_Y = 7;
// El PC 07 es el monitor desenchufado de la última fila (posición del final "Una silla más").
const PC07_X = 10;
const PC07_Y = 12;

const GREEN = "#58e8a8";
const GREEN_DIM = "#208860";
const AMBER = "#f88820";
const AMBER_DIM = "#a84810";
const LED_OFF = "#384060";
const CURSOR = "#f0f0f8";

// Reacción local del pisotón: misma marca de "hilo" en todos los CRT (salvo el PC 07).
const STOMP_WHITE = "#f0f0f8";
const THREAD_ROWS = [
  [1, 1],
  [1, 0],
  [1, 1],
  [1, 0],
  [1, 1],
  [1, 1],
] as const;
const STOMP_INK = [
  [STOMP_WHITE, GREEN],
  [GREEN, STOMP_WHITE],
  [AMBER, STOMP_WHITE],
  [STOMP_WHITE, GREEN],
] as const;

// Máscaras de píxeles libres dentro del cristal ('.' = se puede escribir, '#' = icono de V09).
// Los estados con icono usan el cristal interior de 8x6 (x local 4..11); desk-pc usa 10x6.
const MASKS: Record<PulseState, readonly string[]> = {
  idle: ["########..", "..........", "########..", "..........", "#######...", ".#........"],
  closed: ["##########", "##########", "##########", "##########", "##########", "##########"],
  open: ["########", "........", ".#######", "........", "######..", "........"],
  // El disquete ocupa todo el cristal: no se escribe encima del icono.
  copy: ["########", "########", "########", "########", "########", "########"],
  trace: [".####...", "#....#..", "#....#..", ".####...", "....##..", ".....##."],
  linked: ["..####..", ".#....#.", "#......#", "##....##", "##....##", "...####."],
};

function buildLayout(mask: readonly string[], x: number): Layout {
  const runs: Run[] = [];
  mask.forEach((row, y) => {
    let start = -1;
    for (let col = 0; col <= row.length; col++) {
      const free = row[col] === ".";
      if (free && start < 0) start = col;
      if (!free && start >= 0) {
        runs.push({ row: y, start, end: col - 1 });
        start = -1;
      }
    }
  });
  return { x, runs };
}

const LAYOUTS: Record<PulseState, Layout> = {
  idle: buildLayout(MASKS.idle, 3),
  closed: buildLayout(MASKS.closed, 4),
  open: buildLayout(MASKS.open, 4),
  copy: buildLayout(MASKS.copy, 4),
  trace: buildLayout(MASKS.trace, 4),
  linked: buildLayout(MASKS.linked, 4),
};

// Patrones de "palabras" de 1 px: bits a 1 son tinta y los huecos separan trazos.
const WORDS = [
  0b111, 0b101, 0b1101, 0b1011, 0b11101, 0b11011, 0b1001, 0b1111, 0b10101, 0b11001,
] as const;

function mod(value: number, size: number): number {
  return ((value % size) + size) % size;
}

/** Hash entero determinista: mismo puesto y fotograma dan siempre el mismo gesto. */
function rnd(x: number, y: number, round: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393);
  h = Math.imul(h ^ (y | 0), 668265263);
  h = Math.imul(h ^ (round | 0), 1274126177);
  h = Math.imul(h ^ (salt | 0), 1597334677);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function pixel(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function isOff(state: PulseState): boolean {
  return state === "closed";
}

function cadence(x: number, y: number, time: number, pc07: boolean) {
  const period = pc07 ? 5.2 : 4.2 + rnd(x, y, 0, 1) * 2.8;
  const writeFraction = pc07 ? 0.14 : 0.3 + rnd(x, y, 0, 2) * 0.32;
  const phase = rnd(x, y, 0, 3) * period;
  const shifted = time + phase;
  return {
    period,
    writeDuration: period * writeFraction,
    local: mod(shifted, period),
    round: Math.floor(shifted / period),
  };
}

function ledColor(
  state: PulseState,
  x: number,
  y: number,
  time: number,
  pc07: boolean,
  reduced: boolean,
): string {
  if (pc07) {
    const bright = state === "linked" ? GREEN : AMBER;
    const dim = state === "linked" ? GREEN_DIM : AMBER_DIM;
    if (reduced) return bright;
    // Doble latido corto y fase fija: el PC 07 se reconoce entre sus vecinos.
    const beat = mod(time + 0.19, 2.7);
    return beat < 0.16 || (beat > 0.32 && beat < 0.48) ? bright : dim;
  }
  if (isOff(state)) {
    if (reduced) return AMBER_DIM;
    const period = 4.2 + rnd(x, y, 0, 41) * 3.2;
    const beat = mod(time + rnd(x, y, 0, 42) * period, period);
    return beat < 0.18 + rnd(x, y, 0, 43) * 0.2 ? AMBER : LED_OFF;
  }
  if (state === "copy") {
    if (reduced) return GREEN;
    const period = 2.1 + rnd(x, y, 0, 44) * 2.3;
    const beat = mod(time + rnd(x, y, 0, 45) * period, period);
    return beat < 0.16 + rnd(x, y, 0, 46) * 0.18 ? GREEN : GREEN_DIM;
  }
  if (reduced) return GREEN;
  const c = cadence(x, y, time, false);
  return c.local < c.writeDuration ? GREEN : GREEN_DIM;
}

function inkLimits(state: PulseState, pc07: boolean) {
  if (pc07) return { maxInk: 2, maxRuns: 1 };
  switch (state) {
    case "idle":
      return { maxInk: 7, maxRuns: 2 };
    case "open":
      return { maxInk: 5, maxRuns: 1 };
    case "trace":
      return { maxInk: 4, maxRuns: 2 };
    case "linked":
      return { maxInk: 3, maxRuns: 1 };
    default:
      return { maxInk: 0, maxRuns: 0 };
  }
}

function planWriting(
  layout: Layout,
  x: number,
  y: number,
  round: number,
  maxInk: number,
  maxRuns: number,
): Pending[] {
  const runs = layout.runs;
  if (!runs.length || maxInk <= 0 || maxRuns <= 0) return [];
  const pending: Pending[] = [];
  const used = new Set<number>();
  let budget = maxInk;
  for (let slot = 0; slot < maxRuns && budget > 0; slot++) {
    let picked = -1;
    for (let attempt = 0; attempt < runs.length; attempt++) {
      const salt = slot * 19 + attempt * 7 + 1;
      const index = Math.floor(rnd(x, y, round, salt) * runs.length);
      if (!used.has(index)) {
        picked = index;
        break;
      }
    }
    if (picked < 0) continue;
    used.add(picked);
    const run = runs[picked];
    if (!run) continue;
    const length = run.end - run.start + 1;
    const offset = Math.floor(rnd(x, y, round, slot * 19 + 11) * length);
    const start = run.start + offset;
    const room = run.end - start + 1;
    const width = Math.min(room, budget, 5);
    if (width <= 0) continue;
    const word = WORDS[Math.floor(rnd(x, y, round, slot * 19 + 13) * WORDS.length)] ?? 0b111;
    const bits = word & ((1 << width) - 1);
    let added = 0;
    for (let i = 0; i < width; i++) {
      if ((bits >> (width - 1 - i)) & 1) {
        pending.push({ px: layout.x + start + i, py: 1 + run.row });
        added++;
      }
    }
    if (added === 0) {
      pending.push({ px: layout.x + start, py: 1 + run.row });
      added = 1;
    }
    budget -= added;
  }
  return pending;
}

function drawWriting(
  ctx: CanvasRenderingContext2D,
  state: PulseState,
  layout: Layout,
  left: number,
  top: number,
  x: number,
  y: number,
  time: number,
  pc07: boolean,
  reduced: boolean,
) {
  const limits = inkLimits(state, pc07);
  if (limits.maxInk <= 0 || !layout.runs.length) return;
  const ink = pc07 && state !== "linked" ? AMBER : GREEN;
  if (reduced) {
    // Fotograma fijo: una marca corta y legible sin parpadeo ni avance.
    const plan = planWriting(layout, x, y, 0, limits.maxInk, limits.maxRuns);
    for (const mark of plan.slice(0, 2)) pixel(ctx, left + mark.px, top + mark.py, ink);
    return;
  }
  const c = cadence(x, y, time, pc07);
  if (c.local >= c.writeDuration) return;
  const plan = planWriting(layout, x, y, c.round, limits.maxInk, limits.maxRuns);
  if (!plan.length) return;
  const progress = Math.min(1, c.local / (c.writeDuration * 0.72));
  const shown = Math.min(plan.length, Math.floor(progress * plan.length + 0.0001));
  for (let i = 0; i < shown; i++) {
    const mark = plan[i];
    if (mark) pixel(ctx, left + mark.px, top + mark.py, ink);
  }
  if (shown < plan.length) {
    const next = plan[shown];
    const blinkHz = 2.4 + rnd(x, y, 0, 7) * 1.6;
    const blink = Math.floor(time * blinkHz + rnd(x, y, 0, 8) * 4) % 2 === 0;
    if (next && blink) pixel(ctx, left + next.px, top + next.py, CURSOR);
  }
}

/**
 * Luces de bisel y escritura discreta de los monitores de la LAN.
 * Se dibuja después de los CRT: no toca los iconos de V09, no usa azar y
 * con movimiento reducido devuelve un fotograma estático reconocible.
 */
export function drawLanPulse(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (map.id !== "lan") return;
  const route = timeline(s);
  const linked = Boolean(s.flags.repaired && (route === "trace" || route === "copy"));
  const state: PulseState = linked ? "linked" : (route ?? "idle");
  const reduced = s.settings.reducedMotion;
  const time = Number.isFinite(t) ? t : 0;
  const layout = LAYOUTS[state];
  const rows = map.ground;
  for (let y = Math.floor(cy / TILE); y * TILE < cy + SCREEN_H; y++) {
    const row = rows[y];
    if (!row) continue;
    for (let x = Math.floor(cx / TILE); x * TILE < cx + SCREEN_W; x++) {
      if (row[x] !== "P") continue;
      const left = Math.round(x * TILE - cx);
      const top = Math.round(y * TILE - cy);
      const pc07 = x === PC07_X && y === PC07_Y;
      pixel(ctx, left + LED_X, top + LED_Y, ledColor(state, x, y, time, pc07, reduced));
      drawWriting(ctx, state, layout, left, top, x, y, time, pc07, reduced);
    }
  }
}

/**
 * Reacción visual de los CRT durante el pisotón de presentación del Gran Troll.
 * Mientras `remaining > 0`, todos los monitores visibles salvo el PC 07 muestran
 * a la vez la misma marca de hilo y un latido de LED; solo escribe en píxeles
 * libres del cristal, no usa azar y con movimiento reducido queda congelada.
 */
export function drawLanStomp(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
  remaining: number,
): boolean {
  if (map.id !== "lan") return false;
  if (!Number.isFinite(remaining) || remaining <= 0) return false;
  const route = timeline(s);
  const linked = Boolean(s.flags.repaired && (route === "trace" || route === "copy"));
  const state: PulseState = linked ? "linked" : (route ?? "idle");
  const mask = MASKS[state];
  const layout = LAYOUTS[state];
  const reduced = s.settings.reducedMotion;
  const clock = Number.isFinite(t) ? t : 0;
  const frame = reduced ? 0 : mod(Math.floor(clock * 20), 4);
  const led = frame % 2 === 0 ? STOMP_WHITE : GREEN;
  const inks: readonly string[] = STOMP_INK[frame] ?? [STOMP_WHITE, GREEN];
  const prevStyle = ctx.fillStyle;
  const width = mask[0]?.length ?? 0;
  const rows = map.ground;
  for (let y = Math.floor(cy / TILE); y * TILE < cy + SCREEN_H; y++) {
    const row = rows[y];
    if (!row) continue;
    for (let x = Math.floor(cx / TILE); x * TILE < cx + SCREEN_W; x++) {
      if (row[x] !== "P") continue;
      // El PC 07 está desenchufado: conserva intacta su señal propia.
      if (x === PC07_X && y === PC07_Y) continue;
      const left = Math.round(x * TILE - cx);
      const top = Math.round(y * TILE - cy);
      pixel(ctx, left + LED_X, top + LED_Y, led);
      for (let gy = 0; gy < mask.length; gy++) {
        const maskRow = mask[gy];
        if (!maskRow) continue;
        for (let dx = 0; dx < 2; dx++) {
          if (THREAD_ROWS[gy]?.[dx] !== 1) continue;
          const gx = layout.x + width - 2 + dx;
          if (maskRow[gx - layout.x] !== ".") continue;
          pixel(ctx, left + gx, top + 1 + gy, inks[dx] ?? STOMP_WHITE);
        }
      }
    }
  }
  ctx.fillStyle = prevStyle;
  return true;
}
