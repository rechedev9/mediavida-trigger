import { expect, test } from "bun:test";
import {
  closed,
  OPTIONAL_THREAD_FLAG,
  TENSION_FLAG,
  TENSION_LIMIT,
  THREAD_CLOSED_FLAG,
  tension,
} from "../src/game/tactics/tension";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

const board: Board = {
  left: 10,
  top: 5,
  width: 16,
  height: 9,
  terrain: (p) => {
    const inside = p.x >= 10 && p.x < 26 && p.y >= 5 && p.y < 14;
    return inside ? "floor" : "wall";
  },
};

function unit(key: string, id: string, side: Unit["side"], over: Partial<Unit> = {}): Unit {
  return {
    key,
    id,
    side,
    name: id,
    level: 3,
    hp: 40,
    maxHp: 60,
    mp: 10,
    maxMp: 10,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x: 14,
    y: 9,
    ...over,
  };
}

/** Encuentro opcional tipo s3 de la LAN: troll, clon y spambot, sin jefes. */
function match(over: { flags?: Record<string, number>; units?: Unit[] } = {}): Match {
  const party = unit("novato", "novato", "party");
  const enemies = [
    unit("e0", "troll", "enemy", { x: 16, y: 9 }),
    unit("e1", "clon", "enemy", { x: 17, y: 9 }),
    unit("e2", "spambot", "enemy", { x: 18, y: 9 }),
  ];
  const units = over.units ?? [party, ...enemies];
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: { [OPTIONAL_THREAD_FLAG]: 1, ...over.flags },
  };
}

function order(m: Match, u: Unit, label: string) {
  const found = tension(m, u).find((o) => o.label === label);
  if (!found) throw new Error(`Falta la orden ${label}`);
  return found;
}

test("T50: sin optional-thread o con un jefe no hay órdenes ni cierre", () => {
  const normal = match({ flags: { [OPTIONAL_THREAD_FLAG]: 0 } });
  const novato = normal.units[0];
  if (!novato) throw new Error("Falta el actor");
  expect(tension(normal, novato)).toEqual([]);
  expect(closed(normal)).toBe(false);

  const boss = match({
    units: [unit("novato", "novato", "party"), unit("e0", "gran-troll", "enemy")],
  });
  const actor = boss.units[0];
  if (!actor) throw new Error("Falta el actor");
  expect(tension(boss, actor)).toEqual([]);
  boss.flags[TENSION_FLAG] = TENSION_LIMIT;
  boss.flags[THREAD_CLOSED_FLAG] = 1;
  expect(closed(boss)).toBe(false);
});

test("T50: la vista previa ofrece Provocar e Ignorar sin mutar el encuentro", () => {
  const m = match();
  const novato = m.units[0];
  if (!novato) throw new Error("Falta el actor");
  const before = JSON.stringify(m);

  const orders = tension(m, novato);
  expect(orders.map((o) => o.label)).toEqual(["Provocar", "Ignorar"]);
  expect(orders[0]?.disabled).not.toBe(true);
  expect(orders[0]?.hint).toContain(`de 0 a 1/${TENSION_LIMIT}`);
  expect(orders[0]?.hint).toContain("acuerdo");
  expect(orders[1]?.disabled).toBe(true);
  expect(orders[1]?.hint).toContain("0");
  expect(JSON.stringify(m)).toBe(before);

  // Ignorar en 0 no gasta acción, no registra nada y devuelve false.
  expect(orders[1]?.apply()).toBe(false);
  expect(novato.action).toBe(true);
  expect(m.log).toEqual([]);
  expect(m.flags[TENSION_FLAG]).toBeUndefined();
  expect(closed(m)).toBe(false);
});

