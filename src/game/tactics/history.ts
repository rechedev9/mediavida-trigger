import {
  currentWindowTheme,
  drawText,
  drawWindow,
  LINE_H,
  measureText,
  wrapText,
} from "../../engine/gfx";
import { SCREEN_H, SCREEN_W } from "../../engine/screen";
import type { Match } from "./types";

/** Máximo de entradas que conserva el historial; las más antiguas se descartan. */
export const HISTORY_LIMIT = 32;

const PANEL = { x: 4, y: 4, w: SCREEN_W - 8, h: SCREEN_H - 8 };
const PAD = 8;
const GUTTER = 8;
const TITLE_COLOR = "#f8c060";
const TEXT_COLOR = "#f8f8f8";
const MUTED_COLOR = "#a8a0b8";

type DisplayLine = { text: string; newest: boolean; first: boolean };

function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

/**
 * Registra una línea en el historial breve del encuentro (acción, interrupción,
 * efecto de terreno o motivo del cambio de turno). Las líneas vacías se ignoran
 * y las más antiguas se descartan al superar `HISTORY_LIMIT`.
 */
export function record(m: Match, line: string): void {
  const text = cleanLine(line);
  if (!text) return;
  m.log.push(text);
  const extra = m.log.length - HISTORY_LIMIT;
  if (extra > 0) m.log.splice(0, extra);
}

/** Corta una palabra o línea que por sí sola no cabe en `maxWidth`. */
function splitLong(line: string, maxWidth: number): string[] {
  if (measureText(line) <= maxWidth) return [line];
  const out: string[] = [];
  let current = "";
  for (const ch of line) {
    if (current && measureText(current + ch) > maxWidth) {
      out.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current || out.length === 0) out.push(current);
  return out;
}

function wrapEntry(text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const line of wrapText(text, maxWidth)) {
    out.push(...splitLong(line, maxWidth));
  }
  return out;
}

function displayLines(entries: string[], maxWidth: number): DisplayLine[] {
  const out: DisplayLine[] = [];
  for (const [index, entry] of entries.entries()) {
    const newest = index === entries.length - 1;
    for (const [part, text] of wrapEntry(entry, maxWidth).entries()) {
      out.push({ text, newest, first: part === 0 });
    }
  }
  return out;
}

/**
 * Dibuja el historial como superposición sobre el lienzo de 256×224. Solo lee
 * `m.round` y `m.log`: no avanza la simulación, no consume azar ni altera el
 * estado del combate. El foco, la pausa y el cierre los controla quien llama.
 */
export function drawHistory(ctx: CanvasRenderingContext2D, m: Match): void {
  ctx.fillStyle = "rgba(8,8,24,0.55)";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  drawWindow(ctx, PANEL);

  const theme = currentWindowTheme();
  const left = PANEL.x + PAD;
  const right = PANEL.x + PANEL.w - PAD;
  const top = PANEL.y + 6;
  drawText(ctx, "Historial", { x: left, y: top, color: TITLE_COLOR });
  drawText(ctx, `Ronda ${m.round}`, { x: right, y: top, color: MUTED_COLOR, align: "right" });

  const dividerY = top + LINE_H + 1;
  ctx.fillStyle = "#000000";
  ctx.fillRect(left, dividerY, right - left, 1);

  const contentTop = dividerY + 4;
  const contentBottom = PANEL.y + PANEL.h - PAD;
  const maxRows = Math.floor((contentBottom - contentTop) / LINE_H);
  const entries: string[] = [];
  for (const raw of m.log) {
    const text = cleanLine(raw);
    if (text) entries.push(text);
  }

  if (entries.length === 0) {
    drawText(ctx, "Sin movimientos aún.", {
      x: PANEL.x + PANEL.w / 2,
      y: contentTop + LINE_H,
      color: MUTED_COLOR,
      align: "center",
    });
    return;
  }

  const textX = left + GUTTER;
  const maxWidth = right - textX;
  const all = displayLines(entries, maxWidth);
  const hiddenAbove = all.length > maxRows;
  const visible = hiddenAbove ? all.slice(all.length - maxRows) : all;

  let y = contentTop;
  for (const line of visible) {
    if (line.newest && line.first) {
      drawText(ctx, ">", { x: left, y, color: theme.tint });
    }
    drawText(ctx, line.text, {
      x: textX,
      y,
      color: line.newest ? theme.tint : TEXT_COLOR,
    });
    y += LINE_H;
  }

  if (hiddenAbove) {
    const cx = Math.round(PANEL.x + PANEL.w / 2);
    ctx.fillStyle = MUTED_COLOR;
    ctx.fillRect(cx, PANEL.y + 7, 1, 1);
    ctx.fillRect(cx - 1, PANEL.y + 8, 3, 1);
    ctx.fillRect(cx - 2, PANEL.y + 9, 5, 1);
  }
}
