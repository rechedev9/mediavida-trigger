import { expect, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { drawHelp, HELP_PAGES } from "../src/game/tactics/help";
import { drawOrder } from "../src/game/tactics/ribbon";
import type { Match, Unit } from "../src/game/tactics/types";

type Rect = { x: number; y: number; w: number; h: number; color: string };
type TextCall = { text: string; x: number; y: number; color: string };

function isCanvasContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "fillRect" in value;
}

function helpCtx(rects: Rect[], texts: TextCall[]): CanvasRenderingContext2D {
  const pen: { fillStyle: unknown; font: string; textBaseline: string } = {
    fillStyle: "",
    font: "",
    textBaseline: "",
  };
  const gradient = { addColorStop() {} };
  const ctx = {
    get fillStyle() {
      return pen.fillStyle;
    },
    set fillStyle(value: unknown) {
      pen.fillStyle = value;
    },
    get font() {
      return pen.font;
    },
    set font(value: string) {
      pen.font = value;
    },
    get textBaseline() {
      return pen.textBaseline;
    },
    set textBaseline(value: string) {
      pen.textBaseline = value;
    },
    createLinearGradient: () => gradient,
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({
        x,
        y,
        w,
        h,
        color: typeof pen.fillStyle === "string" ? pen.fillStyle : "",
      });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({
        text,
        x,
        y,
        color: typeof pen.fillStyle === "string" ? pen.fillStyle : "",
      });
    },
  };
  if (!isCanvasContext(ctx)) throw new Error("Contexto de prueba inválido");
  return ctx;
}

function renderHelp(page: number): { rects: Rect[]; texts: TextCall[] } {
  const rects: Rect[] = [];
  const texts: TextCall[] = [];
  drawHelp(helpCtx(rects, texts), page);
  return { rects, texts };
}

function helpLines(page: number): string[] {
  return [...new Set(renderHelp(page).texts.map((call) => call.text))];
}

function helpText(page: number): string {
  return helpLines(page).join(" ").toLowerCase().replace(/\s+/g, " ");
}

function ribbonCtx(rects: Rect[], texts: TextCall[]): CanvasRenderingContext2D {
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

test("UX ayuda: tres páginas anuncian Z avanzar, izquierda/derecha página y X volver", () => {
  expect(HELP_PAGES).toBe(3);
  for (let page = 0; page < HELP_PAGES; page++) {
    const text = helpText(page);
    expect(text).toContain("z: avanzar");
    expect(text).toContain("<- ->: página");
    expect(text).toContain("x o esc: volver");
    expect(text).toContain(`${page + 1}/3`);
  }
});

test("UX ayuda: page 0 explica mover y actuar en el mismo turno", () => {
  const text = helpText(0);
  expect(text).toContain("mover y atacar");
  expect(text).toContain("mismo turno");
  expect(text).toContain("wasd");
  expect(text).toContain("z o enter");
  expect(text).toContain("x o esc");
  expect(text).not.toContain("peligro");
  expect(text).not.toContain("cobertura");
  expect(text).not.toContain("reserva");
  expect(text).not.toContain("fin de turno");
});

test("UX ayuda: page 1 enseña amenaza, cobertura y media fila sin corriente", () => {
  const text = helpText(1);
  expect(text).toContain("peligro y cobertura");
  expect(text).toContain("amenaza");
  expect(text).toContain("mesa");
  expect(text).toContain("cobertura");
  expect(text).toContain("media fila");
  expect(text).not.toContain("reserva");
  expect(text).not.toContain("fin de turno");
});

test("UX ayuda: page 2 explica reserva para STILES, combo y fin explícito", () => {
  const text = helpText(2);
  expect(text).toContain("reserva y fin de turno");
  expect(text).toContain("stiles");
  expect(text).toContain("compañero posterior");
  expect(text).toContain("combo");
  expect(text).toContain("explícito");
  expect(text).not.toContain("peligro");
  expect(text).not.toContain("cobertura");
});

test("UX ayuda: páginas fuera de rango se saturan y todo cabe en 256x224", () => {
  expect(helpLines(-3)).toEqual(helpLines(0));
  expect(helpLines(Number.NaN)).toEqual(helpLines(0));
  expect(helpLines(Number.POSITIVE_INFINITY)).toEqual(helpLines(0));
  expect(helpLines(2.9)).toEqual(helpLines(2));
  expect(helpLines(50)).toEqual(helpLines(HELP_PAGES - 1));

  for (let page = 0; page < HELP_PAGES; page++) {
    const first = renderHelp(page);
    expect(renderHelp(page)).toEqual(first);
    expect(helpLines(page).length).toBeGreaterThanOrEqual(7);
    for (const call of first.texts) {
      expect(call.x).toBeGreaterThanOrEqual(0);
      expect(call.y).toBeGreaterThanOrEqual(0);
      expect(call.x + measureText(call.text)).toBeLessThanOrEqual(SCREEN_W);
      expect(call.y + 8).toBeLessThanOrEqual(SCREEN_H);
    }
    for (const rect of first.rects) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.w).toBeLessThanOrEqual(SCREEN_W);
      expect(rect.y + rect.h).toBeLessThanOrEqual(SCREEN_H);
    }
  }
});

