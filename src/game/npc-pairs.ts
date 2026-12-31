import type { MapDef } from "../data/map-types";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { LAN_PAIR_SEAT } from "./lan-guests";
import type { GameState } from "./state";

// V61 (#164): escenas pequeñas compartidas entre NPC y acompañante.
// La pareja de la LAN comenta una partida junto al PC de zh3rox; en la Plaza,
// el visitante intercambia una consumición y una moneda con el vendedor.
// Todo es pixel art determinista, sin azar, sin tocar colisiones ni rutas.

type Ctx = CanvasRenderingContext2D;

const INK = "#100818";
const HAIR = "#583820";
const HAIR_LIGHT = "#906038";
const SKIN = "#c89060";
const SKIN_LIGHT = "#d8b080";
const SHIRT = "#208860";
const SHIRT_LIGHT = "#58e8a8";
const SLATE = "#384060";
const SLATE_LIGHT = "#7880a0";
const SKY = "#5888c8";
const SKY_LIGHT = "#a0d8f0";
const CREAM = "#f8f0d8";
const AMBER = "#f8c060";
const ORANGE = "#f88820";
const ORANGE_DARK = "#a84810";

export const PLAZA_PAIR = { x: 22, y: 10 } as const;

function mod(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function px(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function tick(t: number, rate: number, phase: number): number {
  const n = Math.floor(t * rate + phase);
  return ((n % 2) + 2) % 2;
}

function hasNpc(map: MapDef, id: string): boolean {
  return map.npcs.some((n) => n.id === id);
}

function visible(x: number, y: number, w: number, h: number): boolean {
  return x + w > 0 && y + h > 0 && x < SCREEN_W && y < SCREEN_H;
}

/** Cabeza de perfil mirando a la derecha (hacia el PC vecino). */
function lanHeadSide(ctx: Ctx, x: number, y: number, dx = 0, dy = 0, mouth = false): void {
  px(ctx, x + 5 + dx, y + 2 + dy, 7, 9, INK);
  px(ctx, x + 6 + dx, y + 3 + dy, 5, 4, HAIR);
  px(ctx, x + 7 + dx, y + 3 + dy, 3, 1, HAIR_LIGHT);
  px(ctx, x + 6 + dx, y + 7 + dy, 2, 3, HAIR);
  px(ctx, x + 8 + dx, y + 6 + dy, 3, 4, SKIN);
  px(ctx, x + 8 + dx, y + 9 + dy, 3, 1, SKIN_LIGHT);
  px(ctx, x + 10 + dx, y + 7 + dy, 1, 2, INK);
  if (mouth) px(ctx, x + 10 + dx, y + 9 + dy, 2, 1, ORANGE_DARK);
}

/** Cabeza de frente al interrumpir la escena para atender al jugador. */
function headFront(ctx: Ctx, x: number, y: number, hair: string, light: string): void {
  px(ctx, x + 5, y + 2, 7, 9, INK);
  px(ctx, x + 6, y + 3, 5, 3, hair);
  px(ctx, x + 7, y + 3, 3, 1, light);
  px(ctx, x + 6, y + 6, 5, 4, SKIN);
  px(ctx, x + 6, y + 9, 5, 1, SKIN_LIGHT);
  px(ctx, x + 7, y + 7, 1, 1, INK);
  px(ctx, x + 9, y + 7, 1, 1, INK);
  px(ctx, x + 8, y + 9, 1, 1, ORANGE_DARK);
}

function lanTorso(ctx: Ctx, x: number, y: number, bob = 0): void {
  const by = y + bob;
  px(ctx, x + 3, by + 13, 10, 12, INK);
  px(ctx, x + 4, by + 14, 8, 9, SHIRT);
  px(ctx, x + 4, by + 14, 1, 6, SHIRT_LIGHT);
  px(ctx, x + 10, by + 17, 2, 3, SLATE);
  px(ctx, x + 4, by + 21, 8, 2, SLATE);
  // Piernas y pies sobre la silla, con la misma suela que los actores.
  px(ctx, x + 4, by + 24, 8, 6, INK);
  px(ctx, x + 5, by + 24, 6, 4, SLATE);
  px(ctx, x + 5, by + 28, 3, 3, INK);
  px(ctx, x + 9, by + 28, 3, 3, INK);
  px(ctx, x + 5, by + 28, 2, 1, SLATE_LIGHT);
}

/** Sentado junto a zh3rox: teclea, señala la partida y comenta con gestos. */
function drawLanPartner(ctx: Ctx, ox: number, oy: number, t: number, paused: boolean): void {
  if (paused) {
    lanTorso(ctx, ox, oy);
    headFront(ctx, ox, oy, HAIR, HAIR_LIGHT);
    // Brazos bajados y tres puntos de pausa junto al hombro.
    px(ctx, ox + 1, oy + 15, 3, 7, INK);
    px(ctx, ox + 2, oy + 16, 1, 4, SHIRT);
    px(ctx, ox + 12, oy + 15, 3, 7, INK);
    px(ctx, ox + 13, oy + 16, 1, 4, SHIRT);
    px(ctx, ox + 13, oy + 8, 2, 1, AMBER);
    px(ctx, ox + 12, oy + 10, 2, 1, CREAM);
    return;
  }
  const u = mod(t + 0.35, 5.4);
  if (u < 1.8) {
    // Teclea alternando las manos frente al CRT.
    const step = tick(t, 7, 0.2);
    lanTorso(ctx, ox, oy);
    lanHeadSide(ctx, ox, oy);
    px(ctx, ox + 8, oy + 13, 6, 4, INK);
    px(ctx, ox + 9, oy + 14, 4, 2, SHIRT);
    px(ctx, ox + 12, oy + 12 - step, 3, 3, INK);
    px(ctx, ox + 13, oy + 13 - step, 1, 1, SKIN);
    px(ctx, ox + 6, oy + 11 + step, 4, 3, INK);
    px(ctx, ox + 7, oy + 12 + step, 2, 1, SHIRT);
    px(ctx, ox + 9, oy + 11 + step, 2, 2, SKIN);
    return;
  }
  if (u < 3.3) {
    // Señala el monitor de al lado y comenta la jugada.
    const nod = tick(t, 5, 0.3);
    lanTorso(ctx, ox, oy);
    lanHeadSide(ctx, ox, oy + nod, 1, 0, true);
    px(ctx, ox + 9, oy + 12, 6, 3, INK);
    px(ctx, ox + 10, oy + 13, 4, 1, SHIRT);
    px(ctx, ox + 13, oy + 8 + nod, 2, 5, INK);
    px(ctx, ox + 14, oy + 9 + nod, 1, 2, SKIN);
    px(ctx, ox + 11, oy + 16, 3, 5, INK);
    px(ctx, ox + 12, oy + 17, 1, 3, SHIRT);
    // Tics de comentario entre los dos puestos.
    px(ctx, ox + 13, oy + 5, 2, 1, CREAM);
    px(ctx, ox + 12, oy + 7, 1, 1, AMBER);
    px(ctx, ox + 15, oy + 6, 1, 1, ORANGE);
    return;
  }
  // Se ríe y palmotea mientras comenta el resultado.
  const bounce = tick(t, 6, 0.5);
  lanTorso(ctx, ox, oy);
  lanHeadSide(ctx, ox, oy - bounce, 0, 0, true);
  px(ctx, ox + 10, oy + 13, 5, 4, INK);
  px(ctx, ox + 11, oy + 14, 3, 2, SHIRT);
  px(ctx, ox + 13, oy + 11 - bounce, 2, 3, SKIN);
  px(ctx, ox + 4, oy + 12 + bounce, 4, 4, INK);
  px(ctx, ox + 5, oy + 13 + bounce, 2, 2, SHIRT);
  px(ctx, ox + 5, oy + 11 + bounce, 2, 2, SKIN);
  px(ctx, ox + 13, oy + 6, 2, 1, AMBER);
  px(ctx, ox + 12, oy + 8, 2, 1, CREAM);
}

/** Visitante de la Plaza, de perfil hacia el mostrador (izquierda). */
function plazaHeadSide(ctx: Ctx, ox: number, oy: number, dy = 0, happy = false): void {
  px(ctx, ox + 3, oy + 2 + dy, 8, 10, INK);
  px(ctx, ox + 4, oy + 3 + dy, 5, 3, HAIR);
  px(ctx, ox + 5, oy + 3 + dy, 3, 1, HAIR_LIGHT);
  px(ctx, ox + 8, oy + 5 + dy, 2, 5, HAIR);
  px(ctx, ox + 3, oy + 5 + dy, 4, 5, SKIN);
  px(ctx, ox + 3, oy + 9 + dy, 4, 2, SKIN_LIGHT);
  px(ctx, ox + 2, oy + 7 + dy, 1, 2, SKIN);
  px(ctx, ox + 4, oy + 7 + dy, 1, 2, INK);
  px(ctx, ox + 4, oy + 10 + dy, 2, 1, happy ? ORANGE_DARK : HAIR);
}

function plazaBody(ctx: Ctx, ox: number, oy: number): void {
  px(ctx, ox + 3, oy + 12, 8, 2, INK);
  px(ctx, ox + 2, oy + 13, 9, 12, INK);
  px(ctx, ox + 3, oy + 14, 7, 8, SKY);
  px(ctx, ox + 4, oy + 14, 2, 6, SKY_LIGHT);
  // Pañuelo naranja y bolsa cruzada para distinguir al visitante del vendedor.
  px(ctx, ox + 4, oy + 13, 6, 2, ORANGE);
  px(ctx, ox + 4, oy + 15, 2, 1, ORANGE_DARK);
  px(ctx, ox + 7, oy + 18, 3, 3, AMBER);
  px(ctx, ox + 7, oy + 18, 1, 1, CREAM);
  px(ctx, ox + 3, oy + 21, 7, 2, SLATE);
  // Piernas y zapatos.
  px(ctx, ox + 3, oy + 24, 8, 6, INK);
  px(ctx, ox + 4, oy + 24, 3, 4, SLATE);
  px(ctx, ox + 7, oy + 24, 3, 4, SLATE);
  px(ctx, ox + 3, oy + 28, 4, 3, INK);
  px(ctx, ox + 7, oy + 28, 4, 3, INK);
  px(ctx, ox + 3, oy + 28, 3, 1, SLATE_LIGHT);
}

function drawCup(ctx: Ctx, x: number, y: number): void {
  px(ctx, x, y, 5, 6, INK);
  px(ctx, x + 1, y + 1, 3, 4, CREAM);
  px(ctx, x + 1, y + 2, 3, 2, ORANGE);
  px(ctx, x + 1, y + 4, 3, 1, AMBER);
  px(ctx, x + 5, y + 1, 1, 3, INK);
  px(ctx, x + 4, y + 4, 1, 1, INK);
}

function drawCoin(ctx: Ctx, x: number, y: number): void {
  px(ctx, x, y, 4, 4, INK);
  px(ctx, x + 1, y + 1, 2, 2, AMBER);
  px(ctx, x + 1, y + 1, 1, 1, CREAM);
}

function drawVisitor(ctx: Ctx, ox: number, oy: number, t: number, paused: boolean): void {
  if (paused) {
    plazaBody(ctx, ox, oy);
    headFront(ctx, ox, oy, HAIR, HAIR_LIGHT);
    // Se gira al jugador con los brazos quietos y la transacción en pausa.
    px(ctx, ox + 1, oy + 16, 3, 8, INK);
    px(ctx, ox + 2, oy + 17, 1, 5, SKY);
    px(ctx, ox + 11, oy + 16, 3, 8, INK);
    px(ctx, ox + 12, oy + 17, 1, 5, SKY);
    px(ctx, ox + 2, oy + 23, 1, 2, SKIN);
    px(ctx, ox + 12, oy + 23, 1, 2, SKIN);
    px(ctx, ox + 12, oy + 8, 2, 1, AMBER);
    px(ctx, ox + 11, oy + 10, 2, 1, CREAM);
    return;
  }
  const u = mod(t + 1.8, 6.4);
  const reaching = (u >= 1.2 && u < 2.4) || (u >= 3.6 && u < 4.8);
  const holding = u >= 2.4 && u < 3.6;
  plazaBody(ctx, ox, oy);
  const happy = holding ? tick(t, 4, 0.4) === 0 : false;
  plazaHeadSide(ctx, ox, oy + (holding ? tick(t, 4, 0.4) : 0), 0, happy);
  if (reaching) {
    // Brazo extendido hacia el mostrador con la mano abierta.
    px(ctx, ox + 1, oy + 16, 6, 4, INK);
    px(ctx, ox + 2, oy + 17, 4, 2, SKY_LIGHT);
    px(ctx, ox, oy + 17, 2, 2, SKIN);
  } else if (holding) {
    // Sostiene la consumición junto al pecho y asiente.
    px(ctx, ox + 1, oy + 16, 4, 5, INK);
    px(ctx, ox + 2, oy + 17, 2, 3, SKY_LIGHT);
    px(ctx, ox + 1, oy + 18, 2, 2, SKIN);
  } else {
    // Espera con los brazos al costado y da un toque con el pie.
    px(ctx, ox + 1, oy + 15, 3, 8, INK);
    px(ctx, ox + 2, oy + 16, 1, 5, SKY);
    px(ctx, ox + 2, oy + 22, 1, 2, SKIN);
    px(ctx, ox + 11, oy + 15, 2, 8, INK);
    px(ctx, ox + 11, oy + 16, 1, 5, SKY);
    if (u >= 0 && u < 1.2) {
      const tap = tick(t, 3, 0.6);
      px(ctx, ox + 3, oy + 29 + tap, 2, 1, SKY_LIGHT);
    }
  }
  // Pequeños tics de conversación durante la espera y la petición.
  if (u < 1.2 || (u >= 3.6 && u < 4.8)) {
    px(ctx, ox + 11, oy + 4, 2, 1, CREAM);
    px(ctx, ox + 12, oy + 6, 1, 1, AMBER);
  }
}

/**
 * Escenas compartidas de la LAN y la Plaza. Se llama tras drawScenery, antes
 * de los actores, para que los personajes reales sigan por encima. `talking`
 * interrumpe la coreografía (pose atenta fija) y la retoma al cerrarse.
 */
export function drawNpcPairs(
  ctx: Ctx,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
  talking = false,
): void {
  if (map.id !== "lan" && map.id !== "plaza") return;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  const time = Number.isFinite(t) ? Math.max(0, t) : 0;
  const still = s.settings.reducedMotion;
  const anim = still ? 0 : time;
  const previousFill = ctx.fillStyle;
  if (map.id === "lan") {
    if (!hasNpc(map, "zh3rox")) return;
    const x = Math.round(LAN_PAIR_SEAT.x * TILE - ox);
    const y = Math.round((LAN_PAIR_SEAT.y + 1) * TILE - 32 - oy);
    if (visible(x, y, 16, 32)) drawLanPartner(ctx, x, y, anim, talking);
    ctx.fillStyle = previousFill;
    return;
  }
  if (!hasNpc(map, "vendedor")) return;
  const vx = Math.round(PLAZA_PAIR.x * TILE - ox);
  const vy = Math.round((PLAZA_PAIR.y + 1) * TILE - 32 - oy);
  if (visible(vx, vy, 16, 32)) {
    // Sombra de contacto como la de los actores, para no flotar sobre el césped.
    px(ctx, vx + 2, vy + 29, 12, 1, "rgba(16, 8, 24, 0.3)");
    px(ctx, vx, vy + 30, 16, 2, "rgba(16, 8, 24, 0.3)");
    drawVisitor(ctx, vx, vy, anim, talking);
  }
  if (!talking) {
    const u = mod(anim + 1.8, 6.4);
    // Puntos en coordenadas de mundo: mostrador del vendedor y mano del visitante.
    const counterX = 21 * TILE + 8 - ox;
    const counterY = 9 * TILE - oy;
    const handX = PLAZA_PAIR.x * TILE - 3 - ox;
    const handY = (PLAZA_PAIR.y + 1) * TILE - 32 + 16 - oy;
    if (u >= 1.2 && u < 2.4) {
      const k = (u - 1.2) / 1.2;
      const x = Math.round(counterX + (handX - counterX) * k);
      const y = Math.round(counterY + (handY - counterY) * k - Math.sin(k * Math.PI) * 5);
      if (visible(x, y, 5, 6)) drawCup(ctx, x, y);
    } else if (u >= 2.4 && u < 3.6) {
      const x = Math.round(handX + Math.sin(((u - 2.4) / 1.2) * Math.PI));
      const y = Math.round(handY - 2);
      if (visible(x, y, 5, 6)) drawCup(ctx, x, y);
    } else if (u >= 3.6 && u < 4.8) {
      const k = (u - 3.6) / 1.2;
      const x = Math.round(handX + (counterX - handX) * k);
      const y = Math.round(handY + (counterY - handY) * k - Math.sin(k * Math.PI) * 5);
      if (visible(x, y, 4, 4)) drawCoin(ctx, x, y);
    }
  }
  ctx.fillStyle = previousFill;
}
