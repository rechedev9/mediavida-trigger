import { expect, test } from "bun:test";
import { effect } from "../src/game/tactics/effect";
import { edits } from "../src/game/tactics/edit";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 8,
  aguante: 6,
  velocidad: 5,
  magia: 4,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 2,
    x: 2,
    y: 2,
    hp: 20,
    maxHp: 20,
    mp: 10,
    maxMp: 10,
    stats: { ...STATS },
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

test("T46: vista previa pura y aplicar redirige la reserva gastando reacción y reserva", () => {
  const u = unit("novato", { x: 1, y: 2, mp: 9, bonus: true, steps: 3 });
  const ally = unit("tute", { x: 3, y: 2, action: false, reserved: true, mp: 7 });
  const foe = unit("clon", { side: "enemy", x: 4, y: 2, hp: 15 });
  const m = match([u, ally, foe], ["novato", "tute", "clon"]);
  const before = JSON.stringify(m);

  const orders = edits(m, u);
  expect(orders).toHaveLength(1);
  expect(JSON.stringify(m)).toBe(before);

  const expected = effect(ally, foe, null);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de edición");
  expect(order.label).toContain("Editar");
  expect(order.hint).toContain(String(expected));
  expect(order.focus).toEqual({ x: 4, y: 2 });
  expect(order.apply()).toBe(true);

  expect(foe.hp).toBe(Math.max(0, 15 - expected));
  expect(ally.reserved).toBe(false);
  expect(ally.action).toBe(false);
  expect(ally.mp).toBe(7);
  expect(u.reaction).toBe(false);
  expect(u.action).toBe(true);
  expect(u.bonus).toBe(true);
  expect(u.steps).toBe(3);
  expect(u.mp).toBe(9);

  expect(order.apply()).toBe(false);
  expect(foe.hp).toBe(Math.max(0, 15 - expected));
  expect(edits(m, u)).toHaveLength(0);
});

test("T46: rechaza sin reacción, inactivo, caído, ajeno o sin reserva válida", () => {
  const active = unit("novato", { x: 1, y: 2 });
  const reserved = unit("tute", { x: 3, y: 2, action: false, reserved: true });
  const foe = unit("clon", { side: "enemy", x: 4, y: 2 });
  const m = match([active, reserved, foe], ["novato", "tute", "clon"]);

  active.reaction = false;
  expect(edits(m, active)).toHaveLength(0);
  active.reaction = true;

  m.order = ["tute", "novato", "clon"];
  expect(edits(m, active)).toHaveLength(0);
  m.order = ["novato", "tute", "clon"];

  active.hp = 0;
  expect(edits(m, active)).toHaveLength(0);
  active.hp = 20;

  const enemyReserved = unit("jefe", {
    side: "enemy",
    x: 2,
    y: 1,
    reserved: true,
  });
  const spy = unit("espia", { side: "enemy", x: 5, y: 2 });
  const m2 = match([active, reserved, enemyReserved, spy], ["novato", "jefe", "espia"]);
  for (const order of edits(m2, active)) {
    expect(order.label).toContain("tute");
  }
  reserved.reserved = false;
  expect(edits(m2, active)).toHaveLength(0);

  const foreign = unit("otro");
  expect(edits(m, foreign)).toHaveLength(0);
});

test("T46: el objetivo debe seguir dentro del alcance al aplicar; si no, no muta nada", () => {
  const u = unit("novato", { x: 1, y: 2 });
  const ally = unit("tute", { x: 3, y: 2, action: false, reserved: true });
  const near = unit("clon", { side: "enemy", x: 4, y: 2 });
  const far = unit("spambot", { side: "enemy", x: 6, y: 2 });
  const m = match([u, ally, near, far], ["novato", "tute", "clon", "spambot"]);

  const orders = edits(m, u);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de edición");
  expect(order.label).toContain("clon");

  near.x = 6;
  near.y = 2;
  const before = JSON.stringify(m);
  expect(order.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
});

test("T46: despunta sobre daño ya aplicado, no toca objetos y retira al caído con su intención", () => {
  const u = unit("novato", { x: 1, y: 2 });
  const ally = unit("tute", { x: 3, y: 2, action: false, reserved: true });
  const foe = unit("clon", { side: "enemy", x: 4, y: 2, hp: 4 });
  const other = unit("spambot", { side: "enemy", x: 10, y: 7 });
  const items = { cafe: 2 };
  const m = match([u, ally, foe, other], ["novato", "tute", "clon", "spambot"]);
  m.intents = [
    { actor: foe.key, name: "Golpe", target: u.key, cells: [{ x: 1, y: 2 }], damage: 3 },
    { actor: other.key, name: "Rayo", target: u.key, cells: [{ x: 1, y: 2 }], damage: 2 },
  ];

  const orders = edits(m, u);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de edición");
  expect(order.apply()).toBe(true);

  expect(foe.hp).toBe(0);
  expect(ally.reserved).toBe(false);
  expect(u.reaction).toBe(false);
  expect(m.order).toEqual(["novato", "tute", "spambot"]);
  expect(m.intents.map((intent) => intent.actor)).toEqual(["spambot"]);
  expect(items).toEqual({ cafe: 2 });
  expect(ally.action).toBe(false);
});

test("T46: ofrece una orden por cada reserva y objetivo cercano en orden estable", () => {
  const u = unit("novato", { x: 1, y: 2 });
  const allyA = unit("tute", { x: 3, y: 2, action: false, reserved: true });
  const allyB = unit("stiles", { x: 6, y: 4, action: false, reserved: true });
  const near = unit("clon", { side: "enemy", x: 4, y: 2 });
  const nearB = unit("spambot", { side: "enemy", x: 5, y: 4 });
  const dead = unit("muerto", { side: "enemy", x: 7, y: 4, hp: 0 });
  const m = match(
    [u, allyA, allyB, near, nearB, dead],
    ["novato", "tute", "stiles", "clon", "spambot", "muerto"],
  );

  const orders = edits(m, u);
  expect(orders).toHaveLength(2);
  const first = orders[0];
  const second = orders[1];
  if (!first || !second) throw new Error("Faltan órdenes de edición");
  expect(first.label).toContain("tute");
  expect(first.label).toContain("clon");
  expect(second.label).toContain("stiles");
  expect(second.label).toContain("spambot");

  expect(second.apply()).toBe(true);
  expect(allyB.reserved).toBe(false);
  expect(allyA.reserved).toBe(true);
  expect(u.reaction).toBe(false);
  expect(first.apply()).toBe(false);
});
