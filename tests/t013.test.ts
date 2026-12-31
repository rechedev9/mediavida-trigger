import { expect, test } from "bun:test";
import { pathTo, paths } from "../src/game/tactics/path";
import type { Cell, Device, Match, Unit } from "../src/game/tactics/types";

type Extra = {
  left?: number;
  top?: number;
  wall?: string[];
  table?: string[];
  devices?: Device[];
  units?: Unit[];
  steps?: number;
};

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function parseCells(list: string[] | undefined): Set<string> {
  return new Set(
    (list ?? []).map((entry) => {
      const [x, y] = entry.split(",").map(Number);
      return cellKey(x ?? 0, y ?? 0);
    }),
  );
}

function unit(key: string, side: "party" | "enemy", x: number, y: number, steps = 4): Unit {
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
    stats: {
      fuerza: 1,
      aguante: 1,
      velocidad: 1,
      magia: 1,
      precision: 1,
      evasion: 1,
      defMagica: 1,
    },
    steps,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function device(id: string, x: number, y: number): Device {
  return { id, kind: "server", on: true, x, y };
}

function makeMatch(extra: Extra = {}, hero: Unit = unit("hero", "party", 0, 0)): Match {
  const left = extra.left ?? 0;
  const top = extra.top ?? 0;
  const wall = parseCells(extra.wall);
  const table = parseCells(extra.table);
  return {
    board: {
      left,
      top,
      width: 16,
      height: 9,
      terrain: (p: Cell) => {
        const k = cellKey(p.x, p.y);
        if (wall.has(k)) return "wall";
        if (table.has(k)) return "table";
        return "floor";
      },
    },
    units: [hero, ...(extra.units ?? [])],
    devices: extra.devices ?? [],
    intents: [],
    round: 1,
    order: ["hero"],
    log: [],
    flags: {},
  };
}

function routeCost(route: Cell[]): number {
  return route.length;
}

function assertOrthogonal(route: Cell[], origin: Cell): void {
  let previous: Cell = origin;
  for (const step of route) {
    expect(Math.abs(step.x - previous.x) + Math.abs(step.y - previous.y)).toBe(1);
    previous = step;
  }
}

test("paths devuelve destinos alcanzables sin origen y dentro del presupuesto", () => {
  const hero = unit("hero", "party", 4, 4, 2);
  const m = makeMatch({}, hero);
  const routes = paths(m, hero);

  const ends = routes.map((route) => route.at(-1)?.x + "," + route.at(-1)?.y);
  expect(routes).toHaveLength(12);
  expect(ends).not.toContain("4,4");
  expect(ends).toContain("6,4");
  expect(ends).toContain("4,6");
  expect(ends).not.toContain("7,4");
  for (const route of routes) {
    expect(route.length).toBeLessThanOrEqual(2);
    expect(route.length).toBe(routeCost(route));
    assertOrthogonal(route, hero);
  }
  expect(pathTo(m, hero, { x: 6, y: 4 })).toEqual([
    { x: 5, y: 4 },
    { x: 6, y: 4 },
  ]);
  expect(pathTo(m, hero, { x: 7, y: 4 })).toBeNull();
  expect(pathTo(m, hero, { x: 4, y: 4 })).toEqual([]);
});

test("una pared obliga a rodear y las mesas bloquean el paso", () => {
  const hero = unit("hero", "party", 1, 1, 10);
  const m = makeMatch({ wall: ["2,0", "2,1", "2,2"], table: ["1,3"] }, hero);
  const route = pathTo(m, hero, { x: 3, y: 1 });
  expect(route).not.toBeNull();
  if (!route) return;
  expect(route.length).toBeGreaterThan(2);
  expect(route.at(-1)).toEqual({ x: 3, y: 1 });
  assertOrthogonal(route, hero);
  for (const step of route) {
    expect(["2,0", "2,1", "2,2", "1,3"]).not.toContain(`${step.x},${step.y}`);
  }
  expect(paths(m, hero).every((r) => r.every((c) => m.board.terrain(c) !== "wall"))).toBe(true);
  expect(pathTo(m, hero, { x: 2, y: 1 })).toBeNull();
  expect(pathTo(m, hero, { x: 1, y: 3 })).toBeNull();
});

test("los rivales, aliados y dispositivos ocupan casillas y no se atraviesan", () => {
  const hero = unit("hero", "party", 2, 2, 6);
  const rival = unit("rival", "enemy", 3, 2);
  const ally = unit("ally", "party", 2, 3);
  const dead = unit("dead", "enemy", 3, 3);
  dead.hp = 0;
  const m = makeMatch({ units: [rival, ally, dead], devices: [device("d1", 2, 1)] }, hero);

  expect(pathTo(m, hero, { x: 3, y: 2 })).toBeNull();
  expect(pathTo(m, hero, { x: 2, y: 3 })).toBeNull();
  expect(pathTo(m, hero, { x: 2, y: 1 })).toBeNull();
  const all = paths(m, hero).flat();
  expect(all.some((c) => c.x === 3 && c.y === 2)).toBe(false);
  expect(all.some((c) => c.x === 2 && c.y === 3)).toBe(false);
  expect(all.some((c) => c.x === 2 && c.y === 1)).toBe(false);

  const down = pathTo(m, hero, { x: 2, y: 4 });
  expect(down).not.toBeNull();
  if (down) {
    expect(down).not.toContainEqual({ x: 2, y: 3 });
    expect(down.length).toBeGreaterThan(2);
  }
  expect(pathTo(m, hero, { x: 3, y: 3 })).not.toBeNull();
});

test("fuera del tablero cuenta como pared y el origen desplazado conserva coordenadas", () => {
  const hero = unit("hero", "party", 5, 3, 4);
  const m = makeMatch({ left: 5, top: 3 }, hero);
  expect(pathTo(m, hero, { x: 4, y: 3 })).toBeNull();
  expect(pathTo(m, hero, { x: 5, y: 2 })).toBeNull();
  expect(pathTo(m, hero, { x: 6, y: 3 })).toEqual([{ x: 6, y: 3 }]);
  expect(paths(m, hero)).toHaveLength(14);
  expect(pathTo(m, hero, { x: 5, y: 3 })).toEqual([]);
});

test("sin presupuesto no hay destinos y nunca muta la partida ni la unidad", () => {
  const hero = unit("hero", "party", 0, 0, 3);
  const rival = unit("rival", "enemy", 1, 0);
  const m = makeMatch({ units: [rival] }, hero);
  const snapshot = () =>
    JSON.stringify({
      board: { ...m.board, terrain: null },
      units: m.units,
      devices: m.devices,
      intents: m.intents,
      round: m.round,
      order: m.order,
      log: m.log,
      flags: m.flags,
      hero,
    });
  const beforeMatch = snapshot();

  const reachable = paths(m, hero);
  expect(reachable.length).toBeGreaterThan(0);
  expect(pathTo(m, hero, { x: 0, y: 3 })).toEqual([
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ]);
  expect(pathTo(m, hero, { x: 0, y: 4 })).toBeNull();
  expect(snapshot()).toBe(beforeMatch);

  const tired = unit("tired", "party", 0, 0, 0);
  const m0 = makeMatch({}, tired);
  expect(paths(m0, tired)).toEqual([]);
  expect(pathTo(m0, tired, { x: 1, y: 0 })).toBeNull();
  expect(pathTo(m0, tired, { x: 0, y: 0 })).toEqual([]);
});
