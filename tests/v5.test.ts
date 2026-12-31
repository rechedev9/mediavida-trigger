import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { GLYPHS, SPACE_WIDTH, type Glyph } from "../art/src/ui/font";
import { buildUi } from "../scripts/art/ui";
import { isRecord, num, str } from "../src/engine/guards";

const ROOT = join(import.meta.dir, "..");
const CELL_H = 12;

type InMemoryGlyph = { top: number; rows: readonly string[]; advance: number };
type InMemoryFont = ReadonlyMap<string, InMemoryGlyph>;
type Pixel = { x: number; y: number };

function label(char: string): string {
  const cp = char.codePointAt(0) ?? 0;
  return `${char} (U+${cp.toString(16).toUpperCase().padStart(4, "0")})`;
}

/** Métricas equivalentes a build-art y gfx.ts, sin exportar PNG ni JSON. */
function inMemoryFont(glyphs: readonly Glyph[] = GLYPHS): InMemoryFont {
  const map = new Map<string, InMemoryGlyph>();
  map.set(" ", { top: 0, rows: [], advance: SPACE_WIDTH + 1 });
  for (const [char, top, ...rows] of glyphs) {
    if (map.has(char)) throw new Error(`Glifo duplicado: ${label(char)}`);
    const width = Math.max(0, ...rows.map((row) => row.length));
    if (width > 7) throw new Error(`Glifo demasiado ancho: ${label(char)}`);
    if (top < 0 || top + rows.length > CELL_H)
      throw new Error(`Glifo fuera de celda: ${label(char)}`);
    map.set(char, { top, rows, advance: width + 1 });
  }
  return map;
}

function measure(font: InMemoryFont, text: string): number {
  let width = 0;
  for (const char of text) {
    const glyph = font.get(char);
    if (!glyph) throw new Error(`Carácter ausente en la fuente: ${label(char)}`);
    width += glyph.advance;
  }
  return width;
}

function rasterize(font: InMemoryFont, text: string): { width: number; ink: Pixel[] } {
  let x = 0;
  const ink: Pixel[] = [];
  for (const char of text) {
    const glyph = font.get(char);
    if (!glyph) throw new Error(`Carácter ausente en la fuente: ${label(char)}`);
    glyph.rows.forEach((row, rowIndex) => {
      for (let col = 0; col < row.length; col++) {
        if (row[col] === "#") ink.push({ x: x + col, y: glyph.top + rowIndex });
      }
    });
    x += glyph.advance;
  }
  return { width: x, ink };
}

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (entry.name.endsWith(".ts")) files.push(path);
  }
  return files;
}

