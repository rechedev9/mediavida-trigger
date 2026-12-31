// V36 (#37): presentaciones propias de la IA Suprema y Lagvos en combate.
// Solo dibuja pistas alrededor de los pies del jefe; no altera turnos, ATB ni tiempos.

export const BOSS_INTRO_SECONDS = 1.2;

// Paletas tomadas de art/src/enemies/ia-suprema.ts y art/src/enemies/lagvos.ts.
const IA_MAIN = "#48d8e8";
const IA_ICE = "#a8f8f8";
const IA_WHITE = "#f8f8f8";
const IA_DARK = "#081820";

const LAG_MAGENTA = "#d84898";
const LAG_PINK = "#f888c8";
const LAG_VIOLET = "#703080";
const LAG_DEEP = "#281038";
const LAG_AMBER = "#f8e858";

const IA_LEFT = 40;
const IA_RIGHT = 40;
const IA_HEIGHT = 80;
const IA_PAD = 6;

const LAG_HALF = 48;
const LAG_HEIGHT = 96;

// Avance escalonado del halo de Lagvos: retenciones largas y tirones.
const LAG_JITTER = [-2, 3, -4, 1, 4, -1, 2] as const;
const SPINNER_DX = [0, 7, 10, 7, 0, -7, -10, -7] as const;
const SPINNER_DY = [-10, -7, 0, 7, 10, 7, 0, -7] as const;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Dibuja la señal de presentación del jefe enemigo en combate.
 * `x`, `y` son los pies del jefe (f.x, f.y de BattleScene); `elapsed` son segundos
 * desde el inicio de la batalla (BattleScene.t); `reduced` es reducedMotion().
 * Devuelve true mientras la presentación sigue activa (aunque el instante sea anterior a 0).
 */
export function drawBossIntro(
  ctx: CanvasRenderingContext2D,
  id: string,
  x: number,
  y: number,
  elapsed: number,
  reduced: boolean,
): boolean {
  if (id !== "ia-suprema" && id !== "lagvos") return false;
  if (!Number.isFinite(elapsed) || elapsed >= BOSS_INTRO_SECONDS) return false;
  const t = Math.max(0, elapsed);
  const alpha = reduced ? 1 : clamp01((BOSS_INTRO_SECONDS - t) / 0.15);
  if (alpha <= 0) return true;
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.globalAlpha = alpha;
  if (id === "ia-suprema") drawIaSuprema(ctx, px, py, t, reduced);
  else drawLagvos(ctx, px, py, t, reduced);
  ctx.globalAlpha = 1;
  return true;
}

function bracket(
  ctx: CanvasRenderingContext2D,
  xEdge: number,
  yEdge: number,
  sx: 1 | -1,
  sy: 1 | -1,
  arm: number,
  thick: number,
  color: string,
  nodeColor: string,
): void {
  const hx = sx > 0 ? xEdge : xEdge - arm;
  const vy = sy > 0 ? yEdge : yEdge - arm;
  rect(ctx, hx, sy > 0 ? yEdge : yEdge - thick, arm, thick, color);
  rect(ctx, sx > 0 ? xEdge : xEdge - thick, vy, thick, arm, color);
  rect(ctx, sx > 0 ? xEdge : xEdge - 4, sy > 0 ? yEdge : yEdge - 4, 4, 4, nodeColor);
}

function diamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  for (let dy = -radius; dy <= radius; dy++) {
    const half = radius - Math.abs(dy);
    rect(ctx, cx - half, cy + dy, half * 2 + 1, 1, color);
  }
}

// IA Suprema: encuadre simétrico, angular y cian; escaneo rápido por pasos regulares
// y rombo de núcleo sobre el marco. Pulso seco al fijar el objetivo.
function drawIaSuprema(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  reduced: boolean,
): void {
  const left = x - IA_LEFT;
  const right = x + IA_RIGHT;
  const top = y - IA_HEIGHT;
  const pad = reduced ? IA_PAD : IA_PAD + Math.round((1 - clamp01(t / 0.1)) * 8);
  const l = left - pad;
  const r = right + pad;
  const tp = top - pad;
  const bt = y + pad;
  const arm = 14;
  const thick = 2;
  const lockPulse = !reduced && t >= 0.54 && (t < 0.62 || (t >= 0.74 && t < 0.82));
  const armColor = lockPulse ? IA_WHITE : IA_MAIN;
  const nodeColor = lockPulse ? IA_WHITE : IA_ICE;

  bracket(ctx, l, tp, 1, 1, arm, thick, armColor, nodeColor);
  bracket(ctx, r, tp, -1, 1, arm, thick, armColor, nodeColor);
  bracket(ctx, l, bt, 1, -1, arm, thick, armColor, nodeColor);
  bracket(ctx, r, bt, -1, -1, arm, thick, armColor, nodeColor);

  // Marcas de alineación en los ejes y a media altura.
  rect(ctx, x - 5, tp, 10, 2, IA_ICE);
  rect(ctx, x - 5, bt - 2, 10, 2, IA_ICE);
  const mid = y - IA_HEIGHT / 2;
  rect(ctx, l + 6, mid - 1, 6, 2, IA_ICE);
  rect(ctx, r - 12, mid - 1, 6, 2, IA_ICE);

  if (!reduced && t >= 0.12 && t < 0.54) {
    const step = Math.min(9, Math.floor((t - 0.12) / 0.042));
    const scanY = top + 5 + step * 7;
    rect(ctx, left - 1, scanY - 1, 82, 1, IA_MAIN);
    rect(ctx, left - 1, scanY, 82, 2, IA_ICE);
  }

  // Rombo de núcleo: silueta angular propia de la IA.
  const cy = tp - 10;
  diamond(ctx, x, cy, 6, IA_MAIN);
  diamond(ctx, x, cy, 4, IA_DARK);
  diamond(ctx, x, cy, 2, lockPulse ? IA_WHITE : IA_ICE);
}

