import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import { campaignMap } from "../src/data/timeline";
import { TILE } from "../src/engine/tilemap";
import { drawRuins } from "../src/game/ruins";
import { newGame, type GameState } from "../src/game/state";

type Box = { x: number; y: number; w: number; h: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function canvas() {
  const boxes: Box[] = [];
  let fill = "";
  const raw = {
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: unknown) {
      fill = String(value);
    },
    fillRect(x: number, y: number, w: number, h: number) {
      boxes.push({ x, y, w, h, color: fill });
    },
  };
  if (!isContext(raw)) throw new Error("Lienzo de prueba inválido");
  return { ctx: raw, boxes };
}

function render(map: MapDef, state: GameState, cx = 0, cy = 0, t = 0) {
  const { ctx, boxes } = canvas();
  drawRuins(ctx, map, state, cx, cy, t);
  return boxes;
}

function stateWith(flags: Record<string, number>, reducedMotion = false) {
  const state = newGame();
  state.flags = { ...flags };
  state.settings.reducedMotion = reducedMotion;
  return state;
}

function reservedCells(map: MapDef) {
  const blocked = new Set<string>();
  for (const w of map.warps) {
    for (let y = w.y; y < w.y + (w.h ?? 1); y++) {
      for (let x = w.x; x < w.x + (w.w ?? 1); x++) blocked.add(`${x},${y}`);
    }
  }
  for (const c of map.chests) blocked.add(`${c.x},${c.y}`);
  for (const s of map.saves) blocked.add(`${s.x},${s.y}`);
  return blocked;
}

function assertOnlyOnSolid(map: MapDef, boxes: Box[], cx: number, cy: number) {
  const blocked = reservedCells(map);
  let width = 0;
  for (const row of map.ground) width = Math.max(width, row.length);
  const height = map.ground.length;
  for (const b of boxes) {
    expect(Number.isInteger(b.x)).toBe(true);
    expect(Number.isInteger(b.y)).toBe(true);
    expect(Number.isInteger(b.w)).toBe(true);
    expect(Number.isInteger(b.h)).toBe(true);
    expect(b.w).toBeGreaterThan(0);
    expect(b.h).toBeGreaterThan(0);
    const wx = b.x + cx;
    const wy = b.y + cy;
    expect(wx).toBeGreaterThanOrEqual(0);
    expect(wy).toBeGreaterThanOrEqual(0);
    expect(wx + b.w).toBeLessThanOrEqual(width * TILE);
    expect(wy + b.h).toBeLessThanOrEqual(height * TILE);
    const x0 = Math.floor(wx / TILE);
    const y0 = Math.floor(wy / TILE);
    const x1 = Math.floor((wx + b.w - 1) / TILE);
    const y1 = Math.floor((wy + b.h - 1) / TILE);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const ch = map.ground[y]?.[x] ?? "";
        const entry = map.legend[ch];
        if (!entry?.solid) throw new Error(`${map.id}: píxel sobre celda no sólida ${x},${y}`);
        if (blocked.has(`${x},${y}`))
          throw new Error(`${map.id}: píxel sobre celda reservada ${x},${y}`);
      }
    }
  }
}