test("UX barra: Tute y Don Verde se leen completos, con alias claros", () => {
  const units = [
    unit("tute", "party", { id: "tute07011988", name: "tute07011988" }),
    unit("stiles", "party", { id: "stiles", name: "STILES" }),
    unit("don", "party", { id: "don_verde", name: "Don_Verde" }),
    unit("rival", "enemy", { name: "Trol" }),
  ];
  const rects: Rect[] = [];
  const texts: TextCall[] = [];
  const m = match(units, ["tute", "rival", "stiles", "don"]);
  const before = JSON.stringify(m);

  drawOrder(ribbonCtx(rects, texts), m);

  expect(JSON.stringify(m)).toBe(before);
  expect(texts.map((t) => t.text)).toEqual(["Tute", "Trol", "STILES", "Don Verde"]);
  expect(texts[0]?.color).toBe("#ffffff");
  expect(texts[1]?.color).toBe("#f8f8f8");
  expect(texts[2]?.color).toBe("#c0b8cc");
});

test("UX barra: conserva colores, tamaños y candado de reserva dentro de 256x16", () => {
  const units = [
    unit("tute", "party", { id: "tute07011988", name: "tute07011988", reserved: true }),
    unit("rival", "enemy", { name: "Trol" }),
    unit("stiles", "party", { id: "stiles", name: "STILES" }),
    unit("don", "party", { id: "don_verde", name: "Don_Verde" }),
  ];
  const rects: Rect[] = [];
  const texts: TextCall[] = [];
  const m = match(units, ["tute", "rival", "stiles", "don"]);
  drawOrder(ribbonCtx(rects, texts), m);

  expect(rects[0]).toEqual({ x: 0, y: 0, w: 256, h: 16, color: "#120d12" });
  const chips = rects.filter((r) => r.y === 1 && r.h === 14 && r.w >= 22);
  expect(chips).toHaveLength(4);
  expect(rects.some((r) => r.color === "#3c2818" && r.y === 1 && r.h === 14)).toBe(true);
  expect(rects.some((r) => r.color === "#261e2c" && r.y === 1 && r.h === 14)).toBe(true);
  expect(rects.filter((r) => r.color === "#60c8f8" && r.w === 2 && r.h === 8)).toHaveLength(3);
  expect(rects.filter((r) => r.color === "#f86868" && r.w === 2 && r.h === 3)).toHaveLength(2);
  const lock = rects.filter((r) => r.color === "#f8d048");
  expect(lock).toHaveLength(2);
  const tute = texts.find((t) => t.text === "Tute");
  expect(tute).toBeDefined();
  if (tute) {
    const lockLeft = Math.min(...lock.map((r) => r.x));
    expect(tute.x + measureText(tute.text)).toBeLessThanOrEqual(lockLeft);
  }
  for (const rect of rects) {
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.w).toBeLessThanOrEqual(256);
    expect(rect.y + rect.h).toBeLessThanOrEqual(16);
  }
  for (const call of texts) {
    expect(call.y).toBeGreaterThanOrEqual(0);
    expect(call.y).toBeLessThanOrEqual(16);
    expect(call.x).toBeGreaterThanOrEqual(0);
    expect(call.x + measureText(call.text)).toBeLessThanOrEqual(256);
  }
});
