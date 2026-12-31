import { expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import { effect } from "../src/game/tactics/effect";
import { pushes } from "../src/game/tactics/push";
import { TRAP_RANGE, trapFlag, trapped, traps, trigger } from "../src/game/tactics/trap";
import type { Board, Match, Order, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 11,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function unit(
  id: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  overrides: Partial<Unit> = {},
): Unit {
  return {
    key: id,
    id,
    side,
    name: id,
    level: 1,
    x,
    y,
    hp: 60,
    maxHp: 60,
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

function openBoard(terrain?: (p: { x: number; y: number }) => ReturnType<Board["terrain"]>): Board {
  return {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: terrain ?? (() => "floor"),
  };
}

function makeMatch(units: Unit[], board = openBoard(), flags: Record<string, number> = {}): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags,
  };
}

function at(orders: Order[], x: number, y: number): Order {
  const order = orders.find((o) => o.focus?.x === x && o.focus?.y === y);
  if (!order) throw new Error(`Falta la orden para (${x},${y})`);
  return order;
}

function spoilerDamage(owner: Unit, victim: Unit): number {
  const spoiler = techDef("spoiler");
  if (!spoiler) throw new Error("Falta la técnica Spoiler");
  return Math.max(1, Math.round(effect(owner, victim, spoiler)));
}

test("T49: Stiles marca una casilla con Spoiler sin mutar hasta confirmar", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const enemy = unit("troll", "enemy", 6, 2);
  const m = makeMatch([stiles, enemy]);
  const orders = traps(m, stiles);
  expect(orders.length).toBeGreaterThan(0);
  const before = JSON.stringify(m);
  expect(JSON.stringify(m)).toBe(before);
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);

  const order = at(orders, 3, 2);
  expect(order.disabled).not.toBe(true);
  expect(order.label).toContain("Spoiler");
  expect(order.hint).toContain("empujón");
  expect(order.apply()).toBe(true);
  expect(stiles.action).toBe(false);
  expect(trapped(m, { x: 3, y: 2 })).toBe(true);
  expect(m.flags[trapFlag({ x: 3, y: 2 })]).toBe(1);
  expect(m.log.at(-1)).toContain("trampa Spoiler");
  expect(m.log.at(-1)).toContain("(3,2)");

  // La orden caducada no se puede aplicar dos veces ni cobrar de nuevo.
  expect(order.apply()).toBe(false);
  expect(traps(m, stiles).every((candidate) => candidate.disabled)).toBe(true);
});

test("T49: solo Stiles puede preparar la trampa Spoiler", () => {
  const novato = unit("novato", "party", 2, 2);
  const m = makeMatch([novato]);
  expect(traps(m, novato)).toEqual([]);
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);
});

test("T49: casillas inválidas quedan deshabilitadas y no mutan nada", () => {
  const board = openBoard((p) => {
    if (p.x === 3 && p.y === 2) return "wall";
    if (p.x === 4 && p.y === 2) return "table";
    return "floor";
  });
  const stiles = unit("stiles", "party", 2, 2);
  const ally = unit("ally", "party", 2, 3);
  const enemy = unit("troll", "enemy", 5, 4);
  const m = makeMatch([stiles, ally, enemy], board);
  m.devices.push({ id: "power-1-2", kind: "power", x: 1, y: 2, on: true });
  const orders = traps(m, stiles);

  expect(at(orders, 3, 2).disabled).toBe(true);
  expect(at(orders, 4, 2).disabled).toBe(true);
  expect(at(orders, 1, 2).disabled).toBe(true);
  expect(at(orders, 2, 3).disabled).toBe(true);
  expect(orders.some((o) => o.focus?.x === 7 && o.focus?.y === 2)).toBe(false);
  expect(TRAP_RANGE).toBe(4);
  const before = JSON.stringify(m);
  for (const invalid of [at(orders, 3, 2), at(orders, 4, 2), at(orders, 1, 2), at(orders, 2, 3)]) {
    expect(invalid.apply()).toBe(false);
    expect(invalid.hint.length).toBeGreaterThan(0);
  }
  expect(JSON.stringify(m)).toBe(before);
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);

  // Sin acción, de turno o KO las órdenes quedan deshabilitadas.
  const free = at(orders, 3, 3);
  stiles.action = false;
  expect(at(traps(m, stiles), 3, 3).disabled).toBe(true);
  expect(free.apply()).toBe(false);
  stiles.action = true;
  m.order = [ally.key, stiles.key];
  expect(at(traps(m, stiles), 3, 3).disabled).toBe(true);
  m.order = [stiles.key, ally.key];
  stiles.hp = 0;
  expect(at(traps(m, stiles), 3, 3).disabled).toBe(true);
  expect(free.apply()).toBe(false);
  expect(Object.keys(m.flags)).toEqual([]);
});