test("T50: provocar acumula tensión, gasta la acción y anuncia la consecuencia del límite", () => {
  const m = match();
  const novato = m.units[0];
  if (!novato) throw new Error("Falta el actor");
  const provoke = order(m, novato, "Provocar");
  expect(provoke.hint).toContain(`1/${TENSION_LIMIT}`);

  expect(provoke.apply()).toBe(true);
  expect(m.flags[TENSION_FLAG]).toBe(1);
  expect(novato.action).toBe(false);
  expect(m.log.at(-1)).toContain(`1/${TENSION_LIMIT}`);
  expect(closed(m)).toBe(false);

  // Sin acción ya no se ofrecen órdenes y la orden previa no se puede repetir.
  expect(tension(m, novato)).toEqual([]);
  expect(provoke.apply()).toBe(false);
  expect(m.flags[TENSION_FLAG]).toBe(1);
  expect(m.log.length).toBe(1);

  // En 1, Ignorar ya está disponible y anuncia que evita el cierre.
  novato.action = true;
  const ignore = order(m, novato, "Ignorar");
  expect(ignore.disabled).not.toBe(true);
  expect(ignore.hint).toContain(`de 1 a 0/${TENSION_LIMIT}`);
  expect(ignore.hint).toContain("Evita el cierre");
});

test("T50: ignorar baja la tensión y evita el cierre deliberadamente", () => {
  const m = match();
  const novato = m.units[0];
  if (!novato) throw new Error("Falta el actor");

  expect(order(m, novato, "Provocar").apply()).toBe(true);
  novato.action = true;
  expect(order(m, novato, "Provocar").apply()).toBe(true);
  expect(m.flags[TENSION_FLAG]).toBe(2);
  expect(closed(m)).toBe(false);

  novato.action = true;
  const ignore = order(m, novato, "Ignorar");
  expect(ignore.apply()).toBe(true);
  expect(m.flags[TENSION_FLAG]).toBe(1);
  expect(novato.action).toBe(false);
  expect(m.log.at(-1)).toContain(`1/${TENSION_LIMIT}`);
  expect(closed(m)).toBe(false);

  novato.action = true;
  expect(order(m, novato, "Ignorar").apply()).toBe(true);
  expect(m.flags[TENSION_FLAG]).toBe(0);
  expect(closed(m)).toBe(false);
  novato.action = true;
  expect(order(m, novato, "Ignorar").disabled).toBe(true);
});

test("T50: alcanzar el límite cierra el hilo una sola vez y anuncia sus consecuencias", () => {
  const m = match();
  const novato = m.units[0];
  if (!novato) throw new Error("Falta el actor");

  for (let i = 1; i < TENSION_LIMIT; i++) {
    novato.action = true;
    expect(order(m, novato, "Provocar").apply()).toBe(true);
    expect(closed(m)).toBe(false);
  }

  novato.action = true;
  const finale = order(m, novato, "Provocar");
  expect(finale.hint).toContain(`${TENSION_LIMIT}/${TENSION_LIMIT}`);
  expect(finale.hint).toContain("se cierra");
  expect(finale.hint).toContain("acuerdo");
  expect(finale.hint).toContain("recompensas repetidas");
  expect(finale.apply()).toBe(true);
  expect(m.flags[TENSION_FLAG]).toBe(TENSION_LIMIT);
  expect(m.flags[THREAD_CLOSED_FLAG]).toBe(1);
  expect(closed(m)).toBe(true);
  expect(novato.action).toBe(false);
  expect(m.log.at(-1)).toContain("se cierra");
  expect(m.log.at(-1)).toContain("acuerdo");

  // Ya cerrado: sin órdenes, sin mutar y sin repetir cierre, registro ni recompensa.
  novato.action = true;
  const frozen = JSON.stringify(m);
  expect(tension(m, novato)).toEqual([]);
  expect(finale.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(frozen);
  expect(novato.action).toBe(true);
  expect(closed(m)).toBe(true);
});

test("T50: solo la unidad activa, viva, del grupo y con acción puede tensar el hilo", () => {
  const m = match();
  const novato = m.units[0];
  if (!novato) throw new Error("Falta el actor");
  const enemy = m.units[1];
  if (!enemy) throw new Error("Falta el rival");

  const dead = unit("caido", "novato", "party", { hp: 0 });
  m.units.push(dead);
  expect(tension(m, dead)).toEqual([]);
  expect(tension(m, enemy)).toEqual([]);
  expect(tension(m, unit("ajeno", "ajeno", "party"))).toEqual([]);

  novato.action = false;
  expect(tension(m, novato)).toEqual([]);
  novato.action = true;
  m.order = ["e0", "novato"];
  expect(tension(m, novato)).toEqual([]);
});
