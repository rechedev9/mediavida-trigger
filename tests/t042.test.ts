import { expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import { comboReady, releaseInvalid, reserve } from "../src/game/tactics/reserve";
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

function tech(id: string) {
  const t = techDef(id);
  if (!t) throw new Error(`Falta la técnica ${id}`);
  return t;
}

test("T42: reserve gasta la acción principal, marca la reserva y no cobra PM", () => {
  const u = unit("novato", { mp: 7 });
  const m = match([u]);
  expect(reserve(m, u)).toBe(true);
  expect(u.action).toBe(false);
  expect(u.reserved).toBe(true);
  expect(u.mp).toBe(7);
  expect(u.steps).toBe(4);
  expect(u.bonus).toBe(true);
  expect(u.reaction).toBe(true);
  expect(m.round).toBe(1);
  expect(m.log).toEqual([]);
});

test("T42: reserve rechaza caídos, sin acción, ya reservados, ajenos y enemigos", () => {
  const dead = unit("dead", { hp: 0 });
  const spent = unit("spent", { action: false });
  const already = unit("already", { action: true, reserved: true });
  const enemy = unit("enemy", { side: "enemy" });
  const foreign = unit("foreign");
  const m = match([dead, spent, already, enemy]);

  for (const u of [dead, spent, already, enemy, foreign]) {
    const before = JSON.stringify(u);
    expect(reserve(m, u)).toBe(false);
    expect(JSON.stringify(u)).toBe(before);
  }
});

test("T42: una unidad reservada no puede volver a reservar ni actuar dos veces", () => {
  const a = unit("novato");
  const m = match([a]);
  expect(reserve(m, a)).toBe(true);
  expect(reserve(m, a)).toBe(false);
  expect(a.action).toBe(false);
  expect(a.reserved).toBe(true);
});

test("T42: releaseInvalid libera solo reservas de caídos sin cobrar PM ni dar acción", () => {
  const fallen = unit("fallen", { hp: 0, reserved: true, action: false, mp: 6 });
  const alive = unit("alive", { reserved: true, action: false, mp: 6 });
  const spent = unit("spent", { action: false, mp: 6 });
  const m = match([fallen, alive, spent]);

  releaseInvalid(m);

  expect(fallen.reserved).toBe(false);
  expect(fallen.action).toBe(false);
  expect(fallen.mp).toBe(6);
  expect(alive.reserved).toBe(true);
  expect(alive.action).toBe(false);
  expect(alive.mp).toBe(6);
  expect(spent.reserved).toBe(false);
  expect(spent.action).toBe(false);
  expect(spent.mp).toBe(6);
});

test("T42: releaseInvalid no toca reservas vivas aunque el turno haya cambiado", () => {
  const a = unit("novato", { reserved: true, action: false });
  const b = unit("tute07011988", { reserved: true, action: false });
  const m = match([a, b], ["tute07011988", "novato"]);

  releaseInvalid(m);

  expect(a.reserved).toBe(true);
  expect(b.reserved).toBe(true);
  expect(a.action).toBe(false);
  expect(b.action).toBe(false);
});

test("T42: comboReady exige acción del actor, reserva viva, nivel y PM de todos", () => {
  const hucha = tech("hucha-electrica");
  const novato = unit("novato", { level: 5, mp: 10 });
  const tute = unit("tute07011988", { level: 5, mp: 10, action: false, reserved: true });
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(true);

  novato.action = false;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  novato.action = true;

  tute.reserved = false;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  tute.reserved = true;

  tute.hp = 0;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  tute.hp = 10;

  tute.level = hucha.minLevel - 1;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  tute.level = hucha.minLevel;

  tute.mp = hucha.mp - 1;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  tute.mp = hucha.mp;

  novato.level = hucha.minLevel - 1;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  novato.level = hucha.minLevel;

  novato.mp = hucha.mp - 1;
  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(false);
  novato.mp = hucha.mp;

  expect(comboReady(match([novato, tute]), novato, hucha)).toBe(true);
});

test("T42: comboReady exige todos los participantes del combo triple y no muta el estado", () => {
  const delta = tech("delta-mv");
  const novato = unit("novato", { level: 8, mp: 12 });
  const stiles = unit("stiles", {
    level: 8,
    mp: 12,
    action: false,
    reserved: true,
  });
  const tute = unit("tute07011988", {
    level: 8,
    mp: 12,
    action: false,
    reserved: true,
  });
  const m = match([novato, stiles, tute]);
  const before = JSON.stringify(m);

  expect(comboReady(m, novato, delta)).toBe(true);
  expect(JSON.stringify(m)).toBe(before);

  tute.reserved = false;
  expect(comboReady(m, novato, delta)).toBe(false);
  tute.reserved = true;

  tute.mp = delta.mp - 1;
  expect(comboReady(m, novato, delta)).toBe(false);
});

test("T42: comboReady rechaza técnicas individuales, ajenas y actores fuera del combo", () => {
  const bump = tech("bump");
  const hucha = tech("hucha-electrica");
  const novato = unit("novato", { level: 5, mp: 10 });
  const tute = unit("tute07011988", { level: 5, mp: 10, action: false, reserved: true });
  const mystee = unit("mystee", { level: 8, mp: 10 });
  const m = match([novato, tute, mystee]);

  expect(comboReady(m, novato, bump)).toBe(false);
  expect(comboReady(m, mystee, hucha)).toBe(false);
  expect(comboReady(match([novato]), novato, hucha)).toBe(false);
  expect(comboReady(match([novato, unit("tute07011988")]), novato, hucha)).toBe(false);
});

test("T42: reservar al compañero y luego caer impide el combo y libera la reserva", () => {
  const hucha = tech("hucha-electrica");
  const actor = unit("novato", { level: 5, mp: 10 });
  const companion = unit("tute07011988", { level: 5, mp: 10 });
  const m = match([actor, companion], ["novato", "tute07011988"]);

  expect(reserve(m, companion)).toBe(true);
  companion.hp = 0;
  releaseInvalid(m);

  expect(companion.reserved).toBe(false);
  expect(companion.action).toBe(false);
  expect(companion.mp).toBe(10);
  expect(comboReady(m, actor, hucha)).toBe(false);
  expect(actor.action).toBe(true);
});
