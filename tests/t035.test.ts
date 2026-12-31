import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { paths } from "../src/game/tactics/path";
import { pursue } from "../src/game/tactics/pursuit";
import type { Board, Cell, Device, Match, Unit } from "../src/game/tactics/types";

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

function enemy(key: string, enemyId: string, x: number, y: number, steps = 4): Unit {
  const def = enemyDef(enemyId);
  return unit(key, "enemy", x, y, {
    id: enemyId,
    name: def.name,
    level: def.level,
    stats: { ...def.stats },
    steps,
  });
}

type Terrain = (p: Cell) => "floor" | "wall" | "table" | "stage";

function board(terrain: Terrain = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

type MatchOptions = {
  terrain?: Terrain;
  devices?: Device[];
  intents?: Match["intents"];
};

function match(units: Unit[], options: MatchOptions = {}): Match {
  return {
    board: board(options.terrain),
    units,
    devices: options.devices ?? [],
    intents: options.intents ?? [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

const TABLE_TERRAIN: Terrain = (p) =>
  (p.x === 4 && p.y === 4) || (p.x === 4 && p.y === 3) ? "table" : "floor";

function determinismMatch(): Match {
  const foe = enemy("e0", "troll", 2, 4);
  const other = enemy("e1", "troll", 12, 8);
  const target = unit("p1", "party", 7, 4);
  const intent = {
    actor: "other",
    name: "Flame",
    target: "p1",
    cells: [{ x: 7, y: 4 }],
    damage: 4,
  };
  return match([foe, other, target], { intents: [intent] });
}

test("los jefes, aliados, caídos y rivales sin pasos no se mueven", () => {
  const dead = enemy("dead", "spambot", 2, 4, 4);
  dead.hp = 0;
  const cases: Unit[] = [
    enemy("boss", "gran-troll", 2, 4),
    enemy("ban", "banhammer", 2, 4),
    unit("ally", "party", 2, 4),
    dead,
    enemy("tired", "spambot", 2, 4, 0),
  ];
  for (const actor of cases) {
    const target = unit("p1", "party", 8, 4);
    const m = match([actor, target]);
    const before = JSON.stringify(m);
    pursue(m, actor);
    expect(JSON.stringify(m)).toBe(before);
  }
});

test("un rival cuerpo a cuerpo se acerca y gasta los pasos de su ruta", () => {
  const foe = enemy("e0", "troll", 1, 4);
  const target = unit("p1", "party", 10, 4);
  const m = match([foe, target]);
  pursue(m, foe);
  expect(foe.x).toBe(5);
  expect(foe.y).toBe(4);
  expect(foe.steps).toBe(0);
  expect(foe.hp).toBe(30);
  expect(target.x).toBe(10);
});

test("un atacante a distancia conserva distancia y mantiene la visión", () => {
  const foe = enemy("e0", "flamer", 6, 4);
  const target = unit("p1", "party", 7, 4);
  const m = match([foe, target]);
  pursue(m, foe);
  const d = Math.abs(foe.x - target.x) + Math.abs(foe.y - target.y);
  expect(d).toBeGreaterThanOrEqual(3);
  expect(foe.steps).toBeLessThan(4);

  // Ya a distancia segura no se acerca ni da vueltas.
  const rested = enemy("e1", "flamer", 2, 4);
  const far = unit("p2", "party", 6, 4);
  const stable = match([rested, far]);
  pursue(stable, rested);
  expect(rested.x).toBe(2);
  expect(rested.y).toBe(4);
  expect(rested.steps).toBe(4);
});

test("no atraviesa mesas ni muros y rodea el obstáculo", () => {
  const foe = enemy("e0", "reporton", 2, 4);
  const target = unit("p1", "party", 8, 4);
  const m = match([foe, target], { terrain: TABLE_TERRAIN });
  const routes = paths(m, foe);
  pursue(m, foe);
  const moved = routes.find((route) => {
    const last = route.at(-1);
    return last && last.x === foe.x && last.y === foe.y;
  });
  expect(moved).toBeDefined();
  for (const cell of moved ?? []) {
    expect(TABLE_TERRAIN(cell)).not.toBe("table");
    expect(TABLE_TERRAIN(cell)).not.toBe("wall");
  }
  expect(Math.abs(foe.x - target.x) + Math.abs(foe.y - target.y)).toBeLessThan(6);
});

test("evita las casillas de dispositivos y zonas peligrosas", () => {
  const device: Device = { id: "power-3-4", kind: "power", x: 3, y: 4, on: true };
  const danger: Cell[] = [{ x: 3, y: 3 }];
  const foe = enemy("e0", "clon", 2, 4);
  const target = unit("p1", "party", 9, 4);
  const m = match([foe, target], {
    devices: [device],
    intents: [
      {
        actor: "other",
        name: "Ola",
        target: null,
        cells: danger,
        damage: 5,
      },
    ],
  });
  const routes = paths(m, foe);
  pursue(m, foe);
  expect(foe.x !== device.x || foe.y !== device.y).toBe(true);
  expect(danger.some((cell) => cell.x === foe.x && cell.y === foe.y)).toBe(false);
  const moved = routes.find((route) => {
    const last = route.at(-1);
    return last && last.x === foe.x && last.y === foe.y;
  });
  expect(moved).toBeDefined();
  for (const cell of moved ?? []) {
    expect(cell.x === device.x && cell.y === device.y).toBe(false);
    expect(danger.some((d) => cellKey(d) === cellKey(cell))).toBe(false);
  }
});

test("clon en (2,4) con peligro (3,4) rodea por un desvío seguro", () => {
  const foe = enemy("e0", "clon", 2, 4);
  const target = unit("p1", "party", 8, 4);
  const danger: Cell[] = [{ x: 3, y: 4 }];
  const m = match([foe, target], {
    intents: [{ actor: "other", name: "Ola", target: null, cells: danger, damage: 5 }],
  });
  pursue(m, foe);
  expect(foe.x === 2 && foe.y === 4).toBe(false);
  expect(foe.x === 3 && foe.y === 4).toBe(false);
  expect(foe.steps).toBe(0);
  expect(Math.abs(foe.x - target.x) + Math.abs(foe.y - target.y)).toBeLessThan(6);
});

test("no oscila entre dos casillas al repetir turnos", () => {
  const foe = enemy("e0", "alucinador", 7, 4);
  const target = unit("p1", "party", 8, 4);
  const m = match([foe, target]);
  const positions: string[] = [];
  for (let i = 0; i < 4; i++) {
    foe.steps = 4;
    pursue(m, foe);
    positions.push(cellKey(foe));
  }
  expect(positions[0]).not.toBe("7,4");
  expect(new Set(positions.slice(1)).size).toBe(1);
  expect(positions[1]).toBe(positions[0]);
});

test("es determinista y no muta intenciones, registro ni otros rivales", () => {
  const a = determinismMatch();
  const b = determinismMatch();
  for (const m of [a, b]) {
    const foe = m.units[0];
    if (!foe) throw new Error("Falta el rival");
    pursue(m, foe);
  }
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  expect(a.intents).toHaveLength(1);
  expect(a.intents[0]).toEqual({
    actor: "other",
    name: "Flame",
    target: "p1",
    cells: [{ x: 7, y: 4 }],
    damage: 4,
  });
  expect(a.units[1]?.x).toBe(12);
  expect(a.units[1]?.y).toBe(8);
  expect(a.log).toEqual([]);
  expect(a.flags).toEqual({});
});
