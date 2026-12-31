import { techDef } from "../../data/techs";
import { spendAction } from "./budget";
import { effect } from "./effect";
import { record } from "./history";
import { visible } from "./sight";
import { distance, same, type Board, type Cell, type Match, type Order, type Unit } from "./types";

/** Prefijo de bandera de una trampa Spoiler: `trap:x:y = índice del dueño + 1`. */
const TRAP_PREFIX = "trap:";

/** Alcance en casillas para marcar la trampa, igual que la técnica Spoiler. */
export const TRAP_RANGE = 4;

const FALLBACK_FRACTION = 0.25;
const SPOILER = techDef("spoiler");

// Solo cuentan las trampas armadas por esta sesión del Match: copiar banderas
// a otra escena o recargar una partida no vuelve a activar una trampa.
const ARMED = new WeakMap<Match, Set<string>>();

/** Clave de bandera de una trampa en `p`. */
export function trapFlag(p: Cell): string {
  return `${TRAP_PREFIX}${p.x}:${p.y}`;
}

function positiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function inside(board: Board, p: Cell): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function parseKey(key: string): Cell | null {
  if (!key.startsWith(TRAP_PREFIX)) return null;
  const parts = key.slice(TRAP_PREFIX.length).split(":");
  if (parts.length !== 2) return null;
  const [xs, ys] = parts;
  if (!xs || !ys || !/^-?\d+$/.test(xs) || !/^-?\d+$/.test(ys)) return null;
  const x = Number(xs);
  const y = Number(ys);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  return { x, y };
}

function validTrapCell(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return false;
  const terrain = board.terrain(p);
  return terrain !== "wall" && terrain !== "table";
}

function canUseSpoiler(u: Unit): boolean {
  if (u.id === "stiles" || u.key === "stiles") return true;
  return SPOILER !== null && SPOILER.users.includes(u.id);
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede preparar una trampa Spoiler.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede preparar una trampa.";
  if (!u.action) return "No queda acción disponible.";
  if (!Number.isInteger(u.x) || !Number.isInteger(u.y))
    return "La unidad no ocupa una casilla válida.";
  return null;
}

function armedValue(m: Match, p: Cell): number | null {
  const value = m.flags[trapFlag(p)];
  return positiveInt(value) ? value : null;
}

function ownerOf(m: Match, value: number): Unit | null {
  const owner = m.units[value - 1];
  return owner && owner.side === "party" ? owner : null;
}

function cellProblem(m: Match, cell: Cell): string | null {
  if (!inside(m.board, cell)) return "La casilla está fuera del tablero.";
  const terrain = m.board.terrain(cell);
  if (terrain === "wall") return "No se puede marcar un muro.";
  if (terrain === "table") return "Una mesa no admite una trampa.";
  if (m.devices.some((device) => same(device, cell))) return "Hay un objeto en esa casilla.";
  if (m.units.some((unit) => alive(unit) && same(unit, cell))) {
    return "Hay una unidad en esa casilla.";
  }
  if (trapped(m, cell)) return "Ya hay una trampa en esa casilla.";
  return null;
}

function problem(m: Match, u: Unit, cell: Cell): string | null {
  const ready = readiness(m, u);
  if (ready !== null) return ready;
  if (!inside(m.board, cell)) return "La casilla está fuera del tablero.";
  if (distance(u, cell) > TRAP_RANGE) {
    return `La casilla está fuera de alcance (${TRAP_RANGE} casillas).`;
  }
  const issue = cellProblem(m, cell);
  if (issue !== null) return issue;
  if (!visible(m.board, u, cell)) return "No hay línea de visión hasta la casilla.";
  return null;
}

function trapDamage(owner: Unit | null, victim: Unit): number {
  if (owner && SPOILER) {
    const amount = effect(owner, victim, SPOILER);
    if (Number.isFinite(amount) && amount > 0) return Math.max(1, Math.round(amount));
  }
  const max = Number.isFinite(victim.maxHp) && victim.maxHp > 0 ? victim.maxHp : 1;
  return Math.max(1, Math.round(max * FALLBACK_FRACTION));
}

