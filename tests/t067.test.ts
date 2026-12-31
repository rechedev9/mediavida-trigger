import { expect, test } from "bun:test";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { frame, pan } from "../src/game/tactics/framing";
import type { Board, Cell, Match } from "../src/game/tactics/types";

const TILE = 16;
const HUD = 32;
const BOARD_W = 16;
const BOARD_H = 9;
const ORIGINS = [
  { left: 0, top: 0 },
  { left: 0, top: 11 },
  { left: 9, top: 0 },
  { left: 9, top: 11 },
];

function board(left: number, top: number): Board {
  return { left, top, width: BOARD_W, height: BOARD_H, terrain: () => "floor" };
}

function matchAt(left: number, top: number): Match {
  return {
    board: board(left, top),
    units: [],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
  };
}

function corners(b: Board): Cell[] {
  return [
    { x: b.left, y: b.top },
    { x: b.left + b.width - 1, y: b.top },
    { x: b.left, y: b.top + b.height - 1 },
    { x: b.left + b.width - 1, y: b.top + b.height - 1 },
  ];
}

function screenRect(m: Match, o: { x: number; y: number }) {
  return {
    left: m.board.left * TILE - o.x,
    top: m.board.top * TILE - o.y,
    right: (m.board.left + m.board.width) * TILE - o.x,
    bottom: (m.board.top + m.board.height) * TILE - o.y,
  };
}

test("frame devuelve el origen del tablero en píxeles para cualquier posición", () => {
  for (const { left, top } of ORIGINS) {
    const m = matchAt(left, top);
    expect(frame(m, { x: left, y: top })).toEqual({ x: left * TILE, y: top * TILE - HUD });
  }
});

test("el tablero completo de 16x9 cabe en pantalla en todos los bordes", () => {
  for (const { left, top } of ORIGINS) {
    const m = matchAt(left, top);
    const origin = frame(m, { x: left, y: top });
    const rect = screenRect(m, origin);
    expect(rect.left).toBe(0);
    expect(rect.top).toBe(HUD);
    expect(rect.right).toBe(SCREEN_W);
    expect(rect.bottom).toBeLessThanOrEqual(SCREEN_H);
    expect(SCREEN_W).toBe(BOARD_W * TILE);
  }
});

test("cambiar el foco entre esquinas y centro no mueve la cámara ni produce barridos", () => {
  const m = matchAt(4, 3);
  const center: Cell = { x: 11, y: 7 };
  const focos = [...corners(m.board), center, { x: -5, y: 99 }];
  const base = frame(m, center);
  for (const p of focos) expect(frame(m, p)).toEqual(base);
  const origins = new Set(focos.map((p) => JSON.stringify(frame(m, p))));
  expect(origins.size).toBe(1);
});

test("pan es 0 en el interior y con movimiento reducido", () => {
  const m = matchAt(4, 3);
  for (let y = 3 + 2; y <= 3 + 6; y++) {
    for (let x = 4 + 4; x <= 4 + 11; x++) {
      expect(pan(m, { x, y }, false)).toEqual({ x: 0, y: 0 });
    }
  }
  for (const p of corners(m.board)) {
    expect(pan(m, p, true)).toEqual({ x: 0, y: 0 });
  }
  expect(pan(m, { x: 4 + 8, y: 3 + 4 }, true)).toEqual({ x: 0, y: 0 });
});

test("pan asoma hasta 6 px de margen exterior en los bordes y vuelve a 0 al reenfocar", () => {
  const m = matchAt(4, 3);
  const left = pan(m, { x: 4, y: 3 + 4 }, false);
  const right = pan(m, { x: 4 + 15, y: 3 + 4 }, false);
  const top = pan(m, { x: 4 + 8, y: 3 }, false);
  const bottom = pan(m, { x: 4 + 8, y: 3 + 8 }, false);
  expect(left).toEqual({ x: 6, y: 0 });
  expect(right).toEqual({ x: -6, y: 0 });
  expect(top).toEqual({ x: 0, y: 6 });
  expect(bottom).toEqual({ x: 0, y: -6 });
  const base = frame(m, { x: 4, y: 3 });
  const baseRect = screenRect(m, base);
  expect(baseRect).toEqual({ left: 0, top: HUD, right: SCREEN_W, bottom: HUD + 144 });
  expect(baseRect.left + left.x).toBe(6);
  expect(baseRect.right + right.x).toBe(SCREEN_W - 6);
  expect(baseRect.top + top.y).toBe(HUD + 6);
  expect(baseRect.bottom + bottom.y).toBe(HUD + 144 - 6);
  expect(pan(m, { x: 4 + 8, y: 3 + 4 }, false)).toEqual({ x: 0, y: 0 });
  expect(pan(m, { x: 4 + 2, y: 3 + 4 }, false).x).toBeLessThan(6);
});

test("pan nunca supera 6 px de magnitud, tampoco en esquinas ni fuera del tablero", () => {
  for (const o of ORIGINS) {
    const ox = o.left;
    const oy = o.top;
    const m = matchAt(ox, oy);
    for (let y = oy - 2; y <= oy + BOARD_H + 1; y++) {
      for (let x = ox - 2; x <= ox + BOARD_W + 1; x++) {
        const d = pan(m, { x, y }, false);
        expect(Math.abs(d.x)).toBeLessThanOrEqual(6);
        expect(Math.abs(d.y)).toBeLessThanOrEqual(6);
        expect(Math.hypot(d.x, d.y)).toBeLessThanOrEqual(6 + 1e-9);
        const inner = x >= ox + 4 && x <= ox + 11 && y >= oy + 2 && y <= oy + 6;
        if (inner) expect(d).toEqual({ x: 0, y: 0 });
      }
    }
    const corner = pan(m, { x: ox, y: oy }, false);
    expect(corner.x).toBeGreaterThan(0);
    expect(corner.y).toBeGreaterThan(0);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(6, 5);
  }
});

test("desplazar la cámara recorta un borde: la fija es la única que lo muestra entero", () => {
  const m = matchAt(3, 2);
  const origin = frame(m, { x: 3 + 8, y: 2 + 4 });
  for (const { dx, dy } of [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
  ]) {
    const shifted = { x: origin.x + dx, y: origin.y + dy };
    const rect = screenRect(m, shifted);
    const visible =
      rect.left >= 0 && rect.top >= HUD && rect.right <= SCREEN_W && rect.bottom <= SCREEN_H;
    expect(visible).toBe(false);
  }
});
