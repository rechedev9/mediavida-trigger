import { expect, test } from "bun:test";
import {
  blownKey,
  blast,
  explode,
  overloadKey,
  SERVER_BLAST_FRACTION,
  SERVER_RADIUS,
  servers,
} from "../src/game/tactics/server";
import type { Board, Device, Match, Order, Unit } from "../src/game/tactics/types";

const openBoard = (): Board => ({
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
});

const makeUnit = (
  key: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  hp = 10,
  maxHp = hp,
): Unit => ({
  key,
  id: key,
  side,
  name: key,
  level: 1,
  hp,
  maxHp,
  mp: 0,
  maxMp: 0,
  stats: {
    fuerza: 1,
    aguante: 1,
    velocidad: 1,
    magia: 1,
    precision: 1,
    evasion: 1,
    defMagica: 1,
  },
  steps: 4,
  action: true,
  bonus: true,
  reaction: true,
  reserved: false,
  x,
  y,
});

const serverAt = (x: number, y: number): Device => ({
  id: `server-${x}-${y}`,
  kind: "server",
  x,
  y,
  on: true,
});

const makeMatch = (units: Unit[], devices: Device[], board = openBoard()): Match => ({
  board,
  units,
  devices,
  intents: [],
  round: 1,
  order: units[0] ? [units[0].key] : [],
  log: [],
  flags: {},
});

function find(orders: Order[], label: string): Order {
  const order = orders.find((candidate) => candidate.label === label);
  if (!order) throw new Error(`Falta la orden ${label}`);
  return order;
}

test("sin servidor cercano no hay órdenes y los demás objetos no cuentan", () => {
  const u = makeUnit("novato", "party", 2, 2);
  const far = makeMatch(
    [u],
    [serverAt(6, 6), { id: "power-3-2", kind: "power", x: 3, y: 2, on: true }],
  );
  expect(servers(far, u)).toEqual([]);
});

test("sobrecargar avisa una ronda entera con radio y momento visibles y no muta al consultar", () => {
  const u = makeUnit("novato", "party", 4, 5);
  const enemy = makeUnit("troll", "enemy", 5, 5);
  const device = serverAt(5, 5);
  const m = makeMatch([u, enemy], [device]);

  const before = servers(m, u);
  const order = find(before, "Sobrecargar con fuego");
  expect(order.disabled).toBe(false);
  expect(order.focus).toBe(device);
  expect(order.hint).toContain("ronda 2");
  expect(order.hint).toContain(`radio ${SERVER_RADIUS}`);
  expect(order.danger).toHaveLength(13);
  expect(order.danger).toContainEqual({ x: 5, y: 5 });
  expect(order.danger).not.toContainEqual({ x: 8, y: 5 });
  expect(m.flags).toEqual({});
  expect(m.log).toEqual([]);
  expect(blast(m)).toEqual([]);
  expect(u.action).toBe(true);
  expect(enemy.hp).toBe(10);

  expect(order.apply()).toBe(true);
  expect(u.action).toBe(false);
  expect(m.flags[overloadKey(device.id)]).toBe(2);
  expect(device.on).toBe(true);
  expect(m.log.some((line) => line.includes("ronda 2"))).toBe(true);
  expect(m.log.some((line) => line.includes(`radio de ${SERVER_RADIUS}`))).toBe(true);
  expect(blast(m)).toEqual(order.danger ?? []);
  expect(enemy.hp).toBe(10);
});

test("el peligro sigue visible toda la ronda y explota solo al iniciar la siguiente", () => {
  const u = makeUnit("novato", "party", 4, 5);
  const ally = makeUnit("aliada", "party", 6, 5);
  const enemy = makeUnit("troll", "enemy", 5, 6);
  const far = makeUnit("lejos", "enemy", 10, 5);
  const device = serverAt(5, 5);
  const m = makeMatch([u, ally, enemy, far], [device]);

  expect(find(servers(m, u), "Sobrecargar con fuego").apply()).toBe(true);
  const danger = blast(m);
  expect(danger.length).toBe(13);

  // Al iniciar la misma ronda todavía no hay daño.
  explode(m);
  expect([u.hp, ally.hp, enemy.hp, far.hp]).toEqual([10, 10, 10, 10]);
  expect(blast(m)).toEqual(danger);

  // Al iniciar la ronda 2 estalla una sola vez y alcanza a todos los del radio.
  m.round = 2;
  explode(m);
  const hit = Math.round(10 * SERVER_BLAST_FRACTION);
  expect([u.hp, ally.hp, enemy.hp, far.hp]).toEqual([10 - hit, 10 - hit, 10 - hit, 10]);
  expect(blast(m)).toEqual([]);
  expect(device.on).toBe(false);
  expect(m.flags[overloadKey(device.id)]).toBeUndefined();
  expect(m.flags[blownKey(device.id)]).toBe(1);
  expect(m.log.some((line) => line.includes("explota"))).toBe(true);

  // Repetir la llamada o recargar el servidor no repite la explosión.
  explode(m);
  expect([u.hp, ally.hp, enemy.hp]).toEqual([10 - hit, 10 - hit, 10 - hit]);
  device.on = true;
  m.round = 3;
  explode(m);
  expect([u.hp, ally.hp, enemy.hp]).toEqual([10 - hit, 10 - hit, 10 - hit]);
  const after = servers(m, u);
  expect(after.every((order) => order.disabled)).toBe(true);
  expect(after.some((order) => order.label === "Sobrecargar con fuego")).toBe(false);
});

