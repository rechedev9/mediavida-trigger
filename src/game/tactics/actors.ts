import { ENEMIES } from "../../data/enemies";
import { PARTY } from "../../data/party";
import { getSheet, loadSheet, type Sheet } from "../../engine/assets";
import { drawBar, drawText, LINE_H, measureText, tagFrame } from "../../engine/gfx";
import { SCREEN_H, SCREEN_W } from "../../engine/screen";
import { bossSheet } from "../boss-damage";
import { partyPose } from "../sprites";
import type { Cell, Match, Unit } from "./types";

/** Tablero táctico: 16x9 casillas de 16 px con origen en (0, 32). */
const BOARD_X = 0;
const BOARD_Y = 32;
const TILE = 16;
/** Altura máxima de un sprite (dos casillas): los jefes grandes se reducen a esta caja. */
const MAX_SPRITE = TILE * 2;
const BAR_W = 12;
const BAR_GAP = 5;
const MARKER_GAP = 8;
const POPUP_GAP = 28;
const EDGE = 2;
const TROLL_SHEET = "enemies/gran-troll-tactical";
// Si la hoja táctica no está disponible, queda el sprite clásico precargado.
if (typeof Image !== "undefined") void loadSheet(TROLL_SHEET).catch(() => null);

const COLORS = {
  active: "#f8c060",
  activeDark: "#200c08",
  hpParty: "#58d858",
  hpEnemy: "#e85848",
  hpBack: "#302838",
  hit: "#ffffff",
  heal: "#80f090",
  shadow: "#100818",
  outline: "#181010",
  skin: "#f8d8b0",
  fallback: "#8888a8",
} as const;

type Moving = { key: string; position: Cell; anim: string };
type Hit = { key: string; amount: number };
type Entry = { unit: Unit; cell: Cell; movingAnim: string | null; order: number };
type Laid = { cx: number; top: number };

const PARTY_FALLBACK: Readonly<Record<string, readonly string[]>> = {
  "walk-down": ["idle-down"],
  "walk-up": ["idle-up", "idle-down"],
  "walk-side": ["idle-side", "idle-down"],
  "idle-up": ["idle-down"],
  "idle-side": ["idle-down"],
  attack: ["idle-side", "idle-down"],
  cast: ["idle-side", "idle-down"],
  hurt: ["idle-side", "idle-down"],
  "hurt-down": ["hurt", "idle-down"],
  ko: ["idle-down"],
  victory: ["idle-down"],
};

const ENEMY_FALLBACK: Readonly<Record<string, readonly string[]>> = {
  attack: ["idle"],
  hurt: ["idle"],
  cast: ["attack", "idle"],
  ko: ["hurt", "idle"],
  victory: ["idle"],
};

function isStill(time: number): boolean {
  return !Number.isFinite(time) || time <= 0;
}

function resolveTag(sheet: Sheet, wanted: string, side: Unit["side"]): string {
  if (sheet.tags.has(wanted)) return wanted;
  const candidates: string[] = [];
  if (side === "party") {
    if (wanted.startsWith("walk-")) candidates.push(`idle-${wanted.slice(5)}`);
    const mapped = PARTY_FALLBACK[wanted];
    if (mapped) candidates.push(...mapped);
    candidates.push("idle-down", "idle-side", "idle-up", "idle");
  } else {
    const mapped = ENEMY_FALLBACK[wanted];
    if (mapped) candidates.push(...mapped);
    if (wanted.startsWith("walk-") || wanted.startsWith("idle-")) candidates.push("idle");
    candidates.push("idle", "hurt", "attack");
  }
  for (const tag of candidates) if (sheet.tags.has(tag)) return tag;
  for (const tag of sheet.tags.keys()) return tag;
  return "";
}

function loops(tag: string): boolean {
  return tag.startsWith("idle") || tag.startsWith("walk");
}

function frameOf(sheet: Sheet, tag: string, time: number, still: boolean): number {
  if (!tag || sheet.frames.length === 0) return 0;
  const range = sheet.tags.get(tag);
  if (!range) return 0;
  if (still) return range.from;
  return tagFrame(sheet, tag, time, loops(tag));
}

function fitSize(w: number, h: number): [number, number] {
  const width = Math.max(1, w);
  const height = Math.max(1, h);
  if (width <= MAX_SPRITE && height <= MAX_SPRITE) {
    return [Math.round(width), Math.round(height)];
  }
  const scale = Math.min(MAX_SPRITE / width, MAX_SPRITE / height);
  return [
    Math.max(1, Math.min(MAX_SPRITE, Math.round(width * scale))),
    Math.max(1, Math.min(MAX_SPRITE, Math.round(height * scale))),
  ];
}

function fallbackLook(u: Unit): { color: string; size: [number, number] } {
  if (u.side === "party") {
    const def = PARTY.find((m) => m.id === u.id || m.id === u.key);
    return { color: def?.color ?? COLORS.fallback, size: [12, 26] };
  }
  const def = ENEMIES[u.id];
  if (def) return { color: def.color, size: [def.size[0], def.size[1]] };
  return { color: COLORS.fallback, size: [24, 24] };
}

