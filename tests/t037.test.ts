import { expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { COVER_REDUCTION, coverAvoided, coverFlag, protect } from "../src/game/tactics/protect";
import type { Board, Intent, Match, Order, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(
  key: string,
  side: Unit["side"],
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name: key === "novato" ? "Novato" : key === "stiles" ? "STILES" : key,
    level: 3,
    hp: 30,
    maxHp: 30,
    mp: 5,
    maxMp: 10,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
    ...extra,
  };
}

function board(): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
}

function match(
  units: Unit[],
  intents: Intent[] = [],
  order = units.map((item) => item.key),
  flags: Record<string, number> = {},
): Match {
  return {
    board: board(),
    units,
    devices: [],
    intents,
    round: 1,
    order,
    log: [],
    flags,
  };
}

function hit(actor: string, target: string | null, damage: number, name = "Zasca"): Intent {
  return {
    actor,
    name,
    target,
    cells: target === null ? [] : [{ x: 8, y: 4 }],
    damage,
  };
}

function only(orders: Order[]): Order {
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de Cubrir");
  return order;
}

function toward(orders: Order[], name: string): Order {
  const order = orders.find((item) => item.label === `Cubrir a ${name}`);
  if (!order) throw new Error(`Falta la orden de Cubrir a ${name}`);
  return order;
}

test("T37: Cubrir gasta la reacción, reduce el golpe dirigido a la mitad e indica daño evitado y receptor", () => {
  const novato = unit("novato", "party", 5, 4);
  const stiles = unit("stiles", "party", 8, 4, { hp: 12 });
  const foe = unit("e0", "enemy", 2, 4);
  const intent = hit("e0", "stiles", 20);
  const m = match([novato, stiles, foe], [intent]);
  const before = JSON.stringify(m);

  const order = only(protect(m, novato));
  expect(order.disabled).toBeUndefined();
  expect(order.label).toContain("Cubrir a STILES");
  expect(order.hint).toContain("Evita 10 de daño a STILES");
  expect(order.hint).toContain("curar 10 PV");
  expect(order.hint).toContain("reacción");
  expect(order.focus).toEqual({ x: 8, y: 4 });
  expect(JSON.stringify(m)).toBe(before);

  expect(order.apply()).toBe(true);
  expect(novato.reaction).toBe(false);
  expect(novato.action).toBe(true);
  expect(novato.bonus).toBe(true);
  expect(novato.steps).toBe(4);
  expect(novato.mp).toBe(5);
  expect(stiles.hp).toBe(12);
  expect(intent.damage).toBe(10);
  expect(m.flags[coverFlag("novato", "stiles")]).toBe(1);
  expect(m.log.at(-1)).toContain("STILES");
  expect(m.log.at(-1)).toContain("evita 10 de daño");
  expect(m.log.at(-1)).toContain("curar 10 PV");

  expect(order.apply()).toBe(false);
  expect(intent.damage).toBe(10);
  expect(protect(m, novato)).toEqual([]);
});

test("T37: solo se ofrece cubrir golpes dirigidos inmediatos a aliados vivos de otro aliado", () => {
  const novato = unit("novato", "party", 5, 4);
  const stiles = unit("stiles", "party", 8, 4);
  const caido = unit("caido", "party", 9, 4, { hp: 0 });
  const foe = unit("e0", "enemy", 2, 4);
  const m = match(
    [novato, stiles, caido, foe],
    [
      hit("e0", null, 12, "Área"),
      hit("e0", "caido", 12, "Al caído"),
      hit("e0", "novato", 12, "A sí mismo"),
      hit("e0", "e0", 12, "A enemigo"),
      hit("fantasma", "stiles", 12, "Sin actor"),
    ],
  );
  const before = JSON.stringify(m);
  expect(protect(m, novato)).toEqual([]);
  expect(JSON.stringify(m)).toBe(before);

  m.intents.push(hit("e0", "stiles", 0, "Sin daño"));
  m.intents.push(hit("e0", "stiles", Number.NaN, "Daño inválido"));
  m.intents.push(hit("e0", "stiles", -5, "Daño negativo"));
  expect(protect(m, novato)).toEqual([]);

  const deadFoe = unit("e1", "enemy", 2, 5, { hp: 0 });
  m.units.push(deadFoe);
  m.intents.push(hit("e1", "stiles", 12, "Muerto"));
  const after = JSON.stringify(m);
  expect(protect(m, novato)).toEqual([]);
  expect(JSON.stringify(m)).toBe(after);
});

test("T37: no se cubre desde KO, sin reacción, fuera de turno ni desde el bando enemigo", () => {
  const novato = unit("novato", "party", 5, 4);
  const stiles = unit("stiles", "party", 8, 4);
  const foe = unit("e0", "enemy", 2, 4);
  const intent = hit("e0", "stiles", 20);
  const m = match([novato, stiles, foe], [intent]);

  novato.hp = 0;
  expect(protect(m, novato)).toEqual([]);
  novato.hp = 30;

  novato.reaction = false;
  expect(protect(m, novato)).toEqual([]);
  novato.reaction = true;

  m.order = ["stiles", "novato", "e0"];
  expect(protect(m, novato)).toEqual([]);
  m.order = ["novato", "stiles", "e0"];

  const foeOrder = protect(m, foe);
  expect(foeOrder).toEqual([]);

  const ajeno = unit("ajeno", "party", 5, 4);
  expect(protect(m, ajeno)).toEqual([]);
  expect(intent.damage).toBe(20);
  expect(novato.reaction).toBe(true);
});

