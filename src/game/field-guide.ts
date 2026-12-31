import type { MapDef, SpawnDef } from "../data/map-types";
import { LAN_OPTIONAL_PC } from "../data/maps/lan";
import { drawText, drawWindow, LINE_H, measureText, wrapText } from "../engine/gfx";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import type { GameState } from "./state";

/** Radio en píxeles del mundo que dispara un encuentro al acercarse a un spawn. */
export const ENCOUNTER_RADIUS = 22;
/** Margen extra para que la ruta guiada no roce el borde del radio enemigo. */
export const ROUTE_CLEARANCE = 4;
/** Opacidad del cartel de zona cuando hay un diálogo abierto encima. */
export const BANNER_TALK_ALPHA = 0.25;
export const GUIDE_CONTROLS = "Flechas/WASD: mover  Z: hablar  C: menú";
export const RETREAT_NOTICE_TEXT = "Te apartas del Troll. Aléjate o pulsa Z para volver a hablar.";
export const ENCOUNTER_RADIUS_COLOR = "rgba(232,80,72,0.72)";
export const ROUTE_COLOR = "#58e8a8";
const GUIDE_PANEL = { x: 4, w: 248, bottom: 194, padX: 6, padY: 4 } as const;

export type GuideRect = { x: number; y: number; w: number; h: number };
export type GuidePoint = { x: number; y: number };
export type GuideText = { text: string; color: string };
export type GuideTarget = {
  kind: "pc" | "npc" | "place";
  tileX: number;
  tileY: number;
  label?: string;
};
type GuideOptionalPc = { tileX: number; tileY: number; standX: number; standY: number };
export type GuidePlan = {
  controls: GuideText;
  objective: GuideText;
  optional: GuideText | null;
  target: GuideTarget | null;
  optionalPc: GuideOptionalPc | null;
};

const TEXT_COLOR = "#f8f8f8";
const ACCENT_COLOR = "#f8c060";
const MUTED_COLOR = "#a8a0b8";

/**
 * Pistas de exploración para la demo de la LAN y la Plaza. Devuelve null cuando
 * no toca orientar (introducción pendiente u objetivo ya cumplido) para no
 * tapar el mapa ni el HUD. No lee la URL, no usa azar y no muta el estado.
 */
export function guidePlan(state: GameState, map: MapDef, pcAvailable: boolean): GuidePlan | null {
  const f = state.flags;
  const controls: GuideText = { text: GUIDE_CONTROLS, color: MUTED_COLOR };
  if (map.id === "plaza") {
    if (!f.stiles) return null;
    if (!f.tute) {
      const tute = map.npcs.find((npc) => npc.id === "tute07011988");
      return {
        controls,
        objective: { text: "Objetivo: tute07011988, al noroeste.", color: TEXT_COLOR },
        optional: null,
        target: tute ? { kind: "npc", tileX: tute.x, tileY: tute.y } : null,
        optionalPc: null,
      };
    }
    if (!f.portal1) {
      const vitrina = map.npcs.find((npc) => npc.id === "vitrina");
      return {
        controls,
        objective: { text: "Visita la vitrina de la Sede (norte).", color: TEXT_COLOR },
        optional: null,
        target: vitrina ? { kind: "place", tileX: vitrina.x, tileY: vitrina.y } : null,
        optionalPc: null,
      };
    }
    return null;
  }
  if (map.id === "lan") {
    if (!f["lan-intro"]) return null;
    if (f["lan-boss"]) {
      if (f["timeline-pending"] && !f.timeline) {
        const mod = map.npcs.find((npc) => npc.id === "viejo-mod");
        return {
          controls,
          objective: { text: "Habla con el Viejo Mod.", color: TEXT_COLOR },
          optional: null,
          target: mod ? { kind: "npc", tileX: mod.x, tileY: mod.y } : null,
          optionalPc: null,
        };
      }
      return null;
    }
    const proof = (f["lan-proof"] ?? 0) > 0;
    const optional = !proof && pcAvailable;
    const optionalPc: GuideOptionalPc | null = optional
      ? {
          tileX: LAN_OPTIONAL_PC.tileX,
          tileY: LAN_OPTIONAL_PC.tileY,
          standX: LAN_OPTIONAL_PC.standX,
          standY: LAN_OPTIONAL_PC.standY,
        }
      : null;
    return {
      controls,
      objective: {
        text: proof
          ? "Prueba lista: habla con el Gran Troll."
          : "Objetivo: habla con el Gran Troll.",
        color: TEXT_COLOR,
      },
      optional: optional
        ? { text: "PC opcional: registro (fondo izq.)", color: ACCENT_COLOR }
        : null,
      target: optionalPc
        ? {
            kind: "pc",
            tileX: optionalPc.tileX,
            tileY: optionalPc.tileY,
            label: LAN_OPTIONAL_PC.label,
          }
        : null,
      optionalPc,
    };
  }
  return null;
}

