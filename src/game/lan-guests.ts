import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { abandonedSeat, drawLanDesks } from "./lan-desks";
import type { GameState } from "./state";

const OUTLINE = "#100818";
const SIGNAL = "#58e8a8";

type GuestStyle = { hair: string; light: string; shirt: string; shade: string; skin: string };

const DEFAULT_STYLE: GuestStyle = {
  hair: "#583820",
  light: "#906038",
  shirt: "#208860",
  shade: "#384060",
  skin: "#c89060",
};

// Paleta de la hoja de la LAN: pelo, camiseta y sombra de cada asistente.
const STYLES: readonly GuestStyle[] = [
  DEFAULT_STYLE,
  { hair: "#906038", light: "#d0c8b8", shirt: "#a84810", shade: "#583820", skin: "#c89060" },
  { hair: "#384060", light: "#586080", shirt: "#586080", shade: "#384060", skin: "#d0c8b8" },
  { hair: "#f88820", light: "#a84810", shirt: "#605848", shade: "#384060", skin: "#c89060" },
  { hair: "#100818", light: "#605848", shirt: "#7880a0", shade: "#384060", skin: "#c89060" },
  { hair: "#583820", light: "#906038", shirt: "#d0c8b8", shade: "#989080", skin: "#906038" },
];

type Reaction = "waiting" | "relieved" | "slump" | "cheer" | "think" | "signal";
type Guest = { x: number; y: number; style: number; reacts: boolean; phase: number };

// PC 07: el puesto desenchufado junto a Mystee y la última silla reservada (H).
const RESERVED = new Set(["9,10", "10,13"]);

/** Silla junto a zh3rox para la pareja que comenta la partida (escena V61). */
export const LAN_PAIR_SEAT = { x: 20, y: 13 } as const;

function reactionFor(s: GameState): Reaction {
  if (!s.flags["lan-boss"]) return "waiting";
  switch (timeline(s)) {
    case "closed":
      return "slump";
    case "open":
      return "cheer";
    case "copy":
      return "think";
    case "trace":
      return "signal";
    default:
      return "relieved";
  }
}

/**
 * Asientos libres: sillas (h) con su CRT (P) justo encima, sin NPC, enemigo ni
 * mobiliario reservado. Se deja uno de cada tres libre para no saturar la sala.
 */
function buildGuests(map: MapDef): Guest[] {
  const blocked = new Set<string>();
  for (const npc of map.npcs) blocked.add(`${npc.x},${npc.y}`);
  for (const spawn of map.spawns) blocked.add(`${spawn.x},${spawn.y}`);
  const guests: Guest[] = [];
  let chair = 0;
  for (let y = 1; y < map.ground.length; y++) {
    const row = map.ground[y];
    const above = map.ground[y - 1];
    if (!row || !above) continue;
    for (let x = 0; x < row.length; x++) {
      const cell = row.charAt(x);
      if (cell !== "h" && cell !== "H") continue;
      if (above.charAt(x) !== "P") continue;
      const key = `${x},${y}`;
      if (cell === "H" || RESERVED.has(key) || blocked.has(key)) continue;
      const index = chair++;
      if (index % 3 === 0) continue;
      const slot = guests.length;
      guests.push({
        x,
        y,
        style: (x * 7 + y * 5 + slot) % STYLES.length,
        reacts: slot % 3 === 2,
        phase: ((x * 5 + y * 3 + slot) % 7) * 0.16,
      });
    }
  }
  return guests;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Alterna 0/1 con el tiempo; con movimiento reducido (t = 0) queda fijo por fase. */
function tick(t: number, rate: number, phase: number): number {
  const n = Math.floor(t * rate + phase);
  return ((n % 2) + 2) % 2;
}

function drawTorso(ctx: CanvasRenderingContext2D, ox: number, oy: number, style: GuestStyle): void {
  px(ctx, ox + 4, oy + 7, 8, 8, OUTLINE);
  px(ctx, ox + 5, oy + 8, 6, 5, style.shirt);
  px(ctx, ox + 5, oy + 13, 6, 1, style.shade);
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  dx = 0,
  dy = 0,
): void {
  px(ctx, ox + 5 + dx, oy + 1 + dy, 6, 7, OUTLINE);
  px(ctx, ox + 6 + dx, oy + 2 + dy, 4, 4, style.hair);
  px(ctx, ox + 6 + dx, oy + 2 + dy, 4, 1, style.light);
  px(ctx, ox + 7 + dx, oy + 6 + dy, 2, 1, style.skin);
}

function drawRestArm(ctx: CanvasRenderingContext2D, x: number, y: number, style: GuestStyle): void {
  px(ctx, x, y, 3, 6, OUTLINE);
  px(ctx, x + 1, y + 1, 1, 3, style.shirt);
  px(ctx, x + 1, y + 4, 1, 1, style.skin);
}

function drawKeyArm(ctx: CanvasRenderingContext2D, x: number, y: number, style: GuestStyle): void {
  px(ctx, x, y, 3, 5, OUTLINE);
  px(ctx, x + 1, y + 1, 1, 2, style.skin);
  px(ctx, x + 1, y + 3, 1, 1, style.shirt);
}

function drawTyping(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const step = tick(t, 8, phase * 7);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox, oy, style);
  // Manos al teclado: una sube mientras la otra baja.
  drawKeyArm(ctx, ox + 1, oy + 2 - step, style);
  drawKeyArm(ctx, ox + 12, oy + 1 + step, style);
}

