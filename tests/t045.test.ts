import { expect, test } from "bun:test";
import { bumps } from "../src/game/tactics/bump";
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
    hp: 10,
    maxHp: 10,
    mp: 10,
    maxMp: 10,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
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

test("T45: Bump previsualiza el orden resultante y no muta nada hasta aplicar", () => {
  const novato = unit("novato", { name: "Novato" });
  const enemy = unit("e0", { side: "enemy", name: "Troll" });
  const tute = unit("tute07011988", { name: "tute07011988" });
  const mystee = unit("mystee", { name: "Mystee" });
  const m = match([novato, enemy, tute, mystee], ["novato", "e0", "tute07011988", "mystee"]);
  const before = JSON.stringify(m);

  const orders = bumps(m, novato);
  expect(orders).toHaveLength(2);
  const first = orders[0];
  if (!first) throw new Error("Falta la orden para tute07011988");
  expect(first.label).toContain("tute07011988");
  expect(first.hint).toContain("Novato > tute07011988 > Troll > Mystee");
  expect(first.disabled).not.toBe(true);
  expect(JSON.stringify(m)).toBe(before);

  expect(first.apply()).toBe(true);
  expect(m.order).toEqual(["novato", "tute07011988", "e0", "mystee"]);
  expect(m.order[0]).toBe("novato");
  expect(new Set(m.order).size).toBe(m.order.length);
  expect(novato.action).toBe(false);
  expect(tute.action).toBe(true);
  expect(tute.steps).toBe(4);
  expect(m.round).toBe(1);
  expect(m.log).toEqual([]);
});

test("T45: solo se ofrecen compañeros vivos que aún no han actuado y detrás de otro", () => {
  const novato = unit("novato");
  const next = unit("stiles", { name: "STILES" });
  const spent = unit("tute07011988", { action: false });
  const fallen = unit("mystee", { hp: 0 });
  const enemy = unit("e0", { side: "enemy" });
  const ready = unit("don_verde");
  const m = match(
    [novato, next, spent, fallen, enemy, ready],
    ["novato", "stiles", "tute07011988", "mystee", "e0", "don_verde"],
  );

  const orders = bumps(m, novato);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.label).toContain("don_verde");
  expect(orders.some((order) => order.label.includes("STILES"))).toBe(false);
  expect(orders.some((order) => order.label.includes("tute07011988"))).toBe(false);
  expect(orders.some((order) => order.label.includes("Mystee"))).toBe(false);
  expect(orders.some((order) => order.label.includes("e0"))).toBe(false);
});

test("T45: la reserva de combo se conserva al reordenar y no devuelve la acción gastada", () => {
  const novato = unit("novato");
  const enemy = unit("e0", { side: "enemy" });
  const tute = unit("tute07011988", { action: false, reserved: true, mp: 3 });
  const stiles = unit("stiles");
  const m = match([novato, enemy, tute, stiles], ["novato", "e0", "tute07011988", "stiles"]);

  const order = bumps(m, novato).find((entry) => entry.label.includes("tute07011988"));
  if (!order) throw new Error("Falta la orden para la reserva de combo");
  expect(order.hint).toContain("reserva");
  expect(order.apply()).toBe(true);
  expect(m.order).toEqual(["novato", "tute07011988", "e0", "stiles"]);
  expect(tute.reserved).toBe(true);
  expect(tute.action).toBe(false);
  expect(tute.mp).toBe(3);
  expect(novato.action).toBe(false);
});

test("T45: sin acción, fuera de turno o con otro miembro no se aplica ni se muta", () => {
  const novato = unit("novato", { action: false });
  const ally = unit("stiles");
  const enemy = unit("e0", { side: "enemy" });
  const m = match([novato, enemy, ally], ["novato", "e0", "stiles"]);

  const withoutAction = bumps(m, novato);
  expect(withoutAction.length).toBe(1);
  expect(withoutAction[0]?.disabled).toBe(true);
  expect(withoutAction[0]?.apply()).toBe(false);
  expect(m.order).toEqual(["novato", "e0", "stiles"]);

  novato.action = true;
  m.order = ["e0", "novato", "stiles"];
  const offTurn = bumps(m, novato);
  expect(offTurn[0]?.disabled).toBe(true);
  expect(offTurn[0]?.apply()).toBe(false);
  expect(m.order).toEqual(["e0", "novato", "stiles"]);

  m.order = ["novato", "e0", "stiles"];
  expect(bumps(m, ally)).toEqual([]);
  expect(bumps(m, unit("novato", { side: "enemy" }))).toEqual([]);

  const foreign = unit("novato");
  expect(bumps(m, foreign).every((order) => order.disabled && !order.apply())).toBe(true);
  expect(m.order).toEqual(["novato", "e0", "stiles"]);
});

test("T45: aplicar dos veces o perder al objetivo entre la vista y la confirmación falla sin efectos", () => {
  const novato = unit("novato");
  const enemy = unit("e0", { side: "enemy" });
  const ally = unit("stiles");
  const m = match([novato, enemy, ally], ["novato", "e0", "stiles"]);

  const order = bumps(m, novato)[0];
  if (!order) throw new Error("Falta la orden de Bump");
  expect(order.apply()).toBe(true);
  expect(order.apply()).toBe(false);
  expect(m.order).toEqual(["novato", "stiles", "e0"]);
  expect(novato.action).toBe(false);

  const novato2 = unit("novato");
  const ally2 = unit("stiles");
  const m2 = match([novato2, enemy, ally2], ["novato", "e0", "stiles"]);
  const stale = bumps(m2, novato2)[0];
  if (!stale) throw new Error("Falta la orden de Bump");
  ally2.hp = 0;
  expect(stale.apply()).toBe(false);
  expect(m2.order).toEqual(["novato", "e0", "stiles"]);
  expect(novato2.action).toBe(true);
});
