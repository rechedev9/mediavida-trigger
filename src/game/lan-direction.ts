import { LAN_OPTIONAL_PC } from "../data/maps/lan";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { tacticalEnabled } from "./tactics/mode";
import type { GameState } from "./state";

type Brush = Pick<CanvasRenderingContext2D, "globalAlpha" | "fillStyle" | "fillRect">;

// Dos tramos del mapa LAN (u y ,). Se tiñen antes de colocar el guardado.
export function shadeLanRunner(ctx: Brush, cx: number, cy: number) {
  const style = ctx.fillStyle,
    alpha = ctx.globalAlpha;
  ctx.fillStyle = "#7098c0";
  ctx.globalAlpha = alpha * 0.78;
  ctx.fillRect(208 - cx, 80 - cy, 64, 48);
  ctx.fillRect(192 - cx, 128 - cy, 96, 176);
  ctx.fillStyle = style;
  ctx.globalAlpha = alpha;
}

export function drawLanDirection(ctx: Brush, s: GameState, cx: number, cy: number) {
  const style = ctx.fillStyle,
    alpha = ctx.globalAlpha;
  const ink = "#100818",
    ice = "#a0e8e8",
    white = "#f0f0f8",
    steel = "#507890",
    amber = "#f88820",
    cream = "#f8d888";
  function box(x: number, y: number, w: number, h: number, color: string, a = 1) {
    if (x + w <= cx || y + h <= cy || x >= cx + SCREEN_W || y >= cy + SCREEN_H) return;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * a;
    ctx.fillRect(x - cx, y - cy, w, h);
  }
  box(cx, cy, SCREEN_W, SCREEN_H, "#101830", 0.56);
  // Plató: corte escalonado sobre las tablas, desplazado hacia la derecha.
  for (let i = 0; i < 6; i++) {
    box(204 - i * 3, 32 + i * 8, 68 + i * 10, 8, cream, 0.14);
    box(216 - i, 32 + i * 8, 44 + i * 6, 8, cream, 0.18);
  }
  for (const x of [203, 275]) {
    box(x, 78, 18, 4, ink);
    box(x + 1, 78, 16, 1, steel);
    box(x + 2, 79, 14, 1, amber);
    box(x + 4, 79, 7, 1, cream);
    box(x + 3, 80, 12, 1, amber, 0.4);
  }
  // Ribete de la alfombra, interrumpido en el ensanche.
  for (const x of [209, 270, 193, 286]) {
    const upper = x === 209 || x === 270;
    const y = upper ? 84 : 129,
      h = upper ? 44 : 175;
    box(x, y, 1, h, steel);
    box(x + (x < 240 ? 2 : -2), y, 1, h, ink, 0.5);
    for (let i = y + 6; i < y + h; i += 16) {
      box(x, i, 1, 3, ice, 0.65);
      const step = x < 240 ? 1 : -1;
      box(x + 4 * step, i, 1, 3, steel);
      box(x + 5 * step, i + 1, 1, 1, steel);
    }
  }
  for (const x of [193, 270]) box(x, 128, 17, 1, steel);
  // Luz rasante sobre el umbral.
  for (let i = 0; i < 4; i++) box(217 + 2 * i, 288 + 4 * i, 46 - i * 4, 4, ice, 0.08 + i * 0.06);
  // Dintel de las dos hojas; el cerrojo cae tras el combate.
  box(222, 303, 36, 3, ink);
  box(224, 304, 32, 1, ice);
  for (const x of [223, 255]) {
    box(x, 304, 2, 16, steel);
    box(x, 304, 1, 13, ice);
    box(x, 304, 1, 5, white);
    box(x === 223 ? 227 : 243, 306, 10, 1, ice);
  }
  if (!s.flags["lan-boss"]) {
    box(234, 313, 12, 3, ink);
    box(235, 314, 10, 1, ice);
  } else {
    box(239, 305, 2, 15, white);
  }
  // Lámpara de brazo sobre el registro pendiente.
  if (tacticalEnabled() && !s.flags["lan-proof"] && !s.flags["lan-boss"]) {
    const x = LAN_OPTIONAL_PC.tileX * TILE,
      y = LAN_OPTIONAL_PC.tileY * TILE;
    for (let i = 0; i < 5; i++)
      box(x + 3 - i * 2, y - 3 + i * 4, 8 + i * 4, 4, cream, 0.34 - i * 0.03);
    box(x - 1, y - 7, 2, 18, ink);
    box(x - 1, y - 6, 1, 12, steel);
    box(x, y - 8, 7, 2, ink);
    box(x, y - 8, 6, 1, ice);
    box(x + 4, y - 9, 6, 5, ink);
    box(x + 2, y - 7, 10, 4, ink);
    box(x + 5, y - 8, 4, 1, amber);
    box(x + 4, y - 7, 6, 1, amber);
    box(x + 3, y - 6, 8, 2, amber);
    box(x + 4, y - 4, 6, 1, cream);
    box(x + 5, y - 4, 4, 1, white);
    box(x + 2, y, 11, 1, cream);
    box(x + 2, y, 1, 7, amber);
    box(x + 3, y + 10, 7, 1, white);
    box(x + 1, y + 13, 14, 1, amber);
    box(x + 2, y + 13, 6, 1, cream);
  }
  ctx.fillStyle = style;
  ctx.globalAlpha = alpha;
}
