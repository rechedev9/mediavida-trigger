import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import * as npcPairs from "../src/game/npc-pairs";
import * as input from "../src/engine/input";
import { SceneStack } from "../src/engine/scene";
import { TILE, type Tileset } from "../src/engine/tilemap";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { drawLanGuests, LAN_PAIR_SEAT } from "../src/game/lan-guests";
import { drawNpcPairs, PLAZA_PAIR } from "../src/game/npc-pairs";
import { newGame, type GameState } from "../src/game/state";

type Rect = { x: number; y: number; w: number; h: number; fill: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function recorder() {
  const rects: Rect[] = [];
  let fillStyle = "#000000";
  let globalAlpha = 1;
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: string) {
      fillStyle = v;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v: number) {
      globalAlpha = v;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      for (const n of [x, y, w, h]) if (!Number.isInteger(n)) throw new Error("Subpíxel");
      rects.push({ x, y, w, h, fill: fillStyle });
    },
    drawImage() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, rects };
}

const CAMERA = {
  lan: { x: 192, y: 128 },
  plaza: { x: 208, y: 32 },
} as const;

function state(reducedMotion = false, flags: Record<string, number> = {}): GameState {
  const s = newGame();
  s.map = "lan";
  s.settings.reducedMotion = reducedMotion;
  s.flags = { ...flags };
  return s;
}

function render(
  map: MapDef,
  o: {
    t?: number;
    reduced?: boolean;
    talking?: boolean;
    s?: GameState;
    cam?: { x: number; y: number };
  } = {},
) {
  const cam = o.cam ?? CAMERA.lan;
  const { ctx, rects } = recorder();
  const s = o.s ?? state(o.reduced ?? false);
  drawNpcPairs(ctx, map, s, cam.x, cam.y, o.t ?? 0, o.talking ?? false);
  return rects;
}

const signature = (rects: Rect[]) =>
  rects.map((r) => `${r.x},${r.y},${r.w},${r.h},${r.fill}`).join(";");

function inSceneArea(rects: Rect[], mapId: "lan" | "plaza"): boolean {
  const cam = CAMERA[mapId];
  if (mapId === "lan") {
    const x = LAN_PAIR_SEAT.x * TILE - cam.x;
    const y = (LAN_PAIR_SEAT.y + 1) * TILE - 32 - cam.y;
    return rects.every(
      (r) => r.x >= x && r.x + r.w <= x + TILE && r.y >= y && r.y + r.h <= y + TILE * 2,
    );
  }
  const x = 21 * TILE + 8 - cam.x;
  const right = (PLAZA_PAIR.x + 1) * TILE - cam.x;
  const y = (PLAZA_PAIR.y + 1) * TILE - 32 - cam.y;
  const bottom = (PLAZA_PAIR.y + 1) * TILE - cam.y;
  return rects.every((r) => r.x >= x && r.x + r.w <= right && r.y >= y && r.y + r.h <= bottom);
}

test("V61: la pareja de la LAN responde, se interrumpe al hablar y retoma su partida", () => {
  const lan = mapDef("lan");
  const beforeMap = JSON.stringify(lan);
  const s = state();
  const beforeState = JSON.stringify(s);
  const originalRandom = Math.random;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    return originalRandom();
  };
  try {
    const t0 = render(lan, { s, t: 0 });
    expect(t0.length).toBeGreaterThan(0);
    expect(randomCalls).toBe(0);
    expect(signature(render(lan, { s, t: 2.2 }))).not.toBe(signature(t0));
    expect(signature(render(lan, { s, t: 4 }))).not.toBe(signature(t0));
    expect(inSceneArea(t0, "lan")).toBe(true);

    const paused = render(lan, { s, t: 1.3, talking: true });
    expect(paused.length).toBeGreaterThan(0);
    expect(signature(render(lan, { s, t: 4.7, talking: true }))).toBe(signature(paused));
    expect(signature(paused)).not.toBe(signature(render(lan, { s, t: 1.3 })));
    expect(signature(render(lan, { s, t: 1.3 }))).not.toBe(signature(t0));
    // Al cerrar el diálogo vuelve exactamente a la actividad de ese instante.
    expect(signature(render(lan, { s, t: 1.3, talking: false }))).toBe(
      signature(render(lan, { s, t: 1.3 })),
    );

    const still = state(true);
    const fixed = render(lan, { s: still, t: 0 });
    expect(signature(render(lan, { s: still, t: 3.7 }))).toBe(signature(fixed));
    expect(signature(render(lan, { s: still, t: 2, talking: true }))).not.toBe(signature(fixed));
    expect(signature(render(lan, { s: still, t: 6, talking: true }))).toBe(
      signature(render(lan, { s: still, t: 2, talking: true })),
    );
    expect(JSON.stringify(lan)).toBe(beforeMap);
    expect(JSON.stringify(s)).toBe(beforeState);
  } finally {
    Math.random = originalRandom;
  }
});

