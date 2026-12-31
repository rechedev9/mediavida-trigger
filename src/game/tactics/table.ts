import { spendAction } from "./budget";
import { distance, type Board, type Cell, type Match, type Order, type Unit, same } from "./types";

type Terrain = ReturnType<Board["terrain"]>;

type Direction = {
  dx: number;
  dy: number;
  name: string;
};

const DIRECTIONS: readonly Direction[] = [
  { dx: 0, dy: -1, name: "norte" },
  { dx: 1, dy: 0, name: "este" },
  { dx: 0, dy: 1, name: "sur" },
  { dx: -1, dy: 0, name: "oeste" },
];

// Cada tablero conserva una única capa de cambios sobre su terreno original.
// El wrapper no se referencia a sí mismo ni guarda el tablero: evita ciclos y
// permite que JSON.stringify(board) siga funcionando tras volcar una mesa.
const OVERLAYS = new WeakMap<Board, Map<string, Terrain>>();

function key(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

function inBounds(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

function setOverrides(board: Board, changes: readonly (readonly [Cell, Terrain])[]): void {
  let overlay = OVERLAYS.get(board);
  if (!overlay) {
    overlay = new Map<string, Terrain>();
    OVERLAYS.set(board, overlay);
    const original = board.terrain;
    const pending = overlay;
    board.terrain = (cell: Cell) => pending.get(key(cell)) ?? original(cell);
  }
  for (const [cell, terrain] of changes) overlay.set(key(cell), terrain);
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function livingUnit(m: Match, cell: Cell): Unit | undefined {
  return m.units.find((unit) => alive(unit) && same(unit, cell));
}

function deviceAt(m: Match, cell: Cell): Match["devices"][number] | undefined {
  return m.devices.find((device) => same(device, cell));
}

function insideBoard(m: Match, cell: Cell): boolean {
  return inBounds(m.board, cell);
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede volcar una mesa.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción disponible.";
  return null;
}

function structuralProblem(m: Match, source: Cell, destination: Cell): string | null {
  if (!insideBoard(m, destination)) return "La mesa caería fuera del tablero.";
  const targetTerrain = m.board.terrain(destination);
  if (targetTerrain === "wall") return "La mesa no puede volcarse contra un muro.";
  if (targetTerrain === "table") return "Ya hay otra mesa en esa casilla.";
  if (targetTerrain !== "floor") return "La mesa solo puede volcarse sobre suelo libre.";
  const blocker = livingUnit(m, destination);
  if (blocker) return `La mesa no puede volcarse sobre ${blocker.name}.`;
  if (deviceAt(m, destination)) return "La mesa no puede volcarse sobre un objeto.";
  if (!insideBoard(m, source)) return "La mesa está fuera del tablero.";
  if (m.board.terrain(source) !== "table") return "La casilla señalada ya no tiene mesa.";
  const sourceDevice = deviceAt(m, source);
  if (sourceDevice && sourceDevice.kind !== "table") {
    return "La mesa tiene un objeto encima que impide volcarla.";
  }
  return null;
}

function problem(m: Match, u: Unit, source: Cell, destination: Cell): string | null {
  if (distance(u, source) !== 1) return "La mesa ya no está adyacente a la unidad.";
  return structuralProblem(m, source, destination) ?? readiness(m, u);
}

function flip(m: Match, source: Cell, destination: Cell): void {
  setOverrides(m.board, [
    [source, "floor"],
    [destination, "table"],
  ]);
  for (const device of m.devices) {
    if (device.kind === "table" && same(device, source)) {
      device.x = destination.x;
      device.y = destination.y;
    }
  }
}

/**
 * Órdenes para volcar una mesa adyacente a `u` hacia una de las cuatro
 * casillas contiguas. Cada orden señala en `focus` la nueva casilla de la mesa
 * y en `danger` las dos casillas cuyo terreno cambia. La vista previa no muta
 * el encuentro; al aplicar se revalida todo, se gasta una acción y solo
 * entonces se actualiza el terreno (y la mesa-objeto si la hubiera). Las
 * casillas ocupadas, muros, objetos, bordes u otras mesas quedan deshabilitados
 * y su `apply` devuelve `false` sin tocar el estado.
 */
export function tables(m: Match, u: Unit): Order[] {
  const sources: Cell[] = [];
  for (let y = m.board.top; y < m.board.top + m.board.height; y++) {
    for (let x = m.board.left; x < m.board.left + m.board.width; x++) {
      const cell = { x, y };
      if (distance(u, cell) === 1 && m.board.terrain(cell) === "table") sources.push(cell);
    }
  }

  const orders: Order[] = [];
  for (const source of sources) {
    for (const direction of DIRECTIONS) {
      const destination: Cell = { x: source.x + direction.dx, y: source.y + direction.dy };
      const reason = problem(m, u, source, destination);
      const disabled = reason !== null;
      const label = `Volcar mesa (${source.x},${source.y}) hacia el ${direction.name}`;
      const hint = disabled
        ? `${reason} La mesa quedaría en (${destination.x},${destination.y}) y (${source.x},${source.y}) pasaría a suelo.`
        : `La mesa pasa de (${source.x},${source.y}) a (${destination.x},${destination.y}): cubre el lado ${direction.name}, deja libre (${source.x},${source.y}) y gasta la acción.`;
      orders.push({
        label,
        hint,
        ...(disabled ? { disabled: true } : {}),
        focus: destination,
        danger: [source, destination],
        apply: () => {
          if (problem(m, u, source, destination) !== null) return false;
          if (!spendAction(u)) return false;
          flip(m, source, destination);
          return true;
        },
      });
    }
  }
  return orders;
}
