import { expect, test } from "bun:test";
import { COVER_REDUCTION } from "../src/game/tactics/cover";
import { incoming, threatened } from "../src/game/tactics/threats";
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

type Terrain = (p: Cell) => "floor" | "wall" | "table" | "stage";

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

function twoTables(p: Cell): "floor" | "table" {
  return (p.x === 4 && p.y === 4) || (p.x === 5 && p.y === 4) ? "table" : "floor";
}

function oneWall(p: Cell): "floor" | "wall" {
  return p.x === 4 && p.y === 4 ? "wall" : "floor";
}

function match(units: Unit[], terrain: Terrain = () => "floor"): Match {
  const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain };
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function intent(overrides: Partial<Intent> = {}): Intent {
  return {
    actor: "e0",
    name: "Golpe",
    target: "p1",
    cells: [{ x: 5, y: 4 }],
    damage: 10,
    ...overrides,
  };
}

test("T34: un golpe dirigido sigue a su blanco aunque se mueva y no cambia de objetivo", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const target = unit("p1", "party", 5, 4);
  const other = unit("p2", "party", 6, 4);
  const m = match([foe, target, other]);
  const hit = intent({ target: "p1", cells: [{ x: 5, y: 4 }], damage: 10 });

  expect(threatened(m, hit)).toEqual([target]);
  expect(threatened(m, hit)[0]).toBe(target);
  expect(incoming(m, hit, target)).toBe(10);
  expect(incoming(m, hit, other)).toBe(0);

  target.x = 8;
  other.x = 5;
  other.y = 4;
  expect(threatened(m, hit)).toEqual([target]);
  expect(incoming(m, hit, target)).toBe(10);
  expect(incoming(m, hit, other)).toBe(0);
});

test("T34: si el blanco cae no se cambia a otro aliado en secreto", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const target = unit("p1", "party", 5, 4);
  const other = unit("p2", "party", 5, 4);
  const m = match([foe, target, other]);
  const hit = intent({ target: "p1", cells: [{ x: 5, y: 4 }], damage: 10 });

  target.hp = 0;
  expect(threatened(m, hit)).toEqual([]);
  expect(incoming(m, hit, target)).toBe(0);
  expect(threatened(m, hit)).not.toContain(other);
  expect(incoming(m, hit, other)).toBe(0);
});

test("T34: una zona fija amenaza solo a los aliados vivos que siguen dentro", () => {
  const cells: Cell[] = [
    { x: 8, y: 4 },
    { x: 9, y: 4 },
    { x: 8, y: 5 },
    { x: 9, y: 5 },
  ];
  const foe = unit("e0", "enemy", 2, 4);
  const p1 = unit("p1", "party", 8, 4);
  const p2 = unit("p2", "party", 9, 5);
  const fallen = unit("p3", "party", 8, 5, { hp: 0 });
  const bystander = unit("p4", "party", 12, 4);
  const enemy = unit("e1", "enemy", 9, 4);
  const m = match([foe, p1, p2, fallen, bystander, enemy]);
  const zone = intent({ target: null, cells, damage: 7 });

  expect(threatened(m, zone)).toEqual([p1, p2]);
  expect(incoming(m, zone, p1)).toBe(7);
  expect(incoming(m, zone, p2)).toBe(7);
  expect(incoming(m, zone, fallen)).toBe(0);
  expect(incoming(m, zone, bystander)).toBe(0);
  expect(incoming(m, zone, enemy)).toBe(0);

  // Salir de la zona evita el ataque fijado al suelo; volver a entrar vuelve a exponer.
  p2.x = 12;
  expect(threatened(m, zone)).toEqual([p1]);
  expect(incoming(m, zone, p2)).toBe(0);
  p2.x = 9;
  p2.y = 5;
  expect(threatened(m, zone)).toEqual([p1, p2]);
  expect(incoming(m, zone, p2)).toBe(7);
});

test("T34: la cobertura reduce el golpe dirigido y no acumula ni afecta al área", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const target = unit("p1", "party", 8, 4);
  const m = match([foe, target], twoTables);
  const hit = intent({ target: "p1", cells: [{ x: 8, y: 4 }], damage: 10 });

  expect(threatened(m, hit)).toEqual([target]);
  expect(COVER_REDUCTION).toBe(0.35);
  expect(incoming(m, hit, target)).toBe(Math.round(10 * (1 - COVER_REDUCTION)));
  expect(incoming(m, hit, target)).toBe(7);

  // Sin mesa entre ambos, el mismo golpe causa el daño completo.
  target.y = 6;
  expect(incoming(m, hit, target)).toBe(10);

  // La mesa no reduce el daño de una zona fijada al suelo.
  target.x = 8;
  target.y = 4;
  const zone = intent({ target: null, cells: [{ x: 8, y: 4 }], damage: 10 });
  expect(incoming(m, zone, target)).toBe(10);
});

test("T34: romper la línea de visión anula el golpe dirigido", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const target = unit("p1", "party", 8, 4);
  const m = match([foe, target], oneWall);
  const hit = intent({ target: "p1", cells: [{ x: 8, y: 4 }], damage: 10 });

  expect(incoming(m, hit, target)).toBe(0);

  // Al salir de la línea de la pared, el golpe dirigido vuelve a alcanzar.
  target.y = 8;
  expect(incoming(m, hit, target)).toBe(10);
});

test("T34: sin actor vivo o sin daño válido no hay amenaza ni daño", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const target = unit("p1", "party", 5, 4);
  const m = match([foe, target]);
  const hit = intent({ target: "p1", cells: [{ x: 5, y: 4 }], damage: 10 });

  expect(incoming(m, intent({ damage: 0 }), target)).toBe(0);
  expect(incoming(m, intent({ damage: -4 }), target)).toBe(0);
  expect(incoming(m, intent({ damage: Number.NaN }), target)).toBe(0);

  foe.hp = 0;
  expect(threatened(m, hit)).toEqual([]);
  expect(incoming(m, hit, target)).toBe(0);

  const missing = match([target]);
  expect(threatened(missing, hit)).toEqual([]);
  expect(incoming(missing, hit, target)).toBe(0);
});

test("T34: consultar amenazas y daño no muta partida, intención ni unidades", () => {
  const foe = unit("e0", "enemy", 2, 4);
  const p1 = unit("p1", "party", 5, 4);
  const p2 = unit("p2", "party", 6, 4);
  const m = match([foe, p1, p2], (p) => (p.x === 4 && p.y === 4 ? "table" : "floor"));
  const hit = intent({ target: "p1", cells: [{ x: 5, y: 4 }], damage: 10 });
  const zone = intent({ target: null, cells: [{ x: 5, y: 4 }], damage: 6 });
  const before = JSON.stringify({ m, hit, zone });

  expect(threatened(m, hit)).toEqual([p1]);
  expect(incoming(m, hit, p1)).toBe(7);
  expect(threatened(m, zone)).toEqual([p1]);
  expect(incoming(m, zone, p1)).toBe(6);
  expect(JSON.stringify({ m, hit, zone })).toBe(before);
});
