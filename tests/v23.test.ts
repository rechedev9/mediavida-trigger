import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { TILE } from "../src/engine/tilemap";
import { drawArchive } from "../src/game/archive-art";
import { newGame } from "../src/game/state";

type Rect = { x: number; y: number; w: number; h: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function canvas() {
  const rects: Rect[] = [];
  let fill = "";
  const ctx = {
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: string) {
      fill = value;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, color: fill });
    },
    fillText(): never {
      throw new Error("El archivo no debe usar texto");
    },
    drawImage(): never {
      throw new Error("El archivo no debe usar imágenes externas");
    },
  };
  if (!isContext(ctx)) throw new Error("Lienzo de prueba inválido");
  return { ctx, rects };
}

function scene(route: number) {
  const state = newGame();
  state.flags.timeline = route;
  return { state, map: campaignMap(mapDef("oro"), state) };
}

function draw(route: number, t = 0, reducedMotion = false, cx = 7 * TILE, cy = 8 * TILE) {
  const { state, map } = scene(route);
  state.settings.reducedMotion = reducedMotion;
  const { ctx, rects } = canvas();
  drawArchive(ctx, map, state, cx, cy, t);
  return { rects, map, state, cx, cy };
}

function anchorOf(map: MapDef) {
  const row = map.ground[15] ?? "";
  let reader = -1;
  for (let x = 0; x < row.length; x++) {
    if (map.legend[row[x] ?? ""]?.tile === "disk-reader") reader = x;
  }
  if (reader < 0) throw new Error("Falta el lector en la escena");
  let anchor = reader + 1;
  while (map.legend[row[anchor] ?? ""]?.tile !== "fence") anchor++;
  return { reader, anchor };
}

function bottomPixels(set: Set<string>) {
  return [...set].filter((p) => p.endsWith(",15")).length;
}

function localPixels(rects: Rect[], cx: number, cy: number, anchor: number) {
  const ox = anchor * TILE - cx;
  const oy = 15 * TILE - cy;
  const pixels = new Set<string>();
  for (const r of rects) {
    const lx = r.x - ox;
    const ly = r.y - oy;
    for (let y = ly; y < ly + r.h; y++) {
      for (let x = lx; x < lx + r.w; x++) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(48);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(16);
        pixels.add(`${x},${y}`);
      }
    }
  }
  return pixels;
}

test("V23: la valla de 2011 solo se decora en copia e investigación", () => {
  for (const route of [0, 1, 2]) expect(draw(route).rects).toHaveLength(0);
  for (const id of ["lan", "futuro", "fin", "plaza"] as const) {
    const state = newGame();
    state.flags.timeline = 3;
    const map = campaignMap(mapDef(id), state);
    const { ctx, rects } = canvas();
    drawArchive(ctx, map, state, 0, 0, 0);
    expect(rects).toHaveLength(0);
  }
});

test("V23: la composición ocupa solo valla libre junto al lector sin tapar NPC ni puente", () => {
  for (const route of [3, 4]) {
    const { rects, map, cx, cy } = draw(route);
    const { reader, anchor } = anchorOf(map);
    expect(reader).toBe(20);
    expect(anchor).toBe(route === 3 ? 21 : 22);
    expect(rects.length).toBeGreaterThan(30);
    const before = structuredClone({ ground: map.ground, legend: map.legend });
    const pixels = localPixels(rects, cx, cy, anchor);
    expect(pixels.size).toBeGreaterThan(120);
    expect({ ground: map.ground, legend: map.legend }).toEqual(before);
    for (const r of rects) {
      expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true);
      expect(Number.isInteger(r.w) && Number.isInteger(r.h)).toBe(true);
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
      expect(r.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    // La sonda superior izquierda queda pegada a hda (arriba a la izquierda).
    expect(pixels.has("0,0") || pixels.has("0,1") || pixels.has("1,0")).toBe(true);
    expect(pixels.has("0,1")).toBe(true);
  }
});

test("V23: copia e investigación se distinguen a 1x sin texto y con siluetas propias", () => {
  const copy = draw(3);
  const trace = draw(4);
  const copyAnchor = anchorOf(copy.map).anchor;
  const traceAnchor = anchorOf(trace.map).anchor;
  const a = localPixels(copy.rects, copy.cx, copy.cy, copyAnchor);
  const b = localPixels(trace.rects, trace.cx, trace.cy, traceAnchor);
  let diff = 0;
  for (const p of a) if (!b.has(p)) diff++;
  for (const p of b) if (!a.has(p)) diff++;
  expect(diff).toBeGreaterThan(100);
  expect(bottomPixels(a)).toBeGreaterThan(25);
  expect(bottomPixels(b)).toBeLessThanOrEqual(10);
});

test("V23: movimiento reducido congela el pulso del cable y no altera el resto", () => {
  const frozen0 = draw(4, 0, true).rects;
  const frozen1 = draw(4, 0.5, true).rects;
  const frozen2 = draw(4, 1.3, true).rects;
  expect(frozen0).toEqual(frozen1);
  expect(frozen0).toEqual(frozen2);
  const moving0 = draw(4, 0, false).rects;
  const moving1 = draw(4, 0.5, false).rects;
  expect(moving0).not.toEqual(moving1);
  expect(draw(3, 0, false).rects).toEqual(draw(3, 0.5, false).rects);
});

test("V23: respeta los puestos de V22 en cierre y quedada", () => {
  for (const route of [1, 2]) {
    const { map, state } = scene(route);
    const before = structuredClone({ ground: map.ground, legend: map.legend });
    const { ctx, rects } = canvas();
    drawArchive(ctx, map, state, 0, 0, 0);
    expect(rects).toHaveLength(0);
    expect({ ground: map.ground, legend: map.legend }).toEqual(before);
  }
});
