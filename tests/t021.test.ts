import { expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import type { Board, Cell } from "../src/game/tactics/types";
import { rangeBonus } from "../src/game/tactics/height";

const WORLD = {
  left: 7,
  top: 0,
  width: 16,
  height: 9,
};

type Terrain = "floor" | "wall" | "table" | "stage";

function lanTerrain(cell: Cell): Terrain {
  const row = lan.ground[cell.y];
  if (row === undefined) return "wall";
  const ch = row[cell.x] ?? "#";
  const entry = lan.legend[ch];
  if (!entry) return "wall";
  if (entry.tile === "stage") return "stage";
  if (entry.solid) return "wall";
  if (entry.tile === "bar") return "table";
  return "floor";
}

const board: Board = { ...WORLD, terrain: lanTerrain };

test("el tablero real de la LAN tiene escalones accesibles al escenario", () => {
  const rows = lan.ground;
  expect(rows.length).toBeGreaterThanOrEqual(8);
  expect(rows[5]?.slice(WORLD.left, WORLD.left + WORLD.width)).toBe("eeeeeeuuuueeeeee");
  expect(rows[4]?.slice(WORLD.left, WORLD.left + WORLD.width)).toBe("ssssssssssssssss");

  // Only the central steps reach open floor; the side steps land on desks.
  for (let x = 11; x <= 19; x++) {
    expect(lanTerrain({ x, y: 6 })).toBe("floor");
    expect(lanTerrain({ x, y: 5 })).toBe("floor");
    expect(lanTerrain({ x, y: 4 })).toBe("stage");
  }
  for (const x of [7, 8, 9, 10, 20, 21, 22]) {
    expect(lanTerrain({ x, y: 6 })).toBe("wall");
    expect(lanTerrain({ x, y: 5 })).toBe("floor");
  }
  // The back wall still seals the stage on row 1.
  for (let x = WORLD.left; x < WORLD.left + WORLD.width; x++) {
    expect(lanTerrain({ x, y: 1 })).toBe("wall");
  }
});

test("atacar desde el escenario da +1 de alcance y bajar lo elimina", () => {
  const floor: Cell = { x: 13, y: 6 };
  const step: Cell = { x: 13, y: 5 };
  const stage: Cell = { x: 13, y: 4 };

  expect(rangeBonus(board, floor, stage)).toBe(0);
  expect(rangeBonus(board, stage, floor)).toBe(1);
  expect(rangeBonus(board, stage, step)).toBe(1);
  expect(rangeBonus(board, stage, { x: 10, y: 3 })).toBe(0);
  expect(rangeBonus(board, floor, { x: 10, y: 6 })).toBe(0);
  expect(rangeBonus(board, floor, { x: 10, y: 3 })).toBe(0);
  // Once the unit steps down to the stairs, the bonus is gone.
  expect(rangeBonus(board, step, floor)).toBe(0);
});

test("la altura no concede alcance a través de paredes ni fuera del tablero", () => {
  const stage: Cell = { x: 8, y: 4 };
  const backWall: Cell = { x: 8, y: 1 };
  const sideWall: Cell = { x: 6, y: 4 };
  const outside: Cell = { x: 7, y: -1 };
  const outsideRight: Cell = { x: 23, y: 4 };

  expect(rangeBonus(board, stage, backWall)).toBe(0);
  expect(rangeBonus(board, stage, sideWall)).toBe(0);
  expect(rangeBonus(board, backWall, stage)).toBe(0);
  expect(rangeBonus(board, stage, outside)).toBe(0);
  expect(rangeBonus(board, outside, stage)).toBe(0);
  expect(rangeBonus(board, stage, outsideRight)).toBe(0);
  expect(rangeBonus(board, outside, outside)).toBe(0);
});

test("el bono es como máximo +1 y no se acumula con más elevación", () => {
  const tall: Board = {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => (p.x >= 10 ? "stage" : p.x >= 5 ? "table" : "floor"),
  };
  expect(rangeBonus(tall, { x: 2, y: 2 }, { x: 6, y: 2 })).toBe(0);
  expect(rangeBonus(tall, { x: 11, y: 2 }, { x: 6, y: 2 })).toBe(1);
  expect(rangeBonus(tall, { x: 11, y: 2 }, { x: 2, y: 2 })).toBe(1);
  expect(rangeBonus(tall, { x: 11, y: 2 }, { x: 12, y: 3 })).toBe(0);
});
