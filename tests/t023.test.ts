import { expect, test } from "bun:test";
import { createDevices, nearby } from "../src/game/tactics/devices";
import type { Board, Device, Match, Unit } from "../src/game/tactics/types";

const full = (width: number, height: number): Board => ({
  left: 0,
  top: 0,
  width,
  height,
  terrain: () => "floor",
});

const lanBoard = (): Board => ({
  left: 7,
  top: 1,
  width: 16,
  height: 9,
  terrain: () => "floor",
});

const unit = (x: number, y: number): Unit => ({
  key: "novato",
  id: "novato",
  side: "party",
  name: "Novato",
  level: 1,
  hp: 10,
  maxHp: 10,
  mp: 0,
  maxMp: 0,
  stats: {
    fuerza: 1,
    aguante: 1,
    velocidad: 1,
    magia: 1,
    precision: 1,
    evasion: 1,
    defMagica: 1,
  },
  steps: 4,
  action: true,
  bonus: true,
  reaction: true,
  reserved: false,
  x,
  y,
});

const match = (devices: Device[]): Match => ({
  board: full(30, 20),
  units: [],
  devices,
  intents: [],
  round: 1,
  order: [],
  log: [],
  flags: {},
});

test("la LAN tiene dos regletas distintas en (12,6) y (17,6)", () => {
  const devices = createDevices(lanBoard(), "lan");
  const powers = devices.filter((device) => device.kind === "power");
  expect(powers.map(({ x, y }) => ({ x, y }))).toEqual([
    { x: 12, y: 6 },
    { x: 17, y: 6 },
  ]);
  expect(powers.every((device) => device.on)).toBe(true);
  expect(new Set(powers.map((device) => device.id)).size).toBe(2);
  expect(new Set(devices.map((device) => device.id)).size).toBe(devices.length);
});

test("las dos regletas cambian por separado y cada llamada crea estado nuevo", () => {
  const first = match(createDevices(lanBoard(), "lan"));
  const second = match(createDevices(lanBoard(), "lan"));
  const [left, right] = first.devices;

  if (!left || !right) throw new Error("Faltan regletas");
  left.on = false;
  expect(right.on).toBe(true);
  expect(second.devices[0]?.on).toBe(true);
  expect(second.devices[1]?.on).toBe(true);
  expect(second.devices[0]).not.toBe(left);
});

test("solo aparecen objetos con acción y dentro del tablero", () => {
  const devices = createDevices(full(30, 20), "lan");
  const kinds = new Set(devices.map((device) => device.kind));
  const expected = ["drink", "fan", "power", "server", "speaker", "table"] as const;
  for (const kind of expected) expect(kinds.has(kind)).toBe(true);
  expect(kinds.size).toBe(expected.length);
  expect(devices.some((device) => device.x === 1 && device.y === 1)).toBe(false);
  expect(devices.some((device) => device.x === 2 && device.y === 7)).toBe(false);

  const clipped = createDevices({ ...lanBoard(), left: 12, top: 6, width: 1, height: 1 }, "lan");
  expect(clipped.map(({ kind, x, y }) => ({ kind, x, y }))).toEqual([
    { kind: "power", x: 12, y: 6 },
  ]);
});

test("otras arenas tienen sus objetos relevantes y los mapas vacíos devuelven lista vacía", () => {
  expect(createDevices(full(20, 16), "mafia").some((device) => device.kind === "table")).toBe(true);
  expect(createDevices(full(30, 20), "futuro").some((device) => device.kind === "server")).toBe(
    true,
  );
  expect(createDevices(full(20, 15), "nucleo").some((device) => device.kind === "server")).toBe(
    true,
  );
  expect(createDevices(full(30, 22), "plaza").some((device) => device.kind === "drink")).toBe(true);
  expect(createDevices(full(30, 22), "oro")).toEqual([]);
  expect(createDevices(full(30, 18), "cueva").filter((d) => d.kind === "server")).toHaveLength(2);
  expect(createDevices(full(30, 20), "desconocido")).toEqual([]);
});

test("nearby alcanza la misma casilla y las contiguas, no diagonales ni distancia 2", () => {
  const devices: Device[] = [
    { id: "same", kind: "power", x: 5, y: 5, on: true },
    { id: "right", kind: "drink", x: 6, y: 5, on: false },
    { id: "up", kind: "table", x: 5, y: 4, on: true },
    { id: "diagonal", kind: "fan", x: 6, y: 4, on: true },
    { id: "far", kind: "server", x: 7, y: 5, on: true },
  ];
  const m = match(devices);
  const found = nearby(m, unit(5, 5));
  expect(found.map((device) => device.id)).toEqual(["same", "right", "up"]);
  expect(found[1]).toBe(devices[1]);
  expect(m.devices).toHaveLength(5);
  expect(devices[1]?.on).toBe(false);
});

test("cada regleta se consulta por separado desde casillas contiguas", () => {
  const m = match(createDevices(lanBoard(), "lan"));
  const left = nearby(m, unit(12, 5)).filter((device) => device.kind === "power");
  const right = nearby(m, unit(17, 7)).filter((device) => device.kind === "power");
  expect(left.map((device) => device.x)).toEqual([12]);
  expect(right.map((device) => device.x)).toEqual([17]);
  expect(nearby(m, unit(15, 6)).filter((device) => device.kind === "power")).toEqual([]);

  const leftDevice = left[0];
  if (!leftDevice) throw new Error("Falta la regleta izquierda");
  leftDevice.on = false;
  const rightDevice = right[0];
  if (!rightDevice) throw new Error("Falta la regleta derecha");
  expect(rightDevice.on).toBe(true);
});
