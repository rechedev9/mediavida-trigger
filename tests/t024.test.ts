import { expect, test } from "bun:test";
import { powered, togglePower } from "../src/game/tactics/power";
import type { Board, Device, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function board(left = 7, top = 0, width = 16, height = 9): Board {
  return { left, top, width, height, terrain: () => "floor" };
}

function unit(key: string, x: number, y: number, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 5,
    maxMp: 5,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
    ...overrides,
  };
}

function device(id: string, x: number, y: number, overrides: Partial<Device> = {}): Device {
  return { id, kind: "power", on: true, x, y, ...overrides };
}

function match(units: Unit[], devices: Device[], order = [units[0]?.key ?? ""]): Match {
  return {
    board: board(),
    units,
    devices,
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

test("T24: usar una regleta cercana gasta solo la acción principal y corta su fila y mitad", () => {
  const actor = unit("actor", 12, 7);
  const ally = unit("ally", 17, 7);
  const left = device("regleta-izq", 12, 6);
  const right = device("regleta-der", 17, 6);
  const m = match([actor, ally], [left, right], ["actor", "ally"]);

  expect(powered(m, { x: 13, y: 6 })).toBe(true);
  expect(powered(m, { x: 19, y: 6 })).toBe(true);

  expect(togglePower(m, actor, left)).toBe(true);
  expect(left.on).toBe(false);
  expect(right.on).toBe(true);
  expect(actor.action).toBe(false);
  expect(actor.steps).toBe(4);
  expect(actor.bonus).toBe(true);
  expect(actor.reaction).toBe(true);
  expect(ally.action).toBe(true);

  // Only the left half of row 6 is cut: right half and other rows stay powered.
  expect(powered(m, { x: 13, y: 6 })).toBe(false);
  expect(powered(m, { x: 14, y: 6 })).toBe(false);
  expect(powered(m, { x: 19, y: 6 })).toBe(true);
  expect(powered(m, { x: 22, y: 6 })).toBe(true);
  expect(powered(m, { x: 13, y: 7 })).toBe(true);
  expect(powered(m, { x: 13, y: 5 })).toBe(true);
});

test("T24: restaurar corriente recupera los efectos y vuelve a gastar una acción", () => {
  const actor = unit("actor", 12, 7);
  const ally = unit("ally", 13, 6);
  const strip = device("regleta", 12, 6);
  const m = match([actor, ally], [strip]);

  expect(togglePower(m, actor, strip)).toBe(true);
  expect(powered(m, { x: 12, y: 6 })).toBe(false);
  expect(powered(m, { x: 12, y: 7 })).toBe(true);

  expect(togglePower(m, actor, strip)).toBe(false);
  expect(strip.on).toBe(false);

  m.order = ["ally", "actor"];
  expect(togglePower(m, ally, strip)).toBe(true);
  expect(strip.on).toBe(true);
  expect(powered(m, { x: 12, y: 6 })).toBe(true);
  expect(ally.action).toBe(false);
});

test("T24: dos regletas de la misma fila cambian por separado", () => {
  const actor = unit("actor", 13, 6);
  const left = device("izq", 12, 6);
  const right = device("der", 17, 6);
  const m = match([actor], [left, right]);

  expect(togglePower(m, actor, left)).toBe(true);
  expect(powered(m, { x: 10, y: 6 })).toBe(false);
  expect(powered(m, { x: 20, y: 6 })).toBe(true);

  actor.x = 16;
  actor.action = true;
  expect(togglePower(m, actor, right)).toBe(true);
  expect(powered(m, { x: 10, y: 6 })).toBe(false);
  expect(powered(m, { x: 20, y: 6 })).toBe(false);

  actor.x = 13;
  actor.action = true;
  expect(togglePower(m, actor, left)).toBe(true);
  expect(powered(m, { x: 10, y: 6 })).toBe(true);
  expect(powered(m, { x: 20, y: 6 })).toBe(false);
});

test("T24: rechaza lejanía, falta de acción, actor caído, inactivo y objetos no válidos sin mutar", () => {
  const actor = unit("actor", 12, 7);
  const strip = device("regleta", 12, 6);
  const server = device("server", 12, 6, { kind: "server" });
  const far = device("lejos", 12, 9);
  const detached = device("suelta", 12, 6);
  const m = match([actor], [strip, server, far]);

  expect(togglePower(m, actor, far)).toBe(false);
  expect(far.on).toBe(true);
  expect(actor.action).toBe(true);

  const diagonal = device("diag", 13, 6);
  m.devices.push(diagonal);
  expect(togglePower(m, actor, diagonal)).toBe(false);
  expect(diagonal.on).toBe(true);
  expect(actor.action).toBe(true);

  expect(togglePower(m, actor, server)).toBe(false);
  expect(server.on).toBe(true);
  expect(actor.action).toBe(true);

  expect(togglePower(m, actor, detached)).toBe(false);
  expect(detached.on).toBe(true);
  expect(actor.action).toBe(true);

  const spent = unit("sin-accion", 12, 7, { action: false });
  const m2 = match([spent], [strip]);
  expect(togglePower(m2, spent, strip)).toBe(false);
  expect(strip.on).toBe(true);

  const down = unit("caido", 12, 7, { hp: 0 });
  const m3 = match([down], [strip]);
  expect(togglePower(m3, down, strip)).toBe(false);
  expect(strip.on).toBe(true);

  const idle = unit("inactivo", 12, 7);
  const m4 = match([idle], [strip], ["otro"]);
  expect(togglePower(m4, idle, strip)).toBe(false);
  expect(idle.action).toBe(true);
  expect(strip.on).toBe(true);
});

test("T24: fuera del tablero no hay corriente y los dispositivos decorativos no cortan filas", () => {
  const actor = unit("actor", 12, 7);
  const strip = device("regleta", 12, 6);
  const fan = device("ventilador", 13, 6, { kind: "fan" });
  const m = match([actor], [strip, fan]);

  expect(powered(m, { x: 6, y: 6 })).toBe(false);
  expect(powered(m, { x: 23, y: 6 })).toBe(false);
  expect(powered(m, { x: 12, y: -1 })).toBe(false);
  expect(powered(m, { x: 12, y: 9 })).toBe(false);

  // A decorative fan in the same row does not change the power state.
  expect(powered(m, { x: 13, y: 6 })).toBe(true);
  expect(togglePower(m, actor, fan)).toBe(false);
  expect(fan.on).toBe(true);
  expect(actor.action).toBe(true);
});
