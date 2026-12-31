import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { TILE } from "../src/engine/tilemap";
import { drawArchive } from "../src/game/archive-art";
import { bridgeWaterLayout } from "../src/game/oro-bridge";
import { newGame } from "../src/game/state";

type Rect = { x: number; y: number; w: number; h: number; color: string };
type Pixel = { x: number; y: number; color: string };

// Paleta de la Edad de Oro (art/src/tiles/oro.ts): sin colores ajenos al recurso.
const ORO_PALETTE = new Set([
  "#201810",
  "#b8c850",
  "#889838",
  "#586828",
  "#d09050",
  "#985830",
  "#603018",
  "#e8d0a0",
  "#b89868",
  "#786040",
  "#c84030",
  "#802028",
  "#68a0d0",
  "#305888",
  "#f8f0d8",
]);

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
      throw new Error("El puente no debe usar texto");
    },
    drawImage(): never {
      throw new Error("El puente no debe usar imágenes externas");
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

const CAM = { cx: 120, cy: 128 };

function draw(route: number, t = 0, reducedMotion = false, cx = CAM.cx, cy = CAM.cy) {
  const { state, map } = scene(route);
  state.settings.reducedMotion = reducedMotion;
  const { ctx, rects } = canvas();
  drawArchive(ctx, map, state, cx, cy, t);
  return { rects, map, state, cx, cy };
}

function pixelsOf(rects: Rect[], cx: number, cy: number): Pixel[] {
  const out: Pixel[] = [];
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        out.push({ x: x + cx, y: y + cy, color: r.color });
      }
    }
  }
  return out;
}

function fenceBand(map: MapDef, rects: Rect[], cx: number, cy: number) {
  const row = map.ground[15] ?? "";
  let reader = -1;
  for (let x = 0; x < row.length; x++) {
    if (map.legend[row[x] ?? ""]?.tile === "disk-reader") reader = x;
  }
  let anchor = reader + 1;
  while (map.legend[row[anchor] ?? ""]?.tile !== "fence") anchor++;
  const x0 = anchor * TILE;
  const x1 = x0 + 48;
  const y0 = 15 * TILE;
  const y1 = y0 + 16;
  return rects.filter(
    (r) => r.x + cx >= x0 && r.x + cx + r.w <= x1 && r.y + cy >= y0 && r.y + cy + r.h <= y1,
  );
}

test("V55: el puente de 2011 detecta dos estanques y el hueco transitable", () => {
  const { map } = scene(3);
  const layout = bridgeWaterLayout(map);
  expect(layout).not.toBeNull();
  if (!layout) return;
  expect(layout.ponds).toHaveLength(2);
  expect(layout.bridgeX).toBe(14);
  expect(layout.bridgeW).toBe(2);
  expect(layout.top).toBe(12);
  expect(layout.inner).toEqual([
    { x0: 197, y0: 197, x1: 219, y1: 219 },
    { x0: 261, y0: 197, x1: 283, y1: 219 },
  ]);
  // No inventa puente en otros mapas ni en rutas sin archivo.
  for (const id of ["lan", "futuro", "fin", "plaza"] as const) {
    expect(bridgeWaterLayout(mapDef(id))).toBeNull();
  }
});