function drawShadow(ctx: CanvasRenderingContext2D, cx: number, feet: number, troll: boolean): void {
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = COLORS.shadow;
  const radius = troll ? 12 : 5;
  ctx.fillRect(cx - radius, feet - 2, radius * 2, 2);
  ctx.fillRect(cx - radius + 2, feet - 3, radius * 2 - 4, 1);
  if (troll) ctx.fillRect(cx - 9, feet, 18, 1);
  ctx.globalAlpha = 1;
}

function drawMarker(ctx: CanvasRenderingContext2D, cx: number, y: number, below: boolean): void {
  const dir = below ? -1 : 1;
  ctx.fillStyle = COLORS.activeDark;
  ctx.fillRect(cx - 4, below ? y : y - 1, 9, 2);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = COLORS.activeDark;
    ctx.fillRect(cx - 4 + i, y + dir * (1 + i), 9 - i * 2, 1);
    ctx.fillStyle = COLORS.active;
    ctx.fillRect(cx - 3 + i, y + dir * i, 7 - i * 2, 1);
  }
}

function drawFallback(
  ctx: CanvasRenderingContext2D,
  u: Unit,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = COLORS.outline;
  ctx.fillRect(dx - 1, dy - 1, dw + 2, dh + 2);
  ctx.fillStyle = color;
  ctx.fillRect(dx, dy, dw, dh);
  ctx.fillStyle = COLORS.skin;
  if (u.side === "party") {
    ctx.fillRect(dx + 2, dy + 2, Math.max(1, dw - 4), Math.max(1, Math.min(8, Math.floor(dh / 3))));
  } else {
    ctx.fillRect(
      dx + Math.floor(dw / 4),
      dy + Math.floor(dh / 4),
      Math.max(1, Math.floor(dw / 2)),
      Math.max(1, Math.floor(dh / 3)),
    );
  }
  ctx.globalAlpha = 1;
}