export function guideLines(plan: GuidePlan): GuideText[] {
  return plan.optional
    ? [plan.objective, plan.optional, plan.controls]
    : [plan.objective, plan.controls];
}

/** Panel inferior de pistas: termina antes del aviso de interacción (y=198). */
export function guidePanelRect(lineCount: number): GuideRect {
  const count = Math.max(1, Math.min(3, Number.isFinite(lineCount) ? Math.trunc(lineCount) : 1));
  const h = count * LINE_H + GUIDE_PANEL.padY * 2;
  return { x: GUIDE_PANEL.x, y: GUIDE_PANEL.bottom - h, w: GUIDE_PANEL.w, h };
}

export function drawGuidePanel(
  ctx: CanvasRenderingContext2D,
  lines: readonly GuideText[],
): GuideRect {
  const rect = guidePanelRect(lines.length);
  drawWindow(ctx, rect);
  const x = rect.x + GUIDE_PANEL.padX;
  lines.forEach((line, i) => {
    drawText(ctx, line.text, {
      x,
      y: rect.y + GUIDE_PANEL.padY + i * LINE_H,
      color: line.color,
    });
  });
  return rect;
}

function noticeLines(text: string = RETREAT_NOTICE_TEXT): string[] {
  return wrapText(text, GUIDE_PANEL.w - GUIDE_PANEL.padX * 2);
}

export function noticeRect(lines: readonly string[] = noticeLines()): GuideRect {
  const h = Math.max(1, lines.length) * LINE_H + GUIDE_PANEL.padY * 2;
  return { x: GUIDE_PANEL.x, y: 36, w: GUIDE_PANEL.w, h };
}

export function drawNotice(
  ctx: CanvasRenderingContext2D,
  text: string = RETREAT_NOTICE_TEXT,
): GuideRect {
  const lines = noticeLines(text);
  const rect = noticeRect(lines);
  drawWindow(ctx, rect);
  lines.forEach((line, i) => {
    drawText(ctx, line, {
      x: rect.x + GUIDE_PANEL.padX,
      y: rect.y + GUIDE_PANEL.padY + i * LINE_H,
      color: TEXT_COLOR,
    });
  });
  return rect;
}

export function bannerAlpha(banner: number, talking: boolean): number {
  const base = Math.min(1, Math.max(0, banner) * 2);
  return base * (talking ? BANNER_TALK_ALPHA : 1);
}

/** Píxeles de la circunferencia discontinua del radio de encuentro, en pantalla. */
export function encounterRingPoints(
  cx: number,
  cy: number,
  radius: number = ENCOUNTER_RADIUS,
): GuidePoint[] {
  const points: GuidePoint[] = [];
  const seen = new Set<string>();
  const samples = 96;
  for (let i = 0; i < samples; i++) {
    // Trazo discontinuo determinista: dos muestras encendidas y dos apagadas.
    if (i % 4 >= 2) continue;
    const angle = (i / samples) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(angle) * radius);
    const y = Math.round(cy + Math.sin(angle) * radius);
    if (x < 0 || y < 0 || x >= SCREEN_W || y >= SCREEN_H) continue;
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    points.push({ x, y });
  }
  return points;
}

/** Marca en el suelo el radio de cada encuentro activo para poder rodearlo. */
export function drawEncounterRadii(
  ctx: CanvasRenderingContext2D,
  spawns: readonly Pick<SpawnDef, "x" | "y">[],
  camX: number,
  camY: number,
): boolean {
  const previous = ctx.fillStyle;
  let drew = false;
  for (const s of spawns) {
    const cx = s.x * TILE + TILE / 2 - camX;
    const cy = s.y * TILE + TILE - camY;
    if (
      cx + ENCOUNTER_RADIUS < 0 ||
      cx - ENCOUNTER_RADIUS >= SCREEN_W ||
      cy + ENCOUNTER_RADIUS < 0 ||
      cy - ENCOUNTER_RADIUS >= SCREEN_H
    ) {
      continue;
    }
    const points = encounterRingPoints(cx, cy);
    if (points.length === 0) continue;
    ctx.fillStyle = ENCOUNTER_RADIUS_COLOR;
    for (const p of points) ctx.fillRect(p.x, p.y, 1, 1);
    drew = true;
  }
  if (drew) ctx.fillStyle = previous;
  return drew;
}