test("V55: pilares y reflejos quedan recortados al agua y terminan en la orilla", () => {
  for (const route of [3, 4]) {
    const { rects, map, cx, cy } = draw(route, 0.4, false, 0, 0);
    const layout = bridgeWaterLayout(map);
    if (!layout) throw new Error("Sin puente");
    const pixels = pixelsOf(rects, cx, cy);
    const fence = new Set(
      pixelsOf(fenceBand(map, rects, cx, cy), cx, cy).map((p) => `${p.x},${p.y}`),
    );
    let leftPond = 0;
    let rightPond = 0;
    for (const p of pixels) {
      if (fence.has(`${p.x},${p.y}`)) continue;
      const inLeft = layout.inner[0];
      const inRight = layout.inner[1];
      if (!inLeft || !inRight) throw new Error("Sin estanques");
      const left = p.x >= inLeft.x0 && p.x < inLeft.x1 && p.y >= inLeft.y0 && p.y < inLeft.y1;
      const right = p.x >= inRight.x0 && p.x < inRight.x1 && p.y >= inRight.y0 && p.y < inRight.y1;
      expect(left || right).toBe(true);
      if (left) leftPond++;
      else rightPond++;
    }
    // Pilares y reflejos presentes en ambos estanques.
    expect(leftPond).toBeGreaterThan(80);
    expect(rightPond).toBeGreaterThan(80);
    // Nada invade el tablero del puente ni la orilla exterior.
    for (let y = 12 * TILE; y < 14 * TILE; y++) {
      for (let x = 14 * TILE; x < 16 * TILE; x++) {
        expect(fence.has(`${x},${y}`)).toBe(false);
        const covered = pixels.some((p) => p.x === x && p.y === y);
        expect(covered).toBe(false);
      }
    }
    const maxY = Math.max(...pixels.filter((p) => !fence.has(`${p.x},${p.y}`)).map((p) => p.y));
    expect(maxY).toBe(218);
  }
});

function key(p: Pixel) {
  return `${p.x},${p.y}:${p.color}`;
}

function waterKeys(map: MapDef, rects: Rect[], cx: number, cy: number): Set<string> {
  const layout = bridgeWaterLayout(map);
  if (!layout) throw new Error("Sin puente");
  const inWater = (p: Pixel) =>
    layout.inner.some((r) => p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1);
  return new Set(pixelsOf(rects, cx, cy).filter(inWater).map(key));
}

function stallKeys(map: MapDef, rects: Rect[], cx: number, cy: number): Set<string> {
  return new Set(pixelsOf(fenceBand(map, rects, cx, cy), cx, cy).map(key));
}

test("V55: copia e investigación muestran el mismo puente y pistas distintas congeladas", () => {
  const copy = draw(3, 0, true);
  const trace = draw(4, 0, true);
  const layout = bridgeWaterLayout(copy.map);
  if (!layout) throw new Error("Sin puente");
  const inWater = (p: Pixel) =>
    layout.inner.some((r) => p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1);
  const waterCopy = pixelsOf(copy.rects, copy.cx, copy.cy).filter(inWater);
  const waterTrace = pixelsOf(trace.rects, trace.cx, trace.cy).filter(inWater);
  expect(new Set(waterCopy.map(key))).toEqual(new Set(waterTrace.map(key)));
  // Las pistas de cada ruta se distinguen con la animación detenida.
  const cluesCopy = new Set(
    pixelsOf(fenceBand(copy.map, copy.rects, copy.cx, copy.cy), copy.cx, copy.cy).map(key),
  );
  const cluesTrace = new Set(
    pixelsOf(fenceBand(trace.map, trace.rects, trace.cx, trace.cy), trace.cx, trace.cy).map(key),
  );
  let diff = 0;
  for (const p of cluesCopy) if (!cluesTrace.has(p)) diff++;
  for (const p of cluesTrace) if (!cluesCopy.has(p)) diff++;
  expect(diff).toBeGreaterThan(120);
  // Misma cámara e instante: la diferencia de puente es cero.
  const bridgePixels = (rects: Rect[]) =>
    pixelsOf(rects, copy.cx, copy.cy)
      .filter((p) =>
        layout.inner.some((r) => p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1),
      )
      .map(key)
      .toSorted();
  expect(bridgePixels(copy.rects)).toEqual(bridgePixels(trace.rects));
});

