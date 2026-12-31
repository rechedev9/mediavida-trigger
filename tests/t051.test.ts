import { expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import type { TechDef } from "../src/data/types";
import { effect } from "../src/game/tactics/effect";
import { comboReady, releaseInvalid, reserve } from "../src/game/tactics/reserve";
import { resolve } from "../src/game/tactics/resolve";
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

const BOARD: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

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
    mp: 12,
    maxMp: 12,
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
    board: BOARD,
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

function mustTech(id: string): TechDef {
  const tech = techDef(id);
  if (!tech) throw new Error(`Falta la técnica ${id}`);
  return tech;
}

function snapshot(value: unknown): string {
  return JSON.stringify(value);
}

test("T51: Delta MV exige tres acciones, dos aliados reservados vivos y libera la reserva KO", () => {
  const delta = mustTech("delta-mv");
  expect(delta).toMatchObject({
    kind: "magic",
    element: "rayo",
    target: "enemies",
    power: 3,
    mp: 8,
    minLevel: 8,
    users: ["novato", "stiles", "tute07011988"],
  });

  const novato = unit("novato", { level: 8, mp: 12 });
  const stiles = unit("stiles", { level: 8, mp: 12 });
  const tute = unit("tute07011988", { level: 8, mp: 12 });
  const m = match([novato, stiles, tute, unit("e0", { side: "enemy" })]);

  expect(comboReady(m, novato, delta)).toBe(false);

  expect(reserve(m, stiles)).toBe(true);
  expect(stiles.action).toBe(false);
  expect(stiles.reserved).toBe(true);
  expect(stiles.mp).toBe(12);
  expect(comboReady(m, novato, delta)).toBe(false);

  expect(reserve(m, tute)).toBe(true);
  expect(tute.action).toBe(false);
  expect(tute.reserved).toBe(true);
  expect(tute.mp).toBe(12);

  const before = snapshot(m);
  expect(comboReady(m, novato, delta)).toBe(true);
  expect(snapshot(m)).toBe(before);

  tute.hp = 0;
  expect(comboReady(m, novato, delta)).toBe(false);
  releaseInvalid(m);
  expect(tute.reserved).toBe(false);
  expect(tute.action).toBe(false);
  expect(tute.mp).toBe(12);
  expect(comboReady(m, novato, delta)).toBe(false);

  const missing = match([novato, stiles]);
  stiles.action = false;
  stiles.reserved = true;
  expect(comboReady(missing, novato, delta)).toBe(false);
});

test("T51: un participante KO o sin reserva impide Delta MV sin cobro parcial ni daño", () => {
  const delta = mustTech("delta-mv");
  const novato = unit("novato", { level: 8, mp: 12 });
  const stiles = unit("stiles", { level: 8, mp: 12 });
  const tute = unit("tute07011988", { level: 8, mp: 12 });
  const foe = unit("e0", { side: "enemy", hp: 100 });
  const m = match([novato, stiles, tute, foe], ["novato", "stiles", "tute", "e0"]);

  expect(reserve(m, stiles)).toBe(true);
  expect(reserve(m, tute)).toBe(true);

  tute.hp = 0;
  let before = snapshot(m);
  expect(comboReady(m, novato, delta)).toBe(false);
  expect(resolve(m, novato, delta, [foe], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  tute.hp = 12;
  tute.reserved = false;
  before = snapshot(m);
  expect(resolve(m, novato, delta, [foe], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  tute.reserved = true;
  tute.mp = delta.mp - 1;
  before = snapshot(m);
  expect(resolve(m, novato, delta, [foe], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  tute.mp = 12;
  stiles.hp = 0;
  before = snapshot(m);
  expect(resolve(m, novato, delta, [foe], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  const solo = match([novato, stiles], ["novato", "stiles"]);
  stiles.hp = 12;
  stiles.reserved = true;
  const soloBefore = snapshot(solo);
  expect(resolve(solo, novato, delta, [foe], [30])).toBe(false);
  expect(snapshot(solo)).toBe(soloBefore);
});

test("T51: Delta MV cobra 8 PM a los tres, consume las reservas y daña solo blancos vivos", () => {
  const delta = mustTech("delta-mv");
  const novato = unit("novato", { level: 8, mp: 12 });
  const stiles = unit("stiles", { level: 8, mp: 12 });
  const tute = unit("tute07011988", { level: 8, mp: 12 });
  const foeA = unit("e0", { side: "enemy", hp: 100, maxHp: 100 });
  const foeB = unit("e1", { side: "enemy", hp: 20, maxHp: 100 });
  const fallenFoe = unit("e2", { side: "enemy", hp: 0, maxHp: 100 });
  const m = match(
    [novato, stiles, tute, foeA, foeB, fallenFoe],
    ["novato", "stiles", "tute07011988", "e0", "e1"],
  );

  expect(reserve(m, stiles)).toBe(true);
  expect(reserve(m, tute)).toBe(true);

  let before = snapshot(m);
  expect(resolve(m, novato, delta, [foeA, foeA], [10, 10])).toBe(false);
  expect(snapshot(m)).toBe(before);

  expect(resolve(m, novato, delta, [fallenFoe], [10])).toBe(false);
  expect(snapshot(m)).toBe(before);

  expect(resolve(m, novato, delta, [foeA], [10, 20])).toBe(false);
  expect(snapshot(m)).toBe(before);

  expect(resolve(m, novato, delta, [unit("e9", { side: "enemy" })], [10])).toBe(false);
  expect(snapshot(m)).toBe(before);

  expect(resolve(m, novato, delta, [foeA, foeB], [25, 50])).toBe(true);
  expect(novato.mp).toBe(4);
  expect(stiles.mp).toBe(4);
  expect(tute.mp).toBe(4);
  expect(novato.action).toBe(false);
  expect(stiles.action).toBe(false);
  expect(tute.action).toBe(false);
  expect(stiles.reserved).toBe(false);
  expect(tute.reserved).toBe(false);
  expect(foeA.hp).toBe(75);
  expect(foeB.hp).toBe(0);
  expect(m.order).toEqual(["novato", "stiles", "tute07011988", "e0"]);

  const after = snapshot(m);
  expect(resolve(m, novato, delta, [foeA], [5])).toBe(false);
  expect(snapshot(m)).toBe(after);
});

test("T51: effect de Delta MV usa el máximo de magia y el nivel medio de los tres con +30%", () => {
  const delta = mustTech("delta-mv");
  const novato = unit("novato", { level: 8, stats: { ...STATS, magia: 10 } });
  const stiles = unit("stiles", { level: 9, stats: { ...STATS, magia: 15 } });
  const tute = unit("tute07011988", { level: 10, stats: { ...STATS, magia: 6 } });
  const target = unit("e0", {
    id: "troll",
    side: "enemy",
    maxHp: 200,
    stats: { ...STATS, defMagica: 9 },
  });
  const before = [snapshot(novato), snapshot(stiles), snapshot(tute), snapshot(target)];

  const solo = effect(novato, target, delta);
  const dual = effect(novato, target, delta, [stiles]);
  const triple = effect(novato, target, delta, [stiles, tute]);
  const bonus = 1 + 2 * 0.15;
  const magia = Math.round(15 * bonus);
  const level = Math.round((8 + 9 + 10) / 3);
  const raw = (magia * 2.2 + level * 1.5) * delta.power * (60 / (60 + 9 * 1.5));

  expect(triple).toBe(Math.max(1, Math.round(raw)));
  expect(triple).toBeGreaterThan(dual);
  expect(dual).toBeGreaterThan(solo);
  expect(effect(novato, target, delta, [stiles, tute])).toBe(triple);
  expect([snapshot(novato), snapshot(stiles), snapshot(tute), snapshot(target)]).toEqual(before);
});

test("T51: Rescate conserva su resurrección de grupo al 60% de PV máximo", () => {
  const rescate = mustTech("rescate");
  expect(rescate).toMatchObject({
    kind: "revive",
    target: "allies",
    mp: 8,
    power: 0.6,
    minLevel: 6,
    users: ["don_verde", "tute07011988"],
  });

  const don = unit("don_verde", { level: 10, mp: 12, stats: { ...STATS, magia: 12 } });
  const tute = unit("tute07011988", { level: 10, mp: 12 });
  const fallenA = unit("fallenA", { hp: 0, maxHp: 55 });
  const fallenB = unit("fallenB", { hp: 0, maxHp: 80 });
  const before = [snapshot(don), snapshot(tute), snapshot(fallenA), snapshot(fallenB)];

  const amountA = Math.max(1, Math.round(55 * rescate.power));
  const amountB = Math.max(1, Math.round(80 * rescate.power));
  expect(amountA).toBe(33);
  expect(amountB).toBe(48);
  expect(effect(don, fallenA, rescate, [tute])).toBe(amountA);
  expect(effect(don, fallenB, rescate, [tute])).toBe(amountB);
  expect(effect(don, fallenA, rescate)).toBe(amountA);
  expect(effect(don, fallenA, rescate, [tute])).toBe(effect(don, fallenA, rescate));
  expect([snapshot(don), snapshot(tute), snapshot(fallenA), snapshot(fallenB)]).toEqual(before);
});

test("T51: Rescate exige al compañero reservado y revive caídos sin duplicar turnos", () => {
  const rescate = mustTech("rescate");
  const don = unit("don_verde", { level: 6, mp: 10 });
  const tute = unit("tute07011988", { level: 6, mp: 10 });
  const fallenA = unit("fallenA", {
    hp: 0,
    maxHp: 50,
    action: false,
    bonus: false,
    reaction: false,
  });
  const fallenB = unit("fallenB", {
    hp: 0,
    maxHp: 80,
    action: false,
    bonus: false,
    reaction: false,
  });
  const ally = unit("ally", { hp: 10 });
  const m = match(
    [don, tute, fallenA, fallenB, ally],
    ["don_verde", "fallenA", "fallenB", "tute07011988", "ally"],
  );

  expect(comboReady(m, don, rescate)).toBe(false);
  expect(reserve(m, tute)).toBe(true);
  expect(comboReady(m, don, rescate)).toBe(true);

  tute.reserved = false;
  let before = snapshot(m);
  expect(resolve(m, don, rescate, [fallenA], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  tute.reserved = true;
  tute.hp = 0;
  before = snapshot(m);
  expect(resolve(m, don, rescate, [fallenA], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);

  tute.hp = 10;
  expect(resolve(m, don, rescate, [fallenA, fallenB], [30, 48])).toBe(true);
  expect(don.mp).toBe(2);
  expect(tute.mp).toBe(2);
  expect(don.action).toBe(false);
  expect(tute.action).toBe(false);
  expect(don.reserved).toBe(false);
  expect(tute.reserved).toBe(false);
  expect(fallenA.hp).toBe(30);
  expect(fallenB.hp).toBe(48);
  expect(fallenA.action).toBe(false);
  expect(fallenA.bonus).toBe(false);
  expect(fallenA.reaction).toBe(false);
  expect(m.order).toEqual(["don_verde", "tute07011988", "ally"]);
  expect(new Set(m.order).size).toBe(m.order.length);

  const after = snapshot(m);
  expect(resolve(m, don, rescate, [fallenA], [10])).toBe(false);
  expect(snapshot(m)).toBe(after);
});

test("T51: Rescate rechaza blancos vivos, duplicados, ajenos o con magnitud inválida sin mutar", () => {
  const rescate = mustTech("rescate");
  const don = unit("don_verde", { level: 6, mp: 10 });
  const tute = unit("tute07011988", { level: 6, mp: 10 });
  const fallen = unit("fallen", { hp: 0, maxHp: 50, action: false });
  const alive = unit("alive", { hp: 10 });
  const nanFallen = unit("nan", { hp: Number.NaN, maxHp: 50 });
  const outsider = unit("outside", { hp: 0, maxHp: 50 });
  const m = match([don, tute, fallen, alive, nanFallen], ["don_verde"]);
  expect(reserve(m, tute)).toBe(true);

  function rejected(targets: Unit[], amounts: number[]) {
    const before = snapshot(m);
    expect(resolve(m, don, rescate, targets, amounts)).toBe(false);
    expect(snapshot(m)).toBe(before);
  }

  rejected([alive], [10]);
  rejected([fallen, alive], [10, 10]);
  rejected([fallen, fallen], [10, 10]);
  rejected([outsider], [10]);
  rejected([nanFallen], [10]);
  rejected([fallen], [0]);
  rejected([fallen], [Number.NaN]);
  rejected([], []);
});

test("T51: Rescate no revive enemigos caídos como blancos válidos", () => {
  const rescate = mustTech("rescate");
  const don = unit("don_verde", { level: 6, mp: 10 });
  const tute = unit("tute07011988", { level: 6, mp: 10 });
  const deadEnemy = unit("e0", { side: "enemy", hp: 0, maxHp: 50 });
  const m = match([don, tute, deadEnemy], ["don_verde"]);
  expect(reserve(m, tute)).toBe(true);

  const before = snapshot(m);
  expect(resolve(m, don, rescate, [deadEnemy], [30])).toBe(false);
  expect(snapshot(m)).toBe(before);
});
