import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { TILE } from "../engine/tilemap";
import type { GameState } from "./state";

// Tonos de la paleta de la LAN (art/src/tiles/lan.ts).
const SHADOW = "#100818";
const AMBER = "#f88820";
const GREEN = "#58e8a8";
const WHITE = "#f0f0f8";

type LightProfile = {
  /** Tono del charco de luz sobre mesa y suelo. */
  color: string;
  /** Tono del reflejo más cercano a la pantalla. */
  core: string;
  /** Opacidad del reflejo nítido en la mesa. */
  desk: number;
  /** Opacidad del charco en el suelo. */
  floor: number;
  /** El monitor en espera solo deja un brillo pequeño bajo el LED. */
  standby?: boolean;
};

const STANDBY: LightProfile = {
  color: AMBER,
  core: AMBER,
  desk: 0.14,
  floor: 0.035,
  standby: true,
};
const LIVE: LightProfile = { color: GREEN, core: WHITE, desk: 0.24, floor: 0.11 };
const COPY: LightProfile = { color: AMBER, core: WHITE, desk: 0.2, floor: 0.085 };
const TRACE: LightProfile = { color: WHITE, core: WHITE, desk: 0.2, floor: 0.095 };
const LINKED: LightProfile = { color: GREEN, core: WHITE, desk: 0.25, floor: 0.12 };

function lightProfile(
  route: ReturnType<typeof timeline>,
  linked: boolean,
  t: number,
): LightProfile {
  if (linked) return LINKED;
  switch (route) {
    case "closed":
      return STANDBY;
    case "open":
      return LIVE;
    case "copy":
      return COPY;
    case "trace":
      return TRACE;
    default: {
      // El monitor original anima su texto a 3 fps; el reflejo lo acompaña sin saltos.
      const frame = ((Math.floor(t * 3) % 4) + 4) % 4;
      return {
        color: GREEN,
        core: WHITE,
        desk: 0.19 + frame * 0.005,
        floor: 0.09 + frame * 0.0025,
      };
    }
  }
}

/** Primera celda de suelo bajo la mesa; salta sillas, cables y alfombras del pasillo. */
function floorBelow(ground: string[], x: number, y: number): number {
  for (let dy = 1; dy <= 3; dy++) {
    const cell = ground[y + dy]?.[x];
    // V08: f es el suelo-pc transitable que rodea las mesas; , es el pasillo naranja.
    if (cell === "." || cell === "f") return y + dy;
  }
  return -1;
}

/**
 * Reflejos locales de los monitores de la LAN sobre las mesas y el suelo.
 * Se dibuja después del mobiliario CRT y antes de los personajes; nunca pinta
 * sobre la pantalla, el LED, la silla de la última fila ni las celdas ajenas.
 */
export function drawLanLight(
  ctx: Pick<CanvasRenderingContext2D, "globalAlpha" | "fillStyle" | "fillRect">,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
): void {
  if (map.id !== "lan") return;
  const route = timeline(s);
  const linked = Boolean(s.flags.repaired) && (route === "trace" || route === "copy");
  const profile = lightProfile(route, linked, s.settings.reducedMotion ? 0 : t);
  const prevAlpha = ctx.globalAlpha;
  const prevStyle = ctx.fillStyle;
  // No se pinta sobre invitados, enemigos, cofres ni puntos de guardado.
  const occupied = new Set<string>();
  for (const n of map.npcs) occupied.add(`${n.x},${n.y}`);
  for (const spawn of map.spawns) occupied.add(`${spawn.x},${spawn.y}`);
  for (const chest of map.chests) occupied.add(`${chest.x},${chest.y}`);
  for (const save of map.saves) occupied.add(`${save.x},${save.y}`);
  const paint = (x: number, y: number, w: number, h: number, color: string, alpha: number) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, y, w, h);
  };
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "P") continue;
      const px = x * TILE - cx;
      const py = y * TILE - cy;
      // Sombra de contacto del bisel sobre la mesa.
      paint(px + 3, py + 8, 10, 1, SHADOW, 0.35);
      if (profile.standby) {
        // Monitor apagado: apenas el ámbar del LED en el borde de la mesa.
        paint(px + 10, py + 9, 4, 1, profile.color, profile.desk * 0.7);
        paint(px + 11, py + 10, 2, 1, profile.color, profile.desk * 0.45);
      } else {
        // Reflejo nítido justo bajo la pantalla y derrame corto sobre la mesa.
        paint(px + 4, py + 9, 8, 1, profile.core, profile.desk);
        paint(px + 2, py + 10, 12, 2, profile.color, profile.desk * 0.45);
        paint(px + 5, py + 10, 6, 1, profile.core, profile.desk * 0.5);
      }
      const fy = floorBelow(map.ground, x, y);
      if (fy < 0 || occupied.has(`${x},${fy}`)) continue;
      const floorY = fy * TILE - cy;
      // Contacto de la silla con el suelo; no se pinta si hay cables entre medias.
      if (fy - y <= 2) paint(px + 2, floorY, 12, 1, SHADOW, 0.3);
      if (profile.standby) {
        paint(px + 10, floorY + 1, 2, 1, profile.color, profile.floor);
      } else {
        // Charco escalonado, sin degradados ni halos.
        paint(px + 4, floorY + 1, 8, 1, profile.color, profile.floor);
        paint(px + 7, floorY + 1, 2, 1, profile.core, profile.floor * 0.7);
        paint(px + 5, floorY + 2, 6, 1, profile.color, profile.floor * 0.7);
        paint(px + 6, floorY + 3, 4, 1, profile.color, profile.floor * 0.4);
      }
    }
  }
  ctx.globalAlpha = prevAlpha;
  ctx.fillStyle = prevStyle;
}
