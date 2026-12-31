import {
  distance,
  same,
  type Board,
  type Cell,
  type Device,
  type Match,
  type Order,
  type Unit,
} from "./types";

type Seed = readonly [kind: Device["kind"], x: number, y: number, on?: boolean];

// Objetos con acción táctica en coordenadas de mundo. El mobiliario decorativo
// (sillas, carteles, cajas, velas...) no se registra.
const SEEDS: Readonly<Record<string, readonly Seed[]>> = {
  lan: [
    ["power", 12, 6],
    ["power", 17, 6],
    ["server", 26, 3],
    ["speaker", 7, 4],
    ["speaker", 22, 4],
    ["fan", 5, 4],
    ["fan", 24, 4],
    ["drink", 25, 6],
    ["table", 3, 6],
    ["table", 8, 6],
    ["table", 21, 6],
    ["table", 3, 9],
    ["table", 8, 9],
    ["table", 21, 9],
    ["table", 3, 12],
    ["table", 8, 12],
    ["table", 21, 12],
  ],
  mafia: [
    ["table", 2, 5],
    ["table", 16, 5],
    ["table", 2, 10],
    ["table", 16, 10],
  ],
  cueva: [
    ["server", 10, 9],
    ["server", 19, 9],
  ],
  futuro: [
    ["server", 2, 3],
    ["server", 6, 3],
    ["server", 10, 3],
    ["server", 20, 3],
    ["server", 24, 3],
  ],
  nucleo: [
    ["server", 1, 2],
    ["server", 17, 2],
    ["server", 1, 7],
    ["server", 17, 7],
  ],
  plaza: [
    ["drink", 6, 8],
    ["drink", 21, 8],
    ["drink", 7, 13],
    ["drink", 20, 13],
  ],
};

function inside(board: Board, x: number, y: number): boolean {
  return (
    x >= board.left &&
    x < board.left + board.width &&
    y >= board.top &&
    y < board.top + board.height
  );
}

/** Crea los objetos utilizables del mapa que caen dentro del tablero activo. */
export function createDevices(board: Board, mapId: string): Device[] {
  const seeds = SEEDS[mapId];
  if (!seeds) return [];
  return seeds
    .filter(([, x, y]) => inside(board, x, y))
    .map(([kind, x, y, on = true]) => ({
      id: `${kind}-${x}-${y}`,
      kind,
      x,
      y,
      on,
    }));
}

/** Objetos que una unidad puede usar: alcance 1, incluida su propia casilla. */
export function nearby(m: Match, u: Unit): Device[] {
  return m.devices.filter((device) => distance(device, u) <= 1);
}

export function focusedDevice(m: Match, cursor: Cell | undefined, order?: Order) {
  if (cursor)
    return (
      m.devices.find((d) => same(d, cursor)) ?? m.devices.find((d) => distance(d, cursor) === 1)
    );
  if (!order?.focus) return undefined;
  // Volcar apunta al destino; la primera casilla de peligro es la mesa original.
  if (order.label.startsWith("Volcar mesa")) {
    const source = order.danger?.[0];
    if (source) return m.devices.find((d) => d.kind === "table" && same(d, source));
  }
  const focus = order.focus;
  return m.devices.find(
    (d) =>
      d === focus ||
      (same(d, focus) &&
        ((d.kind === "fan" && order.label === "Ventilador") ||
          (d.kind === "drink" && order.label === "Derramar bebida"))),
  );
}
