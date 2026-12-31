import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { adapt } from "../src/game/tactics/behavior";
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

function board(terrain: Terrain = () => "floor", left = 0, top = 0): Board {
  return { left, top, width: 16, height: 9, terrain };
}

function match(units: Unit[], terrain: Terrain = () => "floor", left = 0, top = 0): Match {
  return {
    board: board(terrain, left, top),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function roundFor(
  base: Match,
  actor: Unit,
  predicate: (intent: Intent) => boolean,
): { round: number; intent: Intent } {
  for (let round = 1; round <= 80; round++) {
    const probe: Match = { ...base, round };
    const intent = declareIntent(probe, actor);
    if (predicate(intent)) return { round, intent };
  }
  throw new Error("No se encontró la intención esperada");
}

test("el Troll retargetea al aliado aislado y lo señala sin mutar ni mover", () => {
  const troll = enemy("e0", "troll", 2, 4);
  const near = unit("cerca", "party", 5, 4);
  const buddy = unit("companero", "party", 6, 4);
  const lone = unit("solo", "party", 12, 4, {
    stats: { ...STATS, aguante: STATS.aguante + 20 },
  });
  const m = match([near, buddy, lone, troll]);
  const before = JSON.stringify(m);
  const original = declareIntent({ ...m, round: 1 }, troll);
  const originalCopy = JSON.stringify(original);
  const expected = declareIntent({ ...match([lone, troll]), round: 1 }, enemy("e0", "troll", 2, 4));

  const adapted = adapt(m, troll, original);

  expect(original.target).toBe("cerca");
  expect(adapted.target).toBe("solo");
  expect(adapted.cells).toEqual([{ x: 12, y: 4 }]);
  expect(adapted.name).toContain("Aislar");
  expect(adapted.name).toContain(original.name);
  expect(adapted.damage).toBe(expected.damage);
  expect(adapted.damage).toBeGreaterThan(0);
  expect(JSON.stringify(original)).toBe(originalCopy);
  expect(JSON.stringify(m)).toBe(before);
  expect(troll.x).toBe(2);
  expect(troll.y).toBe(4);
  expect(troll.stats).toEqual(enemyDef("troll").stats);
  expect(adapt(m, troll, adapted)).toEqual(adapted);
});

test("el Troll elige al más solitario aunque el ataque cambie de ronda", () => {
  const troll = enemy("e0", "troll", 3, 3);
  const a = unit("a", "party", 7, 7);
  const b = unit("b", "party", 8, 7);
  const c = unit("c", "party", 13, 2);
  const dead = unit("caido", "party", 3, 4, { hp: 0 });
  const m = match([a, b, c, dead, troll]);

  for (let round = 1; round <= 20; round++) {
    const probe: Match = { ...m, round };
    const intent = declareIntent(probe, troll);
    const adapted = adapt(probe, troll, intent);
    expect(adapted.target).toBe("c");
    expect(adapted.cells).toEqual([{ x: 13, y: 2 }]);
    expect(adapted.name.startsWith("Aislar: ")).toBe(true);
  }
});

test("el Spambot convierte su golpe en una zona recta de pasillo legible", () => {
  const bot = enemy("e0", "spambot", 2, 4);
  const a = unit("a", "party", 8, 4);
  const b = unit("b", "party", 9, 4);
  const c = unit("c", "party", 8, 5);
  const m = match([a, b, c, bot]);
  const before = JSON.stringify(m);
  const { intent } = roundFor(m, bot, (candidate) => candidate.name === "Enlace raro");
  const original = JSON.stringify(intent);
  const probe: Match = { ...m, round: roundFor(m, bot, (x) => x.name === "Enlace raro").round };
  const declared = declareIntent(probe, bot);

  const adapted = adapt(probe, bot, declared);

  expect(adapted.actor).toBe("e0");
  expect(adapted.target).toBeNull();
  expect(adapted.name).toContain("Controlar pasillo");
  expect(adapted.name).toContain("Enlace raro");
  expect(adapted.cells.length).toBeGreaterThan(1);
  expect(adapted.cells.length).toBeLessThanOrEqual(5);
  expect(new Set(adapted.cells.map((cell) => `${cell.x},${cell.y}`)).size).toBe(
    adapted.cells.length,
  );
  const rows = new Set(adapted.cells.map((cell) => cell.y));
  const cols = new Set(adapted.cells.map((cell) => cell.x));
  expect(rows.size === 1 || cols.size === 1).toBe(true);
  expect(adapted.cells).toContainEqual({ x: 8, y: 4 });
  expect(adapted.cells).toContainEqual({ x: 9, y: 4 });
  for (const cell of adapted.cells) {
    expect(cell.x).toBeGreaterThanOrEqual(0);
    expect(cell.x).toBeLessThan(16);
    expect(cell.y).toBeGreaterThanOrEqual(0);
    expect(cell.y).toBeLessThan(9);
  }
  expect(Number.isInteger(adapted.damage)).toBe(true);
  expect(adapted.damage).toBeGreaterThan(0);
  expect(JSON.stringify(declared)).toBe(original);
  expect(JSON.stringify(m)).toBe(before);
  expect(bot.x).toBe(2);
  expect(bot.y).toBe(4);
  expect(adapt(probe, bot, adapted)).toEqual(adapted);
});

test("el Spambot prefiere un pasillo flanqueado y respeta coordenadas mundo y bordes", () => {
  const left = 10;
  const top = 3;
  const corridorY = top + 4;
  const terrain: Terrain = (p) => {
    if (p.x < left || p.x >= left + 16 || p.y < top || p.y >= top + 9) return "wall";
    return p.y === corridorY ? "floor" : "wall";
  };
  const bot = enemy("e0", "spambot", left + 2, corridorY);
  const a = unit("a", "party", left + 8, corridorY);
  const b = unit("b", "party", left + 9, corridorY);
  const m = match([a, b, bot], terrain, left, top);
  const { round, intent } = roundFor(m, bot, (candidate) => candidate.target !== null);
  const probe: Match = { ...m, round };
  const adapted = adapt(probe, bot, intent);

  expect(adapted.target).toBeNull();
  expect(adapted.cells.length).toBeGreaterThan(1);
  for (const cell of adapted.cells) {
    expect(cell.y).toBe(corridorY);
    expect(cell.x).toBeGreaterThanOrEqual(left);
    expect(cell.x).toBeLessThan(left + 16);
    expect(terrain(cell)).toBe("floor");
  }
  expect(adapted.cells).toContainEqual({ x: left + 8, y: corridorY });
  expect(adapted.cells).toContainEqual({ x: left + 9, y: corridorY });
  expect(adapted.damage).toBeGreaterThan(0);
});

test("en el mismo tablero Troll y Spambot eligen acciones y señales distintas sin subir estadísticas", () => {
  const troll = enemy("e0", "troll", 2, 4);
  const bot = enemy("e1", "spambot", 2, 5);
  const a = unit("a", "party", 5, 4);
  const b = unit("b", "party", 6, 4);
  const lone = unit("c", "party", 12, 4);
  const m = match([a, b, lone, troll, bot]);
  const before = JSON.stringify(m);

  const trollBase = declareIntent({ ...m, round: 1 }, troll);
  const botBase = declareIntent({ ...m, round: 1 }, bot);
  const trollIntent = adapt({ ...m, round: 1 }, troll, trollBase);
  const botIntent = adapt({ ...m, round: 1 }, bot, botBase);

  expect(trollIntent.target).toBe("c");
  expect(trollIntent.cells).toEqual([{ x: 12, y: 4 }]);
  expect(trollIntent.name).toContain("Aislar");
  expect(botIntent.target).toBeNull();
  expect(botIntent.cells.length).toBeGreaterThan(1);
  expect(botIntent.name).toContain("Controlar pasillo");
  expect(trollIntent.name).not.toBe(botIntent.name);
  expect(trollIntent.cells).not.toEqual(botIntent.cells);
  expect(troll.stats).toEqual(enemyDef("troll").stats);
  expect(bot.stats).toEqual(enemyDef("spambot").stats);
  expect(troll.x).toBe(2);
  expect(troll.y).toBe(4);
  expect(bot.x).toBe(2);
  expect(bot.y).toBe(5);
  expect(JSON.stringify(m)).toBe(before);
});

test("otros enemigos conservan su intención y sin aliados vivos no se inventa objetivo", () => {
  const clon = enemy("e0", "clon", 2, 4);
  const hero = unit("hero", "party", 6, 4);
  const m = match([hero, clon]);
  const intent = declareIntent({ ...m, round: 1 }, clon);
  expect(adapt({ ...m, round: 1 }, clon, intent)).toEqual(intent);

  for (const id of ["troll", "spambot"]) {
    const foe = enemy("e0", id, 2, 4);
    const fallen = unit("caido", "party", 6, 4, { hp: 0 });
    const emptyMatch = match([fallen, foe]);
    const emptyIntent = declareIntent(emptyMatch, foe);
    const before = JSON.stringify(emptyMatch);
    const adapted = adapt(emptyMatch, foe, emptyIntent);
    expect(adapted.target).toBeNull();
    expect(adapted.cells).toEqual([]);
    expect(adapted.damage).toBe(0);
    expect(JSON.stringify(emptyMatch)).toBe(before);
  }
});