test("V61: el visitante de la Plaza intercambia consumición y moneda y se pausa al hablar", () => {
  const plaza = mapDef("plaza");
  const beforeMap = JSON.stringify(plaza);
  const s = state(false, { intro: 1 });
  const beforeState = JSON.stringify(s);
  const originalRandom = Math.random;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    return originalRandom();
  };
  try {
    const frames = [0, 1.5, 2.7, 4.2].map((t) => render(plaza, { s, t, cam: CAMERA.plaza }));
    const [first] = frames;
    if (!first) throw new Error("Sin frames de la Plaza");
    for (const rects of frames) {
      expect(rects.length).toBeGreaterThan(0);
      expect(inSceneArea(rects, "plaza")).toBe(true);
      expect(rects.some((r) => r.fill === "#f8f0d8" || r.fill === "#f8c060")).toBe(true);
    }
    expect(randomCalls).toBe(0);
    expect(new Set(frames.map(signature)).size).toBeGreaterThanOrEqual(3);

    const active = render(plaza, { s, t: 0.4, cam: CAMERA.plaza });
    const paused = render(plaza, { s, t: 0.4, talking: true, cam: CAMERA.plaza });
    expect(signature(render(plaza, { s, t: 3.1, talking: true, cam: CAMERA.plaza }))).toBe(
      signature(paused),
    );
    expect(signature(paused)).not.toBe(signature(active));
    expect(signature(active)).not.toBe(signature(first));
    expect(signature(render(plaza, { s, t: 0.4, talking: false, cam: CAMERA.plaza }))).toBe(
      signature(active),
    );

    const still = state(true, { intro: 1 });
    const fixed = render(plaza, { s: still, t: 0, cam: CAMERA.plaza });
    expect(signature(render(plaza, { s: still, t: 5.1, cam: CAMERA.plaza }))).toBe(
      signature(fixed),
    );
    expect(signature(render(plaza, { s: still, t: 2, talking: true, cam: CAMERA.plaza }))).not.toBe(
      signature(fixed),
    );
    expect(JSON.stringify(plaza)).toBe(beforeMap);
    expect(JSON.stringify(s)).toBe(beforeState);
  } finally {
    Math.random = originalRandom;
  }
});

test("V61: solo LAN y Plaza con su ancla; la silla de la pareja no duplica asistente", () => {
  expect(LAN_PAIR_SEAT).toEqual({ x: 20, y: 13 });
  for (const id of ["fin", "oro", "futuro", "nucleo", "cueva", "mafia"]) {
    expect(render(mapDef(id), { s: state() })).toHaveLength(0);
  }
  for (const id of ["lan", "plaza"] as const) {
    const map = mapDef(id);
    const orphan: MapDef = {
      ...map,
      npcs: map.npcs.filter((n) => n.id !== "zh3rox" && n.id !== "vendedor"),
    };
    expect(render(orphan, { s: state(), cam: CAMERA[id] })).toHaveLength(0);
  }
  // La silla reservada por V61 queda fuera de los asistentes de lan-guests.
  const { ctx, rects } = recorder();
  drawLanGuests(ctx, mapDef("lan"), state(), 0, 0, 0);
  const seats = new Set(
    rects.map((r) => `${Math.floor((r.x + 0) / TILE)},${Math.floor((r.y + 0) / TILE)}`),
  );
  expect(rects.length).toBeGreaterThan(0);
  expect(seats.has(`${LAN_PAIR_SEAT.x},${LAN_PAIR_SEAT.y}`)).toBe(false);
  // Las colisiones y posiciones del mapa base siguen intactas.
  expect(mapDef("lan").legend.P?.solid).toBe(true);
  expect(mapDef("lan").npcs.find((n) => n.id === "zh3rox")).toMatchObject({ x: 21, y: 13 });
  expect(mapDef("plaza").npcs.find((n) => n.id === "vendedor")).toMatchObject({ x: 21, y: 7 });
  expect(mapDef("plaza").ground[9]?.[21]).toBe(".");
});

