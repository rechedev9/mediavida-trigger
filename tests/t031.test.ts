import { expect, spyOn, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import { WARNING_MAX_WIDTH, drawDanger, warning } from "../src/game/tactics/danger";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";

type Rect = { x: number; y: number; w: number; h: number; fill: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function mockCtx(): { ctx: CanvasRenderingContext2D; rects: Rect[] } {
  const rects: Rect[] = [];
  const raw = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: raw.fillStyle });
    },
  };
  if (!isContext(raw)) throw new Error("Contexto de prueba inválido");
  return { ctx: raw, rects };
}

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(key: string, name: string, side: Unit["side"], x: number, y: number, hp = 10): Unit {
  return {
    key,
    id: key,
    side,
    name,
    x,
    y,
    level: 1,
    hp,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

const FLOOR_BOARD: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

function match(units: Unit[], board: Board = FLOOR_BOARD, order?: string[]): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: order ?? units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function hasRect(rects: Rect[], x: number, y: number, w: number, h: number): boolean {
  return rects.some((r) => r.x === x && r.y === y && r.w === w && r.h === h);
}

test("T31: drawDanger pinta celdas de 16 px en x0 y32 y marca aliados y rivales afectados", () => {
  const hero = unit("hero", "Novato", "party", 2, 3);
  const foe = unit("foe", "Spambot", "enemy", 4, 3);
  const bystander = unit("ally", "Calma", "party", 6, 3);
  const m = match([hero, foe, bystander]);
  const cells: Cell[] = [
    { x: 2, y: 3 },
    { x: 4, y: 3 },
  ];
  const before = JSON.stringify({ m, cells });
  const { ctx, rects } = mockCtx();

  drawDanger(ctx, m, cells);

  // Cada peligro es una casilla completa de 16x16 en pantalla.
  expect(hasRect(rects, 32, 80, 16, 16)).toBe(true);
  expect(hasRect(rects, 64, 80, 16, 16)).toBe(true);

  // El aliado afectado lleva «!» rojo dentro de su celda; el rival, rombo ámbar.
  const allyPixels = rects.filter((r) => r.fill === "#ff4d4d" && r.x >= 32 && r.x < 48);
  expect(allyPixels.length).toBeGreaterThan(0);
  expect(allyPixels.every((r) => r.y >= 80 && r.y < 96)).toBe(true);
  const enemyPixels = rects.filter((r) => r.fill === "#ffd166" && r.x >= 64 && r.x < 80);
  expect(enemyPixels.length).toBeGreaterThan(0);
  expect(enemyPixels.every((r) => r.y >= 80 && r.y < 96)).toBe(true);

  // La casilla sin unidad afectada no recibe marca de unidad.
  expect(rects.filter((r) => r.fill === "#181010").every((r) => r.x < 80 || r.x >= 96)).toBe(true);

  // Nada fuera del tablero y sin mutar las entradas.
  expect(rects.every((r) => r.x >= 0 && r.x < 256 && r.y >= 32 && r.y < 176)).toBe(true);
  expect(JSON.stringify({ m, cells })).toBe(before);
});

test("T31: drawDanger normaliza un tablero desplazado, omite fuera de tablero, duplicados y muertos", () => {
  const board: Board = { left: 7, top: 1, width: 16, height: 9, terrain: () => "floor" };
  const ally = unit("hero", "Novato", "party", 8, 2);
  const dead = unit("dead", "Caído", "party", 9, 2, 0);
  const m = match([ally, dead], board, ["hero"]);
  const cells: Cell[] = [
    { x: 8, y: 2 },
    { x: 8, y: 2 },
    { x: 0, y: 0 },
    { x: 24, y: 2 },
    { x: 9, y: 2 },
  ];
  const { ctx, rects } = mockCtx();

  drawDanger(ctx, m, cells);

  // (8,2) -> pantalla (16,48); solo una celda pese al duplicado.
  expect(rects.filter((r) => r.x === 16 && r.y === 48 && r.w === 16 && r.h === 16)).toHaveLength(1);
  // (9,2) -> pantalla (32,48) contiene al caído: sin marca de unidad.
  expect(hasRect(rects, 32, 48, 16, 16)).toBe(true);
  expect(rects.filter((r) => r.fill === "#181010" && r.x >= 32 && r.x < 48)).toHaveLength(0);
  // Fuera de tablero no se pinta nada.
  expect(rects.every((r) => r.x >= 0 && r.x < 256 && r.y >= 32 && r.y < 176)).toBe(true);
  expect(hasRect(rects, 0, 32, 16, 16)).toBe(false);
});

test("T31: drawDanger no pinta nada con lista vacía y no usa azar", () => {
  const hero = unit("hero", "Novato", "party", 2, 3);
  const m = match([hero]);
  const empty = mockCtx();
  drawDanger(empty.ctx, m, []);
  expect(empty.rects).toHaveLength(0);

  const random = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("drawDanger no debe consumir azar");
  });
  try {
    const a = mockCtx();
    const b = mockCtx();
    drawDanger(a.ctx, m, [{ x: 2, y: 3 }]);
    drawDanger(b.ctx, m, [{ x: 2, y: 3 }]);
    expect(b.rects).toEqual(a.rects);
  } finally {
    random.mockRestore();
  }
});

