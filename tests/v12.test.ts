import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";
import { drawLanGuests } from "../src/game/lan-guests";
import { newGame, type GameState } from "../src/game/state";

type Rect = { x: number; y: number; w: number; h: number; fill: string };
type Recorder = { ctx: CanvasRenderingContext2D; rects: Rect[] };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value;
}

function recorder(): Recorder {
  let fillStyle: unknown = "#000000";
  const rects: Rect[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(fillStyle) });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, rects };
}

function state(flags: Record<string, number> = {}, reducedMotion = false): GameState {
  const s = newGame();
  s.map = "lan";
  s.settings.reducedMotion = reducedMotion;
  s.flags = { ...flags };
  return s;
}

function lanMap(s: GameState): MapDef {
  return campaignMap(mapDef("lan"), s);
}

function draw(map: MapDef, s: GameState, cx = 0, cy = 0, t = 0): Rect[] {
  const { ctx, rects } = recorder();
  drawLanGuests(ctx, map, s, cx, cy, t);
  return rects;
}

function signature(rects: Rect[]): string {
  return rects.map((r) => `${r.x},${r.y},${r.w},${r.h},${r.fill}`).join(";");
}

function tilesOf(rects: Rect[], cx = 0, cy = 0): Set<string> {
  return new Set(
    rects.map((r) => `${Math.floor((r.x + cx) / TILE)},${Math.floor((r.y + cy) / TILE)}`),
  );
}

/** Formas distintas por silla, ignorando colores: teclear frente a reaccionar. */
function silhouettes(rects: Rect[]): Set<string> {
  const byTile = new Map<string, string[]>();
  for (const r of rects) {
    const tx = Math.floor(r.x / TILE);
    const ty = Math.floor(r.y / TILE);
    const key = `${tx},${ty}`;
    const list = byTile.get(key) ?? [];
    list.push(`${r.x - tx * TILE},${r.y - ty * TILE},${r.w},${r.h}`);
    byTile.set(key, list);
  }
  return new Set([...byTile.values()].map((list) => list.toSorted().join(";")));
}

test("V12: solo la LAN dibuja asistentes", () => {
  for (const id of ["plaza", "fin", "oro", "futuro", "nucleo", "cueva"]) {
    expect(draw(mapDef(id), state(), 0, 0, 0)).toHaveLength(0);
  }
});

test("V12: puestos libres con CRT, sin P, PC07, NPC ni enemigos", () => {
  const s = state();
  const map = lanMap(s);
  const rects = draw(map, s, 0, 0, 0);
  expect(rects.length).toBeGreaterThan(0);

  const blocked = new Set(["9,10", "10,13"]);
  for (const npc of map.npcs) blocked.add(`${npc.x},${npc.y}`);
  for (const spawn of map.spawns) blocked.add(`${spawn.x},${spawn.y}`);

  const tiles = new Set<string>();
  for (const r of rects) {
    expect(Number.isInteger(r.x)).toBe(true);
    expect(Number.isInteger(r.y)).toBe(true);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(SCREEN_W);
    expect(r.y + r.h).toBeLessThanOrEqual(SCREEN_H);
    const tx = Math.floor(r.x / TILE);
    const ty = Math.floor(r.y / TILE);
    // Cada píxel queda dentro de la celda de su silla, sin invadir la mesa P.
    expect(Math.floor((r.x + r.w - 1) / TILE)).toBe(tx);
    expect(Math.floor((r.y + r.h - 1) / TILE)).toBe(ty);
    const key = `${tx},${ty}`;
    tiles.add(key);
    expect(map.ground[ty]?.charAt(tx)).toBe("h");
    expect(map.ground[ty - 1]?.charAt(tx)).toBe("P");
    expect(blocked.has(key)).toBe(false);
  }
  expect(tiles.size).toBeGreaterThanOrEqual(6);
  expect(tiles.has("9,10")).toBe(false);
  expect(tiles.has("10,13")).toBe(false);
  expect(tiles.has("8,10")).toBe(false);
});

test("V12: coordenadas del mundo y recorte de cámara", () => {
  const s = state();
  const map = lanMap(s);
  const a = draw(map, s, 0, 0, 0.25);
  expect(a.length).toBeGreaterThan(0);

  const shift = 32;
  const b = draw(map, s, shift, 0, 0.25);
  const expected = a.filter((r) => r.x >= shift).map((r) => ({ ...r, x: r.x - shift }));
  expect(b).toEqual(expected);
  expect(draw(map, s, 5000, 0, 0)).toHaveLength(0);
  expect(draw(map, s, 0, 5000, 0)).toHaveLength(0);
});

