import { expect, test } from "bun:test";
import { QUOTE_USED_FLAG, quoteDamage, quotes, remember } from "../src/game/tactics/quote";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 3,
    x: 1,
    y: 1,
    hp: 50,
    maxHp: 50,
    mp: 8,
    maxMp: 10,
    stats: {
      fuerza: 8,
      aguante: 7,
      velocidad: 12,
      magia: 6,
      precision: 9,
      evasion: 8,
      defMagica: 5,
    },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[], order = units.map((u) => u.key)): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

function snapshot(m: Match): string {
  return JSON.stringify({ units: m.units, flags: m.flags, order: m.order, round: m.round });
}

test("T44: remember prevé la cita sin mutar y aplicar gasta solo la acción principal", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES", mp: 7 });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, troll], ["stiles", "novato", "e0"]);

  remember(m, novato, troll, 31, null);
  const before = snapshot(m);
  const orders = quotes(m, stiles);

  expect(snapshot(m)).toBe(before);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de cita");
  expect(order.disabled).toBeUndefined();
  expect(order.label).toContain("Novato");
  expect(order.label).toContain("Físico");
  expect(order.hint).toContain("50%");
  expect(order.hint).toContain("16");
  expect(order.hint).toContain("Troll");
  expect(order.focus).toEqual({ x: troll.x, y: troll.y });
  expect(quoteDamage(31)).toBe(16);

  expect(order.apply()).toBe(true);
  expect(stiles.action).toBe(false);
  expect(stiles.mp).toBe(7);
  expect(stiles.steps).toBe(4);
  expect(stiles.bonus).toBe(true);
  expect(stiles.reaction).toBe(true);
  expect(troll.hp).toBe(84);
  expect(m.flags[QUOTE_USED_FLAG]).toBe(1);
  expect(order.apply()).toBe(false);
  expect(troll.hp).toBe(84);

  const after = quotes(m, stiles);
  expect(after).toHaveLength(1);
  expect(after[0]?.disabled).toBe(true);
  expect(after[0]?.label).toContain("caducada");
  expect(after[0]?.apply()).toBe(false);
});

test("T44: la última técnica ofensiva sustituye a la anterior y conserva su elemento", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const tute = unit("tute", { name: "tute" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, tute, troll], ["tute", "novato", "stiles", "e0"]);

  remember(m, novato, troll, 20, "rayo");
  remember(m, stiles, troll, 40, "fuego");
  const orders = quotes(m, tute);

  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de cita");
  expect(order.label).toContain("STILES");
  expect(order.label).toContain("Fuego");
  expect(order.hint).toContain("20");
  expect(order.hint).toContain("Troll");
  expect(order.apply()).toBe(true);
  expect(troll.hp).toBe(80);
});

test("T44: ignora enemigos, aliados, daño inválido, elementos raros y unidades ajenas", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const tute = unit("tute", { name: "tute" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const foreign = unit("ajena");
  const dead = unit("caido", { hp: 0 });
  const m = match([novato, stiles, tute, troll, dead], ["stiles", "tute", "novato", "e0"]);

  remember(m, novato, troll, 20, "rayo");
  remember(m, troll, novato, 50, "fuego");
  remember(m, novato, stiles, 30, null);
  remember(m, novato, troll, 0, "hielo");
  remember(m, novato, troll, -5, "hielo");
  remember(m, novato, troll, Number.NaN, "hielo");
  remember(m, novato, troll, Number.POSITIVE_INFINITY, "hielo");
  // @ts-expect-error -- Simula un elemento desconocido en tiempo de ejecución.
  remember(m, novato, troll, 30, "luz");
  remember(m, foreign, troll, 30, null);
  remember(m, dead, troll, 30, null);

  const orders = quotes(m, stiles);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.label).toContain("Rayo");
  expect(orders[0]?.hint).toContain("10");
  expect(orders[0]?.apply()).toBe(true);
  expect(troll.hp).toBe(90);
});

