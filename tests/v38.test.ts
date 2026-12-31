import { afterAll, describe, expect, test } from "bun:test";
import { isRecord, num, str } from "../src/engine/guards";
import {
  currentWindowTheme,
  drawWindow,
  LINE_H,
  measureText,
  setWindowTheme,
  WINDOW_BORDER,
  WINDOW_THEMES,
  wrapText,
} from "../src/engine/gfx";
import { game } from "../src/game/game";
import { MenuScene, TARGET_PICKER_RECT } from "../src/game/menu";
import { joinParty, newGame, type GameState } from "../src/game/state";
import { ListMenu } from "../src/game/ui";

type Rgb = { r: number; g: number; b: number };
type Rect = { x: number; y: number; w: number; h: number };
type Stop = { offset: number; color: string };
type Gradient = { x0: number; y0: number; x1: number; y1: number; stops: Stop[] };
type TextCall = { text: string; x: number; y: number; color: string };
type RectCall = Rect & { fill: unknown };

type Recorder = {
  ctx: CanvasRenderingContext2D;
  texts: TextCall[];
  rects: RectCall[];
  gradients: Gradient[];
};

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "createLinearGradient" in value && "fillRect" in value;
}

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
      const gradient: Gradient = { x0, y0, x1, y1, stops: [] };
      gradients.push(gradient);
      return {
        addColorStop(offset: number, color: string) {
          gradient.stops.push({ offset, color });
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
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, texts, rects, gradients };
}

const GLYPHS = loadGlyphs(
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
    const gw = GLYPHS.get(c);
    if (gw === undefined) throw new Error(`glifo ausente: ${c}`);
    w += gw;
  }
  return w;
}

function wrapWithGlyphs(text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next) > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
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

