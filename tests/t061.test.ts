import { expect, test } from "bun:test";
import { currentWindowTheme, measureText } from "../src/engine/gfx";
import { drawOrder } from "../src/game/tactics/ribbon";
import type { Match, Unit } from "../src/game/tactics/types";

type Rect = { x: number; y: number; w: number; h: number; color: string };
type TextOp = { text: string; x: number; y: number; color: string };

function isCanvasContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "fillRect" in value;
}

function mockCtx(rects: Rect[], texts: TextOp[]): CanvasRenderingContext2D {
  const ctx = {
    fillStyle: "",
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, color: this.fillStyle });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: this.fillStyle });
    },
  };
  if (!isCanvasContext(ctx)) throw new Error("Contexto de prueba inválido");
  return ctx;
}

function unit(key: string, side: "party" | "enemy", overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    x: 0,
    y: 0,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[], order: string[]): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error("Índice fuera de rango");
  return value;
}

function expectInStrip(rects: Rect[], texts: TextOp[]): void {
  for (const r of rects) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
    expect(r.x + r.w).toBeLessThanOrEqual(256);
    expect(r.y + r.h).toBeLessThanOrEqual(16);
    expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true);
    expect(Number.isInteger(r.w) && Number.isInteger(r.h)).toBe(true);
  }
  for (const t of texts) {
    expect(t.y).toBeGreaterThanOrEqual(0);
    expect(t.y).toBeLessThanOrEqual(16);
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.x + measureText(t.text)).toBeLessThanOrEqual(256);
  }
}

test("T61: tres aliados y cuatro rivales caben en la franja, con foco en el activo y siguiente marcado", () => {
  const units = [
    unit("Nova", "party"),
    unit("Kiro", "party"),
    unit("Lumi", "party"),
    unit("Trol", "enemy"),
    unit("Orco", "enemy"),
    unit("Bruj", "enemy"),
    unit("Lobo", "enemy"),
  ];
  const order = ["Nova", "Trol", "Kiro", "Orco", "Lumi", "Bruj", "Lobo"];
  const rects: Rect[] = [];
  const texts: TextOp[] = [];
  const m = match(units, order);
  const before = JSON.stringify(m);

  drawOrder(mockCtx(rects, texts), m);

  expect(JSON.stringify(m)).toBe(before);
  expect(texts.map((t) => t.text)).toEqual(order);
  expect(new Set(texts.map((t) => t.x)).size).toBe(7);
  for (let i = 1; i < texts.length; i++) {
    expect(at(texts, i).x).toBeGreaterThan(at(texts, i - 1).x);
  }
  expectInStrip(rects, texts);

  // Foco: el activo lleva texto blanco y marco del acento del tema; el siguiente, línea superior.
  const tint = currentWindowTheme().tint;
  expect(at(texts, 0).color).toBe("#ffffff");
  expect(at(texts, 1).color).toBe("#f8f8f8");
  expect(at(texts, 2).color).toBe("#c0b8cc");
  expect(rects.some((r) => r.color === tint && r.y === 1 && r.h === 1)).toBe(true);
  expect(rects.some((r) => r.color === "#a8a0b8" && r.y === 1 && r.h === 1)).toBe(true);

  // Bandos: aliado con barra continua azul; rival con dos bloques rojos.
  expect(rects.filter((r) => r.color === "#60c8f8" && r.w === 2 && r.h === 8)).toHaveLength(3);
  expect(rects.filter((r) => r.color === "#f86868" && r.w === 2 && r.h === 3)).toHaveLength(8);
});

test("T61: los KO y las claves ausentes desaparecen y el primer vivo recibe el foco", () => {
  const units = [
    unit("Cae", "party", { hp: 0 }),
    unit("VivoUno", "party"),
    unit("RivalDos", "enemy"),
    unit("CaeDos", "enemy", { hp: 0 }),
    unit("VivoTres", "party"),
  ];
  const order = ["Cae", "Fantasma", "VivoUno", "RivalDos", "CaeDos", "VivoTres"];
  const rects: Rect[] = [];
  const texts: TextOp[] = [];
  const m = match(units, order);

  drawOrder(mockCtx(rects, texts), m);

  expect(texts.map((t) => t.text)).toEqual(["VivoUno", "RivalDos", "VivoTres"]);
  expect(at(texts, 0).color).toBe("#ffffff");
  expect(texts.some((t) => t.text.includes("Cae") || t.text.includes("Fantasma"))).toBe(false);
  expectInStrip(rects, texts);
});

test("T61: las reservas se señalan con un candado y conservan hueco para el nombre", () => {
  const units = [
    unit("Aria", "party", { reserved: true }),
    unit("Bruno", "enemy"),
    unit("Ciro", "party"),
  ];
  const rects: Rect[] = [];
  const texts: TextOp[] = [];
  const m = match(units, ["Aria", "Bruno", "Ciro"]);

  drawOrder(mockCtx(rects, texts), m);

  const lock = rects.filter((r) => r.color === "#f8d048");
  expect(lock).toHaveLength(2);
  expect(lock.every((r) => r.y >= 4 && r.y + r.h <= 11)).toBe(true);
  expect(texts.map((t) => t.text)).toEqual(["Aria", "Bruno", "Ciro"]);
  expect(at(units, 0).reserved).toBe(true);
  // El candado queda a la derecha del nombre sin tocarlo.
  const lockLeft = Math.min(...lock.map((r) => r.x));
  const name = at(texts, 0);
  expect(name.x + measureText(name.text)).toBeLessThanOrEqual(lockLeft);
  expectInStrip(rects, texts);
});

test("T61: nombres largos se recortan y el exceso de turnos se resume con +N sin salir de la franja", () => {
  const names = Array.from({ length: 12 }, (_, i) => `Personaje${i + 1}`);
  const units = names.map((n, i) => unit(n, i % 2 === 0 ? "party" : "enemy"));
  const rects: Rect[] = [];
  const texts: TextOp[] = [];
  const m = match(units, names);

  drawOrder(mockCtx(rects, texts), m);

  const overflow = texts.find((t) => t.text.startsWith("+"));
  expect(overflow?.text).toBe("+3");
  expect(texts.filter((t) => !t.text.startsWith("+"))).toHaveLength(9);
  for (const t of texts) {
    if (t.text.startsWith("+")) continue;
    expect(t.text.length).toBeGreaterThan(0);
    expect(t.text.length).toBeLessThan("Personaje1".length);
  }
  expectInStrip(rects, texts);

  // Orden vacío o solo con KO: fondo de franja, sin texto ni desbordes.
  const emptyRects: Rect[] = [];
  const emptyTexts: TextOp[] = [];
  drawOrder(
    mockCtx(emptyRects, emptyTexts),
    match([unit("Muerto", "enemy", { hp: 0 })], ["Muerto"]),
  );
  expect(emptyTexts).toEqual([]);
  expect(emptyRects).toEqual([{ x: 0, y: 0, w: 256, h: 16, color: "#120d12" }]);
});
