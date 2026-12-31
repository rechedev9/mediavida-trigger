import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { techDef } from "../src/data/techs";
import type { TechDef } from "../src/data/types";
import { finishTurn } from "../src/game/tactics/budget";
import { comboLabel } from "../src/game/tactics/combo-label";
import { declareIntent } from "../src/game/tactics/intent";
import { inRange } from "../src/game/tactics/range";
import { comboReady, releaseInvalid, reserve } from "../src/game/tactics/reserve";
import { resolve } from "../src/game/tactics/resolve";
import { visible } from "../src/game/tactics/sight";
import { incoming, threatened } from "../src/game/tactics/threats";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

type Terrain = Board["terrain"];

function makeUnit(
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
    name: key,
    level: 5,
    hp: 30,
    maxHp: 30,
    mp: 10,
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

function member(id: string, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  return makeUnit(id, "party", x, y, { id, name: id, level: 5, mp: 10, ...extra });
}

function enemy(key: string, enemyId: string, x: number, y: number): Unit {
  const def = enemyDef(enemyId);
  return makeUnit(key, "enemy", x, y, {
    id: enemyId,
    name: def.name,
    level: def.level,
    hp: def.hp,
    maxHp: def.hp,
    mp: 0,
    maxMp: 0,
    stats: { ...def.stats },
  });
}

function makeMatch(
  units: Unit[],
  options: { terrain?: Terrain; order?: string[]; flags?: Record<string, number> } = {},
): Match {
  return {
    board: {
      left: 0,
      top: 0,
      width: 16,
      height: 9,
      terrain: options.terrain ?? (() => "floor"),
    },
    units,
    devices: [],
    intents: [],
    round: 1,
    order: options.order ?? units.map((unit) => unit.key),
    log: [],
    flags: options.flags ?? {},
  };
}

function tech(id: string): TechDef {
  const found = techDef(id);
  if (!found) throw new Error(`Falta la técnica ${id}`);
  return found;
}

function state(m: Match): string {
  return JSON.stringify({
    units: m.units,
    intents: m.intents,
    round: m.round,
    order: m.order,
    log: m.log,
    flags: m.flags,
  });
}

test("T92: congelar un combo por KO del reservado libera la reserva sin cobrar y deja actuar al actor", () => {
  const actor = member("novato", 2, 4);
  const partner = member("tute07011988", 3, 4);
  const foe = enemy("e0", "spambot", 8, 4);
  foe.hp = 40;
  foe.maxHp = 40;
  const m = makeMatch([actor, partner, foe]);
  const hucha = tech("hucha-electrica");

  expect(reserve(m, partner)).toBe(true);
  expect(partner.action).toBe(false);
  expect(partner.reserved).toBe(true);
  expect(partner.mp).toBe(10);
  expect(comboReady(m, actor, hucha)).toBe(true);
  expect(comboLabel(m, actor, hucha, true)).toMatch(/PM/);

  // El compañero cae después de reservar: la reserva caduca y el motivo es visible.
  partner.hp = 0;
  releaseInvalid(m);
  expect(partner.reserved).toBe(false);
  expect(partner.action).toBe(false);
  expect(partner.mp).toBe(10);
  expect(comboReady(m, actor, hucha)).toBe(false);
  const blocked = comboLabel(m, actor, hucha, true);
  expect(blocked).toMatch(/KO/);
  expect(blocked).not.toMatch(/PM c\/u/);

  const before = state(m);
  expect(resolve(m, actor, hucha, [foe], [10])).toBe(false);
  expect(state(m)).toBe(before);
  expect(actor.action).toBe(true);
  expect(actor.mp).toBe(10);
  expect(foe.hp).toBe(40);

  // El actor no queda bloqueado: puede resolver otra acción y el turno avanza.
  expect(resolve(m, actor, null, [foe], [5])).toBe(true);
  expect(actor.action).toBe(false);
  expect(actor.mp).toBe(10);
  expect(foe.hp).toBe(35);
  expect(partner.mp).toBe(10);
  finishTurn(m);
  expect(m.order).toEqual([foe.key]);
});

test("T92: blanco KO, repetido o inexistente cancela el combo sin coste y el reintento válido cobra una sola vez", () => {
  const actor = member("novato", 2, 4);
  const partner = member("tute07011988", 3, 4);
  const fallenFoe = enemy("e0", "spambot", 8, 4);
  fallenFoe.hp = 10;
  fallenFoe.maxHp = 10;
  const liveFoe = enemy("e1", "spambot", 8, 6);
  liveFoe.hp = 25;
  liveFoe.maxHp = 25;
  const m = makeMatch([actor, partner, fallenFoe, liveFoe], {
    order: ["novato", "tute07011988", "e0", "e1"],
  });
  const hucha = tech("hucha-electrica");
  const ghost = makeUnit("fantasma", "enemy", 9, 7);

  expect(reserve(m, partner)).toBe(true);
  fallenFoe.hp = 0;

  const invalid: Array<[Unit[], number[]]> = [
    [[fallenFoe], [10]],
    [
      [liveFoe, liveFoe],
      [5, 5],
    ],
    [[ghost], [5]],
    [[liveFoe], [0]],
    [[liveFoe], [-3]],
    [[liveFoe], [Number.NaN]],
    [[liveFoe], [5, 1]],
    [[], []],
  ];
  for (const [targets, amounts] of invalid) {
    const before = state(m);
    expect(resolve(m, actor, hucha, targets, amounts)).toBe(false);
    expect(state(m)).toBe(before);
    expect(actor.action).toBe(true);
    expect(actor.mp).toBe(10);
    expect(partner.reserved).toBe(true);
    expect(partner.action).toBe(false);
    expect(partner.mp).toBe(10);
  }

  // El fallo tardío no consume la reserva ni la acción: el mismo combo puede reintentarse.
  expect(resolve(m, actor, hucha, [liveFoe], [10])).toBe(true);
  expect(actor.mp).toBe(7);
  expect(partner.mp).toBe(7);
  expect(actor.action).toBe(false);
  expect(partner.action).toBe(false);
  expect(partner.reserved).toBe(false);
  expect(liveFoe.hp).toBe(15);
  expect(m.order).toEqual(["novato", "tute07011988", "e1"]);

  // Repetir la resolución no duplica el coste ni el daño.
  const after = state(m);
  expect(resolve(m, actor, hucha, [liveFoe], [10])).toBe(false);
  expect(state(m)).toBe(after);
  expect(actor.mp).toBe(7);
  expect(partner.mp).toBe(7);
  expect(liveFoe.hp).toBe(15);
  finishTurn(m);
  expect(m.order).toEqual(["tute07011988", "e1"]);
});

test("T92: perder la línea de visión durante una reserva invalida el alcance con motivo visible", () => {
  let closed = false;
  const terrain: Terrain = (p) =>
    closed && p.x === 4 && p.y === 4 ? "wall" : p.y === 5 && p.x === 4 ? "table" : "floor";
  const actor = member("novato", 2, 4);
  const partner = member("tute07011988", 3, 4);
  const hiddenFoe = enemy("e0", "spambot", 7, 4);
  const visibleFoe = enemy("e1", "spambot", 2, 7);
  const m = makeMatch([actor, partner, hiddenFoe, visibleFoe], { terrain });
  const hucha = tech("hucha-electrica");

  expect(visible(m.board, actor, hiddenFoe)).toBe(true);
  expect(inRange(m.board, actor, hiddenFoe, 10)).toBe(true);
  expect(reserve(m, partner)).toBe(true);
  expect(comboReady(m, actor, hucha)).toBe(true);
  expect(comboLabel(m, actor, hucha, inRange(m.board, actor, hiddenFoe, 10))).toMatch(/PM/);

  // Se cierra la puerta mientras la acción está reservada: el alcance deja de ser válido.
  closed = true;
  expect(visible(m.board, actor, hiddenFoe)).toBe(false);
  expect(inRange(m.board, actor, hiddenFoe, 10)).toBe(false);
  const blocked = comboLabel(m, actor, hucha, inRange(m.board, actor, hiddenFoe, 10));
  expect(blocked).toMatch(/alcance/);
  expect(blocked).not.toMatch(/PM c\/u/);

  // El alcance perdido invalida la orden sin mutar la reserva ni gastar PM.
  const before = state(m);
  expect(m.order[0]).toBe(actor.key);
  expect(state(m)).toBe(before);
  expect(actor.action).toBe(true);
  expect(partner.reserved).toBe(true);

  // El actor puede seguir actuando sobre otro blanco visible y el turno no se atasca.
  expect(inRange(m.board, actor, visibleFoe, 10)).toBe(true);
  expect(resolve(m, actor, null, [visibleFoe], [4])).toBe(true);
  expect(actor.action).toBe(false);
  expect(actor.mp).toBe(10);
  expect(visibleFoe.hp).toBe(visibleFoe.maxHp - 4);
  expect(hiddenFoe.hp).toBe(hiddenFoe.maxHp);
  finishTurn(m);
  expect(m.order[0]).toBe(partner.key);
});

test("T92: dos combos simultáneos sobre el mismo blanco no cobran dos veces si el primero lo derriba", () => {
  const actorA = member("novato", 2, 4);
  const actorB = member("mystee", 2, 5);
  const partnerA = member("cryoned", 3, 4);
  const partnerB = member("tute07011988", 3, 5);
  const doomed = enemy("e0", "spambot", 8, 4);
  doomed.hp = 10;
  doomed.maxHp = 10;
  const reserveTarget = enemy("e1", "spambot", 8, 6);
  reserveTarget.hp = 30;
  reserveTarget.maxHp = 30;
  const m = makeMatch([actorA, actorB, partnerA, partnerB, doomed, reserveTarget], {
    order: ["novato", "mystee", "cryoned", "tute07011988", "e0", "e1"],
  });
  const soplete = tech("soplete");
  const camping = tech("camping");

  expect(reserve(m, partnerA)).toBe(true);
  expect(reserve(m, partnerB)).toBe(true);
  expect(comboReady(m, actorA, soplete)).toBe(true);
  expect(comboReady(m, actorB, camping)).toBe(true);

  expect(resolve(m, actorA, soplete, [doomed], [10])).toBe(true);
  expect(doomed.hp).toBe(0);
  expect(actorA.mp).toBe(6);
  expect(partnerA.mp).toBe(6);
  finishTurn(m);
  expect(m.order[0]).toBe(actorB.key);
  expect(comboReady(m, actorB, camping)).toBe(true);

  // El segundo ataque simultáneo apuntaba al mismo objetivo: se cancela sin coste.
  const before = state(m);
  expect(resolve(m, actorB, camping, [doomed], [10])).toBe(false);
  expect(state(m)).toBe(before);
  expect(actorB.action).toBe(true);
  expect(actorB.mp).toBe(10);
  expect(partnerB.reserved).toBe(true);
  expect(partnerB.action).toBe(false);
  expect(partnerB.mp).toBe(10);

  // Puede redirigirse a otro blanco válido pagando una sola vez cada participante.
  expect(resolve(m, actorB, camping, [reserveTarget], [10])).toBe(true);
  expect(actorB.mp).toBe(6);
  expect(partnerB.mp).toBe(6);
  expect(actorB.action).toBe(false);
  expect(partnerB.reserved).toBe(false);
  expect(reserveTarget.hp).toBe(20);
  expect(m.order).toEqual(["mystee", "cryoned", "tute07011988", "e1"]);

  // Ninguno de los dos combos se puede volver a cobrar.
  const after = state(m);
  expect(resolve(m, actorA, soplete, [reserveTarget], [10])).toBe(false);
  expect(resolve(m, actorB, camping, [reserveTarget], [10])).toBe(false);
  expect(state(m)).toBe(after);
  finishTurn(m);
  expect(m.order).toEqual(["cryoned", "tute07011988", "e1"]);
});

test("T92: dos intenciones anunciadas sobre el mismo aliado se cancelan al caer o perder visión sin cambiar de blanco", () => {
  let closed = false;
  const terrain: Terrain = (p) => (closed && p.x === 5 && p.y === 4 ? "wall" : "floor");
  const target = member("novato", 2, 4);
  const bystander = member("stiles", 2, 5);
  const foeA = enemy("e0", "spambot", 8, 4);
  const foeB = enemy("e1", "spambot", 9, 4);
  const m = makeMatch([target, bystander, foeA, foeB], {
    terrain,
    order: ["novato", "stiles", "e0", "e1"],
  });

  const intentA = declareIntent(m, foeA);
  const intentB = declareIntent(m, foeB);
  expect(intentA.target).toBe(target.key);
  expect(intentB.target).toBe(target.key);
  expect(intentA.damage).toBeGreaterThan(0);
  expect(intentB.damage).toBeGreaterThan(0);
  expect(declareIntent(m, foeA)).toEqual(intentA);
  expect(declareIntent(m, foeB)).toEqual(intentB);

  // El anuncio se guarda sin mutar unidades ni cambiar durante las consultas.
  m.intents.push(intentA, intentB);
  const announcement = JSON.stringify(m.intents);
  expect(m.intents).toHaveLength(2);
  expect(threatened(m, intentA)).toEqual([target]);
  expect(threatened(m, intentB)).toEqual([target]);
  const hitA = incoming(m, intentA, target);
  const hitB = incoming(m, intentB, target);
  expect(hitA).toBe(intentA.damage);
  expect(hitB).toBe(intentB.damage);
  expect(threatened(m, intentA)).not.toContain(bystander);
  expect(JSON.stringify(m.intents)).toBe(announcement);

  // Si el blanco cae, ambas intenciones quedan canceladas sin dañar ni cambiar de objetivo.
  target.hp = 0;
  expect(threatened(m, intentA)).toEqual([]);
  expect(threatened(m, intentB)).toEqual([]);
  expect(incoming(m, intentA, target)).toBe(0);
  expect(incoming(m, intentB, target)).toBe(0);
  expect(incoming(m, intentA, bystander)).toBe(0);
  expect(incoming(m, intentB, bystander)).toBe(0);
  expect(JSON.stringify(m.intents)).toBe(announcement);
  expect(intentA.target).toBe(target.key);
  expect(intentB.target).toBe(target.key);

  // Al levantar el KO pero cerrar la puerta, la línea de visión corta ambos golpes.
  target.hp = target.maxHp;
  expect(incoming(m, intentA, target)).toBe(hitA);
  expect(incoming(m, intentB, target)).toBe(hitB);
  closed = true;
  expect(visible(m.board, foeA, target)).toBe(false);
  expect(visible(m.board, foeB, target)).toBe(false);
  expect(incoming(m, intentA, target)).toBe(0);
  expect(incoming(m, intentB, target)).toBe(0);
  expect(JSON.stringify(m.intents)).toBe(announcement);
  expect(threatened(m, intentA)).toEqual([target]);
  expect(threatened(m, intentB)).toEqual([target]);
});
