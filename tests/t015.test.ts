import { expect, test } from "bun:test";
import { inRange } from "../src/game/tactics/range";
import { visible } from "../src/game/tactics/sight";
import type { Board, Cell } from "../src/game/tactics/types";

function board(terrain: (p: Cell) => "floor" | "wall" | "table" | "stage" = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

test("T15: golpe básico adyacente permitido y a dos casillas rechazado", () => {
  const b = board();
  const actor: Cell = { x: 5, y: 4 };
  expect(inRange(b, actor, { x: 6, y: 4 }, 1)).toBe(true);
  expect(inRange(b, actor, { x: 5, y: 5 }, 1)).toBe(true);
  expect(inRange(b, actor, { x: 7, y: 4 }, 1)).toBe(false);
  expect(inRange(b, actor, { x: 6, y: 5 }, 1)).toBe(false);
});

test("T15: la técnica de rayo coincide con la vista previa en su límite", () => {
  const b = board();
  const actor: Cell = { x: 2, y: 4 };
  const targets: Cell[] = [
    { x: 3, y: 4 },
    { x: 5, y: 4 },
    { x: 6, y: 4 },
    { x: 7, y: 4 },
    { x: 3, y: 5 },
  ];
  for (const target of targets) {
    const manhattan = Math.abs(target.x - actor.x) + Math.abs(target.y - actor.y);
    expect(inRange(b, actor, target, 3)).toBe(manhattan <= 3 && visible(b, actor, target));
  }
  expect(inRange(b, actor, { x: 5, y: 4 }, 3)).toBe(true);
  expect(inRange(b, actor, { x: 6, y: 4 }, 3)).toBe(false);
  expect(inRange(b, actor, { x: 3, y: 5 }, 3)).toBe(true);
  expect(inRange(b, actor, { x: 2, y: 8 }, 3)).toBe(false);
});

test("T15: una pared bloquea aunque esté dentro del alcance", () => {
  const b = board((p) => (p.x === 4 && p.y === 4 ? "wall" : "floor"));
  const actor: Cell = { x: 2, y: 4 };
  expect(visible(b, actor, { x: 6, y: 4 })).toBe(false);
  expect(inRange(b, actor, { x: 6, y: 4 }, 4)).toBe(false);
  expect(inRange(b, actor, { x: 3, y: 4 }, 4)).toBe(true);
});

test("T15: el mobiliario bajo no bloquea el alcance", () => {
  const b = board((p) => (p.x === 4 && p.y === 4 ? "table" : "floor"));
  const actor: Cell = { x: 2, y: 4 };
  expect(inRange(b, actor, { x: 6, y: 4 }, 4)).toBe(true);
});

test("T15: no aplica altura por su cuenta; el llamante suma el bono", () => {
  const b = board((p) => (p.x === 2 && p.y === 4 ? "stage" : "floor"));
  const actor: Cell = { x: 2, y: 4 };
  const target: Cell = { x: 5, y: 4 };
  expect(inRange(b, actor, target, 2)).toBe(false);
  expect(inRange(b, actor, target, 2 + 1)).toBe(true);
});

test("T15: fuera del tablero, rango inválido y origen/destino iguales", () => {
  const b = board();
  const actor: Cell = { x: 2, y: 4 };
  expect(inRange(b, actor, { x: -1, y: 4 }, 10)).toBe(false);
  expect(inRange(b, actor, { x: 16, y: 4 }, 10)).toBe(false);
  expect(inRange(b, actor, { x: 2, y: -1 }, 10)).toBe(false);
  expect(inRange(b, actor, { x: 2, y: 9 }, 10)).toBe(false);
  expect(inRange(b, actor, { x: 3, y: 4 }, -1)).toBe(false);
  expect(inRange(b, actor, { x: 3, y: 4 }, Number.NaN)).toBe(false);
  expect(inRange(b, actor, { x: 3, y: 4 }, Number.POSITIVE_INFINITY)).toBe(false);
  expect(inRange(b, actor, { ...actor }, 0)).toBe(true);
  expect(inRange(b, actor, actor, 0)).toBe(true);
});

test("T15: usa coordenadas con origen desplazado y no muta el tablero", () => {
  const b: Board = {
    left: 4,
    top: 2,
    width: 16,
    height: 9,
    terrain: () => "floor",
  };
  const before = JSON.stringify(b);
  expect(inRange(b, { x: 5, y: 3 }, { x: 6, y: 3 }, 1)).toBe(true);
  expect(inRange(b, { x: 3, y: 3 }, { x: 5, y: 3 }, 2)).toBe(false);
  expect(JSON.stringify(b)).toBe(before);
});
