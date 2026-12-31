import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  currentWindowTheme,
  measureText,
  setWindowTheme,
  WINDOW_THEMES,
  type WindowTheme,
} from "../src/engine/gfx";
import { BattleScene, GUARD_COLOR } from "../src/game/battle";
import { game } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const BOX = { x: 4, y: 164, w: 172, h: 56 };
const BAR = { x: BOX.x + 145, yOffset: 4, w: 21 };
const BACK = "#685878";
const CAP = "#f8f8f8";
const PARTIAL = "#58a0f8";
const FULL = "#f8c040";

type Gradient = { stops: [number, string][] };
type Fill = string | Gradient;
type Rect = { x: number; y: number; w: number; h: number };
type RectCall = Rect & { fill: Fill };
type TextCall = { text: string; x: number; y: number; color: string };

let active: ReturnType<typeof makeRecorder> | null = null;

function makeRecorder() {
  let fillStyle: Fill = "#000000";
  const rects: RectCall[] = [];
  const texts: TextCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: Fill) {
      fillStyle = v;
    },
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    strokeStyle: "",
    lineWidth: 1,
    createLinearGradient() {
      const g: Gradient & { addColorStop(offset: number, color: string): void } = {
        stops: [],
        addColorStop(offset: number, color: string) {
          g.stops.push([offset, color]);
        },
      };
      return g;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      if (w > 0 && h > 0) rects.push({ x, y, w, h, fill: fillStyle });
    },
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: typeof fillStyle === "string" ? fillStyle : "#000000" });
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  return { ctx, rects, texts };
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
  Reflect.deleteProperty(globalThis, "document");
});

function setup(ids: string[] = ["novato", "tute07011988", "stiles"]) {
  const previous = game.state;
  const previousTheme = currentWindowTheme();
  const previousIndex = WINDOW_THEMES.findIndex((t) => t.name === previousTheme.name);
  game.state = newGame();
  for (const id of ids) {
    if (id !== "novato") joinParty(game.state, id);
  }
  const scene = new BattleScene({ encounter: { enemies: [] }, backdrop: () => {} });
  return {
    scene,
    party: scene["party"],
    restore: () => {
      game.timers.clear();
      game.state = previous;
      setWindowTheme(previousIndex);
    },
  };
}

function drawStatus(scene: BattleScene) {
  const rec = makeRecorder();
  active = rec;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Sin contexto 2D");
  scene["drawStatus"](ctx);
  active = null;
  return rec;
}

function rowY(i: number): number {
  return BOX.y + 8 + i * 14;
}

