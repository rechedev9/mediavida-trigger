import { describe, expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { ACTION_FAMILIES, observe, predict } from "../src/game/tactics/predict";
import { sabotage, SPOOF_FLAG } from "../src/game/tactics/sabotage";
import type { Board, Device, Match, Order, Unit } from "../src/game/tactics/types";

const stats: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(
  key: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  over: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    x,
    y,
    level: 3,
    hp: 30,
    maxHp: 30,
    mp: 5,
    maxMp: 10,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...over,
  };
}

function serverAt(x: number, y: number, on = true): Device {
  return { id: `server-${x}-${y}`, kind: "server", x, y, on };
}

function match(
  units: Unit[],
  devices: Device[] = [],
  over: Partial<Match> = {},
  terrain: Board["terrain"] = () => "floor",
): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain },
    units,
    devices,
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
    ...over,
  };
}

function find(orders: Order[], label: string): Order {
  const order = orders.find((candidate) => candidate.label === label);
  if (!order) throw new Error(`Falta la orden ${label}`);
  return order;
}

function snapshot(m: Match): string {
  return JSON.stringify({
    units: m.units,
    devices: m.devices,
    intents: m.intents,
    flags: m.flags,
    order: m.order,
    round: m.round,
    log: m.log,
  });
}

function withPrediction(m: Match, family = "golpe"): Match {
  observe(m, family);
  observe(m, family);
  return m;
}