test("V55: movimiento reducido congela agua y puesto; normal anima ambos por separado en cada ruta", () => {
  for (const route of [3, 4]) {
    const frozen = [0, 0.5, 1.3, 7.9].map((t) => draw(route, t, true));
    const [f0, f1, f2, f3] = frozen;
    if (!f0 || !f1 || !f2 || !f3) throw new Error("Sin fotogramas");
    expect(f0.rects).toEqual(f1.rects);
    expect(f0.rects).toEqual(f2.rects);
    expect(f0.rects).toEqual(f3.rects);
    // En reducido, agua y puesto quedan congelados por separado y siguen presentes.
    const waterF0 = waterKeys(f0.map, f0.rects, f0.cx, f0.cy);
    const stallF0 = stallKeys(f0.map, f0.rects, f0.cx, f0.cy);
    expect(waterF0.size).toBeGreaterThan(150);
    expect(stallF0.size).toBeGreaterThan(120);
    expect(waterKeys(f1.map, f1.rects, f1.cx, f1.cy)).toEqual(waterF0);
    expect(stallKeys(f1.map, f1.rects, f1.cx, f1.cy)).toEqual(stallF0);
    expect(waterKeys(f2.map, f2.rects, f2.cx, f2.cy)).toEqual(waterF0);
    expect(stallKeys(f2.map, f2.rects, f2.cx, f2.cy)).toEqual(stallF0);
    // En normal, cada ruta anima agua y puesto independientemente del otro.
    const normal0 = draw(route, 0, false);
    const normal1 = draw(route, 0.5, false);
    const water0 = waterKeys(normal0.map, normal0.rects, normal0.cx, normal0.cy);
    const water1 = waterKeys(normal1.map, normal1.rects, normal1.cx, normal1.cy);
    const stall0 = stallKeys(normal0.map, normal0.rects, normal0.cx, normal0.cy);
    const stall1 = stallKeys(normal1.map, normal1.rects, normal1.cx, normal1.cy);
    expect(water0.size).toBeGreaterThan(150);
    expect(stall0.size).toBeGreaterThan(120);
    expect(water1).not.toEqual(water0);
    expect(stall1).not.toEqual(stall0);
  }
});

test("V55: rutas sin archivo no dibujan puente; mapas y RNG permanecen intactos", () => {
  for (const route of [0, 1, 2]) expect(draw(route, 0.4).rects).toHaveLength(0);
  const before = structuredClone({ ground: mapDef("oro").ground, legend: mapDef("oro").legend });
  const random = Math.random;
  let calls = 0;
  Math.random = () => {
    calls++;
    return 0.5;
  };
  try {
    for (const route of [3, 4]) {
      const { map, state } = scene(route);
      const stateBefore = structuredClone(state.flags);
      const mapBefore = structuredClone({ ground: map.ground, legend: map.legend });
      for (const t of [0, 0.5, 1.7]) {
        const { ctx } = canvas();
        drawArchive(ctx, map, state, CAM.cx, CAM.cy, t);
      }
      expect({ ground: map.ground, legend: map.legend }).toEqual(mapBefore);
      expect(state.flags).toEqual(stateBefore);
    }
  } finally {
    Math.random = random;
  }
  expect(calls).toBe(0);
  expect({ ground: mapDef("oro").ground, legend: mapDef("oro").legend }).toEqual(before);
});

test("V55: los píxeles nuevos usan la paleta de oro, BGR555 y coordenadas enteras", () => {
  for (const route of [3, 4]) {
    for (const reduced of [false, true]) {
      const { rects } = draw(route, 0.8, reduced, 120, 128);
      expect(rects.length).toBeGreaterThan(80);
      for (const r of rects) {
        expect(ORO_PALETTE.has(r.color)).toBe(true);
        expect(parseInt(r.color.slice(1), 16) & 0x070707).toBe(0);
        expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true);
        expect(Number.isInteger(r.w) && Number.isInteger(r.h)).toBe(true);
        expect(r.w).toBeGreaterThan(0);
        expect(r.h).toBeGreaterThan(0);
      }
    }
  }
});
