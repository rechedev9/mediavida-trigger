import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isRecord, num, str } from "../src/engine/guards";
import { LINE_H, setWindowTheme, WINDOW_THEMES } from "../src/engine/gfx";
import { ListMenu } from "../src/game/ui";

type Rect = { x: number; y: number; w: number; h: number };
type Rgb = { r: number; g: number; b: number };
type Stop = { offset: number; color: string };
type Gradient = { x0: number; y0: number; x1: number; y1: number; stops: Stop[] };
type TextCall = { text: string; x: number; y: number; color: string };
type RectCall = Rect & { fill: unknown };

type Recorder = {
  ctx: Record<string, unknown>;
  texts: TextCall[];
  rects: RectCall[];
  gradients: Gradient[];
};

let active: Recorder | null = null;

function makeRecorder(): Recorder {
  let fillStyle: unknown = "#000000";
  const texts: TextCall[] = [];
  const rects: RectCall[] = [];
  const gradients: Gradient[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    strokeStyle: "",
    lineWidth: 1,
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
      const g: Gradient = { x0, y0, x1, y1, stops: [] };
      gradients.push(g);
      return {
        addColorStop(offset: number, color: string) {
          g.stops.push({ offset, color });
        },
      };
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: fillStyle });
    },
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  return { ctx, texts, rects, gradients };
}

beforeAll(() => {
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => ({ getContext: () => active?.ctx ?? null }),
    },
  });
});

afterAll(() => {
  setWindowTheme(0);
  Reflect.deleteProperty(globalThis, "document");
});

const glyphs = loadGlyphs(
  await Bun.file(new URL("../public/assets/ui/font.json", import.meta.url)).json(),
);

function loadGlyphs(raw: unknown): Map<string, number> {
  if (!isRecord(raw) || !Array.isArray(raw.widths)) throw new Error("Fuente inválida");
  const widths = raw.widths.map((w: unknown) => num(w, 6));
  return new Map(Array.from(str(raw.chars)).map((c, i) => [c, widths[i] ?? 6] as const));
}

function textWidth(text: string): number {
  let w = 0;
  for (const c of text) {
    const gw = glyphs.get(c);
    if (gw === undefined) throw new Error(`glifo ausente: ${c}`);
    w += gw;
  }
  return w;
}

function parseHex(value: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(value);
  if (!m?.[1]) throw new Error(`color inválido: ${value}`);
  const n = Number.parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(c: Rgb): number {
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function gradientAt(g: Gradient, y: number): Rgb {
  const t = Math.max(0, Math.min(1, (y - g.y0) / (g.y1 - g.y0)));
  const stops = g.stops.toSorted((a, b) => a.offset - b.offset);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) throw new Error("gradiente sin paradas");
  if (t <= first.offset) return parseHex(first.color);
  if (t >= last.offset) return parseHex(last.color);
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    if (!a || !b || t > b.offset) continue;
    const local = (t - a.offset) / (b.offset - a.offset);
    const ca = parseHex(a.color);
    const cb = parseHex(b.color);
    return {
      r: Math.round(ca.r + (cb.r - ca.r) * local),
      g: Math.round(ca.g + (cb.g - ca.g) * local),
      b: Math.round(ca.b + (cb.b - ca.b) * local),
    };
  }
  return parseHex(last.color);
}

function drawnColor(texts: TextCall[], text: string): string {
  const calls = texts.filter((t) => t.text === text && t.color !== "#181010");
  expect(calls).toHaveLength(1);
  return calls[0]?.color ?? "";
}

