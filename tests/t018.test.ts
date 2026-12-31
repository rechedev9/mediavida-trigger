import { expect, test } from "bun:test";
import { flanked } from "../src/game/tactics/flank";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(key: string, side: Unit["side"], x: number, y: number, hp = 10): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 1,
    hp,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: false,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function board(
  terrain: (p: Cell) => Board extends { terrain: (p: Cell) => infer T } ? T : never,
): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

function match(
  units: Unit[],
  terrain: (p: Cell) => "floor" | "wall" | "table" | "stage" = () => "floor",
): Match {
  return {
    board: board(terrain),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

test("flanquea en horizontal y vertical cuando hay dos aliados en lados opuestos", () => {
  const target = unit("target", "enemy", 5, 4);
  const left = unit("left", "party", 4, 4);
  const right = unit("right", "party", 6, 4);
  const m = match([left, target, right]);
  expect(flanked(m, left, target)).toBe(true);
  expect(flanked(m, right, target)).toBe(true);

  const up = unit("up", "party", 5, 3);
  const down = unit("down", "party", 5, 5);
  const v = match([up, target, down]);
  expect(flanked(v, up, target)).toBe(true);
  expect(flanked(v, down, target)).toBe(true);
});

test("solo cuenta si ambos están adyacentes y en el lado opuesto exacto", () => {
  const target = unit("target", "enemy", 5, 4);
  const actor = unit("actor", "party", 4, 4);
  const sameSide = unit("same", "party", 3, 4);
  expect(flanked(match([actor, target, sameSide]), actor, target)).toBe(false);

  const away = unit("away", "party", 7, 4);
  expect(flanked(match([actor, target, away]), actor, target)).toBe(false);

  const diagonal = unit("diagonal", "party", 6, 3);
  expect(flanked(match([actor, target, diagonal]), actor, target)).toBe(false);

  const farActor = unit("far", "party", 3, 4);
  expect(flanked(match([farActor, target, unit("ally", "party", 6, 4)]), farActor, target)).toBe(
    false,
  );

  const diagActor = unit("diag", "party", 4, 3);
  expect(flanked(match([diagActor, target, unit("ally2", "party", 6, 4)]), diagActor, target)).toBe(
    false,
  );

  expect(flanked(match([actor, target]), actor, target)).toBe(false);
});

test("la ventaja desaparece si un flanqueador cae o se aleja y vuelve al restaurarse", () => {
  const target = unit("target", "enemy", 5, 4);
  const actor = unit("actor", "party", 4, 4);
  const ally = unit("ally", "party", 6, 4);
  const m = match([actor, target, ally]);
  expect(flanked(m, actor, target)).toBe(true);

  ally.hp = 0;
  expect(flanked(m, actor, target)).toBe(false);
  ally.hp = 10;
  expect(flanked(m, actor, target)).toBe(true);

  actor.hp = 0;
  expect(flanked(m, actor, target)).toBe(false);
  actor.hp = 10;

  target.hp = 0;
  expect(flanked(m, actor, target)).toBe(false);
  target.hp = 10;

  ally.x = 6;
  ally.y = 3;
  expect(flanked(m, actor, target)).toBe(false);
  ally.x = 6;
  ally.y = 4;
  expect(flanked(m, actor, target)).toBe(true);
});

test("no acumula bonificaciones ni muta el encuentro", () => {
  const target = unit("target", "enemy", 5, 4);
  const left = unit("left", "party", 4, 4);
  const right = unit("right", "party", 6, 4);
  const up = unit("up", "party", 5, 3);
  const down = unit("down", "party", 5, 5);
  const m = match([left, right, up, down, target]);
  const before = JSON.stringify(m);
  const first = flanked(m, left, target);
  const second = flanked(m, left, target);
  expect(first).toBe(true);
  expect(second).toBe(true);
  expect(typeof first).toBe("boolean");
  expect(JSON.stringify(m)).toBe(before);
});

test("no se aplica a través de obstáculos, fuera del tablero ni entre aliados", () => {
  const target = unit("target", "enemy", 5, 4);
  const actor = unit("actor", "party", 4, 4);
  const ally = unit("ally", "party", 6, 4);
  const wallRight = match([actor, target, ally], (p) =>
    p.x === 6 && p.y === 4 ? "wall" : "floor",
  );
  expect(flanked(wallRight, actor, target)).toBe(false);

  const tableRight = match([actor, target, ally], (p) =>
    p.x === 6 && p.y === 4 ? "table" : "floor",
  );
  expect(flanked(tableRight, actor, target)).toBe(false);

  const wallActor = match([actor, target, ally], (p) =>
    p.x === 4 && p.y === 4 ? "wall" : "floor",
  );
  expect(flanked(wallActor, actor, target)).toBe(false);

  const tableTarget = match([actor, target, ally], (p) =>
    p.x === 5 && p.y === 4 ? "table" : "floor",
  );
  expect(flanked(tableTarget, actor, target)).toBe(false);

  const edgeTarget = unit("edge", "enemy", 0, 4);
  const rightOfEdge = unit("right-edge", "party", 1, 4);
  const outside = unit("outside", "party", -1, 4);
  const mEdge = match([rightOfEdge, edgeTarget, outside]);
  expect(flanked(mEdge, rightOfEdge, edgeTarget)).toBe(false);

  const friendlyTarget = unit("friendly", "party", 5, 4);
  const mFriendly = match([actor, friendlyTarget, ally]);
  expect(flanked(mFriendly, actor, friendlyTarget)).toBe(false);
});

test("acepta suelo y escenario como casillas transitables", () => {
  const target = unit("target", "enemy", 5, 4);
  const actor = unit("actor", "party", 4, 4);
  const ally = unit("ally", "party", 6, 4);
  const m = match([actor, target, ally], () => "stage");
  expect(flanked(m, actor, target)).toBe(true);
});
