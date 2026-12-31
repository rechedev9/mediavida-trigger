import { expect, test } from "bun:test";
import { PLAZA } from "../art/src/tiles/plaza";
import { plaza } from "../src/data/maps/plaza";
import { paintPlaza } from "../src/game/plaza-art";
import atlas from "../public/assets/tiles/plaza.tiles.json";

function render(map = plaza) {
  const stamps: [string, number, number][] = [];
  const pixels = new Map<number, string>();
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) pixels.set(j * 480 + i, this.fillStyle);
    },
    clearRect(x: number, y: number, w: number, h: number) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixels.delete(j * 480 + i);
    },
  };
  paintPlaza(ctx, map, (...stamp) => stamps.push(stamp));
  return { stamps, pixels, at: (x: number, y: number) => pixels.get(y * 480 + x) };
}

test("V54 · cada losa de adobe cabe entera en el camino", () => {
  const { pixels, at } = render();
  const fuera = new Set<string>();
  for (const [pos, color] of pixels) {
    if (color !== "#e8b878") continue;
    const col = Math.floor((pos % 480) / 16);
    const row = Math.floor(pos / (480 * 16));
    if (plaza.ground[row]?.[col] !== ":") fuera.add(`${col},${row}`);
  }
  expect([...fuera]).toEqual([]);
  // La losa de x=232 a 241 cruza de columna. Si su extremo cae en piedra,
  // también debe desaparecer la parte izquierda que aún cae en camino.
  expect(at(232, 267)).toBe("#e8b878");
  const ground = plaza.ground.map((line, row) =>
    row === 16 ? `${line.slice(0, 15)}_${line.slice(16)}` : line,
  );
  expect(render({ ...plaza, ground }).at(232, 267)).not.toBe("#e8b878");
});

test("V54 · las palomas y ramas son decoración; sólo la copa central va delante", () => {
  const { stamps } = render();
  for (const name of ["bough", "fruit-bough", "dove", "peck"] as const) {
    expect(atlas.tiles[name].solid).toBe(false);
    expect("over" in atlas.tiles[name]).toBe(false);
    const tile = PLAZA.tiles.find((t) => "name" in t && t.name === name);
    const grid = tile && "grid" in tile ? tile.grid : undefined;
    expect(grid?.length).toBe(16);
    expect(grid?.every((line) => line.length === 16)).toBe(true);
    expect(stamps.some((s) => s[0] === name)).toBe(true);
  }
  expect(atlas.tiles["tree-top"].over).toBe(true);
  expect(plaza.ground[17]?.slice(7, 10)).toBe(",..");
  expect(plaza.ground[18]?.[8]).toBe(".");
  expect(plaza.ground[19]?.[8]).toBe("T");
  const birds = stamps.filter(([name]) => name === "dove" || name === "peck");
  expect(birds.length).toBe(2);
  for (const [, x, y] of birds)
    expect(plaza.ground[Math.floor((y + 12) / 16)]?.[Math.floor((x + 8) / 16)]).toBe("_");
});

test("V54 · desgaste fijo, sombras hacia el sureste y protección de objetos", () => {
  const { at, pixels, stamps } = render();
  const next = render();
  expect(next.stamps).toEqual(stamps);
  expect(next.pixels).toEqual(pixels);
  expect(at(145, 324)).toBe("#18204850");
  expect(at(140, 230)).toBe("#18204850");
  expect(at(238, 266)).toBe("#f0c888");
  expect(at(209, 278)).not.toBe(at(217, 278));
  for (const { x, y } of [...plaza.chests, ...plaza.saves]) {
    for (let i = 0; i < 256; i++)
      expect(at(x * 16 + (i % 16), y * 16 + Math.floor(i / 16))).toBeUndefined();
  }
  expect(at(132, 201)).toBeUndefined();
  expect(at(356, 229)).toBeUndefined();
});