function bbox(rects: RectCall[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function drawMenu(theme: number, menu: ListMenu, rect: Rect): Recorder {
  setWindowTheme(theme);
  const rec = makeRecorder();
  active = rec;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("sin contexto 2D");
  menu.draw(ctx, rect);
  return rec;
}

describe("disabled actions in ListMenu", () => {
  const rect = { x: 4, y: 4, w: 136, h: 52 };
  const items = [
    { label: "Técnica", right: "4", enabled: false },
    { label: "Atacar" },
    { label: "Objeto", right: "2", enabled: false },
  ];

  test("contrast measured over every real window theme", () => {
    const menu = new ListMenu(items, { rows: 3 });
    menu.index = 1;
    try {
      for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
        const rec = drawMenu(theme, menu, rect);
        expect(rec.gradients).toHaveLength(1);
        const grad = rec.gradients[0];
        if (!grad) throw new Error("sin gradiente de ventana");
        expect(grad.stops.length).toBeGreaterThanOrEqual(2);

        for (const row of [0, 2]) {
          const item = items[row];
          if (!item) continue;
          const color = drawnColor(rec.texts, item.label);
          expect(color).not.toBe("#f8f8f8");
          const labelY = rect.y + 6 + row * LINE_H;
          let min = Number.POSITIVE_INFINITY;
          for (let y = labelY; y < labelY + LINE_H; y++) {
            min = Math.min(min, contrast(parseHex(color), gradientAt(grad, y)));
          }
          expect(min).toBeGreaterThanOrEqual(4.5);
        }
      }
    } finally {
      setWindowTheme(0);
    }
  });

  test("secondary marker distinguishes disabled rows in all themes without overlaps", () => {
    const menu = new ListMenu(items, { rows: 3 });
    menu.index = 0;
    try {
      for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
        const rec = drawMenu(theme, menu, rect);
        const disabledColor = drawnColor(rec.texts, "Técnica");
        const enabledColor = drawnColor(rec.texts, "Atacar");
        expect(enabledColor).toBe("#f8f8f8");
        expect(disabledColor).not.toBe(enabledColor);

        const marks = rec.rects.filter((r) => r.fill === disabledColor);
        expect(marks.length).toBeGreaterThan(0);
        const box = bbox(marks);
        const x = rect.x + 20;
        const y = rect.y + 6;
        const colW = Math.floor(rect.w - 24);
        const labelRect = { x, y, w: textWidth("Técnica"), h: LINE_H };
        const cursorRect = { x: x - 17, y: y - 3, w: 16, h: 16 };
        const rightRect = {
          x: x + colW - 8 - textWidth("4"),
          y,
          w: textWidth("4"),
          h: LINE_H,
        };
        expect(overlaps(box, labelRect)).toBe(false);
        expect(overlaps(box, cursorRect)).toBe(false);
        expect(overlaps(box, rightRect)).toBe(false);

        const enabledY = y + LINE_H;
        expect(marks.filter((m) => m.y >= enabledY && m.y < enabledY + LINE_H)).toHaveLength(0);
        const secondDisabledY = y + 2 * LINE_H;
        expect(
          marks.filter((m) => m.y >= secondDisabledY && m.y < secondDisabledY + LINE_H).length,
        ).toBeGreaterThan(0);
      }
    } finally {
      setWindowTheme(0);
    }
  });

  test("long disabled choice keeps marker inside the narrow dialogue selector", () => {
    const label = "Investigar con Mystee";
    const width = textWidth(label) + 30;
    const narrow = { x: 4, y: 60, w: width, h: LINE_H + 12 };
    const menu = new ListMenu([{ label, enabled: false }], { rows: 1 });
    menu.index = 0;
    const rec = drawMenu(0, menu, narrow);
    const color = drawnColor(rec.texts, label);
    const marks = rec.rects.filter((r) => r.fill === color);
    expect(marks.length).toBeGreaterThan(0);
    const box = bbox(marks);
    const x = narrow.x + 20;
    const y = narrow.y + 6;
    expect(overlaps(box, { x, y, w: textWidth(label), h: LINE_H })).toBe(false);
    expect(overlaps(box, { x: x - 17, y: y - 3, w: 16, h: 16 })).toBe(false);
    expect(box.x).toBeGreaterThanOrEqual(narrow.x);
    expect(box.x + box.w).toBeLessThanOrEqual(narrow.x + narrow.w);
  });
});