test("T44: caduca al cambiar de ronda sin mutar durante la previsión", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, troll], ["stiles", "novato", "e0"]);

  remember(m, novato, troll, 30, "hielo");
  const order = quotes(m, stiles)[0];
  if (!order) throw new Error("Falta la orden de cita");
  m.round = 2;
  const before = snapshot(m);
  expect(quotes(m, stiles)).toEqual([]);
  expect(snapshot(m)).toBe(before);
  expect(order.apply()).toBe(false);
  expect(troll.hp).toBe(100);
  expect(stiles.action).toBe(true);
});

test("T44: una sola cita por ronda, caduca al usarse y no genera otra cita", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const tute = unit("tute", { name: "tute" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, tute, troll], ["stiles", "tute", "novato", "e0"]);

  remember(m, novato, troll, 20, "rayo");
  const used = quotes(m, stiles)[0];
  if (!used) throw new Error("Falta la orden de cita");
  expect(used.apply()).toBe(true);
  expect(troll.hp).toBe(90);

  // Otra técnica en la misma ronda no habilita una segunda cita.
  remember(m, novato, troll, 40, "fuego");
  m.order = ["tute", "novato", "e0"];
  const blocked = quotes(m, tute);
  expect(blocked).toHaveLength(1);
  expect(blocked[0]?.disabled).toBe(true);
  expect(blocked[0]?.label).toContain("caducada");
  expect(blocked[0]?.apply()).toBe(false);
  expect(tute.action).toBe(true);
  expect(troll.hp).toBe(90);

  // Al cambiar de ronda la cita anterior caduca y no se regenera sola.
  m.round = 2;
  for (const u of m.units) {
    u.action = true;
    u.bonus = true;
    u.reaction = true;
    u.steps = 4;
  }
  m.order = ["tute", "novato", "stiles", "e0"];
  expect(quotes(m, tute)).toEqual([]);

  // Una técnica nueva en la ronda 2 abre una cita nueva.
  remember(m, stiles, troll, 50, "sombra");
  const fresh = quotes(m, tute)[0];
  if (!fresh) throw new Error("Falta la cita nueva");
  expect(fresh.label).toContain("Sombra");
  expect(fresh.hint).toContain("25");
  expect(fresh.apply()).toBe(true);
  expect(troll.hp).toBe(65);
});

test("T44: solo la unidad activa, viva y con acción principal puede citar", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, troll], ["novato", "stiles", "e0"]);

  remember(m, novato, troll, 20, "rayo");
  const wrongTurn = quotes(m, stiles)[0];
  expect(wrongTurn?.disabled).toBe(true);
  expect(wrongTurn?.hint).toContain("turno");
  expect(wrongTurn?.apply()).toBe(false);
  expect(stiles.action).toBe(true);

  m.order = ["stiles", "novato", "e0"];
  stiles.hp = 0;
  const dead = quotes(m, stiles)[0];
  expect(dead?.disabled).toBe(true);
  expect(dead?.hint).toContain("fuera de combate");
  expect(dead?.apply()).toBe(false);
  expect(troll.hp).toBe(100);

  stiles.hp = 50;
  stiles.action = false;
  const spent = quotes(m, stiles)[0];
  expect(spent?.disabled).toBe(true);
  expect(spent?.hint).toContain("acción principal");
  expect(spent?.apply()).toBe(false);
  expect(troll.hp).toBe(100);

  expect(quotes(m, troll)).toEqual([]);
  expect(quotes(m, unit("ajena"))).toEqual([]);
});

test("T44: un blanco caído o una cita reemplazada invalidan la orden prevista", () => {
  const novato = unit("novato", { name: "Novato" });
  const stiles = unit("stiles", { name: "STILES" });
  const troll = unit("e0", { name: "Troll", side: "enemy", hp: 100, maxHp: 100 });
  const m = match([novato, stiles, troll], ["stiles", "novato", "e0"]);

  remember(m, novato, troll, 20, "rayo");
  const stale = quotes(m, stiles)[0];
  if (!stale) throw new Error("Falta la orden de cita");
  remember(m, novato, troll, 40, "hielo");
  expect(stale.apply()).toBe(false);
  expect(troll.hp).toBe(100);
  expect(stiles.action).toBe(true);

  const current = quotes(m, stiles)[0];
  expect(current?.hint).toContain("20");
  troll.hp = 0;
  expect(quotes(m, stiles)).toEqual([]);
  expect(current?.apply()).toBe(false);
  expect(stiles.action).toBe(true);
});
