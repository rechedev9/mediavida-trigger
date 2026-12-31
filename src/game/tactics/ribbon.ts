import { currentWindowTheme, drawText, measureText } from "../../engine/gfx";
import type { Match, Unit } from "./types";

/** Franja reservada para la cola de turnos: x 0..255, y 0..15. */
const RIBBON = { x: 0, y: 0, w: 256, h: 16 } as const;

const PAD = 2;
const GAP = 2;
const MIN_CHIP = 22;
const CHIP_Y = 1;
const CHIP_H = 14;
const TEXT_Y = 2;
const TEXT_LEFT = 4;

const COLORS = {
  strip: "#120d12",
  activeBg: "#3c2818",
  nextBg: "#261e2c",
  idleBg: "#19141c",
  activeText: "#ffffff",
  nextText: "#f8f8f8",
  idleText: "#c0b8cc",
  party: "#60c8f8",
  enemy: "#f86868",
  reserved: "#f8d048",
  nextMark: "#a8a0b8",
} as const;

/** Alias breves y legibles para nicks largos o con guion bajo. */
const ALIASES: Readonly<Record<string, string>> = {
  tute07011988: "Tute",
  tute: "Tute",
  don_verde: "Don Verde",
  donverde: "Don Verde",
};

type Entry = { unit: Unit; reserved: boolean };
const needed = ({ unit, reserved }: Entry) =>
  measureText(displayName(unit)) + TEXT_LEFT + (reserved ? 7 : 3);

function liveOrder(m: Match): Entry[] {
  const byKey = new Map<string, Unit>();
  for (const unit of m.units) if (!byKey.has(unit.key)) byKey.set(unit.key, unit);
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const key of m.order) {
    if (seen.has(key)) continue;
    seen.add(key);
    const unit = byKey.get(key);
    if (!unit || !(unit.hp > 0)) continue;
    out.push({ unit, reserved: unit.reserved });
  }
  return out;
}

export function displayName(unit: Unit): string {
  const byName = ALIASES[unit.name.trim().toLowerCase()];
  if (byName) return byName;
  return ALIASES[unit.id.trim().toLowerCase()] ?? unit.name;
}

function fitText(text: string, maxWidth: number): string {
  if (measureText(text) <= maxWidth) return text;
  let out = "";
  for (const c of text) {
    if (measureText(out + c) > maxWidth) break;
    out += c;
  }
  return out;
}

function drawSide(ctx: CanvasRenderingContext2D, x: number, color: string, party: boolean): void {
  // Aliado: barra continua. Rival: dos bloques separados. La forma acompaña al color.
  ctx.fillStyle = color;
  if (party) {
    ctx.fillRect(x, 4, 2, 8);
  } else {
    ctx.fillRect(x, 4, 2, 3);
    ctx.fillRect(x, 9, 2, 3);
  }
}

function drawReserved(ctx: CanvasRenderingContext2D, right: number): void {
  ctx.fillStyle = COLORS.reserved;
  ctx.fillRect(right - 5, 4, 2, 2);
  ctx.fillRect(right - 6, 6, 4, 5);
}

function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  index: number,
  entry: Entry,
  accent: string,
): void {
  const active = index === 0;
  const next = index === 1;
  const { unit, reserved } = entry;

  ctx.fillStyle = active ? COLORS.activeBg : next ? COLORS.nextBg : COLORS.idleBg;
  ctx.fillRect(x, CHIP_Y, w, CHIP_H);

  if (active) {
    ctx.fillStyle = accent;
    ctx.fillRect(x, CHIP_Y, w, 1);
    ctx.fillRect(x, CHIP_Y + CHIP_H - 1, w, 1);
    ctx.fillRect(x, CHIP_Y + 1, 1, CHIP_H - 2);
    ctx.fillRect(x + w - 1, CHIP_Y + 1, 1, CHIP_H - 2);
  } else if (next) {
    ctx.fillStyle = COLORS.nextMark;
    ctx.fillRect(x + 1, CHIP_Y, w - 2, 1);
  }

  drawSide(ctx, x + 1, unit.side === "party" ? COLORS.party : COLORS.enemy, unit.side === "party");

  const right = reserved ? 7 : 3;
  const maxText = Math.max(0, w - TEXT_LEFT - right);
  const label = fitText(displayName(unit), maxText);
  if (label) {
    drawText(ctx, label, {
      spoken: `${active ? "Turno" : next ? "Siguiente" : "En cola"}: ${unit.name}, ${unit.side === "party" ? "aliado" : "rival"}${reserved ? ", reserva activa" : ""}`,
      x: x + TEXT_LEFT,
      y: TEXT_Y,
      color: active ? COLORS.activeText : next ? COLORS.nextText : COLORS.idleText,
      shadow: null,
    });
  }

  if (reserved) drawReserved(ctx, x + w);
}

/**
 * Dibuja en la franja superior (x 0..255, y 0..15) la cola de turnos de `m.order`:
 * el primero vivo es el activo, el segundo es el siguiente y los KO o claves
 * ausentes no ocupan hueco. Los aliados llevan barra azul continua y los rivales
 * dos bloques rojos; las unidades con `reserved` muestran un candado. Los nicks
 * largos conocidos usan alias breves (tute07011988 → Tute, Don_Verde → Don Verde)
 * para no quedar cortados. No muta `m`.
 */
export function drawOrder(ctx: CanvasRenderingContext2D, m: Match): void {
  ctx.fillStyle = COLORS.strip;
  ctx.fillRect(RIBBON.x, RIBBON.y, RIBBON.w, RIBBON.h);

  const queue = liveOrder(m);
  if (queue.length === 0) return;

  const avail = RIBBON.w - PAD * 2;
  const maxChips = Math.max(1, Math.floor((avail + GAP) / (MIN_CHIP + GAP)));
  const shown = queue.length > maxChips ? queue.slice(0, maxChips - 1) : queue;
  const overflow = queue.length - shown.length;
  const count = shown.length + (overflow > 0 ? 1 : 0);
  const base = Math.floor((avail - (count - 1) * GAP) / count);
  const extra = avail - (count - 1) * GAP - base * count;
  const accent = currentWindowTheme().tint;

  // Ceder al actor el espacio sobrante de los nombres breves, sin acortar al siguiente.
  const widths = Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
  const active = shown[0];
  if (active) {
    let width = widths[0] ?? base;
    for (let i = shown.length - 1; i > 0 && width < needed(active); i--) {
      const entry = shown[i];
      if (!entry) continue;
      const w = widths[i] ?? base;
      const give = Math.min(
        needed(active) - width,
        Math.max(0, w - Math.max(MIN_CHIP, needed(entry))),
      );
      widths[i] = w - give;
      width += give;
    }
    widths[0] = width;
  }
  let x = PAD;
  for (let i = 0; i < count; i++) {
    const w = widths[i] ?? base;
    if (i < shown.length) {
      const entry = shown[i];
      if (entry) drawChip(ctx, x, w, i, entry, accent);
    } else {
      ctx.fillStyle = COLORS.idleBg;
      ctx.fillRect(x, CHIP_Y, w, CHIP_H);
      const label = fitText(`+${overflow}`, Math.max(0, w - 4));
      if (label) {
        drawText(ctx, label, {
          x: x + Math.max(2, Math.floor((w - measureText(label)) / 2)),
          y: TEXT_Y,
          color: COLORS.idleText,
          shadow: null,
        });
      }
    }
    x += w + GAP;
  }
}
