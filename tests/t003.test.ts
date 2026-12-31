import { expect, test } from "bun:test";
import type { Board, Match, Unit } from "../src/game/tactics/types";
import { ROUND_STEPS, startRound } from "../src/game/tactics/initiative";

const board: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

function unit(overrides: Partial<Unit> & { key: string; side: Unit["side"]; speed: number }): Unit {
  const { speed, ...rest } = overrides;
  return {
    x: 0,
    y: 0,
    id: overrides.key,
    name: overrides.key,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: {
      fuerza: 1,
      aguante: 1,
      velocidad: speed,
      magia: 1,
      precision: 1,
      evasion: 1,
      defMagica: 1,
    },
    steps: 0,
    action: false,
    bonus: false,
    reaction: false,
    reserved: false,
    ...rest,
  };
}

function match(units: Unit[], round = 3, order: string[] = ["viejo"]): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round,
    order,
    log: [],
    flags: {},
  };
}

test("startRound ordena por velocidad descendente sin tocar la ronda", () => {
  const m = match([
    unit({ key: "troll", side: "enemy", speed: 5 }),
    unit({ key: "novato", side: "party", speed: 9 }),
    unit({ key: "mago", side: "party", speed: 7 }),
  ]);

  startRound(m);

  expect(m.order).toEqual(["novato", "mago", "troll"]);
  expect(m.round).toBe(3);
});

test("startRound desempata por aliados primero y conserva el orden estable", () => {
  const m = match([
    unit({ key: "e1", side: "enemy", speed: 6 }),
    unit({ key: "p1", side: "party", speed: 6 }),
    unit({ key: "e2", side: "enemy", speed: 6 }),
    unit({ key: "p2", side: "party", speed: 6 }),
  ]);

  startRound(m);

  expect(m.order).toEqual(["p1", "p2", "e1", "e2"]);
});

test("startRound repite exactamente el mismo orden con velocidades iguales", () => {
  const units = [
    unit({ key: "p1", side: "party", speed: 4 }),
    unit({ key: "e1", side: "enemy", speed: 4 }),
    unit({ key: "p2", side: "party", speed: 4 }),
    unit({ key: "e2", side: "enemy", speed: 4 }),
  ];

  const first = match(structuredClone(units));
  startRound(first);
  const expected = first.order.slice();
  expect(expected).toEqual(["p1", "p2", "e1", "e2"]);

  for (let i = 0; i < 3; i++) {
    const again = match(structuredClone(units));
    startRound(again);
    expect(again.order).toEqual(expected);
    expect(new Set(again.order).size).toBe(expected.length);
  }
});

test("startRound excluye caídos y no concede dos activaciones", () => {
  const m = match([
    unit({ key: "vivo", side: "party", speed: 8 }),
    unit({ key: "caido", side: "party", speed: 10, hp: 0 }),
    unit({ key: "enemigo", side: "enemy", speed: 2 }),
  ]);

  startRound(m);

  expect(m.order).toEqual(["vivo", "enemigo"]);
  expect(m.order).not.toContain("caido");
});

test("startRound reparte los presupuestos de las unidades vivas y conserva reserved", () => {
  const vivo = unit({
    key: "vivo",
    side: "party",
    speed: 8,
    steps: 0,
    action: false,
    bonus: false,
    reaction: false,
    reserved: true,
  });
  const enemigo = unit({
    key: "enemigo",
    side: "enemy",
    speed: 8,
    steps: 7,
    action: false,
    bonus: false,
    reaction: false,
  });
  const caido = unit({
    key: "caido",
    side: "party",
    speed: 8,
    hp: 0,
    steps: 2,
    action: false,
    bonus: false,
    reaction: false,
  });
  const m = match([vivo, enemigo, caido]);

  startRound(m);

  expect(ROUND_STEPS).toBe(4);
  expect(vivo.steps).toBe(4);
  expect(vivo.action).toBe(true);
  expect(vivo.bonus).toBe(true);
  expect(vivo.reaction).toBe(true);
  expect(vivo.reserved).toBe(true);
  expect(enemigo.steps).toBe(4);
  expect(enemigo.action).toBe(true);
  expect(enemigo.bonus).toBe(true);
  expect(enemigo.reaction).toBe(true);
  expect(caido.steps).toBe(2);
  expect(caido.action).toBe(false);
});

test("startRound no duplica claves repetidas en order", () => {
  const m = match([
    unit({ key: "p1", side: "party", speed: 5 }),
    unit({ key: "p1", side: "party", speed: 5 }),
    unit({ key: "e1", side: "enemy", speed: 3 }),
  ]);

  startRound(m);

  expect(m.order).toEqual(["p1", "e1"]);
});