type FieldHelpers = {
  press: () => Promise<void>;
  closeAll: () => Promise<void>;
};

async function withField(
  mapId: "lan" | "plaza",
  x: number,
  y: number,
  flags: Record<string, number>,
  run: (field: FieldScene, helpers: FieldHelpers) => Promise<void> | void,
) {
  const previous = { stack: game.stack, timers: game.timers, state: game.state, time: game.time };
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: mapId,
    image: null,
    size: TILE,
    columns: 16,
    tiles: new Map(),
  } satisfies Tileset);
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  let pressed: input.Button | undefined;
  const was = spyOn(input, "wasPressed").mockImplementation((b) => b === pressed);
  const held = spyOn(input, "isHeld").mockReturnValue(false);
  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    const s = newGame();
    s.flags = { ...flags };
    s.settings.reducedMotion = false;
    game.state = s;
    game.time = 1;
    const field = new FieldScene();
    game.stack.push(field);
    await field["load"]({ map: mapId, x, y, dir: "up" });
    field["banner"] = 0;
    const helpers: FieldHelpers = {
      press: async () => {
        pressed = "confirm";
        field.update(1 / 60);
        pressed = undefined;
        for (let i = 0; i < 6; i++) await Promise.resolve();
      },
      closeAll: async () => {
        for (let i = 0; i < 20 && game.stack.top !== field; i++) {
          const top = game.stack.top;
          if (top) game.stack.finish(top);
          for (let j = 0; j < 6; j++) await Promise.resolve();
        }
        for (let j = 0; j < 6; j++) await Promise.resolve();
      },
    };
    await run(field, helpers);
  } finally {
    load.mockRestore();
    tile.mockRestore();
    was.mockRestore();
    held.mockRestore();
    Object.assign(game, previous);
  }
}

async function interactAndRender(
  mapId: "lan" | "plaza",
  x: number,
  y: number,
  flags: Record<string, number>,
) {
  const calls: { map: string; talking: boolean; time: number; cx: number; cy: number }[] = [];
  const original = npcPairs.drawNpcPairs;
  const spy = spyOn(npcPairs, "drawNpcPairs").mockImplementation((...args) => {
    const [, map, , cx, cy, t, talking] = args;
    calls.push({ map: map.id, talking: talking === true, time: t, cx, cy });
    return original(...args);
  });
  try {
    await withField(mapId, x, y, flags, async (field, { press, closeAll }) => {
      const { ctx } = recorder();
      const action = field["interaction"]();
      expect(action?.label).toBe("Hablar");
      field["drawWorld"](ctx);
      expect(calls.at(-1)).toMatchObject({ map: mapId, talking: false });
      await press();
      expect(game.stack.top).not.toBe(field);
      expect(field["busy"]).toBe(1);
      field["drawWorld"](ctx);
      const during = calls.at(-1);
      expect(during).toMatchObject({ map: mapId, talking: true });
      const fixedTime = game.time;
      await closeAll();
      expect(game.stack.top).toBe(field);
      expect(field["busy"]).toBe(0);
      field["drawWorld"](ctx);
      const after = calls.at(-1);
      expect(after).toMatchObject({ map: mapId, talking: false });
      expect(after?.cx).toBe(during?.cx);
      expect(after?.cy).toBe(during?.cy);
      expect(fixedTime).toBeGreaterThan(0);
      // Una segunda interacción real vuelve a responder y a reanudar.
      await press();
      expect(game.stack.top).not.toBe(field);
      expect(field["busy"]).toBe(1);
      field["drawWorld"](ctx);
      expect(calls.at(-1)).toMatchObject({ map: mapId, talking: true });
      await closeAll();
      expect(game.stack.top).toBe(field);
      expect(field["busy"]).toBe(0);
    });
  } finally {
    spy.mockRestore();
  }
}

test("V61: hablar con zh3rox y con el vendedor interrumpe la escena y la reanuda", async () => {
  await interactAndRender("lan", 21, 14, { "lan-intro": 1 });
  await interactAndRender("plaza", 21, 9, { intro: 1, stiles: 1, tute: 1 });
});
