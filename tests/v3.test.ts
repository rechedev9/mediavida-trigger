import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { autotile } from "../src/game/autotile";
import { MAPS } from "../src/data/maps/index";

const metalHas = (n: string): boolean => /^metal(-\d)?$/.test(n);

const tiles = (): Set<string> => {
  const raw = readFileSync(`${import.meta.dir}/../public/assets/tiles/futuro.tiles.json`, "utf8");
  return new Set(Object.keys(JSON.parse(raw).tiles));
};

const mapGrid = (map: (typeof MAPS)[string]): string[][] => {
  const legend: Record<string, { tile: string }> = map.legend;
  const fallback = Object.values(legend)[0] ?? { tile: "metal" };
  const width = Math.max(...map.ground.map((r) => Array.from(r).length));
  return map.ground.map((row) => {
    const chars = Array.from(row);
    return Array.from({ length: width }, (_, x) => (legend[chars[x] ?? ""] ?? fallback).tile);
  });
};

describe("V3: distribución de variantes sin sesgo", () => {
  test("la muestra amplia respeta los umbrales del 18 % y del 6 %", () => {
    const side = 300;
    const grid = Array.from({ length: side }, () => Array.from({ length: side }, () => "metal"));
    const out = autotile({ grid, tileset: "oro", has: metalHas });
    const total = side * side;
    let second = 0;
    let third = 0;
    for (const row of out) {
      for (const cell of row) {
        if (cell === "metal-2") second++;
        else if (cell === "metal-3") third++;
      }
    }
    expect(second / total).toBeGreaterThan(0.173);
    expect(second / total).toBeLessThan(0.187);
    expect(third / total).toBeGreaterThan(0.053);
    expect(third / total).toBeLessThan(0.067);
  });

  test("las mismas coordenadas producen el mismo dibujo", () => {
    const grid = Array.from({ length: 40 }, () => Array.from({ length: 40 }, () => "metal"));
    expect(autotile({ grid, tileset: "oro", has: metalHas })).toEqual(
      autotile({ grid, tileset: "oro", has: metalHas }),
    );
  });

  test("2036 (futuro) pasa de 217 a 70 celdas metal-2 sin tocar bordes", () => {
    const map = MAPS.futuro;
    if (!map) throw new Error("Falta el mapa futuro");
    const set = tiles();
    const grid = mapGrid(map);
    const out = autotile({ grid, tileset: "futuro", has: (n) => set.has(n) });
    const noVariants = autotile({
      grid,
      tileset: "futuro",
      has: (n) => set.has(n) && !/-\d$/.test(n),
    });
    let metal2 = 0;
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y] ?? [];
      for (let x = 0; x < row.length; x++) {
        const cell = out[y]?.[x] ?? null;
        if (cell === "metal-2") metal2++;
        else if (!(cell && /-\d$/.test(cell))) expect(cell).toBe(noVariants[y]?.[x] ?? null);
      }
    }
    expect(metal2).toBe(70);
  });
});
