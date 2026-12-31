import { expect, test } from "bun:test";
import { ENEMIES, enemyDef } from "../src/data/enemies";
import type { EnemyAttack } from "../src/data/types";
import { declareIntent } from "../src/game/tactics/intent";
import type { Board, Cell, Intent, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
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
    name: key,
    level: 3,
    hp: 30,
    maxHp: 30,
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
    ...extra,
  };
}

function enemy(key: string, enemyId: string, x: number, y: number): Unit {
  const def = enemyDef(enemyId);
  return unit(key, "enemy", x, y, {
    id: enemyId,
    name: def.name,
    level: def.level,
    stats: { ...def.stats },
  });
}

type Terrain = (p: Cell) => "floor" | "wall" | "table" | "stage";

function board(terrain: Terrain = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

function match(units: Unit[], terrain: Terrain = () => "floor"): Match {
  return {
    board: board(terrain),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function intentAtRound(
  base: Match,
  actor: Unit,
  predicate: (intent: Intent) => boolean,
): { round: number; intent: Intent } {
  for (let round = 1; round <= 60; round++) {
    const probe: Match = { ...base, round };
    const intent = declareIntent(probe, actor);
    if (predicate(intent)) return { round, intent };
  }
  throw new Error("No se encontró una intención que cumpla la condición");
}

function attackNamed(enemyId: string, name: string): EnemyAttack {
  const attack = enemyDef(enemyId).attacks.find((entry) => entry.name === name);
  if (!attack) throw new Error(`Falta el ataque ${name} en ${enemyId}`);
  return attack;
}

test("declara un golpe directo al aliado vivo más cercano sin mutar la partida", () => {
  const foe = enemy("e0", "spambot", 2, 4);
  const dead = unit("caido", "party", 3, 4, { hp: 0 });
  const near = unit("cerca", "party", 5, 4);
  const far = unit("lejos", "party", 12, 4);
  const m = match([far, dead, near, foe]);
  const before = JSON.stringify(m);
  const intent = declareIntent(m, foe);
  const def = enemyDef("spambot");

  expect(intent.actor).toBe("e0");
  expect(def.attacks.some((attack) => attack.name === intent.name)).toBe(true);
  expect(intent.target).toBe("cerca");
  expect(intent.cells).toEqual([{ x: 5, y: 4 }]);
  expect(Number.isInteger(intent.damage)).toBe(true);
  expect(intent.damage).toBeGreaterThan(0);
  expect(JSON.stringify(m)).toBe(before);
  expect(declareIntent(m, foe)).toEqual(intent);
  expect(m.intents).toEqual([]);
});

test("descarta caídos y al caer el más cercano pasa al siguiente vivo", () => {
  const foe = enemy("e0", "spambot", 2, 4);
  const near = unit("cerca", "party", 4, 4);
  const far = unit("lejos", "party", 9, 4);
  const m = match([far, near, foe]);
  expect(declareIntent(m, foe).target).toBe("cerca");
  near.hp = 0;
  expect(declareIntent(m, foe).target).toBe("lejos");

  const a = unit("a", "party", 1, 4);
  const b = unit("b", "party", 3, 4);
  const tie = match([b, a, foe]);
  expect(declareIntent(tie, foe).target).toBe("b");
});

test("un ataque de área fija un 3x3 al suelo con target null y cubre al grupo", () => {
  const foe = enemy("e0", "clon", 2, 4);
  const a = unit("a", "party", 8, 4);
  const b = unit("b", "party", 9, 4);
  const c = unit("c", "party", 8, 5);
  const solo = unit("solo", "party", 14, 8);
  const m = match([solo, a, b, c, foe]);
  const found = intentAtRound(m, foe, (intent) => intent.name === "Repost");
  expect(attackNamed("clon", "Repost").target).toBe("all");
  expect(found.intent.target).toBeNull();
  expect(found.intent.actor).toBe("e0");
  expect(found.intent.cells).toHaveLength(9);
  expect(found.intent.cells).toContainEqual({ x: 8, y: 4 });
  expect(found.intent.cells).toContainEqual({ x: 9, y: 4 });
  expect(found.intent.cells).toContainEqual({ x: 8, y: 5 });
  expect(found.intent.cells).not.toContainEqual({ x: 14, y: 8 });
  expect(found.intent.damage).toBeGreaterThan(0);

  // La intención ya declarada apunta a casillas, no persigue a la unidad que sale.
  const before = JSON.stringify(found.intent);
  b.x = 14;
  b.y = 8;
  expect(JSON.stringify(found.intent)).toBe(before);
  expect(found.intent.target).toBeNull();
  expect(found.intent.cells).toContainEqual({ x: 9, y: 4 });
});

test("el área se recorta al tablero y excluye muros", () => {
  const foe = enemy("e0", "clon", 3, 3);
  const a = unit("a", "party", 0, 0);
  const m = match([a, foe], (p) => (p.x === 1 && p.y === 0 ? "wall" : "floor"));
  const found = intentAtRound(m, foe, (intent) => intent.name === "Repost");
  expect(found.intent.target).toBeNull();
  expect(found.intent.cells).toEqual([
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ]);
  for (const cell of found.intent.cells) {
    expect(cell.x).toBeGreaterThanOrEqual(0);
    expect(cell.y).toBeGreaterThanOrEqual(0);
    expect(cell.x).toBeLessThan(16);
    expect(cell.y).toBeLessThan(9);
  }
});

test("el daño anunciado responde a estadísticas, poder y defensa sin azar", () => {
  const foe = enemy("e0", "spambot", 2, 4);
  const target = unit("objetivo", "party", 5, 4);
  const m = match([target, foe]);
  const physical = intentAtRound(m, foe, (intent) => intent.name === "Enlace raro");
  expect(attackNamed("spambot", "Enlace raro").kind).toBe("physical");
  const base = physical.intent.damage;
  expect(base).toBeGreaterThan(0);

  const strongFoe = { ...foe, stats: { ...foe.stats, fuerza: foe.stats.fuerza + 10 } };
  expect(declareIntent({ ...m, round: physical.round }, strongFoe).damage).toBeGreaterThan(base);

  const sturdy = unit("objetivo", "party", 5, 4, {
    stats: { ...STATS, aguante: STATS.aguante + 20 },
  });
  const sturdyMatch: Match = { ...match([sturdy, foe]), round: physical.round };
  expect(declareIntent(sturdyMatch, foe).damage).toBeLessThan(base);

  const magic = intentAtRound(m, foe, (intent) => intent.name === "Oferta flash");
  expect(attackNamed("spambot", "Oferta flash").kind).toBe("magic");
  const magicBase = magic.intent.damage;
  const wiseFoe = { ...foe, stats: { ...foe.stats, magia: foe.stats.magia + 10 } };
  expect(declareIntent({ ...m, round: magic.round }, wiseFoe).damage).toBeGreaterThan(magicBase);

  const warded = unit("objetivo", "party", 5, 4, {
    stats: { ...STATS, defMagica: STATS.defMagica + 20 },
  });
  const wardedMatch: Match = { ...match([warded, foe]), round: magic.round };
  expect(declareIntent(wardedMatch, foe).damage).toBeLessThan(magicBase);
});

test("todos los enemigos declaran de forma determinista una acción coherente con su definición", () => {
  const party = [unit("p1", "party", 6, 4), unit("p2", "party", 7, 4), unit("p3", "party", 6, 5)];
  for (const [id, def] of Object.entries(ENEMIES)) {
    const foe = enemy("e0", id, 3, 4);
    const m = match([...party, foe]);
    const before = JSON.stringify(m);
    for (let round = 1; round <= 8; round++) {
      const probe: Match = { ...m, round };
      const intent = declareIntent(probe, foe);
      expect(intent.actor).toBe("e0");
      expect(declareIntent(probe, foe)).toEqual(intent);
      const attack = def.attacks.find((entry) => entry.name === intent.name);
      expect(attack).toBeDefined();
      if (!attack) continue;
      expect(intent.damage).toBeGreaterThanOrEqual(0);
      if (attack.target === "all") {
        expect(intent.target).toBeNull();
        expect(intent.cells.length).toBeGreaterThan(0);
        for (const cell of intent.cells) {
          expect(cell.x).toBeGreaterThanOrEqual(0);
          expect(cell.x).toBeLessThan(16);
          expect(cell.y).toBeGreaterThanOrEqual(0);
          expect(cell.y).toBeLessThan(9);
        }
        expect(new Set(intent.cells.map((cell) => `${cell.x},${cell.y}`)).size).toBe(
          intent.cells.length,
        );
      } else {
        const targetKey = intent.target;
        expect(party.some((p) => p.key === targetKey)).toBe(true);
        const target = party.find((p) => p.key === targetKey);
        expect(target).toBeDefined();
        if (target) expect(intent.cells).toEqual([{ x: target.x, y: target.y }]);
        expect(intent.damage).toBeGreaterThan(0);
      }
    }
    expect(JSON.stringify(m)).toBe(before);
  }
});

test("sin aliados vivos devuelve una intención vacía con daño 0", () => {
  const foe = enemy("e0", "spambot", 2, 4);
  const fallen = unit("caido", "party", 5, 4, { hp: 0 });
  const m = match([fallen, foe]);
  const before = JSON.stringify(m);
  const intent = declareIntent(m, foe);
  expect(intent.actor).toBe("e0");
  expect(enemyDef("spambot").attacks.some((attack) => attack.name === intent.name)).toBe(true);
  expect(intent.target).toBeNull();
  expect(intent.cells).toEqual([]);
  expect(intent.damage).toBe(0);
  expect(JSON.stringify(m)).toBe(before);
});
