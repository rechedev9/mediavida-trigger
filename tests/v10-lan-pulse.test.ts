import { expect, spyOn, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";
import { drawLanPulse } from "../src/game/lan-pulse";
import { newGame, type GameState } from "../src/game/state";

type Paint = { x: number; y: number; w: number; h: number; color: string };

type Piece = { tx: number; ty: number; left: number; top: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function recorder() {
  const paints: Paint[] = [];
  const ctx = {
    fillStyle: "#000000",
    fillRect(x: number, y: number, w: number, h: number) {
      paints.push({ x, y, w, h, color: ctx.fillStyle });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, paints };
}

function stateFor(route: 0 | 1 | 2 | 3 | 4, repaired = 0, reduced = false): GameState {
  const state = newGame();
  state.flags.timeline = route;
  if (repaired) state.flags.repaired = 1;
  state.settings.reducedMotion = reduced;
  return state;
}

const LAN = mapDef("lan");

// Filas de cristal de las variantes de V09 en art/src/tiles/lan.ts (10 caracteres).
const ICON_SCREENS = {
  live: ["owwwwwwwwo", "oooooooooo", "oogggggggo", "oooooooooo", "oggggggooo", "oooooooooo"],
  copy: ["oxxxxxxxxo", "oxoowwooxo", "oxxxxxxxxo", "oxooooooxo", "oxowwwwoxo", "oxxxxxxxxo"],
  trace: ["oowwwwoooo", "owoooowooo", "owoooowooo", "oowwwwoooo", "oooooggooo", "ooooooggoo"],
  linked: ["oooggggooo", "oogoooogoo", "ogoooooogo", "owwoooowwo", "owwoooowwo", "oooowgggoo"],
} as const;

function visiblePieces(map: MapDef, cx = 0, cy = 0): Piece[] {
  const pieces: Piece[] = [];
  for (let ty = Math.floor(cy / TILE); ty * TILE < cy + SCREEN_H; ty++) {
    const row = map.ground[ty] ?? "";
    for (let tx = Math.floor(cx / TILE); tx * TILE < cx + SCREEN_W; tx++) {
      if (row[tx] !== "P") continue;
      pieces.push({ tx, ty, left: tx * TILE - cx, top: ty * TILE - cy });
    }
  }
  return pieces;
}

const PIECES = visiblePieces(LAN);

function pieceAt(tx: number, ty: number): Piece {
  const piece = PIECES.find((p) => p.tx === tx && p.ty === ty);
  if (!piece) throw new Error(`No hay monitor visible en ${tx},${ty}`);
  return piece;
}

function localPaints(paints: Paint[], piece: Piece) {
  return paints
    .filter(
      (p) =>
        p.x >= piece.left && p.x < piece.left + TILE && p.y >= piece.top && p.y < piece.top + TILE,
    )
    .map((p) => ({ x: p.x - piece.left, y: p.y - piece.top, color: p.color }));
}

function glassPaints(paints: Paint[], piece: Piece) {
  return localPaints(paints, piece).filter((p) => p.x >= 3 && p.x <= 12 && p.y >= 1 && p.y <= 6);
}

test("V10 LAN: solo actúa en la LAN, es determinista y no consume Math.random", () => {
  const state = stateFor(2);
  const beforeState = structuredClone(state);
  const beforeGround = [...LAN.ground];
  const beforeLegend = structuredClone(LAN.legend);
  const random = spyOn(Math, "random");
  try {
    for (const t of [0, 0.37, 3.2, 9.9]) {
      const other = recorder();
      drawLanPulse(other.ctx, mapDef("plaza"), state, 0, 0, t);
      expect(other.paints).toHaveLength(0);
      const a = recorder();
      const b = recorder();
      drawLanPulse(a.ctx, LAN, state, 0, 0, t);
      drawLanPulse(b.ctx, LAN, state, 0, 0, t);
      expect(a.paints.length).toBeGreaterThan(0);
      expect(a.paints).toEqual(b.paints);
    }
    expect(random).not.toHaveBeenCalled();
  } finally {
    random.mockRestore();
  }
  expect(state).toEqual(beforeState);
  expect(LAN.ground).toEqual(beforeGround);
  expect(LAN.legend).toEqual(beforeLegend);
});

test("V10 LAN: conserva los iconos de V09 y no escribe sobre copy ni sobre el monitor apagado", () => {
  const cases = [
    { route: 1 as const, repaired: 0, screen: null, writes: false, label: "closed" },
    { route: 2 as const, repaired: 0, screen: ICON_SCREENS.live, writes: true, label: "open" },
    { route: 3 as const, repaired: 0, screen: ICON_SCREENS.copy, writes: false, label: "copy" },
    { route: 4 as const, repaired: 0, screen: ICON_SCREENS.trace, writes: true, label: "trace" },
    { route: 0 as const, repaired: 0, screen: null, writes: true, label: "idle" },
    { route: 4 as const, repaired: 1, screen: ICON_SCREENS.linked, writes: true, label: "linked" },
    {
      route: 3 as const,
      repaired: 1,
      screen: ICON_SCREENS.linked,
      writes: true,
      label: "linked-copy",
    },
  ];
  for (const item of cases) {
    const state = stateFor(item.route, item.repaired);
    let wroteInside = false;
    for (let step = 0; step <= 90; step++) {
      const t = step * 0.11;
      const { ctx, paints } = recorder();
      drawLanPulse(ctx, LAN, state, 0, 0, t);
      expect(paints.length).toBeGreaterThan(0);
      for (const paint of paints) {
        expect(paint.w).toBe(1);
        expect(paint.h).toBe(1);
        const piece = PIECES.find(
          (p) =>
            paint.x >= p.left &&
            paint.x < p.left + TILE &&
            paint.y >= p.top &&
            paint.y < p.top + TILE,
        );
        if (!piece) throw new Error(`${item.label}: píxel fuera de un monitor visible`);
        const lx = paint.x - piece.left;
        const ly = paint.y - piece.top;
        if (lx >= 3 && lx <= 12 && ly >= 1 && ly <= 6) {
          if (!item.writes) throw new Error(`${item.label}: pintó dentro del cristal`);
          wroteInside = true;
          if (item.screen) {
            const icon = item.screen[ly - 1]?.[lx - 3];
            expect(icon).toBe("o");
          }
        }
      }
    }
    expect(wroteInside).toBe(item.writes);
  }
});

test("V10 LAN: los puestos vecinos no parpadean ni escriben al unísono", () => {
  const state = stateFor(2);
  const top = visiblePieces(LAN)
    .filter((p) => p.ty === 6)
    .toSorted((a, b) => a.tx - b.tx);
  expect(top.length).toBeGreaterThan(4);
  const times = Array.from({ length: 140 }, (_, i) => i * 0.05);
  const signatures = top.map((piece) =>
    times
      .map((t) => {
        const { ctx, paints } = recorder();
        drawLanPulse(ctx, LAN, state, 0, 0, t);
        return JSON.stringify(localPaints(paints, piece));
      })
      .join("|"),
  );
  for (let i = 0; i < signatures.length - 1; i++) {
    expect(signatures[i]).not.toBe(signatures[i + 1]);
  }
  expect(new Set(signatures).size).toBeGreaterThan(4);
  const [first, second] = top;
  if (!first || !second) throw new Error("Faltan puestos vecinos");
  let ledsDiffer = false;
  for (const t of times) {
    const a = recorder();
    const b = recorder();
    drawLanPulse(a.ctx, LAN, state, 0, 0, t);
    drawLanPulse(b.ctx, LAN, state, 0, 0, t);
    const ledA = localPaints(a.paints, first).find((p) => p.x === 12 && p.y === 7);
    const ledB = localPaints(b.paints, second).find((p) => p.x === 12 && p.y === 7);
    if (ledA?.color !== ledB?.color) ledsDiffer = true;
  }
  expect(ledsDiffer).toBe(true);
});

test("V10 LAN: el PC 07 tiene doble latido propio, escritura escasa y ámbar si sigue desconectado", () => {
  const state = stateFor(2);
  const pc07 = pieceAt(10, 12);
  const neighbor = pieceAt(9, 12);
  let rising = 0;
  let previous = false;
  for (let i = 0; i < 270; i++) {
    const t = i / 100;
    const a = recorder();
    const b = recorder();
    drawLanPulse(a.ctx, LAN, state, 0, 0, t);
    drawLanPulse(b.ctx, LAN, state, 0, 0, t);
    const led = localPaints(a.paints, pc07).find((p) => p.x === 12 && p.y === 7)?.color;
    const other = localPaints(b.paints, neighbor).find((p) => p.x === 12 && p.y === 7)?.color;
    expect(led === "#f88820" || led === "#a84810").toBe(true);
    expect(other).not.toBe("#f88820");
    const on = led === "#f88820";
    if (on && !previous) rising++;
    previous = on;
    expect(glassPaints(a.paints, pc07).length).toBeLessThanOrEqual(2);
  }
  expect(rising).toBe(2);

  const linked = stateFor(4, 1);
  const calm = stateFor(2, 0, true);
  const a = recorder();
  const b = recorder();
  const c = recorder();
  const d = recorder();
  drawLanPulse(a.ctx, LAN, state, 0, 0, 0);
  drawLanPulse(b.ctx, LAN, calm, 0, 0, 0);
  drawLanPulse(c.ctx, LAN, linked, 0, 0, 0.2);
  drawLanPulse(d.ctx, LAN, calm, 0, 0, 4.4);
  const pc07Unlinked = localPaints(a.paints, pc07).find((p) => p.x === 12 && p.y === 7)?.color;
  const pc07Calm = localPaints(b.paints, pc07).find((p) => p.x === 12 && p.y === 7)?.color;
  const pc07Linked = localPaints(c.paints, pc07).find((p) => p.x === 12 && p.y === 7)?.color;
  const pc07CalmLater = localPaints(d.paints, pc07).find((p) => p.x === 12 && p.y === 7)?.color;
  expect(pc07Unlinked).toBe("#a84810");
  expect(pc07Calm).toBe("#f88820");
  expect(pc07CalmLater).toBe("#f88820");
  expect(pc07Linked).toBe("#58e8a8");
});

test("V10 LAN: movimiento reducido congela el fotograma y mantiene la señal de cada estado", () => {
  const cases = [
    { route: 0 as const, repaired: 0, writes: true },
    { route: 1 as const, repaired: 0, writes: false },
    { route: 2 as const, repaired: 0, writes: true },
    { route: 3 as const, repaired: 0, writes: false },
    { route: 4 as const, repaired: 0, writes: true },
    { route: 4 as const, repaired: 1, writes: true },
    { route: 3 as const, repaired: 1, writes: true },
  ];
  for (const item of cases) {
    const calm = stateFor(item.route, item.repaired, true);
    const a = recorder();
    const b = recorder();
    drawLanPulse(a.ctx, LAN, calm, 0, 0, 0);
    drawLanPulse(b.ctx, LAN, calm, 0, 0, 5.25);
    expect(a.paints).toEqual(b.paints);
    expect(a.paints.length).toBeGreaterThan(0);
    const insideGlass = PIECES.some((piece) => glassPaints(a.paints, piece).length > 0);
    expect(insideGlass).toBe(item.writes);

    const moving = stateFor(item.route, item.repaired, false);
    const c = recorder();
    const d = recorder();
    drawLanPulse(c.ctx, LAN, moving, 0, 0, 0);
    drawLanPulse(d.ctx, LAN, moving, 0, 0, 2.7);
    expect(c.paints).not.toEqual(d.paints);
  }
});
