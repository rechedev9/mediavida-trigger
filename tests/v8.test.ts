import { expect, test } from "bun:test";
import { LAN } from "../art/src/tiles/lan";
import { TILE_KEY } from "../art/src/tiles/key";
import type { TileDef } from "../art/src/types";
import { buildTiles } from "../scripts/art/tiles";
import { validateSprite } from "../scripts/art/sprite";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import { campaignMap } from "../src/data/timeline";
import { isRecord } from "../src/engine/guards";
import { newGame } from "../src/game/state";

const lan = mapDef("lan");

// Colisiones de la LAN antes de la composición de referencia (pared, muebles y props).
const BASELINE_COLLISIONS = [
  "##############################",
  "##############################",
  "#............................#",
  "#.##......................##.#",
  "#.........................##.#",
  "#............................#",
  "#.####.####.........####.###.#",
  "#............................#",
  "#..........................#.#",
  "#.####.####.........####..##.#",
  "#..........................#.#",
  "#............................#",
  "#.####.####.........####.....#",
  "#.........................#..#",
  "#............................#",
  "#............................#",
  "#.##......................##.#",
  "#............................#",
  "#............................#",
  "##############..##############",
];

const NEW_TILES = [
  "floor-pc",
  "bar-floor",
  "stage-step",
  "stage-step-runner",
  "cable-drop",
  "cable-hub",
  "mochila",
] as const;

function tileDef(name: string): TileDef {
  for (const def of LAN.tiles) {
    if (!("kind" in def) && def.name === name) return def;
  }
  throw new Error(`Falta la baldosa ${name}`);
}

function solidOf(name: string): boolean {
  return tileDef(name).solid === true;
}

function collisions(map: MapDef): string[] {
  return map.ground.map((row) =>
    Array.from(row, (char) => {
      const entry = map.legend[char];
      if (!entry) throw new Error(`Celda desconocida ${char} en ${map.id}`);
      return entry.solid || solidOf(entry.tile) ? "#" : ".";
    }).join(""),
  );
}

function legendAt(map: MapDef, x: number, y: number) {
  const char = map.ground[y]?.[x];
  if (char === undefined) throw new Error(`Sin celda en ${x},${y}`);
  const entry = map.legend[char];
  if (!entry) throw new Error(`Sin leyenda para ${char} en ${x},${y}`);
  return entry;
}

function canWalk(from: readonly [number, number], to: readonly [number, number]): boolean {
  const rows = collisions(lan);
  const seen = new Set<string>();
  const queue = [from];
  const [tx, ty] = to;
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [x, y] = next;
    const key = `${x},${y}`;
    if (x === tx && y === ty) return true;
    if (seen.has(key)) continue;
    if (rows[y]?.[x] !== ".") continue;
    seen.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return false;
}

test("V8: las baldosas nuevas compilan en memoria con grillas 16x16 y sin sólidos nuevos", () => {
  const allowed = new Set([".", ...Object.keys(TILE_KEY)]);
  for (const name of NEW_TILES) {
    const def = tileDef(name);
    expect(def.solid).not.toBe(true);
    expect(def.grid).toBeDefined();
    const grid = def.grid ?? [];
    expect(grid).toHaveLength(16);
    for (const row of grid) {
      expect(row).toHaveLength(16);
      for (const char of row) expect(allowed.has(char)).toBe(true);
    }
    const overlay = grid.join("");
    const hasBase = def.base !== undefined;
    expect(overlay.includes(".")).toBe(hasBase);
    expect(overlay.replaceAll(".", "").length).toBeGreaterThan(0);
  }
  for (const [name, base] of [
    ["stage-step", "floor"],
    ["stage-step-runner", "carpet"],
    ["cable-drop", "floor-pc"],
    ["cable-hub", "cable"],
    ["mochila", "floor-pc"],
  ] as const) {
    expect(tileDef(name).base).toBe(base);
  }
  for (const name of ["floor-pc", "bar-floor"]) expect(tileDef(name).base).toBeUndefined();

  const compiled = buildTiles();
  const sprite = compiled.sprites.find((item) => item.id === "lan");
  if (!sprite) throw new Error("No se compiló el tileset de la LAN");
  validateSprite(sprite);
  const raw = compiled.files["public/assets/tiles/lan.tiles.json"];
  if (!raw) throw new Error("Falta lan.tiles.json en memoria");
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || !isRecord(data["tiles"])) throw new Error("lan.tiles.json inválido");
  const tiles = data["tiles"];
  for (const name of NEW_TILES) {
    const entry = tiles[name];
    if (!isRecord(entry)) throw new Error(`Falta ${name} en lan.tiles.json`);
    expect(typeof entry["index"]).toBe("number");
    expect(entry["solid"]).toBe(false);
  }
});

