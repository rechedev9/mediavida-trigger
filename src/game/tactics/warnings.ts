import { drawText, measureText } from "../../engine/gfx";
import type { Cell, Intent, Match, Unit } from "./types";
import { same } from "./types";
import { displayName } from "./ribbon";

/** Origen en pantalla del tablero táctico (16x9 casillas de 16 px). */
const BOARD_X = 0;
const BOARD_Y = 32;
const CELL_SIZE = 16;

const HEADER_TEXT_X = 11;
const HEADER_TEXT_Y = 18;
const HEADER_ICON_X = 3;
const HEADER_ICON_Y = 21;
const HEADER_MAX_WIDTH = 256 - HEADER_TEXT_X - 4;

const DIRECT_COLOR = "#ff8a5c";
const AREA_COLOR = "#ffd166";
const ICON_BACK = "#181010";
const AREA_NAME = "zona peligrosa";

type Warning = {
  intent: Intent;
  actor: Unit;
  target: Unit | null;
  area: boolean;
};

function insideBoard(m: Match, cell: Cell): boolean {
  const b = m.board;
  return (
    cell.x >= b.left && cell.x < b.left + b.width && cell.y >= b.top && cell.y < b.top + b.height
  );
}

function cellOrigin(m: Match, cell: Cell): { x: number; y: number } {
  return {
    x: BOARD_X + (cell.x - m.board.left) * CELL_SIZE,
    y: BOARD_Y + (cell.y - m.board.top) * CELL_SIZE,
  };
}

function collectWarnings(m: Match): Warning[] {
  const out: Warning[] = [];
  for (const intent of m.intents) {
    const actor = m.units.find((u) => u.key === intent.actor);
    if (!actor || actor.hp <= 0) continue;
    const target =
      intent.target === null ? null : (m.units.find((u) => u.key === intent.target) ?? null);
    out.push({ intent, actor, target, area: intent.target === null });
  }
  return out;
}

function drawDirectMarker(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.fillStyle = DIRECT_COLOR;
  // Esquinas sólidas: el golpe directo se reconoce por su forma, no solo por el color.
  ctx.fillRect(cx, cy, 4, 1);
  ctx.fillRect(cx, cy + 1, 1, 3);
  ctx.fillRect(cx + 12, cy, 4, 1);
  ctx.fillRect(cx + 15, cy + 1, 1, 3);
  ctx.fillRect(cx, cy + 15, 4, 1);
  ctx.fillRect(cx, cy + 12, 1, 3);
  ctx.fillRect(cx + 12, cy + 15, 4, 1);
  ctx.fillRect(cx + 15, cy + 12, 1, 3);
  // Cruz central de objetivo.
  ctx.fillRect(cx + 7, cy + 7, 2, 2);
  ctx.fillRect(cx + 7, cy + 5, 2, 1);
  ctx.fillRect(cx + 7, cy + 10, 2, 1);
  ctx.fillRect(cx + 5, cy + 7, 1, 2);
  ctx.fillRect(cx + 10, cy + 7, 1, 2);
}

function drawAreaCell(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.fillStyle = AREA_COLOR;
  // Borde punteado y trama diagonal: legible en gris y distinto del objetivo directo.
  for (let i = 0; i < CELL_SIZE; i += 4) {
    ctx.fillRect(cx + i, cy, 1, 1);
    ctx.fillRect(cx + i, cy + 15, 1, 1);
  }
  for (let i = 2; i < CELL_SIZE; i += 4) {
    ctx.fillRect(cx, cy + i, 1, 1);
    ctx.fillRect(cx + 15, cy + i, 1, 1);
  }
  for (let k = 2; k <= 26; k += 4) {
    for (let px = 1; px < 15; px += 2) {
      const py = k - px;
      if (py >= 1 && py < 15) ctx.fillRect(cx + px, cy + py, 1, 1);
    }
  }
}

function drawDirectIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = ICON_BACK;
  ctx.fillRect(x, y, 5, 5);
  ctx.fillStyle = DIRECT_COLOR;
  ctx.fillRect(x + 1, y + 1, 1, 1);
  ctx.fillRect(x + 3, y + 1, 1, 1);
  ctx.fillRect(x + 2, y + 2, 1, 1);
  ctx.fillRect(x + 1, y + 3, 1, 1);
  ctx.fillRect(x + 3, y + 3, 1, 1);
}

function drawAreaIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = ICON_BACK;
  ctx.fillRect(x, y, 5, 5);
  ctx.fillStyle = AREA_COLOR;
  ctx.fillRect(x + 2, y, 1, 1);
  ctx.fillRect(x + 1, y + 1, 3, 1);
  ctx.fillRect(x, y + 2, 5, 1);
  ctx.fillRect(x + 1, y + 3, 3, 1);
  ctx.fillRect(x + 2, y + 4, 1, 1);
}

function drawIcon(ctx: CanvasRenderingContext2D, x: number, y: number, area: boolean): void {
  if (area) drawAreaIcon(ctx, x, y);
  else drawDirectIcon(ctx, x, y);
}

function fitText(text: string, maxWidth: number): string {
  if (measureText(text) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && measureText(`${chars.join("")}...`) > maxWidth) chars.pop();
  return `${chars.join("")}...`;
}

function headerText(w: Warning): string {
  if (w.actor.id === "banhammer" && w.intent.name.startsWith("Votos "))
    return w.intent.name.split(" · ")[0] ?? w.intent.name;
  const damage = `${w.intent.damage}`;
  if (w.area) {
    const full = `${w.actor.name}: ${w.intent.name} · ${AREA_NAME} · base ${damage}`;
    if (measureText(full) <= HEADER_MAX_WIDTH) return full;
    const tail = ` · zona · base ${damage}`;
    return (
      fitText(`${w.actor.name}: ${w.intent.name}`, HEADER_MAX_WIDTH - measureText(tail)) + tail
    );
  }
  const targetName = w.target ? displayName(w.target) : "objetivo";
  const tail = ` -> ${targetName} · base ${damage}`;
  return fitText(`${w.actor.name}: ${w.intent.name}`, HEADER_MAX_WIDTH - measureText(tail)) + tail;
}

function focusedIntent(m: Match, warnings: Warning[], focus: Cell): Warning | null {
  const focusedUnit = m.units.find((u) => u.hp > 0 && same(u, focus));
  if (focusedUnit) {
    const hit = warnings.find((w) => w.actor.key === focusedUnit.key);
    if (hit) return hit;
  }
  for (const key of m.order) {
    const next = warnings.find((w) => w.actor.key === key);
    if (next) return next;
  }
  return warnings[0] ?? null;
}

/**
 * Dibuja las intenciones enemigas antes de los sprites: icono compacto sobre el
 * atacante, objetivo directo o zona peligrosa en el tablero (x0, y32, celda 16)
 * y una línea superior (y16..31) con la intención enfocada o, por defecto, la
 * próxima según `m.order`. Solo lee `m`; no muta ni usa azar.
 */
export function drawWarnings(
  ctx: CanvasRenderingContext2D,
  m: Match,
  focus: Cell,
  layer: "all" | "board" | "header" | "areas" | "markers" = "all",
): void {
  const warnings = collectWarnings(m);

  if (layer !== "header")
    for (const w of warnings) {
      if (w.area && layer !== "markers") {
        for (const cell of w.intent.cells) {
          if (!insideBoard(m, cell)) continue;
          const { x, y } = cellOrigin(m, cell);
          drawAreaCell(ctx, x, y);
        }
      } else if (!w.area && w.target && layer !== "areas") {
        const { x, y } = cellOrigin(m, w.target);
        drawDirectMarker(ctx, x, y);
      }

      if (layer === "areas") continue;
      const actorPos = cellOrigin(m, w.actor);
      drawIcon(ctx, actorPos.x + 10, actorPos.y + 1, w.area);
    }

  if (layer !== "all" && layer !== "header") return;
  const chosen = focusedIntent(m, warnings, focus);
  if (!chosen) return;

  drawIcon(ctx, HEADER_ICON_X, HEADER_ICON_Y, chosen.area);
  drawText(ctx, fitText(headerText(chosen), HEADER_MAX_WIDTH), {
    spoken: chosen.intent.name.startsWith("Votos ")
      ? chosen.intent.name
      : `${chosen.actor.name}: ${chosen.intent.name}, ${chosen.target?.name ?? AREA_NAME}, daño base ${chosen.intent.damage}`,
    x: HEADER_TEXT_X,
    y: HEADER_TEXT_Y,
    color: chosen.area ? AREA_COLOR : DIRECT_COLOR,
  });
}