/** Cifra de daño anclada a la casilla vigente y siempre dentro de la pantalla. */
function drawHit(ctx: CanvasRenderingContext2D, pose: Laid, amount: number): void {
  const text = amount < 0 ? `+${Math.round(-amount)}` : String(Math.round(amount));
  const width = measureText(text);
  const maxX = Math.max(EDGE, SCREEN_W - width - EDGE - 1);
  const x = Math.max(EDGE, Math.min(maxX, Math.round(pose.cx - width / 2)));
  const maxY = Math.max(EDGE, SCREEN_H - LINE_H - EDGE - 1);
  const y = Math.max(BOARD_Y, Math.min(maxY, Math.round(pose.top - POPUP_GAP)));
  drawText(ctx, text, { x, y, color: amount < 0 ? COLORS.heal : COLORS.hit });
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  u: Unit,
  entry: Entry,
  cx: number,
  feet: number,
  time: number,
  still: boolean,
  impact: Hit | undefined,
  active: boolean,
  inFront: boolean,
): Laid {
  const troll = u.id === "gran-troll";
  const wanted =
    (troll && impact && impact.amount > 0 && !still ? "hurt" : entry.movingAnim) ??
    (u.side === "party" ? partyPose(u, "down", impact?.amount) : u.hp <= 0 ? "hurt" : "idle");
  const sheetId = `${u.side === "party" ? "chars" : "enemies"}/${u.id}`;
  const tactical = troll ? getSheet(TROLL_SHEET) : null;
  // Sin JSON, el cargador entrega la tira completa como un único fotograma.
  const base =
    tactical?.w === 32 && tactical.h === 32 && tactical.tags.has("idle") ? TROLL_SHEET : sheetId;
  const sheet = getSheet(u.side === "enemy" ? bossSheet(base, u) : base);
  const blink = !still && impact !== undefined && Math.floor(time * 20) % 2 === 0;
  const alpha = blink ? (troll ? 0.8 : 0.45) : u.hp <= 0 ? 0.55 : 1;
  let dw = 12;
  let dh = 26;
  let top = feet - dh;
  let spriteDrawn = false;

  if (sheet && sheet.frames.length > 0) {
    const tag = resolveTag(sheet, wanted, u.side);
    const frame = frameOf(sheet, tag, time, still);
    const rect =
      sheet.frames[((frame % sheet.frames.length) + sheet.frames.length) % sheet.frames.length];
    if (rect) {
      [dw, dh] = fitSize(rect.w, rect.h);
      const dx = Math.round(cx - dw / 2);
      const dy = Math.round(feet - dh);
      top = dy;
      drawShadow(ctx, cx, feet, troll);
      ctx.globalAlpha = alpha;
      ctx.drawImage(sheet.image, rect.x, rect.y, rect.w, rect.h, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
      spriteDrawn = true;
    }
  }

  if (!spriteDrawn) {
    const look = fallbackLook(u);
    [dw, dh] = fitSize(look.size[0], look.size[1]);
    const dx = Math.round(cx - dw / 2);
    const dy = Math.round(feet - dh);
    top = dy;
    drawShadow(ctx, cx, feet, troll);
    drawFallback(ctx, u, dx, dy, dw, dh, look.color, alpha);
  }

  const ratio = u.maxHp > 0 && Number.isFinite(u.hp / u.maxHp) ? u.hp / u.maxHp : 0;
  // En la casilla inmediatamente inferior, la barra atravesaría los ojos del jefe.
  const below = inFront && feet + 13 < BOARD_Y + 9 * TILE;
  drawBar(ctx, {
    x: Math.round(cx - BAR_W / 2),
    y: below ? feet + 1 : Math.round(top - BAR_GAP),
    w: BAR_W,
    value: Math.max(0, Math.min(1, ratio)),
    color: u.side === "party" ? COLORS.hpParty : COLORS.hpEnemy,
    back: COLORS.hpBack,
  });

  if (active && u.hp > 0) {
    const bob = still ? 0 : Math.floor(time * 4) % 2;
    drawMarker(
      ctx,
      cx,
      below ? feet + 11 + bob : Math.round(top - BAR_GAP - MARKER_GAP) - bob,
      below,
    );
  }

  return { cx, top };
}

function lateralOffset(m: Match, cell: Cell, boss: Cell | undefined): number {
  if (!boss || cell.y !== boss.y) return 0;
  const side = cell.x - boss.x;
  const outer = cell.x + side;
  if (
    Math.abs(side) !== 1 ||
    outer < m.board.left ||
    outer >= m.board.left + m.board.width ||
    m.units.some((u) => u.x === outer && u.y === cell.y)
  )
    return 0;
  return side === 1 ? 5 : -3;
}

/**
 * Dibuja las unidades del encuentro sobre el tablero táctico (x 0, y 32, 16x9 casillas de 16 px).
 * Reutiliza los sprites de Aseprite (`chars/<id>` y `enemies/<id>`), reduce los demasiado grandes
 * (jefes), dibuja barras de PV, marca la unidad activa (`order[0]`) y muestra el daño de `hit`.
 * Con `time <= 0` (o no finito) no hay animación, vaivén ni parpadeo: movimiento reducido.
 * No dibuja fondo, tablero ni otras interfaces y no modifica `m`.
 */
export function drawUnits(
  ctx: CanvasRenderingContext2D,
  m: Match,
  time: number,
  moving?: Moving,
  hit?: Hit,
  others: readonly Hit[] = [],
): void {
  const still = isStill(time);
  const t = still ? 0 : time;
  const impacts = [...(hit ? [hit] : []), ...others].filter((entry) =>
    Number.isFinite(entry.amount),
  );
  const entries: Entry[] = m.units.map((unit, order) => {
    const isMoving = moving !== undefined && moving.key === unit.key;
    return {
      unit,
      cell: isMoving ? moving.position : { x: unit.x, y: unit.y },
      movingAnim: isMoving ? moving.anim : null,
      order,
    };
  });
  const boss = entries.find((e) => e.unit.id === "gran-troll");
  entries.sort(
    (a, b) => a.cell.y - b.cell.y || Number(b === boss) - Number(a === boss) || a.order - b.order,
  );

  const laid = new Map<string, Laid>();
  const activeKey = m.order[0];
  for (const entry of entries) {
    const u = entry.unit;
    const offset = u.side === "party" ? lateralOffset(m, entry.cell, boss?.cell) : 0;
    const sx = BOARD_X + (entry.cell.x - m.board.left) * TILE + TILE / 2;
    const sy = BOARD_Y + (entry.cell.y - m.board.top) * TILE + TILE;
    const pose = drawUnit(
      ctx,
      u,
      entry,
      Math.round(sx) + offset,
      Math.round(sy),
      t,
      still,
      impacts.find((impact) => impact.key === u.key),
      activeKey !== undefined && activeKey === u.key,
      !!boss && Math.abs(entry.cell.x - boss.cell.x) < 1 && entry.cell.y === boss.cell.y + 1,
    );
    laid.set(u.key, pose);
  }

  for (const entry of impacts) {
    const pose = laid.get(entry.key);
    if (pose) drawHit(ctx, pose, entry.amount);
  }
}

/** El rostro del Troll ocupa la mitad superior; a sus pies puede haber otro actor. */
drawUnits.focus = (ctx: CanvasRenderingContext2D, m: Match, cell: Cell): void => {
  const target = m.units.find((u) => u.hp > 0 && u.x === cell.x && u.y === cell.y);
  const boss = m.units.find((u) => u.id === "gran-troll");
  const troll = target !== undefined && target === boss;
  const offset = target?.side === "party" ? lateralOffset(m, cell, boss) : 0;
  const x = BOARD_X + (cell.x - m.board.left) * TILE + offset;
  const y = BOARD_Y + (cell.y - m.board.top) * TILE;
  ctx.strokeStyle = "#ffe5a0";
  if (troll && y > BOARD_Y) {
    ctx.strokeRect(x - 2.5, y - TILE + 0.5, 15, 15);
  } else {
    ctx.strokeRect(x + 0.5, y + 0.5, 15, 15);
  }
};