describe("T78 sabotaje de la predicción de la IA desde servidores", () => {
  test("sin servidor cercano no ofrece órdenes ni interrumpe el combate", () => {
    const u = unit("novato", "party", 2, 2);
    const m = withPrediction(
      match(
        [u],
        [
          serverAt(6, 6),
          { id: "power-3-2", kind: "power", x: 3, y: 2, on: true },
          { id: "fan-2-2", kind: "fan", x: 2, y: 2, on: true },
        ],
      ),
    );
    const before = snapshot(m);
    expect(sabotage(m, u)).toEqual([]);
    expect(snapshot(m)).toBe(before);
  });

  test("muestra la predicción que quedará invalidada para cada familia y no muta al prever", () => {
    for (const family of ACTION_FAMILIES) {
      const u = unit("novato", "party", 4, 5);
      const device = serverAt(5, 5);
      const m = withPrediction(match([u], [device]), family);
      const before = snapshot(m);
      const orders = sabotage(m, u);
      expect(orders).toHaveLength(2);
      for (const order of orders) {
        expect(order.disabled).toBe(false);
        expect(order.hint).toContain(family);
        expect(order.hint).toMatch(/predicción/i);
      }
      expect(find(orders, "Cambiar servidor").focus).toBe(device);
      expect(find(orders, "Cambiar servidor").hint).toContain(`(${device.x},${device.y})`);
      expect(find(orders, "Introducir pista falsa").hint).toMatch(/pista falsa/i);
      expect(
        sabotage(m, u).map((order) => ({
          label: order.label,
          hint: order.hint,
          disabled: order.disabled,
          focus: order.focus,
        })),
      ).toEqual(
        orders.map((order) => ({
          label: order.label,
          hint: order.hint,
          disabled: order.disabled,
          focus: order.focus,
        })),
      );
      expect(snapshot(m)).toBe(before);
    }
  });

  test("cambiar un servidor gasta la acción, alterna el aparato y marca spoof con la ronda", () => {
    const u = unit("novato", "party", 4, 4, { steps: 2 });
    const ally = unit("stiles", "party", 8, 4);
    const ia = unit("e0", "enemy", 5, 4, { id: "ia-suprema", name: "IA Suprema" });
    const device = serverAt(4, 5);
    const m = withPrediction(match([u, ally, ia], [device], { round: 3 }), "magia");

    const order = find(sabotage(m, u), "Cambiar servidor");
    expect(order.apply()).toBe(true);
    expect(u.action).toBe(false);
    expect(u.bonus).toBe(true);
    expect(u.reaction).toBe(true);
    expect(u.steps).toBe(2);
    expect(device.on).toBe(false);
    expect(m.flags[SPOOF_FLAG]).toBe(3);
    expect(m.round).toBe(3);
    expect(m.log.some((line) => line.includes("magia") && line.includes("ronda 3"))).toBe(true);

    const after = snapshot(m);
    expect(order.apply()).toBe(false);
    expect(find(sabotage(m, u), "Cambiar servidor").disabled).toBe(true);
    expect(snapshot(m)).toBe(after);
  });

  test("la pista falsa invalida la predicción sin alterar el servidor", () => {
    const u = unit("novato", "party", 4, 4);
    const device = serverAt(5, 4, true);
    const m = withPrediction(match([u], [device], { round: 2 }), "apoyo");
    const order = find(sabotage(m, u), "Introducir pista falsa");

    expect(order.apply()).toBe(true);
    expect(u.action).toBe(false);
    expect(device.on).toBe(true);
    expect(m.flags[SPOOF_FLAG]).toBe(2);
    expect(m.log.some((line) => line.includes("apoyo") && line.includes("ronda 2"))).toBe(true);
  });

  test("sin predicción activa no se puede gastar la acción ni se muta nada", () => {
    const u = unit("novato", "party", 4, 4);
    const device = serverAt(5, 4);
    const m = match([u], [device]);
    const before = snapshot(m);
    const orders = sabotage(m, u);
    expect(orders).toHaveLength(2);
    for (const order of orders) {
      expect(order.disabled).toBe(true);
      expect(order.hint).toMatch(/predicción/i);
      expect(order.apply()).toBe(false);
    }
    expect(m.flags[SPOOF_FLAG]).toBeUndefined();
    expect(u.action).toBe(true);
    expect(device.on).toBe(true);
    expect(snapshot(m)).toBe(before);
  });

  test("turno ajeno, caído, sin acción o unidad ajena deshabilitan sin efectos", () => {
    const active = unit("novato", "party", 4, 4);
    const idle = unit("stiles", "party", 4, 4, { action: false });
    const down = unit("kaos", "party", 4, 4, { hp: 0 });
    const device = serverAt(5, 4);
    const cases: Array<[Match, Unit]> = [
      [withPrediction(match([active, idle], [device], { order: ["stiles"] })), idle],
      [withPrediction(match([active, down], [device])), down],
      [withPrediction(match([idle], [device])), idle],
      [withPrediction(match([active], [device])), unit("ajena", "party", 4, 4)],
    ];
    for (const [m, actor] of cases) {
      const before = snapshot(m);
      const orders = sabotage(m, actor);
      expect(orders.length).toBeGreaterThan(0);
      for (const order of orders) {
        expect(order.disabled).toBe(true);
        expect(order.apply()).toBe(false);
      }
      expect(snapshot(m)).toBe(before);
    }
  });

  test("varios servidores cercanos dan una orden por aparato y una sola pista falsa", () => {
    const u = unit("novato", "party", 4, 4);
    const left = serverAt(3, 4);
    const right = serverAt(5, 4);
    const up = serverAt(4, 3);
    const diagonal = serverAt(5, 5);
    const far = serverAt(7, 4);
    const m = withPrediction(match([u], [left, right, up, diagonal, far], { round: 5 }), "golpe");

    const orders = sabotage(m, u);
    const changes = orders.filter((order) => order.label === "Cambiar servidor");
    expect(changes.map((order) => order.focus)).toEqual([left, right, up]);
    expect(orders.filter((order) => order.label === "Introducir pista falsa")).toHaveLength(1);
    expect(orders.some((order) => order.focus === far)).toBe(false);
    expect(orders.some((order) => order.focus === diagonal)).toBe(false);

    expect(find(sabotage(m, u), "Cambiar servidor").apply()).toBe(true);
    expect(left.on).toBe(false);
    expect(right.on).toBe(true);
    expect(up.on).toBe(true);
    expect(diagonal.on).toBe(true);
    expect(far.on).toBe(true);
    expect(m.flags[SPOOF_FLAG]).toBe(5);
    expect(predict(m)).toBe("golpe");
  });
});