test("T49: una trampa ya marcada no se repite en la misma casilla", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const m = makeMatch([stiles]);
  expect(at(traps(m, stiles), 3, 2).apply()).toBe(true);
  stiles.action = true;
  const again = at(traps(m, stiles), 3, 2);
  expect(again.disabled).toBe(true);
  expect(again.apply()).toBe(false);
  expect(m.flags[trapFlag({ x: 3, y: 2 })]).toBe(1);
});

test("T49: al entrar un rival por movimiento salta una vez, daña y se consume", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const enemy = unit("troll", "enemy", 4, 2);
  const m = makeMatch([stiles, enemy]);
  expect(at(traps(m, stiles), 3, 2).apply()).toBe(true);

  trigger(m);
  expect(enemy.hp).toBe(60);
  expect(trapped(m, { x: 3, y: 2 })).toBe(true);

  enemy.x = 3;
  enemy.y = 2;
  trigger(m);
  const damage = spoilerDamage(stiles, enemy);
  expect(enemy.hp).toBe(60 - damage);
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);
  expect(m.flags[trapFlag({ x: 3, y: 2 })]).toBeUndefined();
  expect(m.log.at(-1)).toContain("Spoiler");
  expect(m.log.at(-1)).toContain("troll");
  expect(m.log.at(-1)).toContain(String(damage));

  // Repetir trigger o mover a otro rival después no repite el daño.
  trigger(m);
  expect(enemy.hp).toBe(60 - damage);
  const second = unit("spambot", "enemy", 3, 2);
  m.units.push(second);
  trigger(m);
  expect(second.hp).toBe(60);
});

test("T49: un aliado no activa la trampa; el rival que llega después sí", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const ally = unit("ally", "party", 1, 2);
  const enemy = unit("troll", "enemy", 5, 2);
  const m = makeMatch([stiles, ally, enemy]);
  expect(at(traps(m, stiles), 3, 2).apply()).toBe(true);

  ally.x = 3;
  ally.y = 2;
  trigger(m);
  expect(ally.hp).toBe(60);
  expect(trapped(m, { x: 3, y: 2 })).toBe(true);

  ally.x = 1;
  ally.y = 2;
  enemy.x = 3;
  enemy.y = 2;
  trigger(m);
  expect(enemy.hp).toBe(60 - spoilerDamage(stiles, enemy));
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);
});

test("T49: un empujón que lleva al rival a la casilla marcada activa la trampa", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const pusher = unit("novato", "party", 5, 2);
  const enemy = unit("troll", "enemy", 4, 2);
  const m = makeMatch([stiles, pusher, enemy]);
  expect(at(traps(m, stiles), 3, 2).apply()).toBe(true);

  m.order = [pusher.key, stiles.key, enemy.key];
  expect(trapped(m, { x: 3, y: 2 })).toBe(true);
  const push = pushes(m, pusher).find((o) => o.focus?.x === 3 && o.focus?.y === 2);
  if (!push) throw new Error("Falta la orden de empujar hacia la trampa");
  expect(push.disabled).not.toBe(true);
  expect(push.apply()).toBe(true);
  expect(enemy.x).toBe(3);
  expect(enemy.y).toBe(2);
  expect(pusher.bonus).toBe(false);
  expect(enemy.hp).toBe(60);

  trigger(m);
  expect(enemy.hp).toBe(60 - spoilerDamage(stiles, enemy));
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);
});

test("T49: otra escena con banderas copiadas nunca activa la trampa", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const enemy = unit("troll", "enemy", 4, 2);
  const original = makeMatch([stiles, enemy]);
  expect(at(traps(original, stiles), 3, 2).apply()).toBe(true);
  const copiedFlags = { ...original.flags };
  expect(copiedFlags[trapFlag({ x: 3, y: 2 })]).toBe(1);

  const otherStiles = unit("stiles", "party", 2, 2);
  const otherEnemy = unit("troll", "enemy", 3, 2);
  const loaded = makeMatch([otherStiles, otherEnemy], openBoard(), { ...copiedFlags });
  expect(trapped(loaded, { x: 3, y: 2 })).toBe(false);
  trigger(loaded);
  expect(otherEnemy.hp).toBe(60);
  expect(loaded.log).toEqual([]);

  // La trampa original sigue armada en su propio encuentro.
  expect(trapped(original, { x: 3, y: 2 })).toBe(true);
  enemy.x = 3;
  enemy.y = 2;
  trigger(original);
  expect(enemy.hp).toBe(60 - spoilerDamage(stiles, enemy));
});

test("T49: una trampa no quita más PV de los que quedan y consume solo la pisada", () => {
  const stiles = unit("stiles", "party", 2, 2);
  const enemy = unit("troll", "enemy", 4, 2, { hp: 3, maxHp: 60 });
  const m = makeMatch([stiles, enemy]);
  expect(at(traps(m, stiles), 3, 2).apply()).toBe(true);
  enemy.x = 3;
  enemy.y = 2;
  trigger(m);
  expect(enemy.hp).toBe(0);
  expect(trapped(m, { x: 3, y: 2 })).toBe(false);
});