// Lagvos: marco roto y asimétrico en magenta, halo circular de carga con tirones
// pausados, tres luces ámbar y bandas de fallo desplazadas.
function drawLagvos(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  reduced: boolean,
): void {
  const left = x - LAG_HALF;
  const right = x + LAG_HALF;
  const top = y - LAG_HEIGHT;
  const lagIndex = reduced ? 0 : Math.min(LAG_JITTER.length - 1, Math.floor(t / 0.24));
  const jitter = reduced ? 0 : (LAG_JITTER[lagIndex] ?? 0);
  const spinnerStep = reduced ? 0 : Math.min(6, Math.floor(t / 0.24) * 2);

  // Halo circular de carga (spinner) sobre la cabeza.
  const ringCx = x;
  const ringCy = top - 17;
  for (let i = 0; i < 8; i++) {
    const dx = SPINNER_DX[i] ?? 0;
    const dy = SPINNER_DY[i] ?? 0;
    const lit = (i - spinnerStep + 8) % 8 < 3;
    const color = !lit ? LAG_VIOLET : i === (spinnerStep + 2) % 8 ? LAG_PINK : LAG_MAGENTA;
    rect(ctx, ringCx + dx - 1, ringCy + dy - 1, 3, 3, color);
  }

  // Marco roto: barra superior partida, columnas gruesas desfasadas y base en dos tramos.
  rect(ctx, left - 7, top - 5, 26, 3, LAG_MAGENTA);
  rect(ctx, x + 4, top - 5, right - 2 - (x + 4), 3, LAG_VIOLET);
  rect(ctx, left - 9, top - 8, 7, 6, LAG_MAGENTA);
  rect(ctx, left - 8, top - 7, 3, 2, LAG_PINK);
  rect(ctx, left - 7, top + 8, 4, 28, LAG_MAGENTA);
  rect(ctx, left - 5, top + 40, 5, 26, LAG_VIOLET);
  rect(ctx, right + 3, top + 4, 5, 22, LAG_VIOLET);
  rect(ctx, right + 1, top + 30, 4, 36, LAG_MAGENTA);
  rect(ctx, right + 1, y - 6, 6, 6, LAG_DEEP);
  rect(ctx, left + 4, y + 2, 30, 3, LAG_VIOLET);
  rect(ctx, x + 8, y + 2, right - 6 - (x + 8), 3, LAG_MAGENTA);

  // Tres luces ámbar (guiño a sus tres ojos).
  rect(ctx, x - 20, top - 9, 3, 2, LAG_AMBER);
  rect(ctx, x - 16, top - 9, 3, 2, LAG_AMBER);
  rect(ctx, x - 12, top - 9, 3, 2, LAG_AMBER);

  // Fantasmas retrasados a ambos flancos.
  rect(ctx, left - 16 + jitter, top + 18, 4, 16, LAG_VIOLET);
  rect(ctx, left - 14 + jitter, top + 20, 4, 12, LAG_MAGENTA);
  rect(ctx, right + 10 + jitter, top + 44, 4, 22, LAG_VIOLET);
  rect(ctx, right + 12 + jitter, top + 46, 4, 18, LAG_MAGENTA);

  // Bandas horizontales de error: colas exteriores y rasgaduras interiores cortas.
  const bands = [top + 14, top + 46, top + 70];
  for (let i = 0; i < bands.length; i++) {
    const by = bands[i] ?? top;
    const len = 12 + i * 3;
    const color = i === 1 ? LAG_PINK : LAG_MAGENTA;
    if (i % 2 === 0) {
      rect(ctx, left - 6 - len - jitter, by, len, 2, color);
      rect(ctx, right + 2 + jitter, by + 5, 8, 2, LAG_PINK);
    } else {
      rect(ctx, right + 6 + jitter, by + 2, len, 2, color);
      rect(ctx, left - 6 - jitter, by + 5, 8, 2, LAG_PINK);
    }
  }
}