test("V8: escenario, pasillo, barra y puestos quedan separados sin cambiar colisiones", () => {
  const zones = [
    [4, 8, "floor-pc"],
    [19, 9, "floor-pc"],
    [24, 13, "floor-pc"],
    [25, 5, "bar-floor"],
    [26, 7, "bar-floor"],
    [28, 11, "bar-floor"],
    [8, 5, "stage-step"],
    [21, 5, "stage-step"],
    [14, 5, "stage-step-runner"],
    [14, 6, "carpet"],
    [14, 7, "carpet"],
    [12, 15, "carpet"],
    [6, 16, "floor"],
  ] as const;
  for (const [x, y, tile] of zones) {
    expect(legendAt(lan, x, y).tile).toBe(tile);
    expect(legendAt(lan, x, y).solid).toBe(false);
  }
  // El pasillo naranja nace en la entrada, rodea el punto de guardado y sube
  // hasta el escalón del escenario.
  for (let y = 8; y <= 18; y++) {
    for (let x = 12; x <= 17; x++) expect(legendAt(lan, x, y).tile).toBe("carpet");
  }
  for (let y = 6; y <= 7; y++) {
    for (let x = 13; x <= 16; x++) expect(legendAt(lan, x, y).tile).toBe("carpet");
  }
  for (let x = 7; x <= 22; x++) {
    expect(legendAt(lan, x, 5).tile).toBe(x >= 13 && x <= 16 ? "stage-step-runner" : "stage-step");
  }
  for (let x = 7; x <= 22; x++) {
    for (let y = 2; y <= 4; y++) expect(legendAt(lan, x, y).tile).toBe("stage");
  }
  expect(lan.saves).toContainEqual({ x: 16, y: 16 });
  expect(collisions(lan)).toEqual(BASELINE_COLLISIONS);
  expect(canWalk([14, 17], [15, 3])).toBe(true);
  expect(canWalk([14, 17], [16, 16])).toBe(true);
});

test("V8: la última fila compone CRT, silla, cableado y mochila junto al PC 07", () => {
  expect(legendAt(lan, 10, 12)).toEqual({ tile: "desk-pc", solid: true });
  expect(legendAt(lan, 10, 13)).toEqual({ tile: "chair", solid: false });
  expect(legendAt(lan, 11, 12)).toEqual({ tile: "mochila", solid: false });
  expect(legendAt(lan, 11, 13)).toEqual({ tile: "cable-drop", solid: false });
  expect(legendAt(lan, 11, 14)).toEqual({ tile: "cable-hub", solid: false });
  expect(legendAt(lan, 10, 14)).toEqual({ tile: "cable", solid: false });
  expect(lan.ground[12]?.[10]).toBe("P");
  expect(lan.ground[13]?.[10]).toBe("h");
  expect(canWalk([11, 15], [10, 14])).toBe(true);
  expect(canWalk([11, 15], [11, 13])).toBe(true);
});

test("V8: campaignMap conserva PC 07 (P/H), asiento 10,13 y las colisiones de todas las rutas", () => {
  for (const [timeline, repaired] of [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [3, 1],
    [4, 0],
    [4, 1],
  ] as const) {
    const state = newGame();
    state.flags = { ...state.flags, timeline, repaired };
    const map = campaignMap(lan, state);
    expect(map.ground[12]?.[10]).toBe("P");
    expect(map.ground[13]?.[10]).toBe("H");
    expect(map.legend["P"]).toEqual({ tile: "floor", solid: true });
    expect(map.legend["H"]).toEqual({ tile: "floor", solid: false });
    expect(map.ground[12]?.[11]).toBe("m");
    expect(map.ground[14]?.[11]).toBe("c");
    expect(map.legend["m"]).toEqual({ tile: "mochila", solid: false });
    expect(map.legend["c"]).toEqual({ tile: "cable-hub", solid: false });
    expect(collisions(map)).toEqual(BASELINE_COLLISIONS);
  }
});
