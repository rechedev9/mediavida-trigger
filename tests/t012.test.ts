import { expect, test } from "bun:test";
import { placeUnits } from "../src/game/tactics/formation";
import { distance, type Board, type Cell, type Match, type Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

type Terrain = "floor" | "wall" | "table" | "stage";

function makeBoard(rows: string[], left = 0, top = 0): Board {
  const legend: Record<string, Terrain> = {
    ".": "floor",
    "#": "wall",
    T: "table",
    s: "stage",
  };
  return {
    left,
    top,
    width: rows[0]?.length ?? 0,
    height: rows.length,
    terrain: (p) => {
      if (p.x < left || p.y < top) return "wall";
      const row = rows[p.y - top];
      const ch = row?.[p.x - left];
      return ch ? (legend[ch] ?? "wall") : "wall";
    },
  };
}

function unit(key: string, side: "party" | "enemy", x = 0, y = 0): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: STATS,
    steps: 0,
    action: false,
    bonus: false,
    reaction: false,
    reserved: false,
    x,
    y,
  };
}

function makeMatch(rows: string[], allies: number, enemies: number, left = 0, top = 0): Match {
  const units: Unit[] = [];
  for (let i = 0; i < allies; i++) units.push(unit(`p${i}`, "party"));
  for (let i = 0; i < enemies; i++) units.push(unit(`e${i}`, "enemy"));
  return {
    board: makeBoard(rows, left, top),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
  };
}

const EMPTY = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
];

function assertClean(m: Match, enemy: Cell): void {
  const seen = new Set<string>();
  for (const u of m.units) {
    const k = `${u.x},${u.y}`;
    expect(seen.has(k)).toBe(false);
    seen.add(k);
    expect(m.board.terrain(u)).not.toBe("wall");
    expect(m.board.terrain(u)).not.toBe("table");
    expect(m.devices.some((d) => d.x === u.x && d.y === u.y)).toBe(false);
  }
  for (const u of m.units.filter((item) => item.side === "party")) {
    expect(distance(u, enemy)).toBeGreaterThanOrEqual(3);
    expect(distance(u, enemy)).toBeLessThanOrEqual(4);
  }
}

test("coloca uno y tres aliados con entrada frontal", () => {
  for (const allies of [1, 3]) {
    const m = makeMatch(EMPTY, allies, 1);
    const enemy = { x: 7, y: 2 };
    const hero = { x: 7, y: 6 };
    expect(placeUnits(m, hero, enemy)).toBe(true);
    assertClean(m, enemy);
    const boss = m.units.find((u) => u.side === "enemy");
    expect(boss?.x).toBe(7);
    expect(boss?.y).toBe(2);
    for (const ally of m.units.filter((u) => u.side === "party")) {
      expect(ally.y).toBeGreaterThan(enemy.y);
    }
  }
});

test("coloca uno y tres aliados con entrada lateral", () => {
  for (const allies of [1, 3]) {
    const m = makeMatch(EMPTY, allies, 1);
    const enemy = { x: 12, y: 4 };
    const hero = { x: 2, y: 4 };
    expect(placeUnits(m, hero, enemy)).toBe(true);
    assertClean(m, enemy);
    for (const ally of m.units.filter((u) => u.side === "party")) {
      expect(ally.x).toBeLessThan(enemy.x);
    }
  }
});

test("respeta muros, mesas y dispositivos aunque la entrada sea lateral", () => {
  const rows = [
    "................",
    "................",
    "....TT..........",
    "....T#T.........",
    "....###.........",
    "................",
    "................",
    "................",
    "................",
  ];
  const m = makeMatch(rows, 3, 2, 10, 20);
  m.devices.push({ id: "d1", x: 10 + 9, y: 20 + 4, kind: "table", on: true });
  const enemy = { x: 10 + 7, y: 20 + 4 };
  const hero = { x: 10, y: 20 + 4 };
  expect(placeUnits(m, hero, enemy)).toBe(true);
  assertClean(m, enemy);
});

test("no repite casilla aunque haya varios rivales", () => {
  const m = makeMatch(EMPTY, 3, 4);
  const enemy = { x: 8, y: 4 };
  const hero = { x: 8, y: 8 };
  expect(placeUnits(m, hero, enemy)).toBe(true);
  assertClean(m, enemy);
  const seen = new Set(m.units.map((u) => `${u.x},${u.y}`));
  expect(seen.size).toBe(7);
});

function deterministicRun(): string {
  const m = makeMatch(EMPTY, 3, 1, 40, 12);
  expect(placeUnits(m, { x: 47, y: 18 }, { x: 47, y: 14 })).toBe(true);
  return m.units.map((u) => `${u.key}:${u.x},${u.y}`).join("|");
}

test("es determinista y admite coordenadas de mundo", () => {
  expect(deterministicRun()).toBe(deterministicRun());
});

test("devuelve false sin mutar si el jefe está en muro, mesa o dispositivo", () => {
  const rows = ["################", ...EMPTY.slice(1)];
  for (const bad of [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
  ]) {
    const m = makeMatch(rows, 2, 1);
    m.units.forEach((u, i) => {
      u.x = 50 + i;
      u.y = 50;
    });
    const before = m.units.map((u) => `${u.x},${u.y}`).join("|");
    expect(placeUnits(m, { x: 5, y: 5 }, bad)).toBe(false);
    expect(m.units.map((u) => `${u.x},${u.y}`).join("|")).toBe(before);
  }

  const withDevice = makeMatch(EMPTY, 2, 1);
  withDevice.devices.push({ id: "d1", x: 6, y: 2, kind: "table", on: true });
  expect(placeUnits(withDevice, { x: 6, y: 6 }, { x: 6, y: 2 })).toBe(false);

  const blocked = makeMatch(["....T..........."], 2, 1);
  expect(placeUnits(blocked, { x: 1, y: 0 }, { x: 4, y: 0 })).toBe(false);
});

test("devuelve false sin mutar si no hay casillas libres suficientes", () => {
  const rows = [
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
    "#######.#######",
  ];
  const m = makeMatch(rows, 3, 1);
  const enemy = { x: 7, y: 4 };
  const before = m.units.map((u) => `${u.x},${u.y}`).join("|");
  expect(placeUnits(m, { x: 7, y: 7 }, enemy)).toBe(false);
  expect(m.units.map((u) => `${u.x},${u.y}`).join("|")).toBe(before);
});

test("coloca también sobre escenario transitable", () => {
  const rows = [
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
    "ssssssssssssssss",
  ];
  const m = makeMatch(rows, 3, 1);
  const enemy = { x: 8, y: 2 };
  expect(placeUnits(m, { x: 8, y: 7 }, enemy)).toBe(true);
  assertClean(m, enemy);
});