function place(m: Match, u: Unit, cell: Cell): boolean {
  if (problem(m, u, cell) !== null) return false;
  const ownerIndex = m.units.indexOf(u);
  if (ownerIndex < 0 || !spendAction(u)) return false;
  const key = trapFlag(cell);
  m.flags[key] = ownerIndex + 1;
  let set = ARMED.get(m);
  if (!set) {
    set = new Set<string>();
    ARMED.set(m, set);
  }
  set.add(key);
  record(
    m,
    `${u.name} prepara una trampa Spoiler en (${cell.x},${cell.y}): salta cuando un rival entra y se consume una vez.`,
  );
  return true;
}

/**
 * Órdenes para marcar una casilla libre con una trampa Spoiler. Solo puede
 * hacerlo Stiles (usuario de la técnica), en su turno, vivo y con la acción
 * principal disponible; el alcance es 4 casillas con línea de visión. La vista
 * previa no muta el encuentro: al aplicar se revalida todo, se gasta la acción
 * y se arma la trampa. Las casillas inválidas quedan deshabilitadas con el
 * motivo en `hint` y su `apply` devuelve `false` sin tocar el estado.
 */
export function traps(m: Match, u: Unit): Order[] {
  if (!canUseSpoiler(u)) return [];
  const cells: Cell[] = [];
  for (let y = m.board.top; y < m.board.top + m.board.height; y++) {
    for (let x = m.board.left; x < m.board.left + m.board.width; x++) {
      const cell = { x, y };
      if (distance(u, cell) > TRAP_RANGE) continue;
      cells.push(cell);
    }
  }
  return cells.map((cell) => {
    const reason = problem(m, u, cell);
    const hint = reason
      ? reason
      : `Marca (${cell.x},${cell.y}): salta cuando un rival entra por movimiento o empujón, aplica Spoiler y se consume una vez. Gasta la acción principal.`;
    return {
      label: `Trampa Spoiler (${cell.x},${cell.y})`,
      hint,
      ...(reason !== null ? { disabled: true } : {}),
      focus: { x: cell.x, y: cell.y },
      danger: [],
      apply: () => place(m, u, cell),
    };
  });
}

/** True si `p` tiene una trampa Spoiler armada y aún sin consumir en este encuentro. */
export function trapped(m: Match, p: Cell): boolean {
  if (!validTrapCell(m.board, p)) return false;
  const key = trapFlag(p);
  if (!ARMED.get(m)?.has(key)) return false;
  return armedValue(m, p) !== null;
}

/**
 * Comprueba la ocupación tras una acción: si un rival vivo ocupa una casilla
 * con trampa armada, la consume (una sola vez), le aplica el daño determinista
 * de Spoiler y lo registra en el historial. Un aliado sobre la trampa no la
 * activa. Sin trampas armadas en este Match —por ejemplo, al cargar otra
 * escena con banderas copiadas— no hace nada.
 */
export function trigger(m: Match): void {
  const set = ARMED.get(m);
  if (!set) return;
  const entries: { key: string; cell: Cell }[] = [];
  for (const key of set) {
    if (!positiveInt(m.flags[key])) {
      set.delete(key);
      continue;
    }
    const cell = parseKey(key);
    if (!cell || !validTrapCell(m.board, cell)) {
      set.delete(key);
      continue;
    }
    entries.push({ key, cell });
  }
  entries.sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x);
  for (const { key, cell } of entries) {
    const value = m.flags[key];
    if (!positiveInt(value)) continue;
    const victim = m.units.find((unit) => unit.side === "enemy" && alive(unit) && same(unit, cell));
    if (!victim) continue;
    delete m.flags[key];
    set.delete(key);
    const owner = ownerOf(m, value);
    const damage = trapDamage(owner, victim);
    victim.hp = Math.max(0, victim.hp - damage);
    const source = owner ? ` de ${owner.name}` : "";
    record(
      m,
      `¡La trampa Spoiler${source} en (${cell.x},${cell.y}) se activa: ${victim.name} recibe ${damage} de daño!`,
    );
  }
  if (set.size === 0) ARMED.delete(m);
}