test("V26: solo dibuja dentro de sólidos de futuro y cueva, sin tapar trampillas, cofres ni guardados", () => {
  const cases: [string, Record<string, number>][] = [
    ["futuro", { timeline: 1 }],
    ["futuro", { timeline: 2 }],
    ["futuro", { timeline: 2, relay: 1 }],
    ["futuro", { timeline: 3, repaired: 1 }],
    ["futuro", { timeline: 4 }],
    ["futuro", {}],
    ["cueva", { timeline: 1 }],
    ["cueva", { timeline: 2 }],
    ["cueva", { timeline: 4 }],
    ["cueva", { timeline: 4, repaired: 1 }],
    ["cueva", { timeline: 4, "ia-boss": 1 }],
  ];
  for (const [id, flags] of cases) {
    const state = stateWith(flags);
    const map = campaignMap(mapDef(id), state);
    const before = JSON.stringify({ ground: map.ground, legend: map.legend });
    for (const [cx, cy] of [
      [0, 0],
      [0, 96],
      [112, 96],
      [224, 96],
    ] as const) {
      const boxes = render(map, state, cx, cy, 0);
      assertOnlyOnSolid(map, boxes, cx, cy);
      if (cy === 96 && cx === 0) expect(boxes.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify({ ground: map.ground, legend: map.legend })).toBe(before);
  }
});

test("V26: refugio y zona abandonada se distinguen con la misma cámara y el progreso enciende el refugio", () => {
  const cx = 0;
  const cy = 96;
  const humanState = stateWith({ timeline: 4, repaired: 1 });
  const botState = stateWith({ timeline: 4 });
  const closedState = stateWith({ timeline: 1 });
  const human = render(campaignMap(mapDef("futuro"), humanState), humanState, cx, cy, 0);
  const bot = render(campaignMap(mapDef("futuro"), botState), botState, cx, cy, 0);
  const closed = render(campaignMap(mapDef("futuro"), closedState), closedState, cx, cy, 0);
  const warm = new Set(["#ffd27a", "#fff0c0", "#b86a38"]);
  // El refugio (tejas 2..5) solo tiene luz cálida con presencia humana.
  const shelterWarm = human.filter((b) => warm.has(b.color) && b.x >= 32 && b.x + b.w <= 96);
  const warmArea = shelterWarm.reduce((n, b) => n + b.w * b.h, 0);
  expect(warmArea).toBeGreaterThan(60);
  expect(closed.some((b) => warm.has(b.color))).toBe(false);
  expect(bot.some((b) => warm.has(b.color))).toBe(false);
  expect(human.some((b) => b.color === "#7ef0ff")).toBe(true);
  expect(bot.some((b) => b.color === "#ff5c8a")).toBe(true);
  expect(closed.some((b) => b.color === "#7ef0ff" || b.color === "#ff5c8a")).toBe(false);
  // El área abandonada (tejas 6..12) nunca se ilumina en cálido y conserva el cable roto.
  const abandoned = human.filter((b) => b.x >= 96 && b.x < 208);
  expect(abandoned.length).toBeGreaterThan(0);
  expect(abandoned.some((b) => warm.has(b.color))).toBe(false);
  expect(human.some((b) => b.color === "#c07a3a")).toBe(true);
  expect(closed.some((b) => b.color === "#c07a3a")).toBe(true);
  const leafColors = new Set(["#1e4e3a", "#2f7a4f", "#5fb06a", "#9a8f4a"]);
  const leafArea = (list: Box[]) =>
    list.filter((b) => leafColors.has(b.color)).reduce((n, b) => n + b.w * b.h, 0);
  expect(leafArea(closed)).toBeGreaterThan(leafArea(human));
  expect(JSON.stringify(human)).not.toBe(JSON.stringify(closed));
});

test("V26: la cueva también distingue refugio y zona abandonada según el progreso", () => {
  const cx = 0;
  const cy = 64;
  const humanState = stateWith({ timeline: 4, "ia-boss": 1 });
  const botState = stateWith({ timeline: 4 });
  const closedState = stateWith({ timeline: 1 });
  const human = render(campaignMap(mapDef("cueva"), humanState), humanState, cx, cy, 0);
  const bot = render(campaignMap(mapDef("cueva"), botState), botState, cx, cy, 0);
  const closed = render(campaignMap(mapDef("cueva"), closedState), closedState, cx, cy, 0);
  const warm = new Set(["#ffcf7a", "#fff0b8", "#a85a2a"]);
  const shelterWarm = human.filter((b) => warm.has(b.color) && b.x >= 32 && b.x + b.w <= 96);
  const warmArea = shelterWarm.reduce((n, b) => n + b.w * b.h, 0);
  expect(warmArea).toBeGreaterThan(60);
  expect(closed.some((b) => warm.has(b.color))).toBe(false);
  expect(bot.some((b) => warm.has(b.color))).toBe(false);
  expect(human.some((b) => b.color === "#7dffb0")).toBe(true);
  expect(bot.some((b) => b.color === "#ff5c9a")).toBe(true);
  expect(closed.some((b) => b.color === "#7dffb0" || b.color === "#ff5c9a")).toBe(false);
  const leafColors = new Set(["#1a4a44", "#2c7a62", "#62c8a0", "#8a9a5a"]);
  const leafArea = (list: Box[]) =>
    list.filter((b) => leafColors.has(b.color)).reduce((n, b) => n + b.w * b.h, 0);
  expect(leafArea(closed)).toBeGreaterThan(leafArea(human));
  expect(JSON.stringify(human)).not.toBe(JSON.stringify(closed));
});

test("V26: las señales de los márgenes respetan el estado de los racks del mapa", () => {
  const state = stateWith({ timeline: 4, repaired: 1 });
  const base = campaignMap(mapDef("futuro"), state);
  const withRack = (tile: string): MapDef => ({
    ...base,
    legend: { ...base.legend, R: { tile, solid: true } },
  });
  const human = render(withRack("rack-human"), state, 0, 96, 0);
  const bot = render(withRack("rack-bot"), state, 0, 96, 0);
  const off = render(withRack("rack-off"), state, 0, 96, 0);
  const idle = render(withRack("rack"), state, 0, 96, 0);
  expect(human.some((b) => b.color === "#7ef0ff")).toBe(true);
  expect(human.some((b) => b.color === "#ff5c8a")).toBe(false);
  expect(bot.some((b) => b.color === "#ff5c8a")).toBe(true);
  expect(bot.some((b) => b.color === "#7ef0ff")).toBe(false);
  expect(off.some((b) => b.color === "#7ef0ff" || b.color === "#ff5c8a")).toBe(false);
  expect(idle.some((b) => b.color === "#8c96a8")).toBe(true);
  expect(new Set([human, bot, off, idle].map((list) => JSON.stringify(list))).size).toBe(4);
});

test("V26: las rutas de campaignMap eligen la señal del refugio y del panel", () => {
  const cases: [Record<string, number>, string, string[]][] = [
    [{ timeline: 1 }, "#3c4658", ["#7ef0ff", "#ff5c8a"]],
    [{ timeline: 2 }, "#ff5c8a", ["#7ef0ff"]],
    [{ timeline: 2, relay: 1 }, "#7ef0ff", ["#ff5c8a"]],
    [{ timeline: 3 }, "#ff5c8a", ["#7ef0ff"]],
    [{ timeline: 3, repaired: 1 }, "#7ef0ff", ["#ff5c8a"]],
    [{ timeline: 4 }, "#ff5c8a", ["#7ef0ff"]],
  ];
  for (const [flags, expected, forbidden] of cases) {
    const state = stateWith(flags);
    const boxes = render(campaignMap(mapDef("futuro"), state), state, 0, 96, 0);
    expect(boxes.some((b) => b.color === expected)).toBe(true);
    for (const color of forbidden) expect(boxes.some((b) => b.color === color)).toBe(false);
  }
});

test("V26: reducedMotion congela las animaciones de las ruinas", () => {
  const cases: [string, Record<string, number>, number][] = [
    ["futuro", { timeline: 4, repaired: 1 }, 96],
    ["cueva", { timeline: 4, repaired: 1 }, 64],
  ];
  for (const [id, flags, cy] of cases) {
    const stillState = stateWith(flags, true);
    const stillMap = campaignMap(mapDef(id), stillState);
    const a = render(stillMap, stillState, 0, cy, 0.1);
    const b = render(stillMap, stillState, 0, cy, 0.6);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    const liveState = stateWith(flags, false);
    const liveMap = campaignMap(mapDef(id), liveState);
    const c = render(liveMap, liveState, 0, cy, 0.1);
    const d = render(liveMap, liveState, 0, cy, 0.6);
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(d));
  }
});

test("V26: no toca otros mapas y recorta por cámara", () => {
  const state = stateWith({ timeline: 4, repaired: 1 });
  for (const id of ["plaza", "lan", "fin", "oro", "mafia", "nucleo"]) {
    expect(render(campaignMap(mapDef(id), state), state, 0, 0, 0)).toHaveLength(0);
  }
  const map = campaignMap(mapDef("futuro"), state);
  expect(render(map, state, 5000, 5000, 0)).toHaveLength(0);
  expect(render(map, state, -500, -500, 0)).toHaveLength(0);
});
