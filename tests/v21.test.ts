import { expect, test } from "bun:test";
import { TILE_KEY } from "../art/src/tiles/key";
import { PLAZA } from "../art/src/tiles/plaza";
import type { TileDef } from "../art/src/types";
import { mapDef } from "../src/data/maps";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";

// V21: la plaza de 2026 es reconocible por el puesto de feria junto a la fuente.
const plaza = mapDef("plaza");

function tile(name: string): TileDef {
  const found = PLAZA.tiles.find((t): t is TileDef => "name" in t && t.name === name);
  if (!found) throw new Error(`Falta el tile ${name}`);
  return found;
}

function gridOf(name: string): readonly string[] {
  const def = tile(name);
  const grid = def.grid ?? def.frames?.[0];
  if (!grid) throw new Error("Tile sin pixeles");
  return grid;
}

function cellsOf(symbol: string): [number, number][] {
  const cells: [number, number][] = [];
  plaza.ground.forEach((row, y) =>
    Array.from(row).forEach((c, x) => {
      if (c === symbol) cells.push([x, y]);
    }),
  );
  return cells;
}

/** Sólido como lo ve FieldScene: también la celda bajo un toldo. */
function blocked(x: number, y: number): boolean {
  const c = Array.from(plaza.ground[y] ?? "")[x];
  const entry = c ? plaza.legend[c] : undefined;
  const below = Array.from(plaza.ground[y + 1] ?? "")[x];
  return !entry || entry.solid || Boolean(below && plaza.legend[below]?.above);
}

function reachableFrom(x: number, y: number): Set<string> {
  const occupied = new Set([...plaza.npcs, ...plaza.chests].map((e) => `${e.x},${e.y}`));
  const seen = new Set<string>();
  const queue: [number, number][] = [[x, y]];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const key = `${next[0]},${next[1]}`;
    if (seen.has(key) || occupied.has(key) || blocked(next[0], next[1])) continue;
    seen.add(key);
    queue.push(
      [next[0] + 1, next[1]],
      [next[0] - 1, next[1]],
      [next[0], next[1] + 1],
      [next[0], next[1] - 1],
    );
  }
  return seen;
}

function visible(x: number, y: number, camX: number, camY: number): boolean {
  const px = x * TILE;
  const py = y * TILE;
  return px < camX + SCREEN_W && px + TILE > camX && py < camY + SCREEN_H && py + TILE > camY;
}

function entryCamera(tx: number, ty: number) {
  const width = Array.from(plaza.ground[0] ?? "").length * TILE;
  const height = plaza.ground.length * TILE;
  const px = (tx + 0.5) * TILE;
  const py = (ty + 1) * TILE;
  return {
    x: Math.max(0, Math.min(width - SCREEN_W, px - SCREEN_W / 2)),
    y: Math.max(0, Math.min(height - SCREEN_H, py - 16 - SCREEN_H / 2)),
  };
}

test("V21: el puesto junto a la fuente tiene arte propio, legible y distinto del puesto comun", () => {
  expect(PLAZA.palette).toHaveLength(16);
  const awning = tile("fountain-awning");
  const stall = tile("fountain-stall");
  expect(stall.solid).toBe(true);
  expect(awning.over).not.toBe(true);
  for (const def of [awning, stall]) {
    const grid = gridOf(def.name);
    expect(grid).toHaveLength(16);
    for (const row of grid) {
      expect(row).toHaveLength(16);
      for (const ch of row) expect(ch === "." || TILE_KEY[ch] !== undefined).toBe(true);
    }
  }
  const pivot = gridOf("fountain-awning").join("");
  const counter = gridOf("fountain-stall").join("");
  // El toldo y el mostrador comparten el motivo naranja/blanco y el azul de la fuente.
  expect(pivot).toMatch(/[xy]/);
  expect(pivot).toMatch(/[gh]/);
  expect(counter).toMatch(/[gh]/);
  expect(gridOf("fountain-awning")).not.toEqual(gridOf("awning"));
  expect(gridOf("fountain-stall")).not.toEqual(gridOf("counter"));
});

test("V21: el puesto esta pegado a la fuente y se ve desde la entrada inicial y el regreso del Fin", () => {
  expect(plaza.legend.K).toEqual({
    tile: "fountain-stall",
    solid: true,
    above: "fountain-awning",
  });
  const stalls = cellsOf("K");
  const fountain = cellsOf("O");
  expect(stalls).toHaveLength(1);
  expect(fountain).toHaveLength(4);
  const [sx, sy] = stalls[0] ?? [-1, -1];
  const touching = fountain.some(([x, y]) => Math.abs(x - sx) <= 1 && Math.abs(y - sy) <= 1);
  expect(touching).toBe(true);

  // Entrada inicial (estado nuevo) y regreso desde El Fin del Hilo.
  for (const [tx, ty, fullFountain] of [
    [15, 19, false],
    [14, 5, true],
  ] as const) {
    const cam = entryCamera(tx, ty);
    expect(visible(sx, sy, cam.x, cam.y)).toBe(true);
    const seen = fountain.filter(([x, y]) => visible(x, y, cam.x, cam.y));
    expect(seen.length).toBe(fullFountain ? 4 : 2);
  }
});

test("V21: salida, vitrina y puestos mantienen caminos despejados", () => {
  const fromReturn = reachableFrom(14, 5);
  expect(blocked(14, 5)).toBe(false);
  expect(blocked(15, 19)).toBe(false);
  expect(fromReturn.has("15,19")).toBe(true);
  // La vitrina (14,4) se examina desde el aterrizaje del regreso.
  expect(["14,5", "13,4", "15,4", "14,3"].some((key) => fromReturn.has(key))).toBe(true);
  // Las dos puertas de la plaza son alcanzables.
  for (const warp of plaza.warps.filter((w) => w.requires === "nunca")) {
    expect(fromReturn.has(`${warp.x},${warp.y}`)).toBe(true);
  }
  // Todos los mostradores (C y K) tienen al menos una celda de acceso alcanzable.
  for (const symbol of ["C", "K"]) {
    for (const [x, y] of cellsOf(symbol)) {
      const front = [`${x},${y + 1}`, `${x + 1},${y}`, `${x - 1},${y}`, `${x},${y - 1}`];
      expect(front.some((key) => fromReturn.has(key))).toBe(true);
    }
  }
  // Los vendedores se atienden desde delante del mostrador.
  for (const npc of plaza.npcs.filter((n) => n.id === "tute07011988" || n.id === "vendedor")) {
    const near = [-2, -1, 1, 2].some(
      (d) => fromReturn.has(`${npc.x + d},${npc.y}`) || fromReturn.has(`${npc.x},${npc.y + d}`),
    );
    expect(near).toBe(true);
  }
});
