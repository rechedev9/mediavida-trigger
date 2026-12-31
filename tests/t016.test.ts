import { expect, test } from "bun:test";
import { ray, visible } from "../src/game/tactics/sight";
import type { Board, Cell } from "../src/game/tactics/types";

type Terrain = "floor" | "wall" | "table" | "stage";

function board(
  width: number,
  height: number,
  walls: Cell[] = [],
  terrain: Terrain = "floor",
): Board {
  const special = new Map<string, Terrain>();
  for (const cell of walls) special.set(`${cell.x},${cell.y}`, "wall");
  return {
    left: 0,
    top: 0,
    width,
    height,
    terrain: (p) => {
      if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) return "wall";
      return special.get(`${p.x},${p.y}`) ?? terrain;
    },
  };
}

function custom(width: number, height: number, cells: Array<[Cell, Terrain]>): Board {
  const map = new Map<string, Terrain>();
  for (const [cell, t] of cells) map.set(`${cell.x},${cell.y}`, t);
  return {
    left: 0,
    top: 0,
    width,
    height,
    terrain: (p) => map.get(`${p.x},${p.y}`) ?? "floor",
  };
}

test("ray devuelve solo las casillas intermedias en orden", () => {
  expect(ray({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual([]);
  expect(ray({ x: 0, y: 0 }, { x: 1, y: 0 })).toEqual([]);
  expect(ray({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ]);
  expect(ray({ x: 2, y: 1 }, { x: 2, y: 4 })).toEqual([
    { x: 2, y: 2 },
    { x: 2, y: 3 },
  ]);
  expect(ray({ x: 0, y: 0 }, { x: -2, y: 0 })).toEqual([{ x: -1, y: 0 }]);
});

test("ray es simétrico al invertir el sentido", () => {
  const pairs: Array<[Cell, Cell]> = [
    [
      { x: 0, y: 0 },
      { x: 2, y: 2 },
    ],
    [
      { x: 0, y: 0 },
      { x: 4, y: 2 },
    ],
    [
      { x: 1, y: 3 },
      { x: -2, y: 0 },
    ],
    [
      { x: 5, y: 1 },
      { x: 2, y: 4 },
    ],
  ];
  for (const [a, b] of pairs) {
    expect(ray(b, a)).toEqual(ray(a, b).toReversed());
  }
  expect(ray({ x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([{ x: 1, y: 1 }]);
});

test("visible deja pasar el suelo y bloquea las paredes intermedias", () => {
  const open = board(5, 3);
  expect(visible(open, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);

  const wall = board(5, 3, [{ x: 2, y: 0 }]);
  expect(visible(wall, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(false);
  expect(visible(wall, { x: 4, y: 0 }, { x: 0, y: 0 })).toBe(false);

  const wallOffLine = board(5, 3, [{ x: 2, y: 1 }]);
  expect(visible(wallOffLine, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);
});

test("mesas y escenario son mobiliario bajo y dejan ver", () => {
  const withTable = custom(5, 1, [[{ x: 2, y: 0 }, "table"]]);
  expect(visible(withTable, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);

  const withStage = custom(5, 1, [[{ x: 2, y: 0 }, "stage"]]);
  expect(visible(withStage, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);

  const withWall = custom(5, 1, [[{ x: 2, y: 0 }, "wall"]]);
  expect(visible(withWall, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(false);
});

test("fuera del tablero cuenta como pared", () => {
  const b = board(3, 3);
  expect(visible(b, { x: 0, y: 0 }, { x: -1, y: 0 })).toBe(false);
  expect(visible(b, { x: -1, y: 0 }, { x: 0, y: 0 })).toBe(false);
  expect(visible(b, { x: 0, y: 0 }, { x: 5, y: 0 })).toBe(false);
});

test("las esquinas bloquean igual en ambos sentidos", () => {
  const withFlank = board(3, 3, [{ x: 1, y: 0 }]);
  const a = { x: 0, y: 0 };
  const b = { x: 2, y: 2 };
  expect(visible(withFlank, a, b)).toBe(visible(withFlank, b, a));
  expect(visible(withFlank, a, b)).toBe(false);

  const adjacent = board(2, 2, [{ x: 0, y: 1 }]);
  const p = { x: 0, y: 0 };
  const q = { x: 1, y: 1 };
  expect(visible(adjacent, p, q)).toBe(visible(adjacent, q, p));
  expect(visible(adjacent, p, q)).toBe(false);

  const open = board(3, 3);
  expect(visible(open, a, b)).toBe(true);
});
