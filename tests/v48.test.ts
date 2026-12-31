import { expect, test } from "bun:test";
import { deviceText, drawDevices } from "../src/game/tactics/device-icons";
import { createDevices, focusedDevice } from "../src/game/tactics/devices";
import { blownKey, overloadKey } from "../src/game/tactics/server";
import type { Board, Device, Match } from "../src/game/tactics/types";

const board: Board = { left: 0, top: 0, width: 30, height: 20, terrain: () => "floor" };
const devices = createDevices(board, "lan");
const match: Match = {
  board,
  devices,
  units: [],
  intents: [],
  order: [],
  round: 1,
  flags: {},
  log: [],
};

function mask(d: Device) {
  const points: number[] = [];
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number) {
      expect(Math.floor(x / 16)).toBe(d.x);
      expect(Math.floor((y - 32) / 16)).toBe(d.y);
      points.push((y % 16) * 16 + (x % 16));
    },
  };
  drawDevices(ctx, { ...match, devices: [d] });
  return points.toSorted((a, b) => a - b).join(",");
}

test("seis siluetas dentro de la casilla y cambios perceptibles sin color", () => {
  const families = new Map(devices.map((d) => [d.kind, d]));
  const masks = new Set<string>();
  for (const d of families.values()) {
    masks.add(mask(d));
    if (d.kind !== "drink" && d.kind !== "table") masks.add(mask({ ...d, on: false }));
  }
  expect(masks.size).toBe(10);
});

test("el foco prioriza la casilla exacta y refleja el estado del servidor", () => {
  const d: Device = { id: "s", x: 12, y: 7, on: true, kind: "server" };
  const m = { ...match, devices: [...devices, d] };
  expect(focusedDevice(m, d)).toBe(d);
  expect(deviceText(m, d)).toContain("sobrecargar");
  expect(deviceText({ ...m, flags: { [overloadKey(d.id)]: 2 } }, d)).toContain("desactivar");
  expect(deviceText({ ...m, flags: { [blownKey(d.id)]: 1 } }, d)).toContain("calcinado");
});
