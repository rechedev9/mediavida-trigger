import { expect, test } from "bun:test";
import { nucleo } from "../src/data/maps/nucleo";
import { drawNucleo } from "../src/game/nucleo-art";
import { newGame } from "../src/game/state";
import { drawTimeline } from "../src/game/timeline-art";

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

test("V59: una capa por mapa y ruta; la cámara solo desplaza la copia", () => {
  let fills = 0;
  const layers: object[] = [];
  const positions: number[][] = [];
  const ctx = {
    fillStyle: "",
    fillRect() {
      fills++;
    },
    canvas: {
      ownerDocument: {
        createElement() {
          return { getContext: () => ctx };
        },
      },
    },
    drawImage(layer: object, x: number, y: number) {
      layers.push(layer);
      positions.push([x, y]);
    },
  };
  if (!isContext(ctx)) throw new Error("Falta contexto");
  drawNucleo(ctx, nucleo, "open", 40, 2);
  const cold = fills;
  expect(cold).toBeGreaterThan(0);
  drawNucleo(ctx, nucleo, "open", 21, 13);
  expect(fills).toBe(cold);
  expect(positions).toEqual([
    [-40, -2],
    [-21, -13],
  ]);
  drawNucleo(ctx, nucleo, undefined, 40, 2);
  drawNucleo(ctx, { ...nucleo }, "open", 40, 2);
  drawNucleo(ctx, nucleo, "open", 40, 2);
  expect(new Set(layers).size).toBe(3);
  expect(layers[4]).toBe(layers[0]);
});

function render(timeline: number, time = 0, reduced = false, repaired = 0) {
  const state = newGame();
  state.flags = timeline ? { timeline, repaired } : {};
  state.settings.reducedMotion = reduced;
  const before = JSON.stringify(state);
  const pixels = new Map<number, string>();
  const canvas = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      if (![x, y, w, h].every(Number.isInteger)) throw new Error("Subpíxel");
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) pixels.set((y + j) * 320 + x + i, this.fillStyle);
    },
  };
  if (!isContext(canvas)) throw new Error("Falta contexto");
  drawTimeline(canvas, nucleo, state, 0, 0, time);
  expect(JSON.stringify(state)).toBe(before);
  return pixels;
}

test("V59: cinco siluetas distintas y el mismo motivo en CRT y bus", () => {
  const shapes = new Set<string>();
  for (const [id, color] of ["#a090c8", "#f87858", "#68e0b0", "#f8b850", "#68c8f8"].entries()) {
    const frame = render(id);
    function glyph(x: number, y: number) {
      return Array.from({ length: 63 }, (_, i) =>
        frame.get((y + 2 * Math.floor(i / 9)) * 320 + x + 2 * (i % 9)) === color ? "#" : ".",
      ).join("");
    }
    const mark = glyph(75, 8);
    expect(mark).toContain("#");
    expect(glyph(151, 145)).toBe(mark);
    shapes.add(mark);
  }
  expect(shapes.size).toBe(5);
});

test("V59: terminales, guardado y salida conservan todos sus píxeles", () => {
  const frame = render(4, 0, false, 1);
  for (const [key, color] of frame) {
    const x = Math.floor((key % 320) / 16),
      y = Math.floor(key / 320 / 16);
    if ("KD".includes(nucleo.ground[y]?.[x] ?? " ") || (x === 14 && y === 12))
      throw new Error(`Tapado ${x},${y}`);
    if (color === "#080820" && ".-h".includes(nucleo.ground[y]?.[x] ?? " "))
      throw new Error(`Vacío transitable ${x},${y}`);
  }
});

function arrow(id: number, t: number, reduced: boolean, repaired = 0) {
  return render(id, t, reduced, repaired).get(170 * 320 + 53);
}

test("V59: la flecha se detiene con movimiento reducido y conserva sus condiciones", () => {
  expect(arrow(2, 0, false)).toBe("#f88050");
  expect(arrow(2, 0.6, false)).not.toBe("#f88050");
  expect(arrow(2, 0.6, true)).toBe("#f88050");
  expect(arrow(3, 0.6, true, 1)).toBe("#80f8d0");
  expect(arrow(3, 0.6, true)).not.toBe("#80f8d0");
});
