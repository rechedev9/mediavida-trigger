import { expect, test } from "bun:test";
import { FIN } from "../art/src/tiles/fin";
import { TILE_KEY } from "../art/src/tiles/key";

interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function parseHex(value: string): Rgb {
  const n = Number.parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

function linear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// Luminancia relativa: el contraste se mide igual en color que en gris.
function luminance(color: Rgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function colorOf(char: string): Rgb {
  const index = TILE_KEY[char];
  if (index === undefined) throw new Error(`Carácter desconocido: ${char}`);
  const value = FIN.palette[index];
  if (!value) throw new Error(`Falta el color ${index} en la paleta de fin`);
  return parseHex(value);
}

function tileGrid(name: string): readonly string[] {
  for (const tile of FIN.tiles) {
    if ("name" in tile && tile.name === name && tile.grid) return tile.grid;
  }
  throw new Error(`No existe la baldosa ${name}`);
}

const AVAILABLE = [
  "1111111111111113",
  "1w22222222222223",
  "12222oooooo22223",
  "122op3qwwq3po223",
  "12o3qrwwwwrq3o23",
  "1o3qrwwwwwwrq3o3",
  "1oqrwwwwwwwwrqo3",
  "1oqrrrwwwwrrrqo3",
  "1oqrrrwwwwrrrqo3",
  "1oqrrrwwwwrrrqo3",
  "1o3qrrwwwwrrq3o3",
  "12o3qrwwwwrq3o23",
  "122op3wwww3po223",
  "12222oooooo22223",
  "1222222222222223",
  "3333333333333333",
];

test("V27: el candado de 2036 supera 3:1 frente a la losa en gris", () => {
  const locked = tileGrid("pad-locked");
  expect(locked).toHaveLength(16);
  for (const row of locked) expect(row).toHaveLength(16);

  const lockChars = new Set(["o", "h", "w", "p"]);
  const slabChars = new Set(["1", "2", "3"]);
  const directions = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  // A 1× y en gris, cada píxel del candado que toca la losa debe leerse
  // con al menos 3:1. La fila 1 es el brillo de la propia losa, no del candado.
  for (let y = 2; y < locked.length; y++) {
    const row = locked[y];
    if (!row) throw new Error(`Falta la fila ${y}`);
    for (let x = 0; x < row.length; x++) {
      const char = row[x];
      if (!char || !lockChars.has(char)) continue;
      for (const [dx, dy] of directions) {
        const neighbor = locked[y + dy]?.[x + dx];
        if (!neighbor || !slabChars.has(neighbor)) continue;
        expect(contrast(colorOf(char), colorOf(neighbor))).toBeGreaterThanOrEqual(3);
      }
    }
  }

  const slab = colorOf("2");
  for (const char of lockChars) expect(contrast(colorOf(char), slab)).toBeGreaterThanOrEqual(3);
  expect(contrast(colorOf("o"), colorOf("w"))).toBeGreaterThanOrEqual(3);
});

test("V27: el candado mantiene su silueta y la flecha del portal disponible no cambia", () => {
  const locked = tileGrid("pad-locked");
  // Arco, cuerpo blanco y ojo de la cerradura centrados en el sello oscuro.
  expect(locked[3]?.[7]).toBe("w");
  expect(locked[3]?.[8]).toBe("w");
  expect(locked[6]?.[7]).toBe("w");
  expect(locked[8]?.[6]).toBe("w");
  expect(locked[8]?.[7]).toBe("o");
  expect(locked[8]?.[8]).toBe("o");
  expect(locked[8]?.[9]).toBe("w");

  const celdasBlancas = locked
    .join("")
    .split("")
    .filter((char) => char === "w");
  expect(celdasBlancas.length).toBeGreaterThanOrEqual(40);

  expect(tileGrid("pad-ready")).toEqual(AVAILABLE);
  expect(tileGrid("pad-locked")).not.toEqual(AVAILABLE);
});