/** Dibuja la ruta guiada como puntos discretos sobre casillas transitables. */
export function drawGuideRoute(
  ctx: CanvasRenderingContext2D,
  path: readonly GuidePoint[],
  camX: number,
  camY: number,
): void {
  const previous = ctx.fillStyle;
  let drew = false;
  for (const p of path) {
    const cx = Math.round((p.x + 0.5) * TILE - camX);
    const cy = Math.round((p.y + 1) * TILE - camY);
    if (cx < 2 || cy < 2 || cx > SCREEN_W - 2 || cy > SCREEN_H - 2) continue;
    ctx.fillStyle = "rgba(8,8,16,0.65)";
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.fillStyle = ROUTE_COLOR;
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
    drew = true;
  }
  if (drew) ctx.fillStyle = previous;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Señala el objetivo de exploración: marco y etiqueta sobre el PC opcional o
 * una flecha discreta sobre el siguiente personaje/lugar. No usa animación.
 */
export function drawGuideTarget(
  ctx: CanvasRenderingContext2D,
  target: GuideTarget,
  camX: number,
  camY: number,
): void {
  const previous = ctx.fillStyle;
  const px = target.tileX * TILE - camX;
  const py = target.tileY * TILE - camY;
  if (target.kind === "pc") {
    if (px < 0 || py < 0 || px + TILE > SCREEN_W || py + TILE > SCREEN_H) return;
    const len = 4;
    const color = ACCENT_COLOR;
    ctx.fillStyle = color;
    ctx.fillRect(px + 1, py + 1, len, 1);
    ctx.fillRect(px + 1, py + 1, 1, len);
    ctx.fillRect(px + TILE - 1 - len, py + 1, len, 1);
    ctx.fillRect(px + TILE - 2, py + 1, 1, len);
    ctx.fillRect(px + 1, py + TILE - 2, len, 1);
    ctx.fillRect(px + 1, py + TILE - 1 - len, 1, len);
    ctx.fillRect(px + TILE - 1 - len, py + TILE - 2, len, 1);
    ctx.fillRect(px + TILE - 2, py + TILE - 1 - len, 1, len);
    const label = target.label ?? "PC opcional";
    const w = measureText(label) + 10;
    const x = clamp(Math.round(px + TILE / 2 - w / 2), 2, SCREEN_W - 2 - w);
    const y = clamp(py - 18, 2, SCREEN_H - 2 - 14);
    drawWindow(ctx, { x, y, w, h: 14 });
    drawText(ctx, label, { x: x + 5, y: y + 1, color });
    ctx.fillStyle = previous;
    return;
  }
  const cx = target.tileX * TILE + TILE / 2 - camX;
  const ay = py - 8;
  if (cx < 3 || cx > SCREEN_W - 3 || ay < 0 || ay + 4 >= SCREEN_H) return;
  // Sombra y triángulo hacia abajo sobre el objetivo.
  ctx.fillStyle = "rgba(8,8,16,0.7)";
  ctx.fillRect(cx - 3, ay + 1, 7, 1);
  ctx.fillRect(cx - 2, ay + 2, 5, 1);
  ctx.fillRect(cx - 1, ay + 3, 3, 1);
  ctx.fillRect(cx, ay + 4, 1, 1);
  ctx.fillStyle = ACCENT_COLOR;
  ctx.fillRect(cx - 3, ay, 7, 1);
  ctx.fillRect(cx - 2, ay + 1, 5, 1);
  ctx.fillRect(cx - 1, ay + 2, 3, 1);
  ctx.fillRect(cx, ay + 3, 1, 1);
  ctx.fillStyle = previous;
}

export type GuidePathOptions = {
  width: number;
  height: number;
  from: GuidePoint;
  to: GuidePoint;
  blocked: (x: number, y: number) => boolean;
};

/**
 * Búsqueda en anchura determinista (izquierda, abajo, arriba, derecha) sobre
 * casillas. Devuelve las casillas desde el primer paso hasta el destino, sin
 * incluir la casilla de origen, o null si no hay paso. No consume azar.
 */
export function findGuidePath(o: GuidePathOptions): GuidePoint[] | null {
  const { width, height, from, to, blocked } = o;
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height;
  const passable = (x: number, y: number): boolean =>
    inside(x, y) && ((x === from.x && y === from.y) || !blocked(x, y));
  if (!passable(from.x, from.y) || !passable(to.x, to.y)) return null;
  if (from.x === to.x && from.y === to.y) return [];
  const start = from.y * width + from.x;
  const goal = to.y * width + to.x;
  const prev = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  prev[start] = start;
  const dirs = [
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 0],
  ] as const;
  while (head < tail) {
    const cur = queue[head++] ?? 0;
    if (cur === goal) break;
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!passable(nx, ny)) continue;
      const idx = ny * width + nx;
      if (prev[idx] !== -1) continue;
      prev[idx] = cur;
      queue[tail++] = idx;
    }
  }
  if (prev[goal] === -1) return null;
  const path: GuidePoint[] = [];
  let cur = goal;
  while (cur !== start) {
    path.push({ x: cur % width, y: Math.floor(cur / width) });
    const parent = prev[cur];
    if (parent === undefined || parent < 0) return null;
    cur = parent;
  }
  return path.toReversed();
}
