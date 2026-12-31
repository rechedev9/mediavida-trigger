import { expect, test } from "bun:test";
import { COVER_REDUCTION, cover } from "../src/game/tactics/cover";
import type { Board, Cell } from "../src/game/tactics/types";

type Terrain = "floor" | "wall" | "table" | "stage";

function board(tables: Cell[] = [], width = 16, height = 9): Board {
  return {
    left: 0,
    top: 0,
    width,
    height,
    terrain: (p): Terrain => (tables.some((t) => t.x === p.x && t.y === p.y) ? "table" : "floor"),
  };
}

test("T17: una mesa interpuesta reduce el daño directo a 0.35", () => {
  const b = board([{ x: 5, y: 4 }]);
  expect(COVER_REDUCTION).toBe(0.35);
  expect(cover(b, { x: 3, y: 4 }, { x: 7, y: 4 })).toBe(0.35);
  expect(cover(b, { x: 3, y: 4 }, { x: 4, y: 4 })).toBe(0);
  expect(cover(board(), { x: 3, y: 4 }, { x: 7, y: 4 })).toBe(0);
});

test("T17: la mesa protege por igual en vertical, horizontal y diagonal", () => {
  const horizontal = board([{ x: 4, y: 2 }]);
  expect(cover(horizontal, { x: 1, y: 2 }, { x: 7, y: 2 })).toBe(0.35);
  expect(cover(horizontal, { x: 7, y: 2 }, { x: 1, y: 2 })).toBe(0.35);

  const vertical = board([{ x: 3, y: 5 }]);
  expect(cover(vertical, { x: 3, y: 2 }, { x: 3, y: 7 })).toBe(0.35);
  expect(cover(vertical, { x: 3, y: 7 }, { x: 3, y: 2 })).toBe(0.35);

  const diagonal = board([{ x: 4, y: 4 }]);
  expect(cover(diagonal, { x: 2, y: 2 }, { x: 6, y: 6 })).toBe(0.35);
  expect(cover(diagonal, { x: 6, y: 6 }, { x: 2, y: 2 })).toBe(0.35);
});

test("T17: la cobertura es simétrica en diagonales con esquina exacta", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 6, y: 3 };
  expect(cover(board([{ x: 5, y: 2 }]), a, b)).toBe(0.35);
  expect(cover(board([{ x: 5, y: 2 }]), b, a)).toBe(0.35);
  expect(cover(board([{ x: 5, y: 3 }]), a, b)).toBe(0.35);
  expect(cover(board([{ x: 5, y: 3 }]), b, a)).toBe(0.35);
  expect(cover(board([{ x: 4, y: 2 }]), a, b)).toBe(0.35);
  expect(cover(board([{ x: 4, y: 2 }]), b, a)).toBe(0.35);
});

test("T17: dos o más mesas no duplican la reducción", () => {
  const b = board([
    { x: 3, y: 4 },
    { x: 4, y: 4 },
    { x: 5, y: 4 },
  ]);
  expect(cover(b, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(0.35);
  expect(cover(b, { x: 2, y: 4 }, { x: 9, y: 4 })).toBe(0.35);
});

test("T17: una mesa en un extremo o fuera de la línea no protege", () => {
  const atFrom = board([{ x: 2, y: 4 }]);
  expect(cover(atFrom, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(0);
  const atTo = board([{ x: 6, y: 4 }]);
  expect(cover(atTo, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(0);
  const beside = board([{ x: 4, y: 5 }]);
  expect(cover(beside, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(0);
  expect(cover(beside, { x: 4, y: 4 }, { x: 4, y: 4 })).toBe(0);
  const adjacent = board([{ x: 3, y: 4 }]);
  expect(cover(adjacent, { x: 2, y: 4 }, { x: 3, y: 4 })).toBe(0);
});

test("T17: fuera del tablero no hay cobertura y la consulta no muta el tablero", () => {
  const b = board([{ x: 4, y: 4 }]);
  const before = JSON.stringify(b);
  expect(cover(b, { x: 2, y: 4 }, { x: 6, y: 4 })).toBe(0.35);
  expect(JSON.stringify(b)).toBe(before);
  expect(cover(b, { x: 2, y: 4 }, { x: 16, y: 4 })).toBe(0);
  expect(cover(b, { x: -1, y: 4 }, { x: 6, y: 4 })).toBe(0);
  expect(cover(b, { x: 2, y: 4 }, { x: 2, y: -1 })).toBe(0);

  const offset: Board = {
    left: 7,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => (p.x === 10 && p.y === 3 ? "table" : "floor"),
  };
  expect(cover(offset, { x: 8, y: 3 }, { x: 12, y: 3 })).toBe(0.35);
  expect(cover(offset, { x: 6, y: 3 }, { x: 12, y: 3 })).toBe(0);
  expect(cover(offset, { x: 8, y: 3 }, { x: 23, y: 3 })).toBe(0);
  expect(cover(offset, { x: 8, y: 3 }, { x: 22, y: 3 })).toBe(0.35);
});
