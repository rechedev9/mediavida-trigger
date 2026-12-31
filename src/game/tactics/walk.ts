import { spendSteps } from "./budget";
import type { Cell, Unit } from "./types";

/** Duración de una casilla al ritmo de paseo del mapa (16 px a 72 px/s). */
const STEP_SECONDS = 16 / 72;
const EPS = 1e-9;

type Facing = "down" | "up" | "side";

function facing(from: Cell, to: Cell): Facing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx !== 0) return "side";
  return dy < 0 ? "up" : "down";
}

/**
 * Recorrido animado de una ruta ya validada (sin la casilla de origen).
 * Descuenta un paso al llegar a cada casilla y termina en la última.
 */
export class Walk {
  private readonly unit: Unit;
  private readonly origin: Cell;
  private readonly path: Cell[];
  private readonly reduced: boolean;
  private elapsed = 0;
  private arrived = 0;
  private done: boolean;

  constructor(u: Unit, path: Cell[], reduced: boolean) {
    this.unit = u;
    this.origin = { x: u.x, y: u.y };
    this.path = path.map((cell) => ({ x: cell.x, y: cell.y }));
    this.reduced = reduced;
    this.done = this.path.length === 0;
    if (this.reduced && !this.done) this.complete();
  }

  /** Avanza el desplazamiento; devuelve true cuando la ruta ha terminado. */
  update(dt: number): boolean {
    if (this.done) return true;
    if (Number.isFinite(dt) && dt > 0) this.elapsed += dt;
    if (this.reduced) {
      this.complete();
      return true;
    }
    const n = this.path.length;
    const completed = Math.min(n, Math.floor((this.elapsed + EPS) / STEP_SECONDS));
    this.settle(completed);
    if (completed >= n) {
      this.finish();
      return true;
    }
    return false;
  }

  /** Coordenadas interpoladas de la unidad en el tablero. */
  get position(): Cell {
    if (this.done || this.path.length === 0) return this.lastCell();
    const index = Math.min(this.path.length - 1, this.arrived);
    const to = this.path[index] ?? this.lastCell();
    const from = index === 0 ? this.origin : (this.path[index - 1] ?? this.origin);
    const frac = Math.min(1, Math.max(0, this.elapsed / STEP_SECONDS - index));
    return {
      x: from.x + (to.x - from.x) * frac,
      y: from.y + (to.y - from.y) * frac,
    };
  }

  /** Etiqueta de animación para los sprites del mapa. */
  get anim(): string {
    const facingTag = this.currentFacing();
    return this.done ? `idle-${facingTag}` : `walk-${facingTag}`;
  }

  private lastCell(): Cell {
    const last = this.path.at(-1);
    return last ? { x: last.x, y: last.y } : { x: this.origin.x, y: this.origin.y };
  }

  private currentFacing(): Facing {
    if (this.path.length === 0) return "down";
    const index = Math.min(this.path.length - 1, this.arrived);
    const to = this.path[index];
    if (!to) return "down";
    const from = index === 0 ? this.origin : (this.path[index - 1] ?? this.origin);
    return facing(from, to);
  }

  /** Descuenta los pasos de las casillas alcanzadas, sin repetir ninguno. */
  private settle(completed: number): void {
    while (this.arrived < completed) {
      const cell = this.path[this.arrived];
      this.arrived++;
      if (cell) spendSteps(this.unit, 1);
    }
  }

  private complete(): void {
    this.settle(this.path.length);
    this.finish();
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.elapsed = this.path.length * STEP_SECONDS;
    const last = this.path.at(-1);
    if (last) {
      this.unit.x = last.x;
      this.unit.y = last.y;
    }
  }
}
