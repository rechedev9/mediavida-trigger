import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import * as input from "../src/engine/input";
import { drawPath, moveCursor } from "../src/game/tactics/cursor";
import { paths } from "../src/game/tactics/path";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";

type KeyHandler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;

const listeners = new Map<string, KeyHandler>();

function key(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

function tapCursor(code: string, board: Board, p: Cell): Cell {
  key("keydown", code);
  input.updateInput(0);
  const next = moveCursor(board, p);
  key("keyup", code);
  input.updateInput(0);
  return next;
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: KeyHandler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  input.initInput(() => {});
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

beforeEach(() => {
  input.updateInput(0);
});

const FLOOR_BOARD: Board = {
  left: 7,
  top: 1,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(x: number, y: number, steps: number, keyName = "hero"): Unit {
  return {
    key: keyName,
    id: keyName,
    side: "party",
    name: keyName,
    level: 1,
    hp: 20,
    maxHp: 20,
    mp: 0,
    maxMp: 0,
    stats: STATS,
    steps,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function makeMatch(board: Board, actor: Unit): Match {
  return {
    board,
    units: [actor],
    devices: [],
    intents: [],
    round: 1,
    order: [actor.key],
    log: [],
    flags: {},
  };
}

type DrawnRect = { x: number; y: number; w: number; h: number };

function makeCtx(): {
  ctx: CanvasRenderingContext2D;
  rects: DrawnRect[];
  texts: Array<{ text: string; x: number; y: number }>;
} {
  const rects: DrawnRect[] = [];
  const texts: Array<{ text: string; x: number; y: number }> = [];
  let fillStyle: unknown = "";
  const raw = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y });
    },
  };
  if (!isContext(raw)) throw new Error("No es un contexto 2D");
  return { ctx: raw, rects, texts };
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value && "fillStyle" in value;
}

function inCell(rect: DrawnRect, x: number, y: number): boolean {
  return rect.x >= x && rect.x < x + 16 && rect.y >= y && rect.y < y + 16;
}

test("T63: flechas y WASD mueven el cursor una casilla y no salen del tablero", () => {
  const p: Cell = { x: 10, y: 5 };
  expect(tapCursor("ArrowUp", FLOOR_BOARD, p)).toEqual({ x: 10, y: 4 });
  expect(tapCursor("KeyW", FLOOR_BOARD, p)).toEqual({ x: 10, y: 4 });
  expect(tapCursor("ArrowDown", FLOOR_BOARD, p)).toEqual({ x: 10, y: 6 });
  expect(tapCursor("KeyS", FLOOR_BOARD, p)).toEqual({ x: 10, y: 6 });
  expect(tapCursor("ArrowLeft", FLOOR_BOARD, p)).toEqual({ x: 9, y: 5 });
  expect(tapCursor("KeyA", FLOOR_BOARD, p)).toEqual({ x: 9, y: 5 });
  expect(tapCursor("ArrowRight", FLOOR_BOARD, p)).toEqual({ x: 11, y: 5 });
  expect(tapCursor("KeyD", FLOOR_BOARD, p)).toEqual({ x: 11, y: 5 });

  // Límites del tablero 16x9 desplazado a left=7, top=1: x 7..22, y 1..9.
  expect(tapCursor("KeyA", FLOOR_BOARD, { x: 7, y: 5 })).toEqual({ x: 7, y: 5 });
  expect(tapCursor("KeyD", FLOOR_BOARD, { x: 22, y: 5 })).toEqual({ x: 22, y: 5 });
  expect(tapCursor("KeyW", FLOOR_BOARD, { x: 10, y: 1 })).toEqual({ x: 10, y: 1 });
  expect(tapCursor("KeyS", FLOOR_BOARD, { x: 10, y: 9 })).toEqual({ x: 10, y: 9 });
  expect(tapCursor("KeyA", FLOOR_BOARD, { x: 7, y: 1 })).toEqual({ x: 7, y: 1 });
  expect(tapCursor("KeyD", FLOOR_BOARD, { x: 22, y: 9 })).toEqual({ x: 22, y: 9 });

  // Un cursor fuera del tablero vuelve a quedar dentro.
  expect(moveCursor(FLOOR_BOARD, { x: 0, y: 0 })).toEqual({ x: 7, y: 1 });
  expect(moveCursor(FLOOR_BOARD, { x: 99, y: 99 })).toEqual({ x: 22, y: 9 });
});

test("T63: sin movimiento el cursor no muta ni consume; confirmar y cancelar no lo desplazan", () => {
  const p = Object.freeze({ x: 10, y: 5 });
  input.updateInput(0);
  const still = moveCursor(FLOOR_BOARD, p);
  expect(still).toEqual(p);
  expect(still).not.toBe(p);
  expect(p).toEqual({ x: 10, y: 5 });

  for (const code of ["KeyZ", "Enter", "Space", "KeyX", "Escape", "Backspace"]) {
    expect(tapCursor(code, FLOOR_BOARD, p)).toEqual({ x: 10, y: 5 });
  }
});

test("T63: drawPath pinta disponibles, ruta activa, foco y pasos en x0 y32 con casillas de 16", () => {
  const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
  const actor = unit(2, 2, 3);
  const m = makeMatch(board, actor);
  const playerPaths: Cell[][] = [
    [{ x: 3, y: 2 }],
    [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ],
    [{ x: 2, y: 3 }],
  ];
  const p: Cell = { x: 4, y: 2 };
  const before = JSON.stringify({ m, playerPaths, p });
  const { ctx, rects, texts } = makeCtx();

  drawPath(ctx, m, p, playerPaths);

  // Casillas disponibles: punto 4x4 centrado en (x*16+6, 32+y*16+6).
  const dots = rects.filter((r) => r.w === 4 && r.h === 4);
  expect(dots.toSorted((a, b) => a.y - b.y || a.x - b.x)).toEqual([
    { x: 54, y: 70, w: 4, h: 4 },
    { x: 70, y: 70, w: 4, h: 4 },
    { x: 38, y: 86, w: 4, h: 4 },
  ]);

  // Ruta activa: sendero de 2 px desde el origen (2,2) y anillo 6x6 en (3,2) y (4,2).
  const route = rects.filter(
    (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
  );
  expect(route).toEqual([
    { x: 39, y: 71, w: 18, h: 2 },
    { x: 55, y: 71, w: 18, h: 2 },
    { x: 53, y: 69, w: 6, h: 1 },
    { x: 53, y: 74, w: 6, h: 1 },
    { x: 53, y: 70, w: 1, h: 4 },
    { x: 58, y: 70, w: 1, h: 4 },
    { x: 69, y: 69, w: 6, h: 1 },
    { x: 69, y: 74, w: 6, h: 1 },
    { x: 69, y: 70, w: 1, h: 4 },
    { x: 74, y: 70, w: 1, h: 4 },
  ]);
  expect(rects.filter((r) => inCell(r, 32, 64))).toEqual([{ x: 39, y: 71, w: 18, h: 2 }]);

  // Foco en el cursor (4,2): esquinas en L en x=64..79, y=64..79.
  expect(rects).toContainEqual({ x: 64, y: 64, w: 5, h: 1 });
  expect(rects).toContainEqual({ x: 64, y: 64, w: 1, h: 5 });
  expect(rects).toContainEqual({ x: 75, y: 79, w: 5, h: 1 });
  expect(rects).toContainEqual({ x: 79, y: 75, w: 1, h: 5 });

  // Pasos restantes del actor activo.
  expect(texts.some((t) => t.text === "Pasos: 3" && t.x === 4 && t.y >= 180 && t.y <= 182)).toBe(
    true,
  );
  expect(texts.every((t) => t.text === "Pasos: 3")).toBe(true);
  expect(JSON.stringify({ m, playerPaths, p })).toBe(before);
});

test("T63: el tablero desplazado se normaliza a x=0, y=32 y la ruta no incluye el origen", () => {
  // Tablero real con left=7, top=1: la casilla (7,1) cae en pantalla en (0,32).
  const actor = unit(9, 4, 2);
  const m = makeMatch(FLOOR_BOARD, actor);
  const playerPaths: Cell[][] = [
    [{ x: 7, y: 1 }],
    [{ x: 10, y: 4 }],
    [
      { x: 10, y: 4 },
      { x: 11, y: 4 },
    ],
  ];
  const p: Cell = { x: 11, y: 4 };
  const { ctx, rects, texts } = makeCtx();

  drawPath(ctx, m, p, playerPaths);

  expect(rects.filter((r) => r.w === 4 && r.h === 4)).toEqual([
    { x: 6, y: 38, w: 4, h: 4 },
    { x: 54, y: 86, w: 4, h: 4 },
    { x: 70, y: 86, w: 4, h: 4 },
  ]);
  expect(
    rects.filter(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toEqual([
    { x: 39, y: 87, w: 18, h: 2 },
    { x: 55, y: 87, w: 18, h: 2 },
    { x: 53, y: 85, w: 6, h: 1 },
    { x: 53, y: 90, w: 6, h: 1 },
    { x: 53, y: 86, w: 1, h: 4 },
    { x: 58, y: 86, w: 1, h: 4 },
    { x: 69, y: 85, w: 6, h: 1 },
    { x: 69, y: 90, w: 6, h: 1 },
    { x: 69, y: 86, w: 1, h: 4 },
    { x: 74, y: 86, w: 1, h: 4 },
  ]);
  // El origen (9,4) -> (32,80): solo lo cruza el enlace, sin anillo ni punto.
  expect(rects.filter((r) => inCell(r, 32, 80))).toEqual([{ x: 39, y: 87, w: 18, h: 2 }]);
  expect(rects).toContainEqual({ x: 64, y: 80, w: 5, h: 1 });
  expect(texts.some((t) => t.text === "Pasos: 2")).toBe(true);
});

test("T63: rutas con origen o cursor inalcanzable no inventan trayecto y el foco sigue visible", () => {
  const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
  const m = makeMatch(board, unit(2, 2, 0));

  // Aunque la ruta traiga el origen, no se pinta ni como casilla ni como trayecto.
  const withOrigin: Cell[][] = [
    [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ],
  ];
  const one = makeCtx();
  drawPath(one.ctx, m, { x: 3, y: 2 }, withOrigin);
  expect(
    one.rects.filter(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toEqual([
    { x: 39, y: 71, w: 18, h: 2 },
    { x: 53, y: 69, w: 6, h: 1 },
    { x: 53, y: 74, w: 6, h: 1 },
    { x: 53, y: 70, w: 1, h: 4 },
    { x: 58, y: 70, w: 1, h: 4 },
  ]);
  expect(one.rects.filter((r) => r.w === 4 && r.h === 4)).toEqual([{ x: 54, y: 70, w: 4, h: 4 }]);
  expect(one.rects.filter((r) => inCell(r, 32, 64))).toEqual([{ x: 39, y: 71, w: 18, h: 2 }]);
  expect(one.texts.some((t) => t.text === "Pasos: 0")).toBe(true);

  // Si el cursor está a mitad de una ruta, el trayecto activo es su prefijo.
  const partial = makeCtx();
  const longRoute: Cell[][] = [
    [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
    ],
  ];
  drawPath(partial.ctx, m, { x: 4, y: 2 }, longRoute);
  expect(
    partial.rects.filter(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toEqual([
    { x: 39, y: 71, w: 18, h: 2 },
    { x: 55, y: 71, w: 18, h: 2 },
    { x: 53, y: 69, w: 6, h: 1 },
    { x: 53, y: 74, w: 6, h: 1 },
    { x: 53, y: 70, w: 1, h: 4 },
    { x: 58, y: 70, w: 1, h: 4 },
    { x: 69, y: 69, w: 6, h: 1 },
    { x: 69, y: 74, w: 6, h: 1 },
    { x: 69, y: 70, w: 1, h: 4 },
    { x: 74, y: 70, w: 1, h: 4 },
  ]);

  // Sobre una casilla no alcanzable no hay trayecto, pero el cursor y los pasos siguen.
  const outside = makeCtx();
  drawPath(outside.ctx, m, { x: 12, y: 8 }, withOrigin);
  expect(
    outside.rects.filter(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toEqual([]);
  expect(outside.rects).toContainEqual({ x: 192, y: 160, w: 5, h: 1 });
  expect(outside.texts.some((t) => t.text === "Pasos: 0")).toBe(true);
});

test("T63: integración con paths real muestra todas las casillas alcanzables y el trayecto al cursor", () => {
  const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
  const actor = unit(7, 4, 2);
  const m = makeMatch(board, actor);
  const reachable = paths(m, actor);
  const { ctx, rects, texts } = makeCtx();

  drawPath(ctx, m, { x: 9, y: 4 }, reachable);

  // 12 casillas a distancia 1 o 2 en un tablero abierto: todas tienen su punto.
  expect(rects.filter((r) => r.w === 4 && r.h === 4)).toHaveLength(12);
  // Ruta activa hasta (9,4): (8,4) y (9,4), en pantalla x=128 y x=144, y=32+64=96.
  expect(
    rects.filter(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toEqual([
    { x: 119, y: 103, w: 18, h: 2 },
    { x: 135, y: 103, w: 18, h: 2 },
    { x: 133, y: 101, w: 6, h: 1 },
    { x: 133, y: 106, w: 6, h: 1 },
    { x: 133, y: 102, w: 1, h: 4 },
    { x: 138, y: 102, w: 1, h: 4 },
    { x: 149, y: 101, w: 6, h: 1 },
    { x: 149, y: 106, w: 6, h: 1 },
    { x: 149, y: 102, w: 1, h: 4 },
    { x: 154, y: 102, w: 1, h: 4 },
  ]);
  // El origen (7,4) -> pantalla (112,96): solo el enlace; sin anillo ni punto.
  expect(rects.filter((r) => inCell(r, 112, 96))).toEqual([{ x: 119, y: 103, w: 18, h: 2 }]);
  expect(texts.some((t) => t.text === "Pasos: 2")).toBe(true);
  expect(actor.steps).toBe(2);
});
