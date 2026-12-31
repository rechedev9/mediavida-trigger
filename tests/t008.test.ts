import { expect, test } from "bun:test";
import type { TechDef } from "../src/data/types";
import { resolve } from "../src/game/tactics/resolve";
import type { Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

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
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(
  units: Unit[],
  order = units.map((u) => u.key),
  flags: Record<string, number> = {},
): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags,
  };
}

function tech(overrides: Partial<TechDef> = {}): TechDef {
  return {
    id: "t",
    name: "T",
    desc: "T",
    mp: 3,
    kind: "physical",
    element: null,
    power: 1,
    target: "enemy",
    users: ["actor"],
    minLevel: 1,
    fx: "slash",
    sfx: "hit",
    ...overrides,
  };
}

test("T8: rechaza actor inactivo, sin acción o KO sin mutar nada", () => {
  const actor = unit("actor");
  const foe = unit("foe", { side: "enemy" });
  const m = match([actor, foe], ["otro", "actor"]);
  const before = JSON.stringify(m);

  expect(resolve(m, actor, null, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  m.order = ["actor", "otro"];
  actor.action = false;
  expect(resolve(m, actor, null, [foe], [4])).toBe(false);
  expect(actor.action).toBe(false);
  expect(foe.hp).toBe(10);

  actor.action = true;
  actor.hp = 0;
  expect(resolve(m, actor, null, [foe], [4])).toBe(false);
  expect(foe.hp).toBe(10);

  const outsider = unit("actor");
  expect(resolve(m, outsider, null, [foe], [4])).toBe(false);
  expect(foe.hp).toBe(10);
});

test("T8: un blanco KO o inválido cancela la orden sin gastar acción ni PM", () => {
  const actor = unit("actor");
  const fallen = unit("foe", { side: "enemy", hp: 0 });
  const aliveFoe = unit("foe2", { side: "enemy" });
  const m = match([actor, fallen, aliveFoe]);
  const attack = tech({ mp: 4 });
  const before = JSON.stringify(m);

  expect(resolve(m, actor, attack, [fallen], [5])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  expect(resolve(m, actor, attack, [aliveFoe], [0])).toBe(false);
  expect(resolve(m, actor, attack, [aliveFoe], [-2])).toBe(false);
  expect(resolve(m, actor, attack, [aliveFoe], [Number.NaN])).toBe(false);
  expect(resolve(m, actor, attack, [aliveFoe], [5, 1])).toBe(false);
  expect(resolve(m, actor, attack, [], [])).toBe(false);
  expect(resolve(m, actor, attack, [unit("ajeno")], [5])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  expect(resolve(m, actor, attack, [aliveFoe], [5])).toBe(true);
  expect(actor.mp).toBe(6);
  expect(actor.action).toBe(false);
  expect(aliveFoe.hp).toBe(5);
});

test("T8: ataque básico aplica daño, consume la acción una sola vez y quita KO del orden", () => {
  const actor = unit("actor");
  const foe = unit("foe", { side: "enemy", hp: 4 });
  const other = unit("other");
  const m = match([actor, foe, other], ["actor", "foe", "other"]);

  expect(resolve(m, actor, null, [foe], [9])).toBe(true);
  expect(foe.hp).toBe(0);
  expect(actor.action).toBe(false);
  expect(actor.mp).toBe(10);
  expect(m.order).toEqual(["actor", "other"]);

  expect(resolve(m, actor, null, [other], [1])).toBe(false);
  expect(other.hp).toBe(10);
});

test("T8: técnica exige PM suficiente y gasta una vez; no se cobra si falta PM", () => {
  const actor = unit("actor", { mp: 2 });
  const foe = unit("foe", { side: "enemy" });
  const m = match([actor, foe]);
  const attack = tech({ mp: 3 });

  expect(resolve(m, actor, attack, [foe], [4])).toBe(false);
  expect(actor.mp).toBe(2);
  expect(actor.action).toBe(true);
  expect(foe.hp).toBe(10);

  actor.mp = 5;
  expect(resolve(m, actor, attack, [foe], [4])).toBe(true);
  expect(actor.mp).toBe(2);
  expect(actor.action).toBe(false);
  expect(foe.hp).toBe(6);

  actor.action = true;
  expect(resolve(m, actor, attack, [foe], [4])).toBe(false);
  expect(actor.mp).toBe(2);
  expect(foe.hp).toBe(6);
});

test("T8: cura solo a vivos, respeta el máximo y no toca PM con ataque básico", () => {
  const actor = unit("actor");
  const ally = unit("ally", { hp: 7 });
  const fallen = unit("fallen", { hp: 0 });
  const m = match([actor, ally, fallen]);
  const heal = tech({ kind: "heal", target: "allies", mp: 2 });

  expect(resolve(m, actor, heal, [fallen], [5])).toBe(false);
  expect(actor.mp).toBe(10);
  expect(ally.hp).toBe(7);

  expect(resolve(m, actor, heal, [ally], [8])).toBe(true);
  expect(ally.hp).toBe(10);
  expect(actor.mp).toBe(8);
  expect(actor.action).toBe(false);
  expect(m.order).toEqual(["actor", "ally"]);
});

test("T8: revivir solo acepta caídos, aplica la magnitud y no concede otra activación", () => {
  const actor = unit("actor");
  const fallen = unit("fallen", { hp: 0, action: false, bonus: false, reaction: false });
  const alive = unit("alive");
  const m = match([actor, fallen, alive], ["actor", "fallen", "alive"]);
  const revive = tech({ kind: "revive", target: "ally", mp: 5, power: 0.5 });

  expect(resolve(m, actor, revive, [alive], [5])).toBe(false);
  expect(actor.mp).toBe(10);

  expect(resolve(m, actor, revive, [fallen], [5])).toBe(true);
  expect(fallen.hp).toBe(5);
  expect(fallen.action).toBe(false);
  expect(fallen.bonus).toBe(false);
  expect(fallen.reaction).toBe(false);
  expect(actor.mp).toBe(5);
  expect(m.order).toEqual(["actor", "alive"]);

  const cap = unit("cap", { hp: 0, maxHp: 8 });
  const actor2 = unit("actor");
  const m2 = match([actor2, cap], ["actor", "cap"]);
  expect(resolve(m2, actor2, tech({ kind: "revive", target: "ally", mp: 1 }), [cap], [50])).toBe(
    true,
  );
  expect(cap.hp).toBe(8);
  expect(m2.order).toEqual(["actor"]);
});

test("T8: buff de guardia escribe el porcentaje por unidad viva", () => {
  const actor = unit("actor");
  const allyA = unit("allyA");
  const allyB = unit("allyB", { hp: 4 });
  const fallen = unit("fallen", { hp: 0 });
  const m = match([actor, allyA, allyB, fallen]);
  const buff = tech({ kind: "buff", target: "allies", mp: 3, power: 0.3 });

  expect(resolve(m, actor, buff, [allyA, allyB], [30, 20])).toBe(true);
  expect(m.flags["guard:allyA"]).toBe(30);
  expect(m.flags["guard:allyB"]).toBe(20);
  expect(m.flags["guard:actor"]).toBeUndefined();
  expect(actor.mp).toBe(7);

  const actor2 = unit("actor");
  const m2 = match([actor2, fallen]);
  expect(resolve(m2, actor2, buff, [fallen], [30])).toBe(false);
  expect(m2.flags).toEqual({});
});

test("T8: combo exige aliados t.users vivos y reservados; al resolver cobra a todos y libera reservas", () => {
  const actor = unit("novato");
  const foe = unit("foe", { side: "enemy" });
  const combo = tech({
    id: "hucha-electrica",
    mp: 3,
    users: ["novato", "tute07011988"],
    target: "enemy",
  });
  const actualPartner = unit("tute07011988", { reserved: true });
  const m = match([actor, actualPartner, foe]);
  let before = JSON.stringify(m);

  actualPartner.reserved = false;
  before = JSON.stringify(m);
  expect(resolve(m, actor, combo, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  actualPartner.reserved = true;
  actualPartner.hp = 0;
  before = JSON.stringify(m);
  expect(resolve(m, actor, combo, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  actualPartner.hp = 10;
  actualPartner.mp = 2;
  before = JSON.stringify(m);
  expect(resolve(m, actor, combo, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  actualPartner.mp = 10;
  expect(resolve(m, actor, combo, [foe], [4])).toBe(true);
  expect(actor.mp).toBe(7);
  expect(actualPartner.mp).toBe(7);
  expect(actor.action).toBe(false);
  expect(actualPartner.action).toBe(false);
  expect(actualPartner.reserved).toBe(false);
  expect(foe.hp).toBe(6);
});

test("T8: una técnica de otro personaje o con usuario ausente se rechaza sin gastar", () => {
  const actor = unit("novato");
  const foe = unit("foe", { side: "enemy" });
  const m = match([actor, foe]);
  const foreign = tech({ users: ["stiles"] });
  const missing = tech({ users: ["novato", "stiles"] });
  const before = JSON.stringify(m);

  expect(resolve(m, actor, foreign, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
  expect(resolve(m, actor, missing, [foe], [4])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
});

test("T8: valida el bando según target y nunca revive enemigos con Rescate", () => {
  const don = unit("don_verde", { mp: 12 });
  const tute = unit("tute07011988", { mp: 12, reserved: true });
  const ally = unit("ally");
  const foe = unit("foe", { side: "enemy" });
  const deadFoe = unit("deadFoe", { side: "enemy", hp: 0 });
  const rescate = tech({
    id: "rescate",
    kind: "revive",
    target: "allies",
    mp: 8,
    users: ["don_verde", "tute07011988"],
  });
  const heal = tech({ kind: "heal", target: "allies", mp: 2 });
  const m = match([don, tute, ally, foe, deadFoe], ["don_verde"]);
  let before = JSON.stringify(m);

  expect(resolve(m, don, rescate, [deadFoe], [30])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  expect(resolve(m, don, heal, [foe], [5])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  expect(resolve(m, don, null, [ally], [5])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  expect(resolve(m, don, null, [foe], [5])).toBe(true);
  expect(foe.hp).toBe(5);
  expect(don.action).toBe(false);

  const enemyActor = unit("enemyActor", { side: "enemy" });
  const partyFoe = unit("partyFoe");
  const enemyMatch = match([enemyActor, partyFoe], ["enemyActor", "partyFoe"]);
  expect(resolve(enemyMatch, enemyActor, null, [partyFoe], [3])).toBe(true);
  expect(partyFoe.hp).toBe(7);
});

test("T8: revivir evita solaparse si la casilla está ocupada y libera la original", () => {
  const actor = unit("don_verde", { x: 0, y: 0, mp: 12 });
  const partner = unit("tute07011988", { x: 1, y: 0, mp: 12, reserved: true });
  const fallenA = unit("fallenA", { x: 0, y: 0, hp: 0, maxHp: 50 });
  const fallenB = unit("fallenB", { x: 0, y: 0, hp: 0, maxHp: 80 });
  const rescate = tech({
    id: "rescate",
    kind: "revive",
    target: "allies",
    mp: 8,
    users: ["don_verde", "tute07011988"],
  });
  const m = match([actor, partner, fallenA, fallenB]);

  expect(resolve(m, actor, rescate, [fallenA, fallenB], [30, 48])).toBe(true);
  const occupied = [actor, partner, fallenA, fallenB].map((u) => `${u.x},${u.y}`);
  expect(new Set(occupied).size).toBe(occupied.length);
  expect([actor.x, actor.y]).toEqual([0, 0]);
  expect([partner.x, partner.y]).toEqual([1, 0]);
  expect(m.order).toEqual(["don_verde", "tute07011988"]);

  const loneActor = unit("actor", { x: 0, y: 0 });
  const loneFallen = unit("fallen", { x: 3, y: 3, hp: 0, maxHp: 20 });
  const single = match([loneActor, loneFallen], ["actor", "fallen"]);
  expect(
    resolve(single, loneActor, tech({ kind: "revive", target: "ally", mp: 1 }), [loneFallen], [10]),
  ).toBe(true);
  expect([loneFallen.x, loneFallen.y]).toEqual([3, 3]);
});

test("T8: revivir sin casilla libre se rechaza sin gastar ni mutar", () => {
  const actor = unit("actor", { x: 0, y: 0, mp: 12 });
  const fallen = unit("fallen", { x: 0, y: 0, hp: 0, maxHp: 20 });
  const m = match([actor, fallen], ["actor", "fallen"]);
  m.board = { left: 0, top: 0, width: 1, height: 1, terrain: () => "floor" };
  const revive = tech({ kind: "revive", target: "ally", mp: 2 });
  const before = JSON.stringify(m);

  expect(resolve(m, actor, revive, [fallen], [10])).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
});