test("desactivar el servidor antes de la siguiente ronda evita daño y explosión", () => {
  const u = makeUnit("novato", "party", 4, 5);
  const ally = makeUnit("aliada", "party", 6, 5);
  const enemy = makeUnit("troll", "enemy", 5, 5);
  const device = serverAt(5, 5);
  const m = makeMatch([u, ally, enemy], [device]);

  expect(find(servers(m, u), "Sobrecargar con fuego").apply()).toBe(true);
  // El mismo actor ya gastó su acción.
  expect(find(servers(m, u), "Desactivar servidor").disabled).toBe(true);

  m.order = [ally.key];
  const pending = servers(m, ally);
  expect(find(pending, "Sobrecarga en curso").danger?.length).toBeGreaterThan(0);
  const neutralize = find(pending, "Desactivar servidor");
  expect(neutralize.disabled).toBe(false);
  expect(neutralize.apply()).toBe(true);
  expect(ally.action).toBe(false);
  expect(device.on).toBe(false);
  expect(m.flags[overloadKey(device.id)]).toBeUndefined();
  expect(blast(m)).toEqual([]);
  expect(m.log.some((line) => line.includes("sin explosión"))).toBe(true);

  m.round = 2;
  explode(m);
  expect([u.hp, ally.hp, enemy.hp]).toEqual([10, 10, 10]);
  expect(m.flags[blownKey(device.id)]).toBeUndefined();
  expect(blast(m)).toEqual([]);
});

test("apagar el servidor por fuera también neutraliza la sobrecarga al iniciar ronda", () => {
  const u = makeUnit("novato", "party", 4, 5);
  const enemy = makeUnit("troll", "enemy", 5, 5);
  const device = serverAt(5, 5);
  const m = makeMatch([u, enemy], [device]);

  expect(find(servers(m, u), "Sobrecargar con fuego").apply()).toBe(true);
  device.on = false;
  expect(blast(m)).toEqual([]);
  m.round = 2;
  explode(m);
  expect([u.hp, enemy.hp]).toEqual([10, 10]);
  expect(m.flags[overloadKey(device.id)]).toBeUndefined();
  expect(m.flags[blownKey(device.id)]).toBeUndefined();
});

test("sin acción la orden queda deshabilitada y apply no cambia nada", () => {
  const u = makeUnit("novato", "party", 4, 5);
  const device = serverAt(5, 5);
  const m = makeMatch([u], [device]);
  u.action = false;
  const order = find(servers(m, u), "Sobrecargar con fuego");
  expect(order.disabled).toBe(true);
  expect(order.apply()).toBe(false);
  expect(m.flags).toEqual({});
  expect(device.on).toBe(true);
});

test("el radio se recorta al tablero, ignora muros y no duplica casillas entre servidores", () => {
  const board: Board = {
    ...openBoard(),
    terrain: (p) => (p.x === 6 && p.y === 5 ? "wall" : "floor"),
  };
  const u1 = makeUnit("uno", "party", 4, 5);
  const u2 = makeUnit("dos", "party", 7, 5);
  const first = serverAt(5, 5);
  const second = serverAt(7, 4);
  const m = makeMatch([u1, u2], [first, second], board);

  expect(find(servers(m, u1), "Sobrecargar con fuego").apply()).toBe(true);
  m.order = [u2.key];
  expect(find(servers(m, u2), "Sobrecargar con fuego").apply()).toBe(true);

  const danger = blast(m);
  expect(danger).not.toContainEqual({ x: 6, y: 5 });
  expect(new Set(danger.map((cell) => `${cell.x},${cell.y}`)).size).toBe(danger.length);
  expect(danger).toEqual(danger.toSorted((a, b) => a.y - b.y || a.x - b.x));

  const edgeBoard = openBoard();
  edgeBoard.left = 0;
  edgeBoard.top = 0;
  const edgeDevice = serverAt(0, 0);
  const edgeUnit = makeUnit("borde", "party", 1, 0);
  const edge = makeMatch([edgeUnit], [edgeDevice], edgeBoard);
  expect(find(servers(edge, edgeUnit), "Sobrecargar con fuego").apply()).toBe(true);
  const edgeDanger = blast(edge);
  expect(edgeDanger).toEqual([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 0, y: 2 },
  ]);
});
