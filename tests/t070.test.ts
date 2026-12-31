import { expect, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { drawHelp, HELP_PAGES } from "../src/game/tactics/help";

type Rect = { x: number; y: number; w: number; h: number; color: string };
type TextCall = { text: string; x: number; y: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value && "createLinearGradient" in value;
}

function render(page: number): { rects: Rect[]; texts: TextCall[] } {
  const rects: Rect[] = [];
  const texts: TextCall[] = [];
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
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  drawHelp(ctx, page);
  return { rects, texts };
}

function linesOf(page: number): string[] {
  return [...new Set(render(page).texts.map((call) => call.text))];
}

function textOf(page: number): string {
  return linesOf(page).join(" ").toLowerCase().replace(/\s+/g, " ");
}

test("T70: hay tres páginas y todas dibujan la superposición de 256×224 con ventana", () => {
  expect(HELP_PAGES).toBe(3);
  for (let page = 0; page < HELP_PAGES; page++) {
    const { rects, texts } = render(page);
    expect(rects[0]).toEqual({
      x: 0,
      y: 0,
      w: SCREEN_W,
      h: SCREEN_H,
      color: "rgba(8,8,24,0.55)",
    });
    expect(rects.some((r) => r.x === 8 && r.y === 8 && r.w === 240 && r.h === 208)).toBe(true);
    expect(texts.length).toBeGreaterThan(0);
    expect(linesOf(page)).toContain(`${page + 1}/3`);
    expect(linesOf(page)).toContain("X o Esc: volver");
  }
});

test("T70: la página 0 presenta primero movimiento y ataque con flechas, confirmar y cancelar", () => {
  const text = textOf(0);
  expect(text).toContain("mover y atacar");
  for (const word of ["flechas", "orden", "casilla", "confirmar", "cancelar", "atacar"]) {
    expect(text).toContain(word);
  }
  expect(text).toContain("wasd");
  expect(text).toContain("z o enter");
  expect(text).toContain("x o esc");
  for (const later of ["peligro", "cobertura", "reserva", "fin de turno"]) {
    expect(text).not.toContain(later);
  }
});

test("T70: la página 1 enseña peligro y cobertura, sin adelantar la reserva", () => {
  const text = textOf(1);
  expect(text).toContain("peligro y cobertura");
  expect(text).toContain("peligro");
  expect(text).toContain("cobertura");
  expect(text).toContain("mesa");
  expect(text).toContain("2/3");
  expect(text).not.toContain("reserva");
  expect(text).not.toContain("fin de turno");
});

test("T70: la página 2 enseña la reserva para un compañero posterior y el fin explícito", () => {
  const text = textOf(2);
  expect(text).toContain("reserva y fin de turno");
  expect(text).toContain("reserva");
  expect(text).toContain("compañero posterior");
  expect(text).toContain("explícito");
  expect(text).toContain("3/3");
  expect(text).not.toContain("peligro");
  expect(text).not.toContain("cobertura");
});

test("T70: páginas fuera de rango se saturan sin romper ni cambiar de contenido", () => {
  expect(linesOf(-4)).toEqual(linesOf(0));
  expect(linesOf(Number.NaN)).toEqual(linesOf(0));
  expect(linesOf(Number.POSITIVE_INFINITY)).toEqual(linesOf(0));
  expect(linesOf(1.9)).toEqual(linesOf(1));
  expect(linesOf(HELP_PAGES)).toEqual(linesOf(HELP_PAGES - 1));
  expect(linesOf(99)).toEqual(linesOf(HELP_PAGES - 1));
});

test("T70: dibujar es determinista y todo el texto y los rectángulos caben en pantalla", () => {
  for (let page = 0; page < HELP_PAGES; page++) {
    const first = render(page);
    const second = render(page);
    expect(second).toEqual(first);
    expect(linesOf(page).length).toBeGreaterThanOrEqual(6);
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
