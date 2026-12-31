import { drawText, drawWindow, LINE_H, measureText, wrapText } from "../../engine/gfx";
import { SCREEN_H, SCREEN_W } from "../../engine/screen";

/** Número de páginas de la ayuda táctica; `page` va de 0 a HELP_PAGES - 1. */
export const HELP_PAGES = 3;

type HelpPage = {
  title: string;
  paragraphs: readonly string[];
};

const PAGES: readonly HelpPage[] = [
  {
    title: "Mover y atacar",
    paragraphs: [
      "Flechas o WASD: mueven el cursor y eligen orden y casilla.",
      "Z o Enter: confirmar. X o Esc: cancelar.",
      "Mover y actuar van en el mismo turno: muévete y ataca.",
    ],
  },
  {
    title: "Peligro y cobertura",
    paragraphs: [
      "La zona marcada es la amenaza rival: puedes salir antes de su ataque.",
      "Una mesa entre ambos reduce el daño: es cobertura.",
      "Cortar corriente reduce a la mitad el daño en esa media fila.",
    ],
  },
  {
    title: "Reserva y fin de turno",
    paragraphs: [
      "Reserva para STILES u otro compañero posterior.",
      "Un combo combina la acción reservada de varios aliados en la misma ronda.",
      "El fin de turno es explícito: no se pasa solo; termina cuando acabes.",
    ],
  },
];

const PANEL = { x: 8, y: 8, w: SCREEN_W - 16, h: SCREEN_H - 16 };
const PAD = 10;
const HEADER_Y = PANEL.y + 6;
const HEADER_RULE_Y = HEADER_Y + LINE_H + 1;
const CONTENT_Y = HEADER_RULE_Y + 4;
const FOOTER_RULE_Y = PANEL.y + PANEL.h - 38;
const FOOTER_Y = FOOTER_RULE_Y + 5;
const BODY_GAP = 4;

const TITLE_COLOR = "#f8c060";
const TEXT_COLOR = "#f8f8f8";
const MUTED_COLOR = "#a8a0b8";

type Row = { text: string; y: number };

function normalizePage(page: number): number {
  if (!Number.isFinite(page)) return 0;
  return Math.min(PAGES.length - 1, Math.max(0, Math.trunc(page)));
}

/** Corta una palabra o línea que por sí sola no cabe en `maxWidth`. */
function wrapLine(text: string, maxWidth: number): string[] {
  if (measureText(text) <= maxWidth) return [text];
  const out: string[] = [];
  let current = "";
  for (const ch of text) {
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

function wrapParagraph(text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const line of wrapText(text, maxWidth)) out.push(...wrapLine(line, maxWidth));
  return out;
}

/** Coloca el texto de la página dentro del cuerpo sin invadir el pie. */
function bodyRows(content: HelpPage, maxWidth: number): Row[] {
  const rows: Row[] = [];
  let y = CONTENT_Y;
  for (const [i, paragraph] of content.paragraphs.entries()) {
    if (i > 0) y += BODY_GAP;
    for (const line of wrapParagraph(paragraph, maxWidth)) {
      if (y + LINE_H > FOOTER_RULE_Y) return rows;
      rows.push({ text: line, y });
      y += LINE_H;
    }
  }
  return rows;
}

/**
 * Dibuja la ayuda táctica como superposición sobre el lienzo de 256×224.
 * La página 0 enseña movimiento y ataque en el mismo turno; la 1, la amenaza
 * rival, la cobertura y la media fila sin corriente; la 2, la reserva para
 * STILES y otros compañeros posteriores, el combo y el fin explícito del turno.
 * Solo dibuja: el foco, la apertura, el cambio de página y el cierre los controla
 * quien llama (Z avanza, izquierda/derecha cambian de página, X vuelve).
 */
export function drawHelp(ctx: CanvasRenderingContext2D, page: number): void {
  const index = normalizePage(page);
  const content = PAGES[index];
  if (!content) return;

  const left = PANEL.x + PAD;
  const right = PANEL.x + PANEL.w - PAD;
  const maxWidth = right - left;

  ctx.fillStyle = "rgba(8,8,24,0.55)";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  drawWindow(ctx, PANEL);

  drawText(ctx, content.title, { x: left, y: HEADER_Y, color: TITLE_COLOR });
  drawText(ctx, `${index + 1}/${PAGES.length}`, {
    x: right,
    y: HEADER_Y,
    color: MUTED_COLOR,
    align: "right",
  });
  ctx.fillStyle = "#000000";
  ctx.fillRect(left, HEADER_RULE_Y, maxWidth, 1);

  for (const row of bodyRows(content, maxWidth)) {
    drawText(ctx, row.text, { x: left, y: row.y, color: TEXT_COLOR });
  }

  ctx.fillStyle = "#000000";
  ctx.fillRect(left, FOOTER_RULE_Y, maxWidth, 1);
  drawText(ctx, "Z: avanzar  <- ->: página", {
    x: left,
    y: FOOTER_Y,
    color: MUTED_COLOR,
  });
  drawText(ctx, "X o Esc: volver", {
    x: right,
    y: FOOTER_Y + LINE_H,
    color: MUTED_COLOR,
    align: "right",
  });
}