function guardRects(rec: ReturnType<typeof makeRecorder>, y: number) {
  return rec.rects.filter((r) => r.fill === GUARD_COLOR && r.y >= y && r.y < y + 12);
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

function mixHex(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const channel = (shift: number): number => {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    return Math.round(ca + (cb - ca) * t);
  };
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => {
    const v = ((n >> shift) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function themeBg(theme: WindowTheme, y: number): string {
  const t = Math.max(0, Math.min(1, (y - BOX.y) / BOX.h));
  return mixHex(theme.top, theme.bottom, t);
}

function resolveFill(fill: Fill, r: RectCall, y: number): string {
  if (typeof fill === "string") return fill;
  const stops = fill.stops.toSorted((a, b) => a[0] - b[0]);
  const first = stops[0];
  if (!first) return "#000000";
  const t = Math.max(0, Math.min(1, (y + 0.5 - r.y) / r.h));
  let prev = first;
  for (const stop of stops) {
    if (stop[0] <= t) prev = stop;
  }
  const next = stops.find((s) => s[0] >= t) ?? prev;
  const span = next[0] - prev[0];
  return mixHex(prev[1], next[1], span === 0 ? 0 : (t - prev[0]) / span);
}

function rasterize(rec: ReturnType<typeof makeRecorder>, region: Rect) {
  const pixels = new Map<string, string>();
  for (const r of rec.rects) {
    const x0 = Math.max(region.x, r.x);
    const x1 = Math.min(region.x + region.w, r.x + r.w);
    const y0 = Math.max(region.y, r.y);
    const y1 = Math.min(region.y + region.h, r.y + r.h);
    for (let y = y0; y < y1; y++) {
      const color = resolveFill(r.fill, r, y);
      for (let x = x0; x < x1; x++) pixels.set(`${x},${y}`, color);
    }
  }
  return {
    get(x: number, y: number): string | undefined {
      return pixels.get(`${x},${y}`);
    },
    signature(): string {
      const out: string[] = [];
      for (let y = region.y; y < region.y + region.h; y++) {
        for (let x = region.x; x < region.x + region.w; x++)
          out.push(pixels.get(`${x},${y}`) ?? "-");
      }
      return out.join("|");
    },
  };
}

test("V31: el canal ATB distingue vacío, parcial y lleno a 1x en los cuatro temas", () => {
  const { scene, party, restore } = setup();
  try {
    const values = [0, 0.5, 1];
    party.forEach((f, i) => {
      f.atb = values[i] ?? 0;
      f.hp = 999;
      f.mp = 99;
    });
    for (const [themeIndex, theme] of WINDOW_THEMES.entries()) {
      setWindowTheme(themeIndex);
      const rec = drawStatus(scene);
      const signatures = new Set<string>();
      party.forEach((f, i) => {
        const y = rowY(i) + BAR.yOffset;
        const view = rasterize(rec, {
          x: BAR.x - 1,
          y: y - 1,
          w: BAR.w + 2,
          h: 5,
        });
        const signature = view.signature();
        expect(signatures.has(signature)).toBe(false);
        signatures.add(signature);

        for (let dy = 0; dy < 5; dy++) {
          expect(view.get(BAR.x - 1, y - 1 + dy)).toBe(CAP);
          expect(view.get(BAR.x + BAR.w, y - 1 + dy)).toBe(CAP);
        }
        const fillW = Math.round(BAR.w * f.atb);
        for (let dx = 0; dx < BAR.w; dx++) {
          const expected = fillW === 0 ? BACK : dx < fillW ? (f.atb >= 1 ? FULL : PARTIAL) : BACK;
          for (let dy = 0; dy < 3; dy++) expect(view.get(BAR.x + dx, y + dy)).toBe(expected);
        }
        expect(Math.round(BAR.w * 0.5)).toBeGreaterThan(0);
        expect(Math.round(BAR.w * 0.5)).toBeLessThan(BAR.w);

        const bg = themeBg(theme, y + 1);
        expect(contrast(BACK, bg)).toBeGreaterThanOrEqual(2);
        expect(contrast(PARTIAL, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(FULL, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(CAP, bg)).toBeGreaterThanOrEqual(4.5);
      });
      expect(signatures.size).toBe(3);
    }
  } finally {
    restore();
  }
});

test("V31: el escudo solo aparece con guardia activa y vivo, con borde legible en los cuatro temas", () => {
  const { scene, party, restore } = setup();
  try {
    const [hero, tute, stiles] = party;
    if (!hero || !tute || !stiles) throw new Error("Faltan combatientes");
    hero.guard = 0.3;
    tute.guard = 0;
    stiles.guard = 0.3;
    stiles.hp = 0;
    for (const [themeIndex, theme] of WINDOW_THEMES.entries()) {
      setWindowTheme(themeIndex);
      const rec = drawStatus(scene);
      const marks = guardRects(rec, rowY(0));
      expect(marks.length).toBeGreaterThanOrEqual(4);
      const body = bbox(marks);
      expect(body.w).toBe(5);
      expect(body.h).toBe(6);
      const view = rasterize(rec, { x: body.x - 1, y: body.y - 1, w: 7, h: 8 });
      const edge = view.get(body.x - 1, body.y + 2);
      if (!edge) throw new Error("Falta el borde del escudo");
      expect(edge).not.toBe(GUARD_COLOR);
      expect(view.get(body.x + 5, body.y + 2)).toBe(edge);
      expect(view.get(body.x + 2, body.y - 1)).toBe(edge);
      expect(view.get(body.x + 2, body.y + 6)).toBe(edge);
      const bg = themeBg(theme, body.y + 3);
      expect(contrast(edge, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(GUARD_COLOR, bg)).toBeGreaterThanOrEqual(4.5);
      expect(guardRects(rec, rowY(1))).toHaveLength(0);
      expect(guardRects(rec, rowY(2))).toHaveLength(0);
      expect(hero.guard).toBe(0.3);
      expect(tute.guard).toBe(0);
      expect(stiles.guard).toBe(0.3);
    }
    hero.guard = 0;
    setWindowTheme(0);
    expect(guardRects(drawStatus(scene), rowY(0))).toHaveLength(0);
  } finally {
    restore();
  }
});

test("V31: nombres largos y cifras máximas del grupo respetan escudo y canal ATB", () => {
  const { scene, party, restore } = setup();
  try {
    const long = party.find((f) => f.name === "tute07011988");
    if (!long) throw new Error("Falta tute07011988");
    for (const f of party) {
      f.hp = 999;
      f.mp = 99;
      f.guard = 0.3;
      f.atb = 0.5;
    }
    for (let themeIndex = 0; themeIndex < WINDOW_THEMES.length; themeIndex++) {
      setWindowTheme(themeIndex);
      const rec = drawStatus(scene);
      for (const [i, f] of party.entries()) {
        const y = rowY(i);
        const marks = guardRects(rec, y);
        expect(marks.length).toBeGreaterThanOrEqual(4);
        const body = bbox(marks);
        const badge = { x: body.x - 1, y: body.y - 1, w: 7, h: 8 };
        expect(badge.x).toBeGreaterThanOrEqual(BOX.x + 3);
        expect(badge.x + badge.w).toBeLessThanOrEqual(BOX.x + BOX.w - 3);
        expect(badge.y).toBeGreaterThanOrEqual(BOX.y + 3);
        expect(badge.y + badge.h).toBeLessThanOrEqual(BOX.y + BOX.h - 3);
        const nameW = measureText(f.name);
        const hpW = measureText("999");
        const mpW = measureText("99");
        const occupied: Rect[] = [
          { x: BOX.x + 20, y, w: nameW, h: 12 },
          { x: BOX.x + 114 - hpW, y, w: hpW, h: 12 },
          { x: BOX.x + 138 - mpW, y, w: mpW, h: 12 },
          { x: BAR.x - 1, y: y + BAR.yOffset - 1, w: BAR.w + 2, h: 5 },
        ];
        for (const other of occupied) expect(overlaps(badge, other)).toBe(false);
      }
      expect(rec.texts.some((t) => t.text === "tute07011988")).toBe(true);
      expect(rec.texts.some((t) => t.text === "999")).toBe(true);
      expect(rec.texts.some((t) => t.text === "99")).toBe(true);
      const view = rasterize(rec, { x: BAR.x - 1, y: rowY(0) + BAR.yOffset - 1, w: 23, h: 5 });
      expect(view.get(BAR.x - 1, rowY(0) + BAR.yOffset - 1)).toBe(CAP);
      expect(view.get(BAR.x + BAR.w, rowY(0) + BAR.yOffset - 1)).toBe(CAP);
    }
  } finally {
    restore();
  }
});
