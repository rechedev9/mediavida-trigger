import type { Cell, Match } from "./types";

/** Píxeles por casilla del tablero táctico. */
const TILE = 16;
/** Franja superior de la pantalla reservada a la interfaz. */
const HUD = 32;
/** Desplazamiento máximo de la cámara hacia un borde, en píxeles. */
const PAN_MAX = 6;
/** Zona central, en proporción al semiancho, donde no hay desplazamiento. */
const PAN_DEAD = 0.45;
/** Proporción a partir de la cual el desplazamiento alcanza su máximo. */
const PAN_FULL = 0.85;

/**
 * Origen en píxeles del mundo que usa el fondo del combate táctico.
 * La cámara es fija: el tablero de 16x9 casillas mide 256x144 px y cabe entero
 * en la pantalla 256x224 bajo la franja de 32 px, así que el foco (`p`) no
 * desplaza la vista ni provoca barridos. Cualquier desplazamiento horizontal
 * recortaría un borde del tablero; por eso se descarta seguir al actor con
 * tope en bordes.
 */
export function frame(m: Match, p: Cell): { x: number; y: number } {
  void p;
  return { x: m.board.left * TILE, y: m.board.top * TILE - HUD };
}

/**
 * Traslación en píxeles que se suma al origen del tablero para asomarse al
 * margen exterior de la casilla enfocada. Es 0 en la zona central, crece hasta
 * 6 px al enfocar un borde y apunta hacia fuera (el tablero se mueve en sentido
 * contrario al foco para dejar ver el exterior de ese lado). Con movimiento
 * reducido siempre es 0. Es una función pura: al reenfocar el interior vuelve
 * a 0 sin estado ni barrido.
 */
export function pan(m: Match, p: Cell, reduced: boolean): Cell {
  if (reduced || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return { x: 0, y: 0 };
  const b = m.board;
  const cx = Math.max(0, Math.min(b.width - 1, p.x - b.left));
  const cy = Math.max(0, Math.min(b.height - 1, p.y - b.top));
  const nx = (cx + 0.5 - b.width / 2) / (b.width / 2);
  const ny = (cy + 0.5 - b.height / 2) / (b.height / 2);
  const axis = (n: number): number => {
    const t = Math.max(0, Math.min(1, (Math.abs(n) - PAN_DEAD) / (PAN_FULL - PAN_DEAD)));
    return t === 0 ? 0 : -Math.sign(n) * PAN_MAX * t;
  };
  let x = axis(nx);
  let y = axis(ny);
  const mag = Math.hypot(x, y);
  if (mag > PAN_MAX) {
    x *= PAN_MAX / mag;
    y *= PAN_MAX / mag;
  }
  return { x, y };
}
