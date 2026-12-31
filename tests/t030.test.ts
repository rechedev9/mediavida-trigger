import { expect, test } from "bun:test";
import { interrupted, interruptedKey, speakers } from "../src/game/tactics/speaker";
import type { Board, Device, Intent, Match, Order, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function board(): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
}

function unit(key: string, side: Unit["side"], x: number, y: number, hp = 20): Unit {
  return {
    key,
    id: key,
    side,
    name: side === "enemy" ? "Troll" : "Novato",
    level: 2,
    hp,
    maxHp: 20,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function speakerAt(x: number, y: number, on = true): Device {
  return { id: `speaker-${x}-${y}`, kind: "speaker", x, y, on };
}

function attack(actor = "e0", name = "Carga", damage = 9): Intent {
  return { actor, name, target: "hero", cells: [{ x: 2, y: 2 }], damage };
}

function match(units: Unit[], devices: Device[], intents: Intent[] = []): Match {
  return {
    board: board(),
    units,
    devices,
    intents,
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function find(orders: Order[], label: string): Order {
  const order = orders.find((candidate) => candidate.label === label);
  if (!order) throw new Error(`Falta la orden ${label}`);
  return order;
}

test("T30: sin altavoz cercano no hay órdenes y otros objetos no cuentan", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const m = match(
    [hero, enemy],
    [
      speakerAt(4, 2),
      { id: "power-3-2", kind: "power", x: 3, y: 2, on: true },
      { id: "fan-2-3", kind: "fan", x: 2, y: 3, on: true },
    ],
    [attack()],
  );

  expect(speakers(m, hero)).toEqual([]);
  expect(m.flags).toEqual({});
  expect(hero.action).toBe(true);
});

test("T30: interrumpir una carga gasta la acción y el altavoz, retira la intención y no toca al rival", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const device = speakerAt(3, 2);
  const intent = attack("e0", "Carga bruta", 12);
  const m = match([hero, enemy], [device], [intent]);
  const before = JSON.stringify({
    units: m.units,
    devices: m.devices,
    intents: m.intents,
    flags: m.flags,
    log: m.log,
  });
  const orders = speakers(m, hero);

  expect(orders).toHaveLength(1);
  const order = orders[0];
  expect(order?.label).toBe("Interrumpir Carga bruta de Troll");
  expect(order?.disabled).not.toBe(true);
  expect(order?.focus).toBe(device);
  expect(order?.hint).toContain("ronda 1");
  expect(order?.hint).toContain("ronda 2");
  expect(order?.hint).toContain("Gasta la acción");
  expect(
    JSON.stringify({
      units: m.units,
      devices: m.devices,
      intents: m.intents,
      flags: m.flags,
      log: m.log,
    }),
  ).toBe(before);

  expect(order?.apply()).toBe(true);
  expect(hero.action).toBe(false);
  expect(hero.bonus).toBe(true);
  expect(hero.reaction).toBe(true);
  expect(hero.steps).toBe(4);
  expect(device.on).toBe(false);
  expect(m.intents).toEqual([]);
  expect(m.flags[interruptedKey("e0")]).toBe(1);
  expect(interrupted(m, "e0")).toBe(true);
  expect(m.log).toHaveLength(1);
  expect(m.log[0]).toContain("Carga bruta");
  expect(m.log[0]).toContain("Troll");
  expect(enemy.action).toBe(true);
  expect(enemy.hp).toBe(20);
  expect(enemy.x).toBe(6);
  expect(enemy.y).toBe(6);

  // Repetir la misma orden no vuelve a gastar ni a mutar nada.
  const after = JSON.stringify(m);
  expect(order?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(after);
});

test("T30: la interrupción caduca al siguiente ronda y deja al rival operativo", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const device = speakerAt(3, 2);
  const m = match([hero, enemy], [device], [attack("e0", "Carga", 7)]);

  expect(find(speakers(m, hero), "Interrumpir Carga de Troll").apply()).toBe(true);
  expect(interrupted(m, "e0")).toBe(true);

  m.round = 2;
  hero.action = true;
  expect(interrupted(m, "e0")).toBe(false);
  expect(m.flags[interruptedKey("e0")]).toBe(1);

  // El rival vuelve a anunciar una carga en la ronda siguiente.
  const nextIntent = attack("e0", "Otra carga", 8);
  m.intents = [nextIntent];
  const orders = speakers(m, hero);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.label).toBe("Altavoz agotado");
  expect(orders[0]?.disabled).toBe(true);
  expect(orders[0]?.apply()).toBe(false);
  expect(m.intents).toEqual([nextIntent]);
  expect(hero.action).toBe(true);
});

test("T30: sin carga válida se avisa con la orden deshabilitada y no se gasta nada", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const dead = unit("e1", "enemy", 7, 7, 0);
  const ally = unit("ally", "party", 4, 4);
  const device = speakerAt(3, 2);
  const m = match(
    [hero, ally, enemy, dead],
    [device],
    [
      { actor: "e0", name: "Vacía", target: null, cells: [], damage: 0 },
      { actor: "hero", name: "Aliado", target: "e0", cells: [{ x: 6, y: 6 }], damage: 5 },
      { actor: "e1", name: "Caída", target: "hero", cells: [{ x: 2, y: 2 }], damage: 5 },
      { actor: "fantasma", name: "Ausente", target: "hero", cells: [{ x: 2, y: 2 }], damage: 5 },
    ],
  );
  const before = JSON.stringify(m);

  const orders = speakers(m, hero);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  expect(order?.disabled).toBe(true);
  expect(order?.hint).toContain("No hay ninguna carga enemiga anunciada");
  expect(order?.hint).toContain("no se gastará");
  expect(order?.focus).toBe(device);
  expect(order?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
  expect(hero.action).toBe(true);
  expect(device.on).toBe(true);
});

test("T30: regresión: intenciones con daño cero o votaciones no son cargas válidas", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const device = speakerAt(3, 2);
  const vote: Intent = {
    actor: "e0",
    name: "Votos 1-0: Sancionar a Novato (plazo ronda 2)",
    target: "hero",
    cells: [{ x: 2, y: 2 }],
    damage: 0,
  };
  const zeroAttack: Intent = {
    actor: "e0",
    name: "Carga sin daño",
    target: "hero",
    cells: [{ x: 2, y: 2 }],
    damage: 0,
  };
  const m = match([hero, enemy], [device], [vote, zeroAttack]);
  const before = JSON.stringify(m);

  const orders = speakers(m, hero);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.disabled).toBe(true);
  expect(orders[0]?.hint).toContain("No hay ninguna carga enemiga anunciada");
  expect(orders[0]?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
  expect(hero.action).toBe(true);
  expect(device.on).toBe(true);
  expect(interrupted(m, "e0")).toBe(false);
});

