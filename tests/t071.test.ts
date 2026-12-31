import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { enemyTurn } from "../src/game/tactics/enemies";
import { mapDef } from "../src/data/maps";
import { PARTY, memberDef } from "../src/data/party";
import { maxHp, memberStats } from "../src/game/combat";
import { makeBoard } from "../src/game/tactics/board";
import { ROUND_STEPS } from "../src/game/tactics/initiative";
import { createDevices } from "../src/game/tactics/devices";
import { placeUnits } from "../src/game/tactics/formation";
import { powered } from "../src/game/tactics/power";
import { FLAME_AREA, trollDamage, trollIntent } from "../src/game/tactics/troll";
import {
  type Board,
  type Cell,
  type Device,
  type Match,
  type Unit,
  same,
} from "../src/game/tactics/types";

function lanBoard(): Board {
  return makeBoard(mapDef("lan"), { x: 15, y: 3 });
}

function unit(
  key: string,
  id: string,
  side: Unit["side"],
  x: number,
  y: number,
  level = 1,
  hp = 10,
  stats = {
    fuerza: 10,
    aguante: 10,
    velocidad: 10,
    magia: 10,
    precision: 10,
    evasion: 10,
    defMagica: 10,
  },
): Unit {
  return {
    key,
    id,
    side,
    name: id,
    level,
    hp,
    maxHp: hp,
    mp: 0,
    maxMp: 0,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function boss(): Unit {
  const def = enemyDef("gran-troll");
  return unit("e0", "gran-troll", "enemy", 15, 3, def.level, def.hp, { ...def.stats });
}

function match(units: Unit[], devices: Device[] = [], round = 1): Match {
  return {
    board: lanBoard(),
    units,
    devices,
    intents: [],
    round,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function memberAt(key: string, defId: string, x: number, y: number, level = 3): Unit {
  const def = memberDef(defId);
  const hp = maxHp(def, level);
  return unit(key, defId, "party", x, y, level, hp, memberStats(def, level));
}

function flameScenario(round: number, poweredOn: boolean) {
  const u = boss();
  const ally = memberAt("p1", "novato", 11, 7);
  const devices = createDevices(lanBoard(), "lan");
  if (!poweredOn) for (const device of devices) if (device.kind === "power") device.on = false;
  const m = match([u, ally], devices, round);
  return { u, ally, m };
}

function expectedFlameCells(board: Board): Cell[] {
  const cells: Cell[] = [];
  for (let y = FLAME_AREA.top; y <= FLAME_AREA.bottom; y++) {
    for (let x = FLAME_AREA.left; x <= FLAME_AREA.right; x++) {
      const p = { x, y };
      if (
        x >= board.left &&
        x < board.left + board.width &&
        y >= board.top &&
        y < board.top + board.height &&
        board.terrain(p) !== "wall"
      ) {
        cells.push(p);
      }
    }
  }
  return cells;
}

function reachableOutside(m: Match, start: Cell, danger: Cell[], maxSteps: number): boolean {
  if (!danger.some((cell) => same(cell, start))) return true;
  const blocked = new Set(m.devices.map((d) => `${d.x},${d.y}`));
  const queue: Array<{ cell: Cell; steps: number }> = [
    { cell: { x: start.x, y: start.y }, steps: 0 },
  ];
  const seen = new Set<string>([`${start.x},${start.y}`]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    if (!danger.some((cell) => same(cell, current.cell))) return true;
    if (current.steps >= maxSteps) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = { x: current.cell.x + dx, y: current.cell.y + dy };
      const token = `${next.x},${next.y}`;
      if (seen.has(token)) continue;
      if (blocked.has(token)) continue;
      const terrain = m.board.terrain(next);
      if (terrain === "wall" || terrain === "table") continue;
      seen.add(token);
      if (!danger.some((cell) => same(cell, next))) return true;
      queue.push({ cell: next, steps: current.steps + 1 });
    }
  }
  return false;
}

test("trollIntent alterna Flame masivo fijo en el pasillo y Zasca dirigido por ronda", () => {
  const u = boss();
  const near = memberAt("p1", "novato", 15, 7);
  const far = memberAt("p2", "stiles", 13, 7);
  const down = memberAt("p3", "tute07011988", 15, 6, 3);
  down.hp = 0;
  const m = match([u, near, far, down]);
  const before = JSON.stringify(m);

  const flame = trollIntent(m, u);
  expect(flame.actor).toBe("e0");
  expect(flame.name).toBe("Flame masivo");
  expect(flame.target).toBeNull();
  expect(flame.cells).toEqual(expectedFlameCells(m.board));
  expect(flame.cells).toHaveLength(24);
  expect(flame.damage).toBeGreaterThan(0);
  expect(JSON.stringify(m)).toBe(before);

  // La ronda manda: en ronda 2 elige Zasca sobre el aliado vivo más cercano.
  m.round = 2;
  const directed = trollIntent(m, u);
  expect(directed.name).toBe("Zasca gigante");
  expect(directed.target).toBe("p1");
  expect(directed.cells).toEqual([{ x: near.x, y: near.y }]);
  expect(directed.damage).toBeGreaterThan(0);
  expect(directed.damage).toBeGreaterThan(flame.damage);

  m.round = 3;
  expect(trollIntent(m, u).name).toBe("Flame masivo");
  expect(JSON.stringify(m.units)).toBe(JSON.stringify([u, near, far, down]));
});

test("trollIntent no muta el estado y es determinista", () => {
  const u = boss();
  const ally = memberAt("p1", "novato", 15, 7);
  const m = match([u, ally]);
  const snapshot = JSON.stringify(m);
  const first = trollIntent(m, u);
  const second = trollIntent(m, u);
  expect(second).toEqual(first);
  expect(JSON.stringify(m)).toBe(snapshot);
  expect(m.intents).toEqual([]);
});

test("powered de ./power corta solo su fila y mitad: celdas de y6 y otras filas", () => {
  const devices = createDevices(lanBoard(), "lan");
  const m = match([], devices);
  const power = devices.filter((device) => device.kind === "power");
  const left = power.find((device) => device.x === 12);
  const right = power.find((device) => device.x === 17);
  if (!left || !right) throw new Error("Faltan regletas en la LAN");

  const leftHalf = { x: 14, y: 6 };
  const rightHalf = { x: 15, y: 6 };
  expect(powered(m, leftHalf)).toBe(true);
  expect(powered(m, rightHalf)).toBe(true);
  expect(powered(m, { x: 14, y: 7 })).toBe(true);
  expect(powered(m, { x: 15, y: 7 })).toBe(true);

  left.on = false;
  expect(powered(m, leftHalf)).toBe(false);
  expect(powered(m, rightHalf)).toBe(true);
  expect(powered(m, { x: 14, y: 7 })).toBe(true);
  expect(powered(m, { x: 15, y: 7 })).toBe(true);

  left.on = true;
  right.on = false;
  expect(powered(m, leftHalf)).toBe(true);
  expect(powered(m, rightHalf)).toBe(false);
  expect(powered(m, { x: 14, y: 7 })).toBe(true);
  expect(powered(m, { x: 15, y: 8 })).toBe(true);
});

test("trollDamage distingue fuera de zona, mitades de y6 y filas con corriente", () => {
  const u = boss();
  const leftInside = memberAt("p1", "novato", 14, 6);
  const rightInside = memberAt("p2", "stiles", 15, 6);
  const otherRow = memberAt("p3", "tute07011988", 15, 7);
  const outside = memberAt("p4", "novato", 11, 7);
  const devices = createDevices(lanBoard(), "lan");
  const m = match([u, leftInside, rightInside, otherRow, outside], devices);
  const flame = trollIntent(m, u);
  const zasca: {
    actor: string;
    name: string;
    target: string | null;
    cells: Cell[];
    damage: number;
  } = {
    actor: u.key,
    name: "Zasca gigante",
    target: outside.key,
    cells: [{ x: outside.x, y: outside.y }],
    damage: 0,
  };

  expect(flame.cells.some((cell) => same(cell, leftInside))).toBe(true);
  expect(flame.cells.some((cell) => same(cell, rightInside))).toBe(true);
  expect(powered(m, leftInside)).toBe(true);
  expect(powered(m, rightInside)).toBe(true);
  expect(trollDamage(m, flame, leftInside, 30)).toBe(30);
  expect(trollDamage(m, flame, rightInside, 30)).toBe(30);
  expect(trollDamage(m, flame, otherRow, 30)).toBe(30);
  expect(trollDamage(m, flame, outside, 30)).toBe(0);
  expect(trollDamage(m, zasca, leftInside, 44)).toBe(44);

  const power = devices.filter((device) => device.kind === "power");
  expect(power).toHaveLength(2);
  const left = power[0];
  const right = power[1];
  if (!left || !right) throw new Error("Faltan regletas en la LAN");

  left.on = false;
  expect(powered(m, leftInside)).toBe(false);
  expect(powered(m, rightInside)).toBe(true);
  expect(trollDamage(m, flame, leftInside, 30)).toBe(15);
  expect(trollDamage(m, flame, rightInside, 30)).toBe(30);
  expect(trollDamage(m, flame, otherRow, 30)).toBe(30);
  expect(trollDamage(m, flame, outside, 30)).toBe(0);
  expect(trollDamage(m, zasca, leftInside, 44)).toBe(44);

  right.on = false;
  expect(trollDamage(m, flame, leftInside, 30)).toBe(15);
  expect(trollDamage(m, flame, rightInside, 30)).toBe(15);
  expect(trollDamage(m, flame, otherRow, 30)).toBe(30);

  left.on = true;
  expect(trollDamage(m, flame, leftInside, 30)).toBe(30);
  expect(trollDamage(m, flame, rightInside, 30)).toBe(15);
  expect(trollDamage(m, flame, leftInside, 0)).toBe(0);
  expect(trollDamage(m, flame, leftInside, Number.NaN)).toBe(0);
});

test("la formación inicial del jefe en la LAN siempre tiene salida legal de la zona", () => {
  const u = boss();
  const allies = [
    memberAt("p1", "novato", 0, 0),
    memberAt("p2", "stiles", 0, 0),
    memberAt("p3", "tute07011988", 0, 0),
  ];
  const m = match([u, ...allies], createDevices(lanBoard(), "lan"));
  expect(placeUnits(m, { x: 15, y: 19 }, { x: 15, y: 3 })).toBe(true);
  const flame = trollIntent(m, u);
  expect(flame.name).toBe("Flame masivo");
  expect(flame.cells.length).toBeGreaterThan(0);
  const threatened = m.units.filter(
    (ally) => ally.side === "party" && flame.cells.some((cell) => same(cell, ally)),
  );
  expect(threatened.length).toBeGreaterThan(0);
  for (const member of m.units.filter((other) => other.side === "party")) {
    expect(reachableOutside(m, member, flame.cells, ROUND_STEPS)).toBe(true);
  }
});

test("el daño del Gran Troll es viable para un grupo de nivel 3", () => {
  const u = boss();
  for (const def of PARTY) {
    const ally = memberAt("p1", def.id, 15, 6);
    const devices = createDevices(lanBoard(), "lan");
    const m = match([u, ally], devices, 1);
    const flame = trollIntent(m, u);
    expect(flame.damage).toBeGreaterThan(0);
    expect(flame.damage).toBeLessThan(ally.maxHp);

    m.round = 2;
    const zasca = trollIntent(m, u);
    expect(zasca.target).toBe("p1");
    expect(zasca.damage).toBeGreaterThan(0);
    expect(zasca.damage).toBeLessThan(ally.maxHp);

    for (const device of devices) if (device.kind === "power") device.on = false;
    m.round = 1;
    const cut = trollIntent(m, u);
    expect(cut.damage).toBe(flame.damage);
    expect(trollDamage(m, cut, ally, cut.damage)).toBeLessThan(flame.damage);
  }
});

test("trollIntent declara base sin reducción y daña al entrar después de apagarse", () => {
  const first = flameScenario(1, true);
  const flame = trollIntent(first.m, first.u);
  expect(flame.name).toBe("Flame masivo");
  expect(flame.cells.some((cell) => same(cell, first.ally))).toBe(false);
  expect(flame.damage).toBeGreaterThan(0);

  const cut = flameScenario(1, false);
  const cutFlame = trollIntent(cut.m, cut.u);
  expect(cutFlame.damage).toBe(flame.damage);

  first.ally.x = 15;
  first.ally.y = 6;
  first.m.intents = [flame];
  enemyTurn(first.m, first.u);
  const full = first.ally.maxHp - first.ally.hp;
  expect(full).toBe(flame.damage);

  cut.ally.x = 15;
  cut.ally.y = 6;
  cut.m.intents = [cutFlame];
  enemyTurn(cut.m, cut.u);
  const reduced = cut.ally.maxHp - cut.ally.hp;
  expect(reduced).toBe(Math.max(1, Math.round(flame.damage * 0.5)));
  expect(reduced).toBeLessThan(full);
});