test("T37: Cubrir no se acumula con la guardia y respeta el tope de reducción", () => {
  const novato = unit("novato", "party", 5, 4);
  const stiles = unit("stiles", "party", 8, 4);
  const foe = unit("e0", "enemy", 2, 4);
  const guarded = hit("e0", "stiles", 20);
  const m = match([novato, stiles, foe], [guarded], undefined, { "guard:stiles": 30 });
  const before = JSON.stringify(m);

  const order = only(protect(m, novato));
  expect(order.disabled).toBeUndefined();
  expect(order.hint).toContain("Evita 4 de daño a STILES");
  expect(order.hint).toContain("No se acumula con la guardia 30%");
  expect(order.hint).toContain("curar 4 PV");
  expect(JSON.stringify(m)).toBe(before);
  expect(order.apply()).toBe(true);
  // 30% de guardia (6) + 20% de Cubrir (4) = 50% total, el tope de la reacción.
  expect(guarded.damage).toBe(16);
  expect(20 - guarded.damage + 6).toBe(10);
  expect(coverAvoided(20, 30)).toBe(4);
  expect(COVER_REDUCTION).toBe(0.5);

  const capped = unit("cap", "party", 8, 5);
  const cappedHit = hit("e0", "cap", 20);
  const m2 = match([novato, capped, foe], [cappedHit], undefined, { "guard:cap": 60 });
  novato.reaction = true;
  const blocked = only(protect(m2, novato));
  expect(blocked.disabled).toBe(true);
  expect(blocked.hint).toContain("no se acumula");
  expect(blocked.hint).toContain("cap");
  expect(blocked.apply()).toBe(false);
  expect(cappedHit.damage).toBe(20);
  expect(novato.reaction).toBe(true);
  expect(coverAvoided(20, 60)).toBe(0);
});

test("T37: la reacción es un coste limitado por ronda y puede repetirse en la siguiente", () => {
  const novato = unit("novato", "party", 5, 4);
  const stiles = unit("stiles", "party", 8, 4);
  const foe = unit("e0", "enemy", 2, 4);
  const first = hit("e0", "stiles", 20, "Zasca");
  const m = match([novato, stiles, foe], [first]);

  expect(only(protect(m, novato)).apply()).toBe(true);
  expect(protect(m, novato)).toEqual([]);
  expect(first.damage).toBe(10);

  m.round = 2;
  novato.reaction = true;
  const second = hit("e0", "stiles", 20, "Flame");
  m.intents = [second];
  const order = only(protect(m, novato));
  expect(order.disabled).toBeUndefined();
  expect(order.apply()).toBe(true);
  expect(second.damage).toBe(10);
  expect(m.flags[coverFlag("novato", "stiles")]).toBe(2);
  expect(novato.reaction).toBe(false);
});

test("T37: una cadena circular de protección se rechaza sin gastar reacción ni tocar el daño", () => {
  const a = unit("novato", "party", 5, 4);
  const b = unit("stiles", "party", 8, 4);
  const c = unit("tute", "party", 10, 4);
  const e0 = unit("e0", "enemy", 2, 4);
  const e1 = unit("e1", "enemy", 2, 5);
  const e2 = unit("e2", "enemy", 2, 6);
  const toB = hit("e0", "stiles", 20, "A STILES");
  const toC = hit("e1", "tute", 20, "A TUTE");
  const toA = hit("e2", "novato", 20, "A NOVATO");
  const m = match([a, b, c, e0, e1, e2], [toB, toC, toA], ["novato", "stiles", "tute"]);

  const optionsA = protect(m, a);
  expect(optionsA).toHaveLength(2);
  expect(toward(optionsA, "STILES").apply()).toBe(true);
  expect(m.flags[coverFlag("novato", "stiles")]).toBe(1);

  m.order = ["stiles", "novato", "tute"];
  expect(toward(protect(m, b), "tute").apply()).toBe(true);
  expect(m.flags[coverFlag("stiles", "tute")]).toBe(1);

  m.order = ["tute", "novato", "stiles"];
  const optionsC = protect(m, c);
  expect(optionsC).toHaveLength(2);
  expect(optionsC.every((order) => order.disabled)).toBe(true);
  const cyclic = toward(optionsC, "Novato");
  expect(cyclic.disabled).toBe(true);
  expect(cyclic.hint).toContain("cadena circular");
  expect(cyclic.apply()).toBe(false);
  expect(c.reaction).toBe(true);
  expect(toA.damage).toBe(20);
  expect(m.flags[coverFlag("tute", "novato")]).toBeUndefined();

  const directA = unit("novato", "party", 5, 4);
  const directB = unit("stiles", "party", 8, 4);
  const foe = unit("e0", "enemy", 2, 4);
  const foe2 = unit("e1", "enemy", 2, 5);
  const direct = match(
    [directA, directB, foe, foe2],
    [hit("e0", "stiles", 20), hit("e1", "novato", 20)],
    ["novato", "stiles"],
  );
  expect(only(protect(direct, directA)).apply()).toBe(true);
  direct.order = ["stiles", "novato"];
  const mutual = only(protect(direct, directB));
  expect(mutual.disabled).toBe(true);
  expect(mutual.apply()).toBe(false);
  expect(directB.reaction).toBe(true);
  expect(direct.intents[1]?.damage).toBe(20);
});
