import { expect, test } from "bun:test";
import { consumables } from "../src/game/tactics/bonus";
import { startRound } from "../src/game/tactics/initiative";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 1,
    x: 0,
    y: 0,
    hp: 50,
    maxHp: 100,
    mp: 10,
    maxMp: 50,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
    steps: 3,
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

test("T6: ofrece los consumibles ligeros en orden estable y previsualizar no muta nada", () => {
  const actor = unit("actor");
  const ally = unit("ally", { hp: 20, mp: 5 });
  const m = match([actor, ally]);
  const items: Record<string, number> = {
    desconocido: 4,
    cerveza: 1,
    "maquina-bump": 1,
    "cafe-doble": 1,
    desbaneo: 2,
    cafe: 2,
  };
  const beforeMatch = JSON.stringify(m);
  const beforeItems = JSON.stringify(items);

  const orders = consumables(m, actor, items);

  expect(orders.map((o) => o.label)).toEqual([
    "Usar Café (adicional)",
    "Usar Café Doble (adicional)",
    "Usar Cerveza Quedada (adicional)",
  ]);
  expect(orders.every((o) => !o.disabled)).toBe(true);
  for (const order of orders) {
    expect(order.hint).toContain("Coste: acción adicional");
    expect(order.hint).toContain("Quedan x");
  }
  expect(orders[0]?.hint).toContain("Recupera 60 PV");
  expect(orders[2]?.hint).toContain("Recupera 20 PM");
  expect(JSON.stringify(m)).toBe(beforeMatch);
  expect(JSON.stringify(items)).toBe(beforeItems);
});

test("T6: café gasta la adicional, cura con tope y deja intacta la acción principal", () => {
  const actor = unit("actor", { hp: 30, maxHp: 100 });
  const ally = unit("ally", { hp: 20, maxHp: 100 });
  const m = match([actor, ally]);
  const items: Record<string, number> = { cafe: 2 };

  const [cafe] = consumables(m, actor, items);
  expect(cafe).toBeDefined();
  expect(cafe?.apply()).toBe(true);

  expect(actor.hp).toBe(90);
  expect(actor.action).toBe(true);
  expect(actor.bonus).toBe(false);
  expect(actor.steps).toBe(3);
  expect(actor.reaction).toBe(true);
  expect(ally.hp).toBe(20);
  expect(items.cafe).toBe(1);
  expect(m.order).toEqual(["actor", "ally"]);
  expect(m.round).toBe(1);

  const capped = unit("capped", { hp: 30, maxHp: 100 });
  const cappedMatch = match([capped]);
  const cappedItems: Record<string, number> = { "cafe-doble": 1 };
  const [double] = consumables(cappedMatch, capped, cappedItems);
  expect(double?.apply()).toBe(true);
  expect(capped.hp).toBe(100);
  expect(capped.bonus).toBe(false);
  expect(capped.action).toBe(true);
  expect(Object.hasOwn(cappedItems, "cafe-doble")).toBe(false);
});

test("T6: cerveza gasta la adicional y recupera PM sin pasar del máximo", () => {
  const actor = unit("actor", { hp: 40, mp: 15, maxMp: 25 });
  const m = match([actor]);
  const items: Record<string, number> = { cerveza: 1 };

  const [beer] = consumables(m, actor, items);
  expect(beer?.apply()).toBe(true);

  expect(actor.mp).toBe(25);
  expect(actor.hp).toBe(40);
  expect(actor.action).toBe(true);
  expect(actor.bonus).toBe(false);
  expect(items.cerveza).toBeUndefined();
  expect(beer?.apply()).toBe(false);
  expect(actor.mp).toBe(25);
  expect(actor.bonus).toBe(false);
});