function literalChars(source: string): Set<string> {
  const chars = new Set<string>();
  const literal = /(['"`])((?:\\.|(?!\1)[^\\])*?)\1/gs;
  for (const match of source.matchAll(literal)) {
    for (const char of match[2] ?? "") chars.add(char);
  }
  return chars;
}

describe("V5 fuente de signos del guion", () => {
  const font = inMemoryFont();

  test("«2005 · Invitado» dibuja el punto medio U+00B7 entre espacios", () => {
    const text = "2005 · Invitado";
    const dot = font.get("·");
    expect(dot).toBeDefined();
    if (!dot) return;
    expect(dot.advance).toBeGreaterThan(1);
    expect(dot.advance).toBeLessThanOrEqual(3);
    expect(dot.rows.some((row) => row.includes("#"))).toBe(true);

    const rendered = rasterize(font, text);
    const dotStart = measure(font, "2005 ");
    const dotEnd = dotStart + dot.advance;
    const dotInk = rasterize(font, "·").ink.length;
    expect(dotInk).toBeGreaterThan(0);
    const cellInk = rendered.ink.filter((p) => p.x >= dotStart && p.x < dotEnd);
    expect(cellInk.length).toBe(dotInk);

    const space = font.get(" ");
    expect(space).toBeDefined();
    if (!space) return;
    const withDot = measure(font, text);
    const withoutDot = measure(font, "2005  Invitado");
    expect(withDot).toBe(withoutDot + dot.advance);
    expect(withDot).toBe(
      measure(font, "2005") + space.advance * 2 + dot.advance + measure(font, "Invitado"),
    );
    expect(dot.top).toBeGreaterThanOrEqual(5);
    expect(dot.top).toBeLessThanOrEqual(7);
  });

  test("las tildes y los signos de apertura siguen visibles", () => {
    const text = "ÁÉÍÓÚáéíóúÑñÜü¿¡«»…";
    for (const char of text) {
      const single = rasterize(font, char);
      expect(single.ink.length).toBeGreaterThan(0);
    }
    for (const sample of ["¿Jugamos mañana?", "¡Técnicas!", "«Mañana también me apunto»"]) {
      expect(rasterize(font, sample).ink.length).toBeGreaterThan(0);
    }
  });

  test("identifica el carácter ausente si se retira un glifo", () => {
    const withoutDot = inMemoryFont(GLYPHS.filter(([char]) => char !== "·"));
    expect(() => rasterize(withoutDot, "2005 · Invitado")).toThrow(
      "Carácter ausente en la fuente: · (U+00B7)",
    );
  });

  test("buildUi() real incluye «·» en la lista del atlas y dibuja su celda", () => {
    const built = buildUi();
    const raw = built.files["public/assets/ui/font.json"];
    expect(raw).toBeDefined();
    if (!raw) return;
    const data: unknown = JSON.parse(raw);
    expect(isRecord(data)).toBe(true);
    if (!isRecord(data)) return;
    const chars = Array.from(str(data["chars"]));
    const rawWidths = data["widths"];
    expect(Array.isArray(rawWidths)).toBe(true);
    if (!Array.isArray(rawWidths)) return;
    const widths = rawWidths.map((width) => num(width, 0));
    const cell = data["cell"];
    expect(Array.isArray(cell)).toBe(true);
    if (!Array.isArray(cell)) return;
    expect(cell).toEqual([8, 12]);

    expect(chars.length).toBe(widths.length);
    expect(new Set(chars).size).toBe(chars.length);
    const dotIndex = chars.indexOf("·");
    expect(dotIndex).toBeGreaterThanOrEqual(0);
    expect(dotIndex).toBe(chars.length - 1);
    expect(widths[dotIndex]).toBe(2);
    expect(chars[dotIndex - 1]).toBe("…");

    const sprite = built.sprites.find((item) => item.id === "font");
    expect(sprite).toBeDefined();
    if (!sprite) return;
    const art = sprite.frames[0]?.cels["art"];
    expect(art).toBeDefined();
    if (!art) return;
    const cols = sprite.width / 8;
    const ox = (dotIndex % cols) * 8;
    const oy = Math.floor(dotIndex / cols) * 12;
    let lit = 0;
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 8; x++) if (art.get([ox + x, oy + y]) !== 0) lit++;
    }
    expect(lit).toBe(1);
    expect(art.get([ox, oy + 6])).toBe(1);
  });

  test("cubre los caracteres de diálogos, objetivos y créditos", () => {
    const origins = new Map<string, string>();
    const used = new Set<string>();
    const files = [...sourceFiles(join(ROOT, "src/data")), ...sourceFiles(join(ROOT, "src/game"))];
    for (const file of files) {
      const rel = relative(ROOT, file).replaceAll("\\", "/");
      for (const char of literalChars(readFileSync(file, "utf8"))) {
        if (char === "\n" || char === "\r" || char === "\t") continue;
        if (!origins.has(char)) origins.set(char, rel);
        used.add(char);
      }
    }
    const missing = [...used]
      .filter((char) => !font.has(char))
      .map((char) => `${label(char)} en ${origins.get(char) ?? "?"}`);
    expect(missing).toEqual([]);
  });
});