function contrast(a: string, b: string): number {
  const la = luminance(parseHex(a));
  const lb = luminance(parseHex(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function gradientAt(g: Gradient, y: number): string {
  const t = Math.max(0, Math.min(1, (y - g.y0) / (g.y1 - g.y0)));
  const stops = g.stops.toSorted((a, b) => a.offset - b.offset);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) throw new Error("gradiente sin paradas");
  if (t <= first.offset) return first.color;
  if (t >= last.offset) return last.color;
  const ca = parseHex(first.color);
  const cb = parseHex(last.color);
  const local = (t - first.offset) / (last.offset - first.offset);
  const channels = (["r", "g", "b"] as const).map((key) =>
    Math.max(0, Math.min(255, Math.round(ca[key] + (cb[key] - ca[key]) * local))),
  );
  return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function inside(r: Rect, outer: Rect): boolean {
  return (
    r.x >= outer.x &&
    r.y >= outer.y &&
    r.x + r.w <= outer.x + outer.w &&
    r.y + r.h <= outer.y + outer.h
  );
}

function mainTexts(texts: TextCall[], text: string): TextCall[] {
  return texts.filter((t) => t.text === text && t.color !== "#181010");
}

function innerRect(r: Rect): Rect {
  return {
    x: r.x + WINDOW_BORDER,
    y: r.y + WINDOW_BORDER,
    w: r.w - WINDOW_BORDER * 2,
    h: r.h - WINDOW_BORDER * 2,
  };
}

afterAll(() => {
  setWindowTheme(0);
});

const NOTES = [
  "Habla con el Viejo Mod en la LAN.",
  "Busca al troll del escenario.",
  "Visita la Sede al norte.",
  "Saluda a tute en la feria.",
  "Usa la terminal del Núcleo.",
  "Busca a hda en 2011.",
  "Busca la pieza del Banhammer.",
  "Vuelve al Viejo Mod de la LAN.",
  "Pide firmas a Kaos y a hda.",
  "Pide la firma de Kaos.",
  "Pide la firma de hda.",
  "Lleva la lista a Jastro.",
  "Busca a Jastro al noroeste del puente.",
  "Ve a las terminales del norte.",
  "Baja por la trampilla.",
  "Usa el portal de abajo en el Fin.",
  "Entra en la mansión.",
  "Busca a Don_Verde al oeste.",
  "Busca a Cryoned al este.",
  "Viaja a 2011.",
  "Sal por la puerta de abajo.",
  "Luchan los 3 primeros.",
];

const OLD_BLUE_FRAME = new Set([
  "#000000",
  "#080818",
  "#e0e8f8",
  "#9098b8",
  "#485078",
  "#4068c0",
  "#3858b0",
  "#3050a0",
  "#101840",
]);

describe("V38 marco y fondo por tema", () => {
  test("cada tema pinta su fondo, un marco propio y no reserva el acento para el borde", () => {
    const r = { x: 4, y: 4, w: 160, h: 100 };
    const frames: string[][] = [];
    for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
      setWindowTheme(theme);
      const active = WINDOW_THEMES[theme];
      if (!active) throw new Error("tema ausente");
      const rec = makeRecorder();
      drawWindow(rec.ctx, r);
      expect(rec.gradients).toHaveLength(1);
      const grad = rec.gradients[0];
      if (!grad) throw new Error("sin gradiente");
      expect(grad.stops.map((s) => s.color)).toEqual([active.top, active.bottom]);
      const interior = innerRect(r);
      const frame = rec.rects.slice(1);
      expect(frame.length).toBeGreaterThan(0);
      for (const piece of frame) {
        expect(OLD_BLUE_FRAME.has(String(piece.fill))).toBe(false);
        expect(piece.fill).not.toBe(currentWindowTheme().tint);
        expect(overlaps(piece, interior)).toBe(false);
      }
      frames.push(frame.map((piece) => String(piece.fill)));
    }
    expect(new Set(frames.map((f) => f.join(","))).size).toBe(WINDOW_THEMES.length);
    setWindowTheme(0);
  });

  test("todos los textos de menú mantienen 4.5:1 sobre el fondo de cada tema", () => {
    const colors = ["#f8f8f8", "#a8a0b8", "#f8c060", "#f86060", "#60e0f8", "#d4ccd4"];
    for (const theme of WINDOW_THEMES) {
      for (const color of [...colors, theme.tint]) {
        expect(contrast(color, theme.top)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(color, theme.bottom)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("V38 notas y selector de destinatario", () => {
  test("las notas actuales caben en cuatro líneas con las métricas reales", () => {
    for (const note of NOTES) {
      const lines = wrapWithGlyphs(note, 68);
      expect(lines.length).toBeLessThanOrEqual(4);
      for (const line of lines) expect(textWidth(line)).toBeLessThanOrEqual(68);
      expect(wrapText(note, 68).length).toBeLessThanOrEqual(4);
    }
  });

  test("la nota más larga se dibuja dentro del marco sin tocar el borde", () => {
    const note = "Busca a Jastro al noroeste del puente.";
    const scene = new MenuScene();
    for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
      setWindowTheme(theme);
      const rec = makeRecorder();
      scene["drawNote"](rec.ctx, note);
      const lines = rec.texts.filter((t) => t.color === "#f8f8f8");
      expect(lines.map((l) => l.text)).toEqual(wrapText(note, 68).slice(0, 4));
      expect(lines).toHaveLength(4);
      const box = { x: 4, y: 92, w: 84, h: 64 };
      const interior = innerRect(box);
      for (const line of lines) {
        const lineRect = {
          x: line.x,
          y: line.y - 1,
          w: textWidth(line.text),
          h: LINE_H,
        };
        expect(inside(lineRect, interior)).toBe(true);
      }
      const frame = rec.rects.filter((piece) => piece.fill !== rec.rects[0]?.fill);
      for (const piece of frame) {
        for (const line of lines) {
          const lineRect = { x: line.x, y: line.y - 1, w: textWidth(line.text), h: LINE_H };
          expect(overlaps(piece, lineRect)).toBe(false);
        }
      }
    }
    setWindowTheme(0);
  });

  test("la nota de objetivo usa como máximo cuatro líneas y measureText respeta el ancho", () => {
    const longest = NOTES.reduce((a, b) => (textWidth(a) >= textWidth(b) ? a : b));
    const lines = wrapText(longest, 68);
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const line of lines) expect(measureText(line)).toBeLessThanOrEqual(68);
  });

  test("el selector con 1, 3 y 7 miembros contiene nombres, cifras y foco", () => {
    const original = game.state;
    try {
      for (const count of [1, 3, 7]) {
        const state: GameState = newGame();
        for (const id of ["stiles", "tute07011988", "don_verde", "cryoned", "mystee", "xboss"]) {
          if (state.order.length < count) joinParty(state, id);
        }
        game.state = state;
        for (let who = 0; who < count; who++) {
          const scene = new MenuScene();
          scene["mode"] = "who";
          scene["whoFor"] = "item";
          scene["pendingItem"] = "cafe";
          scene["who"] = who;
          const rec = makeRecorder();
          scene.draw(rec.ctx);
          const r = TARGET_PICKER_RECT;
          const interior = innerRect(r);
          const visible = state.order.map((id) => {
            const m = state.members[id];
            if (!m) throw new Error(`Falta ${id}`);
            return { id, name: id === "novato" ? "Novato" : memberLabel(id), hp: String(m.hp) };
          });
          const cursor = { x: r.x + 20 - 17, y: r.y + 6 + who * LINE_H - 3, w: 16, h: 16 };
          expect(inside(cursor, interior)).toBe(true);
          for (const [i, member] of visible.entries()) {
            const y = r.y + 6 + i * LINE_H;
            const nameX = r.x + 20;
            const nameCalls = rec.texts.filter(
              (t) => t.text === member.name && t.x === nameX && t.y === y + 1,
            );
            expect(nameCalls.length).toBeGreaterThan(0);
            const hpRight = r.x + r.w - 8;
            const hpX = hpRight - measureText(member.hp);
            const hpCalls = rec.texts.filter(
              (t) => t.text === member.hp && t.x === hpX && t.y === y + 1,
            );
            expect(hpCalls.length).toBeGreaterThan(0);
            const nameRect = {
              x: nameX,
              y,
              w: measureText(member.name),
              h: LINE_H,
            };
            const hpRect = { x: hpX, y, w: measureText(member.hp), h: LINE_H };
            expect(inside(nameRect, interior)).toBe(true);
            expect(inside(hpRect, interior)).toBe(true);
            expect(overlaps(nameRect, hpRect)).toBe(false);
            const realNameRect = { x: nameX, y, w: textWidth(member.name), h: LINE_H };
            const realHpRect = {
              x: hpRight - textWidth(member.hp),
              y,
              w: textWidth(member.hp),
              h: LINE_H,
            };
            expect(inside(realNameRect, interior)).toBe(true);
            expect(inside(realHpRect, interior)).toBe(true);
            expect(overlaps(realNameRect, realHpRect)).toBe(false);
          }
          const cursorFills = rec.rects.filter(
            (piece) =>
              piece.fill === "#f8f8f8" &&
              piece.y >= r.y &&
              piece.y < r.y + r.h &&
              piece.x >= r.x &&
              piece.x + piece.w <= r.x + r.w,
          );
          expect(cursorFills.length).toBeGreaterThan(0);
        }
      }
    } finally {
      game.state = original;
    }
  });

  test("siete miembros: activos y reservas se distinguen y se leen en todos los temas", () => {
    const original = game.state;
    try {
      const state = newGame();
      for (const id of ["stiles", "tute07011988", "don_verde", "cryoned", "mystee", "xboss"]) {
        joinParty(state, id);
      }
      game.state = state;
      for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
        setWindowTheme(theme);
        const scene = new MenuScene();
        const rec = makeRecorder();
        scene.draw(rec.ctx);
        const partyGradient = rec.gradients.find((g) => g.y0 === 4 && g.y1 === 220);
        if (!partyGradient) throw new Error("sin gradiente de grupo");
        const reserveColor = drawnColor(rec.texts, "Don_Verde");
        const activeColor = drawnColor(rec.texts, "Novato");
        expect(activeColor).toBe("#f8f8f8");
        expect(reserveColor).not.toBe(activeColor);
        for (const [i, name] of [
          "Novato",
          "STILES",
          "tute07011988",
          "Don_Verde",
          "Cryoned",
          "Mystee",
          "xBoSS",
        ].entries()) {
          const color = drawnColor(rec.texts, name);
          const y = 13 + i * 28;
          for (let py = y; py < y + LINE_H; py++) {
            expect(contrast(color, gradientAt(partyGradient, py))).toBeGreaterThanOrEqual(4.5);
          }
        }
        for (const label of ["PV 80/80", "PM 8", "Nv 1"]) {
          const calls = rec.texts.filter((t) => t.text === label && t.color !== "#181010");
          expect(calls.length).toBeGreaterThan(0);
        }
        const goldCalls = rec.texts.filter((t) => t.text === "Nv 1" && t.color !== "#181010");
        expect(goldCalls.length).toBeGreaterThanOrEqual(7);
        const gold = goldCalls[0]?.color ?? "";
        for (let py = 13; py < 13 + LINE_H; py++) {
          expect(contrast(gold, gradientAt(partyGradient, py))).toBeGreaterThanOrEqual(4.5);
        }
      }
    } finally {
      setWindowTheme(0);
      game.state = original;
    }
  });
});

describe("V38 acento sólo en el elemento activo", () => {
  test("ListMenu colorea la fila enfocada con el acento del tema y deja neutras las demás", () => {
    for (let theme = 0; theme < WINDOW_THEMES.length; theme++) {
      setWindowTheme(theme);
      const menu = new ListMenu(
        [
          { label: "Activo", right: "x2" },
          { label: "Otro", right: "x1" },
          { label: "Bloqueado", right: "x0", enabled: false },
          { label: "Extra" },
        ],
        { rows: 3 },
      );
      menu.index = 0;
      const rec = makeRecorder();
      menu.draw(rec.ctx, { x: 4, y: 4, w: 136, h: 52 });
      const accent = currentWindowTheme().tint;
      expect(drawnColor(rec.texts, "Activo")).toBe(accent);
      expect(drawnColor(rec.texts, "Otro")).toBe("#f8f8f8");
      expect(drawnColor(rec.texts, "Bloqueado")).toBe("#d4ccd4");
      const arrow = rec.texts.find((t) => t.text === "v" && t.color !== "#181010");
      expect(arrow).toBeDefined();
      expect(arrow?.color).not.toBe(accent);
      expect(arrow?.color).not.toBe("#f8c060");
    }
    setWindowTheme(0);
  });

  test("sin foco no hay fila acentuada", () => {
    setWindowTheme(0);
    const menu = new ListMenu([{ label: "Activo" }, { label: "Otro" }], { rows: 2 });
    menu.index = 0;
    const rec = makeRecorder();
    menu.draw(rec.ctx, { x: 8, y: 8, w: 120, h: 36 }, false);
    expect(drawnColor(rec.texts, "Activo")).toBe("#f8f8f8");
    expect(drawnColor(rec.texts, "Otro")).toBe("#f8f8f8");
  });
});

function drawnColor(texts: TextCall[], text: string): string {
  const calls = mainTexts(texts, text);
  expect(calls).toHaveLength(1);
  return calls[0]?.color ?? "";
}

function memberLabel(id: string): string {
  const names: Record<string, string> = {
    stiles: "STILES",
    tute07011988: "tute07011988",
    don_verde: "Don_Verde",
    cryoned: "Cryoned",
    mystee: "Mystee",
    xboss: "xBoSS",
  };
  return names[id] ?? id;
}
