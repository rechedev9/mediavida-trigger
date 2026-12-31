import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { TILE } from "../src/engine/tilemap";
import { drawArchive } from "../src/game/archive-art";
import { bridgeWaterLayout } from "../src/game/oro-bridge";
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

function localPixels(map: MapDef, rects: Rect[], cx: number, cy: number, anchor: number) {
  const ox = anchor * TILE - cx;
  const oy = 15 * TILE - cy;
  const water = bridgeWaterLayout(map)?.inner ?? [];
  const pixels = new Set<string>();
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const wx = x + cx;
        const wy = y + cy;
        // V55: solo se excluye el agua autorizada del puente; cualquier otro píxel
        // fuera de la valla (incluido un intruso sobre un NPC) debe fallar.
        if (water.some((w) => wx >= w.x0 && wx < w.x1 && wy >= w.y0 && wy < w.y1)) continue;
        const lx = x - ox;
        const ly = y - oy;
        expect(lx).toBeGreaterThanOrEqual(0);
        expect(lx).toBeLessThan(48);
        expect(ly).toBeGreaterThanOrEqual(0);
        expect(ly).toBeLessThan(16);
        pixels.add(`${lx},${ly}`);
      }
    }
  }
  return pixels;
}

type NpcBox = { id: string; x: number; y: number; w: number; h: number };

/** Caja del sprite 16x32 con los pies en su casilla (fotograma idle t=0). */
function npcBoxes(map: MapDef, state: ReturnType<typeof newGame>): NpcBox[] {
  const boxes: NpcBox[] = [];
  for (const npc of map.npcs) {
    if (!npc.sprite) continue;
    if (npc.hideIf && state.flags[npc.hideIf]) continue;
    if (npc.showIf && !state.flags[npc.showIf]) continue;
    boxes.push({
      id: npc.id,
      x: npc.x * TILE + TILE / 2 - 8,
      y: npc.y * TILE + TILE - 32,
      w: 16,
      h: 32,
    });
  }
  return boxes;
}

function npcIntrusions(rects: Rect[], cx: number, cy: number, boxes: NpcBox[]): Set<string> {
  const found = new Set<string>();
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const wx = x + cx;
        const wy = y + cy;
        for (const box of boxes) {
          if (wx >= box.x && wx < box.x + box.w && wy >= box.y && wy < box.y + box.h) {
            found.add(`${box.id}:${wx},${wy}`);
          }
        }
      }
    }
  }
  return found;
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
    const { rects, map, state, cx, cy } = draw(route);
    const { reader, anchor } = anchorOf(map);
    expect(reader).toBe(20);
    expect(anchor).toBe(route === 3 ? 21 : 22);
    expect(rects.length).toBeGreaterThan(30);
    const before = structuredClone({ ground: map.ground, legend: map.legend });
    const pixels = localPixels(map, rects, cx, cy, anchor);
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
    // A t=0 ningún píxel dibujado pisa el sprite de un NPC (hda va justo al lado).
    const boxes = npcBoxes(map, state);
    const hda = boxes.find((b) => b.id === "hda");
    if (!hda) throw new Error("Falta hda en la escena");
    expect([...npcIntrusions(rects, cx, cy, boxes)]).toEqual([]);
    // El detector sí atrapa un píxel intruso plantado sobre hda a t=0.
    const intruder = [{ x: hda.x + 4 - cx, y: hda.y + 28 - cy, w: 1, h: 1, color: "#201810" }];
    expect(npcIntrusions(intruder, cx, cy, boxes)).toEqual(
      new Set([`hda:${hda.x + 4},${hda.y + 28}`]),
    );
  }
});

test("V23: copia e investigación se distinguen a 1x sin texto y con siluetas propias", () => {
  const copy = draw(3);
  const trace = draw(4);
  const copyAnchor = anchorOf(copy.map).anchor;
  const traceAnchor = anchorOf(trace.map).anchor;
  const a = localPixels(copy.map, copy.rects, copy.cx, copy.cy, copyAnchor);
  const b = localPixels(trace.map, trace.rects, trace.cx, trace.cy, traceAnchor);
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
  // V55 da actividad al puesto de copia y ondas al agua; en reducido queda todo fijo.
  expect(draw(3, 0, true).rects).toEqual(draw(3, 0.5, true).rects);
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