test("V12: movimiento reducido congela los gestos sin perder las dos conductas", () => {
  const still = state({}, true);
  const map = lanMap(still);
  const a = draw(map, still, 0, 0, 0);
  const b = draw(map, still, 0, 0, 0.37);
  const c = draw(map, still, 0, 0, 2.9);
  expect(a.length).toBeGreaterThan(0);
  expect(b).toEqual(a);
  expect(c).toEqual(a);
  expect(silhouettes(a).size).toBeGreaterThanOrEqual(2);

  const normal = state({}, false);
  const normalMap = lanMap(normal);
  const n0 = draw(normalMap, normal, 0, 0, 0);
  const n1 = draw(normalMap, normal, 0, 0, 0.37);
  expect(n1).not.toEqual(n0);
  expect(silhouettes(n0).size).toBeGreaterThanOrEqual(2);
});

test("V12: reacción distinta antes, después y según la ruta", () => {
  const cases: [string, Record<string, number>][] = [
    ["antes", {}],
    ["cerrado", { "lan-boss": 1, timeline: 1 }],
    ["abierto", { "lan-boss": 1, timeline: 2 }],
    ["copia", { "lan-boss": 1, timeline: 3 }],
    ["investigar", { "lan-boss": 1, timeline: 4 }],
    ["antiguo", { "lan-boss": 1 }],
  ];
  const rendered = cases.map(([name, flags]) => {
    const s = state(flags, true);
    const rects = draw(lanMap(s), s, 0, 0, 0);
    expect(rects.length).toBeGreaterThan(0);
    expect(silhouettes(rects).size).toBeGreaterThanOrEqual(2);
    return { name, sig: signature(rects) };
  });
  for (let i = 0; i < rendered.length; i++) {
    for (let j = i + 1; j < rendered.length; j++) {
      expect(rendered[i]?.sig).not.toBe(rendered[j]?.sig);
    }
  }
  const trace = rendered.find((r) => r.name === "investigar");
  const repaired = state({ "lan-boss": 1, timeline: 4, repaired: 1 }, true);
  const withSignal = draw(lanMap(repaired), repaired, 0, 0, 0);
  expect(signature(withSignal)).not.toBe(trace?.sig);
});

test("V12: respeta P/H, PC07 y sillas sin CRT", () => {
  const s = state({}, true);
  const base = mapDef("lan");
  const baseRects = draw(base, s, 0, 0, 0);
  expect(baseRects.length).toBeGreaterThan(0);
  const baseTiles = tilesOf(baseRects);
  expect(baseTiles.has("9,10")).toBe(false);
  expect(baseTiles.has("10,13")).toBe(false);
  expect(baseTiles.has("8,10")).toBe(false);

  const custom: MapDef = {
    ...base,
    ground: [".........", ".P.P.P.P.", ".h.h.h.H.", "h........"],
    npcs: [],
    spawns: [],
    warps: [],
    chests: [],
    saves: [],
    triggers: [],
  };
  const customRects = draw(custom, s, 0, 0, 0);
  expect(customRects.length).toBeGreaterThan(0);
  const customTiles = tilesOf(customRects);
  for (const key of customTiles) {
    const [x = -1, y = -1] = key.split(",").map(Number);
    expect(custom.ground[y]?.charAt(x)).toBe("h");
    expect(custom.ground[y - 1]?.charAt(x)).toBe("P");
  }
  expect(customTiles.has("7,2")).toBe(false); // H reservada
  expect(customTiles.has("0,3")).toBe(false); // silla sin CRT encima
});

test("V12: determinista y sin efectos sobre el mapa ni el estado", () => {
  const s = state({ "lan-boss": 1, timeline: 2 }, false);
  const map = lanMap(s);
  const beforeState = JSON.stringify(s);
  const beforeMap = JSON.stringify(map);
  const a = draw(map, s, 12, 80, 1.234);
  const b = draw(map, s, 12, 80, 1.234);
  expect(a.length).toBeGreaterThan(0);
  expect(b).toEqual(a);
  expect(JSON.stringify(s)).toBe(beforeState);
  expect(JSON.stringify(map)).toBe(beforeMap);
});