test("T6: una cadena de órdenes caducadas no regala bebidas ni cupo", () => {
  const actor = unit("actor", { hp: 30, mp: 5, maxHp: 100, maxMp: 50 });
  const m = match([actor], ["actor"]);
  const items: Record<string, number> = { cafe: 2, cerveza: 2 };
  const before = consumables(m, actor, items);
  const staleCafe = before.find((o) => o.label.includes("Café"));
  const staleBeer = before.find((o) => o.label.includes("Cerveza"));
  expect(staleCafe).toBeDefined();
  expect(staleBeer).toBeDefined();

  expect(staleCafe?.apply()).toBe(true);
  expect(actor.hp).toBe(90);
  expect(items.cafe).toBe(1);
  expect(actor.bonus).toBe(false);

  expect(staleCafe?.apply()).toBe(false);
  expect(staleBeer?.apply()).toBe(false);
  expect(actor.hp).toBe(90);
  expect(actor.mp).toBe(5);
  expect(items.cafe).toBe(1);
  expect(items.cerveza).toBe(2);
  expect(actor.action).toBe(true);
  expect(actor.bonus).toBe(false);

  const fresh = unit("fresh", { hp: 30 });
  const freshMatch = match([fresh]);
  const freshItems: Record<string, number> = { cafe: 1 };
  const [preview] = consumables(freshMatch, fresh, freshItems);
  delete freshItems.cafe;
  const snapshot = JSON.stringify(freshMatch);
  expect(preview?.apply()).toBe(false);
  expect(JSON.stringify(freshMatch)).toBe(snapshot);
  expect(fresh.hp).toBe(30);
  expect(fresh.bonus).toBe(true);
});

test("T6: aplicar revalida que la unidad siga activa", () => {
  const actor = unit("actor");
  const other = unit("other");
  const m = match([actor, other], ["actor", "other"]);
  const items: Record<string, number> = { cafe: 1 };
  const [order] = consumables(m, actor, items);

  m.order = ["other", "actor"];
  const snapshot = JSON.stringify(m);
  const itemsBefore = JSON.stringify(items);
  expect(order?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(snapshot);
  expect(JSON.stringify(items)).toBe(itemsBefore);
  expect(actor.bonus).toBe(true);
  expect(actor.hp).toBe(50);
});

test("T6: sin adicional, KO, inactiva, ajena o enemiga quedan deshabilitadas sin gastar", () => {
  const items: Record<string, number> = { cafe: 1, cerveza: 1 };
  const cases: { m: Match; u: Unit }[] = [];

  const noBonus = unit("no-bonus", { bonus: false });
  cases.push({ m: match([noBonus]), u: noBonus });

  const dead = unit("dead", { hp: 0 });
  cases.push({ m: match([dead]), u: dead });

  const inactive = unit("inactive");
  cases.push({ m: match([inactive, unit("other")], ["other", "inactive"]), u: inactive });

  const outsider = unit("outsider");
  cases.push({ m: match([unit("present")], ["present"]), u: outsider });

  const enemy = unit("foe", { side: "enemy" });
  cases.push({ m: match([enemy], ["foe"]), u: enemy });

  for (const { m, u } of cases) {
    const orders = consumables(m, u, items);
    expect(orders.length).toBe(2);
    for (const order of orders) {
      expect(order.disabled).toBe(true);
      expect(order.hint).toContain("Coste: acción adicional");
      const snapshot = JSON.stringify(m);
      const stockBefore = JSON.stringify(items);
      expect(order.apply()).toBe(false);
      expect(JSON.stringify(m)).toBe(snapshot);
      expect(JSON.stringify(items)).toBe(stockBefore);
    }
  }
});

test("T6: cantidades inválidas y objetos que no son consumibles ligeros no generan órdenes", () => {
  const actor = unit("actor");
  const m = match([actor]);
  const items: Record<string, number> = {
    cafe: 0,
    "cafe-doble": 1.5,
    cerveza: -2,
    desbaneo: 1,
    "maquina-bump": 1,
    desconocido: 3,
    otra: Number.NaN,
  };
  const before = JSON.stringify(m);
  expect(consumables(m, actor, items)).toEqual([]);
  expect(JSON.stringify(m)).toBe(before);

  const empty = consumables(m, actor, {});
  expect(empty).toEqual([]);
});

test("T6: la ronda siguiente restaura la acción adicional y permite otra bebida", () => {
  const actor = unit("actor", { mp: 5, maxMp: 25 });
  const m = match([actor], ["actor"]);
  const items: Record<string, number> = { cerveza: 2 };

  const first = consumables(m, actor, items)[0];
  expect(first?.apply()).toBe(true);
  expect(actor.mp).toBe(25);
  expect(actor.bonus).toBe(false);
  expect(items.cerveza).toBe(1);

  startRound(m);
  expect(actor.bonus).toBe(true);
  expect(actor.action).toBe(true);
  expect(actor.steps).toBe(4);
  expect(items.cerveza).toBe(1);

  const second = consumables(m, actor, items)[0];
  expect(second?.apply()).toBe(true);
  expect(actor.mp).toBe(25);
  expect(actor.bonus).toBe(false);
  expect(actor.action).toBe(true);
  expect(Object.hasOwn(items, "cerveza")).toBe(false);
});