test("T31: warning identifica aliados afectados vivos y distingue rivales", () => {
  const hero = unit("hero", "Novato", "party", 2, 3);
  const ally = unit("ally", "Calma", "party", 3, 3);
  const dead = unit("dead", "Caído", "party", 4, 3, 0);
  const foe = unit("foe", "Spambot", "enemy", 5, 3);
  const m = match([hero, ally, dead, foe], FLOOR_BOARD, ["hero"]);

  const onlyAlly = warning(m, [{ x: 3, y: 3 }]);
  expect(onlyAlly).toContain("¡Riesgo aliado!");
  expect(onlyAlly).toContain("Calma");
  expect(onlyAlly).not.toContain("Novato");
  expect(onlyAlly).not.toContain("Spambot");

  const both = warning(m, [
    { x: 3, y: 3 },
    { x: 5, y: 3 },
  ]);
  expect(both).toContain("Calma");
  expect(both).toContain("Spambot");

  const onlyFoe = warning(m, [{ x: 5, y: 3 }]);
  expect(onlyFoe).toContain("Spambot");
  expect(onlyFoe).not.toContain("Calma");

  const fallen = warning(m, [{ x: 4, y: 3 }]);
  expect(fallen).not.toContain("Caído");
  expect(warning(m, [])).toBe("Sin afectados");
});

test("T31: warning ignora celdas fuera del tablero, respeta 232 px y no muta ni usa azar", () => {
  const board: Board = { left: 7, top: 1, width: 16, height: 9, terrain: () => "floor" };
  const ally = unit(
    "hero",
    "Nombre de aliado extraordinariamente largo para la interfaz",
    "party",
    8,
    2,
  );
  const m = match([ally], board, ["hero"]);
  const cells: Cell[] = [
    { x: 8, y: 2 },
    { x: 0, y: 0 },
  ];
  const before = JSON.stringify({ m, cells });

  expect(warning(m, [{ x: 0, y: 0 }])).toBe("Sin afectados");

  const random = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("warning no debe consumir azar");
  });
  try {
    const text = warning(m, cells);
    expect(warning(m, cells)).toBe(text);
    expect(text).toContain("¡Riesgo aliado!");
    expect(text.endsWith("…")).toBe(true);
    expect(measureText(text)).toBeLessThanOrEqual(WARNING_MAX_WIDTH);
  } finally {
    random.mockRestore();
  }
  expect(JSON.stringify({ m, cells })).toBe(before);
});

test("T31: warning con muchos aliados y nombres largos cabe siempre en 232 px", () => {
  const units: Unit[] = [];
  const cells: Cell[] = [];
  for (let i = 0; i < 9; i++) {
    units.push(unit(`u${i}`, `Aliado numero ${i} con nombre larguisimo`, "party", i, 0));
    cells.push({ x: i, y: 0 });
  }
  const m = match(units);
  const text = warning(m, cells);
  expect(text).toContain("¡Riesgo aliado!");
  expect(measureText(text)).toBeLessThanOrEqual(232);
});