test("T30: elige entre varias cargas anunciadas y solo interrumpe la seleccionada", () => {
  const hero = unit("hero", "party", 2, 2);
  const first = unit("e0", "enemy", 6, 6);
  const second = unit("e1", "enemy", 7, 7);
  const device = speakerAt(2, 3);
  const m = match(
    [hero, first, second],
    [device],
    [attack("e0", "Zasca", 6), attack("e1", "Flame", 8)],
  );

  const orders = speakers(m, hero);
  expect(orders.map((order) => order.label)).toEqual([
    "Interrumpir Zasca de Troll",
    "Interrumpir Flame de Troll",
  ]);
  expect(find(orders, "Interrumpir Flame de Troll").apply()).toBe(true);
  expect(m.intents).toHaveLength(1);
  expect(m.intents[0]?.actor).toBe("e0");
  expect(interrupted(m, "e1")).toBe(true);
  expect(interrupted(m, "e0")).toBe(false);
  expect(first.hp).toBe(20);
  expect(second.hp).toBe(20);
});

test("T30: sin acción, fuera de turno, caído o fuera del encuentro no se puede usar", () => {
  for (const mutate of [
    (m: Match, hero: Unit) => {
      hero.action = false;
    },
    (m: Match) => {
      m.order = ["e0", "hero"];
    },
    (m: Match, hero: Unit) => {
      hero.hp = 0;
    },
  ]) {
    const hero = unit("hero", "party", 2, 2);
    const enemy = unit("e0", "enemy", 6, 6);
    const device = speakerAt(3, 2);
    const m = match([hero, enemy], [device], [attack()]);
    mutate(m, hero);
    const before = JSON.stringify(m);
    const orders = speakers(m, hero);
    expect(orders).toHaveLength(1);
    expect(orders[0]?.disabled).toBe(true);
    expect(orders[0]?.hint).toContain("El altavoz");
    expect(orders[0]?.apply()).toBe(false);
    expect(JSON.stringify(m)).toBe(before);
  }

  const outsider = unit("fuera", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const device = speakerAt(3, 2);
  const m = match([unit("hero", "party", 2, 2), enemy], [device], [attack()]);
  const orders = speakers(m, outsider);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.disabled).toBe(true);
  expect(orders[0]?.apply()).toBe(false);
  expect(m.flags).toEqual({});
});

test("T30: apply revalida si el estado cambió después de ofrecer la orden", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const device = speakerAt(3, 2);
  const m = match([hero, enemy], [device], [attack()]);

  const removed = find(speakers(m, hero), "Interrumpir Carga de Troll");
  m.intents = [];
  const withoutIntent = JSON.stringify(m);
  expect(removed.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(withoutIntent);

  m.intents = [attack()];
  const off = find(speakers(m, hero), "Interrumpir Carga de Troll");
  device.on = false;
  const offBefore = JSON.stringify(m);
  expect(off.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(offBefore);

  device.on = true;
  const dead = find(speakers(m, hero), "Interrumpir Carga de Troll");
  enemy.hp = 0;
  const deadBefore = JSON.stringify(m);
  expect(dead.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(deadBefore);
});

test("T30: la vista previa es pura, determinista y cada altavoz se agota por separado", () => {
  const hero = unit("hero", "party", 2, 2);
  const enemy = unit("e0", "enemy", 6, 6);
  const left = speakerAt(2, 3);
  const right = speakerAt(3, 2);
  const m = match([hero, enemy], [left, right], [attack()]);
  const before = JSON.stringify(m);

  const first = speakers(m, hero);
  const second = speakers(m, hero);
  expect(first.map((o) => [o.label, o.hint, o.disabled])).toEqual(
    second.map((o) => [o.label, o.hint, o.disabled]),
  );
  expect(first).toHaveLength(2);
  expect(first[0]?.focus).toBe(left);
  expect(first[1]?.focus).toBe(right);
  expect(JSON.stringify(m)).toBe(before);

  expect(first[0]?.apply()).toBe(true);
  expect(left.on).toBe(false);
  expect(right.on).toBe(true);
  expect(hero.action).toBe(false);
  expect(m.intents).toEqual([]);
});