function drawWaiting(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const scratch = tick(t, 3, phase * 5);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox, oy, style);
  drawRestArm(ctx, ox + 1, oy + 8, style);
  // Espera al servidor: mano en la cabeza, rascándose.
  px(ctx, ox + 11, oy + 3, 4, 8, OUTLINE);
  px(ctx, ox + 12, oy + 5, 2, 4, style.shirt);
  px(ctx, ox + 10, oy + 2 + scratch, 2, 2, style.skin);
}

function drawSlump(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const bob = tick(t, 1.2, phase * 3);
  const dim: GuestStyle = {
    hair: style.hair,
    light: style.hair,
    shirt: style.shade,
    shade: style.hair,
    skin: style.skin,
  };
  drawTorso(ctx, ox, oy, dim);
  drawHead(ctx, ox, oy + 1 + bob, dim);
  drawRestArm(ctx, ox + 1, oy + 9, style);
  drawRestArm(ctx, ox + 12, oy + 9, style);
}

function drawCheerArm(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  style: GuestStyle,
): void {
  px(ctx, x, y, 4, 7, OUTLINE);
  px(ctx, x + 1, y + 1, 2, 2, style.skin);
  px(ctx, x + 1, y + 3, 2, 3, style.shirt);
}

function drawCheer(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const pump = tick(t, 5, phase * 4);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox, oy, style);
  // Los dos brazos en alto, celebrando la partida.
  drawCheerArm(ctx, ox, oy + 1 + pump, style);
  drawCheerArm(ctx, ox + 12, oy + 2 - pump, style);
}

function drawThink(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const tap = tick(t, 2.5, phase * 3);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox - 1, oy, style);
  drawRestArm(ctx, ox + 12, oy + 8, style);
  // Cabeza ladeada y mano en la sien, pensando en el disquete.
  px(ctx, ox, oy + 4, 4, 6, OUTLINE);
  px(ctx, ox + 1, oy + 5, 2, 3, style.shirt);
  px(ctx, ox + 4, oy + 4 + tap, 2, 2, style.skin);
}

function drawSignal(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
  repaired: boolean,
): void {
  const wave = tick(t, 5, phase * 4);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox, oy, style);
  drawRestArm(ctx, ox + 1, oy + 8, style);
  // Brazo derecho en alto saludando la señal.
  px(ctx, ox + 11, oy + 3, 4, 6, OUTLINE);
  px(ctx, ox + 12, oy + 4, 2, 3, style.shirt);
  px(ctx, ox + 11 + wave, oy, 4, 4, OUTLINE);
  px(ctx, ox + 12 + wave, oy + 1, 2, 2, style.skin);
  if (repaired) px(ctx, ox + 12 + wave, oy, 2, 1, SIGNAL);
}

function drawRelieved(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  t: number,
  phase: number,
): void {
  const wave = tick(t, 4, phase * 3);
  drawTorso(ctx, ox, oy, style);
  drawHead(ctx, ox, oy, style);
  drawRestArm(ctx, ox + 12, oy + 8, style);
  // Alivio tras cerrar el hilo del troll: un brazo levanta el pulgar.
  px(ctx, ox, oy + 3, 4, 7, OUTLINE);
  px(ctx, ox + 1, oy + 5, 2, 3, style.shirt);
  px(ctx, ox + 1 + wave, oy + 2, 2, 2, style.skin);
}

function drawReaction(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  style: GuestStyle,
  reaction: Reaction,
  t: number,
  phase: number,
  repaired: boolean,
): void {
  switch (reaction) {
    case "waiting":
      drawWaiting(ctx, ox, oy, style, t, phase);
      return;
    case "slump":
      drawSlump(ctx, ox, oy, style, t, phase);
      return;
    case "cheer":
      drawCheer(ctx, ox, oy, style, t, phase);
      return;
    case "think":
      drawThink(ctx, ox, oy, style, t, phase);
      return;
    case "signal":
      drawSignal(ctx, ox, oy, style, t, phase, repaired);
      return;
    default:
      drawRelieved(ctx, ox, oy, style, t, phase);
      return;
  }
}

/**
 * Asistentes pixelados en los puestos libres de la LAN, en coordenadas del mundo.
 * Se dibujan dentro de la celda de su silla, debajo de los actores, y sin animación
 * cíclica cuando el movimiento reducido está activo.
 */
export function drawLanGuests(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
): void {
  if (map.id !== "lan") return;
  const reaction = reactionFor(s);
  const still = s.settings.reducedMotion;
  const anim = still ? 0 : t;
  const repaired = !!s.flags.repaired;
  drawLanDesks(ctx, map, cx, cy);
  for (const guest of buildGuests(map)) {
    // Conservar los gestos y las fases de los demás puestos; la pareja tiene su escena.
    if (abandonedSeat(guest.x, guest.y)) continue;
    if (guest.x === LAN_PAIR_SEAT.x && guest.y === LAN_PAIR_SEAT.y) continue;
    const ox = Math.round(guest.x * TILE - cx);
    const oy = Math.round(guest.y * TILE - cy);
    if (ox + TILE <= 0 || oy + TILE <= 0 || ox >= SCREEN_W || oy >= SCREEN_H) continue;
    const style = STYLES[guest.style] ?? DEFAULT_STYLE;
    if (guest.reacts) {
      drawReaction(ctx, ox, oy, style, reaction, anim, guest.phase, repaired);
    } else {
      drawTyping(ctx, ox, oy, style, anim, guest.phase);
    }
  }
}
