import { afterEach, expect, spyOn, test } from "bun:test";
import { WINDOW_THEMES, measureText, setWindowTheme } from "../src/engine/gfx";
import { game, setState } from "../src/game/game";
import { newGame } from "../src/game/state";
import { TacticalScene } from "../src/game/tactics/scene";
import { makeBoard } from "../src/game/tactics/board";
import { drawPath } from "../src/game/tactics/cursor";
import { WARNING_MAX_WIDTH, drawDanger, warning } from "../src/game/tactics/danger";
import { createDevices } from "../src/game/tactics/devices";
import { pathTo, paths } from "../src/game/tactics/path";
import { FLAME_AREA, trollIntent } from "../src/game/tactics/troll";
import type { Cell, Match, Unit } from "../src/game/tactics/types";
import { drawWarnings } from "../src/game/tactics/warnings";
import { mapDef } from "../src/data/maps/index";

type Rect = { x: number; y: number; w: number; h: number; fill: string };
type Box = { x: number; y: number; w: number; h: number };

function dimsOf(rects: Rect[], fill?: string): string[] {
  const chosen = fill ? rects.filter((r) => r.fill === fill) : rects;
  return [...new Set(chosen.map((r) => `${r.w}x${r.h}`))].toSorted();
}

function inFlame(c: Cell): boolean {
  return (
    c.x >= FLAME_AREA.left &&
    c.x <= FLAME_AREA.right &&
    c.y >= FLAME_AREA.top &&
    c.y <= FLAME_AREA.bottom
  );
}

function rgbHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value && "fillStyle" in value;
}

function mockCtx(): {
  ctx: CanvasRenderingContext2D;
  rects: Rect[];
  texts: string[];
} {
  const rects: Rect[] = [];
  const texts: string[] = [];
  let fillStyle: unknown = "";
  const raw = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(fillStyle) });
    },
    fillText(text: string) {
      texts.push(text);
    },
  };
  if (!isContext(raw)) throw new Error("Contexto de prueba inválido");
  return { ctx: raw, rects, texts };
}

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(
  key: string,
  name: string,
  side: Unit["side"],
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name,
    level: 5,
    x,
    y,
    hp: 30,
    maxHp: 30,
    mp: 10,
    maxMp: 10,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...extra,
  };
}

function lanMatch(actorX = 10, actorY = 7, steps = 12, bossX = 15, bossY = 3): Match {
  const map = mapDef("lan");
  const spawn = map.spawns.find((s) => s.id === "boss") ?? { x: 15, y: 3 };
  const board = makeBoard(map, spawn);
  const boss = unit("gran-troll", "Gran Troll", "enemy", bossX, bossY, {
    id: "gran-troll",
  });
  const hero = unit("hero", "Novato", "party", actorX, actorY, {
    id: "novato",
    steps,
  });
  const mate1 = unit("mate1", "Stiles", "party", 8, 5, { id: "stiles" });
  const mate2 = unit("mate2", "Tute", "party", 9, 5, { id: "tute07011988" });
  return {
    board,
    units: [hero, mate1, mate2, boss],
    devices: createDevices(board, "lan"),
    intents: [],
    round: 1,
    order: ["hero", "mate1", "mate2", "gran-troll"],
    log: [],
    flags: {},
  };
}

const BOARD_Y = 32;
const BOARD_X = 0;
const TILE = 16;

function cellAt(m: Match, x: number, y: number): string {
  return `${m.board.left + Math.floor((x - BOARD_X) / TILE)},${m.board.top + Math.floor((y - BOARD_Y) / TILE)}`;
}

function cellsOf(m: Match, rects: Rect[]): Set<string> {
  const out = new Set<string>();
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) out.add(cellAt(m, x, y));
  }
  return out;
}

function screenCell(m: Match, cell: Cell): { x: number; y: number } {
  return {
    x: BOARD_X + (cell.x - m.board.left) * TILE,
    y: BOARD_Y + (cell.y - m.board.top) * TILE,
  };
}

type Rgba = [number, number, number, number];

function parseFill(style: unknown): Rgba | null {
  if (typeof style !== "string") return null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(style);
  if (hex) {
    const raw = hex[1] ?? "";
    if (raw.length === 3) {
      const [r, g, b] = raw.split("").map((c) => Number.parseInt(c + c, 16));
      return [r ?? 0, g ?? 0, b ?? 0, 1];
    }
    const n = Number.parseInt(raw, 16);
    if (raw.length === 6) return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, (n & 255) / 255];
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(style);
  if (!rgba) return null;
  const parts = (rgba[1] ?? "").split(",").map((v) => Number(v.trim()));
  const [r = 0, g = 0, b = 0, a = 1] = parts;
  return [r, g, b, a];
}

function sceneRecorder(): {
  ctx: CanvasRenderingContext2D;
  pixel(x: number, y: number): string;
  count(x: number, y: number, w: number, h: number, color: string): number;
} {
  const W = 256;
  const H = 224;
  const pixels = new Uint8ClampedArray(W * H * 4);
  let fillStyle: unknown = "#000000";
  let strokeStyle: unknown = "#000000";
  let globalAlpha = 1;
  let tx = 0;
  let ty = 0;
  let clip: Box | null = null;
  let path: Box | null = null;
  type Saved = {
    fillStyle: unknown;
    strokeStyle: unknown;
    globalAlpha: number;
    tx: number;
    ty: number;
    clip: Box | null;
  };
  const stack: Saved[] = [];
  const blend = (x: number, y: number, w: number, h: number, style: unknown, extra = 1) => {
    const color = parseFill(style);
    if (!color) return;
    const [r, g, b, ca] = color;
    const alpha = Math.max(0, Math.min(1, ca * globalAlpha * extra));
    if (alpha <= 0) return;
    let x0 = Math.round(x + tx);
    let y0 = Math.round(y + ty);
    let x1 = Math.round(x + tx + w);
    let y1 = Math.round(y + ty + h);
    if (clip) {
      x0 = Math.max(x0, clip.x);
      y0 = Math.max(y0, clip.y);
      x1 = Math.min(x1, clip.x + clip.w);
      y1 = Math.min(y1, clip.y + clip.h);
    }
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(W, x1);
    y1 = Math.min(H, y1);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = (py * W + px) * 4;
        const da = (pixels[i + 3] ?? 0) / 255;
        const outA = alpha + da * (1 - alpha);
        if (outA <= 0) continue;
        const dr = pixels[i] ?? 0;
        const dg = pixels[i + 1] ?? 0;
        const db = pixels[i + 2] ?? 0;
        pixels[i] = Math.round((r * alpha + dr * da * (1 - alpha)) / outA);
        pixels[i + 1] = Math.round((g * alpha + dg * da * (1 - alpha)) / outA);
        pixels[i + 2] = Math.round((b * alpha + db * da * (1 - alpha)) / outA);
        pixels[i + 3] = Math.round(outA * 255);
      }
    }
  };
  const target: Record<string, unknown> = {
    canvas: { width: W, height: H },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: unknown) {
      strokeStyle = v;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v: number) {
      globalAlpha = v;
    },
    font: "",
    textBaseline: "",
    lineWidth: 1,
    imageSmoothingEnabled: false,
    fillRect(x: number, y: number, w: number, h: number) {
      blend(x, y, w, h, fillStyle);
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      blend(x, y, w, 1, strokeStyle);
      blend(x, y + h - 1, w, 1, strokeStyle);
      blend(x, y, 1, h, strokeStyle);
      blend(x + w - 1, y, 1, h, strokeStyle);
    },
    fillText() {},
    drawImage() {},
    save() {
      stack.push({ fillStyle, strokeStyle, globalAlpha, tx, ty, clip });
    },
    restore() {
      const s = stack.pop();
      if (!s) return;
      ({ fillStyle, strokeStyle, globalAlpha, tx, ty, clip } = s);
    },
    translate(x: number, y: number) {
      tx += x;
      ty += y;
    },
    scale() {},
    beginPath() {},
    rect(x: number, y: number, w: number, h: number) {
      path = { x: x + tx, y: y + ty, w, h };
    },
    clip() {
      clip = path ? { ...path } : null;
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };
  const proxy = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return Reflect.get(t, prop);
      return () => {};
    },
    set(t, prop, value) {
      return Reflect.set(t, prop, value);
    },
  });
  if (!isContext(proxy)) throw new Error("Contexto de píxeles inválido");
  const ctx: CanvasRenderingContext2D = proxy;
  const pixel = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return rgbHex(pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0);
  };
  const count = (x: number, y: number, w: number, h: number, color: string) => {
    let total = 0;
    for (let py = y; py < y + h; py++)
      for (let px = x; px < x + w; px++) if (pixel(px, py) === color) total++;
    return total;
  };
  return { ctx, pixel, count };
}

afterEach(() => {
  setWindowTheme(0);
});

const AREA = "#ffd166";
const DIRECT = "#ff8a5c";
const ROUTE = "#ffb000";
const AVAILABLE = "#5fd7ff";
const FOCUS = "#f8f8f8";
const DANGER_EDGE = "#ff5a5a";
const ATTACK = "#fdde6e";
const DEVICE = "#80ffc8";

test("V49: el contorno de área sigue las celdas de Flame masivo del motor sin trama interior", () => {
  const m = lanMatch(14, 7, 4);
  const boss = m.units.find((u) => u.key === "gran-troll");
  if (!boss) throw new Error("Falta el Gran Troll");
  const intent = trollIntent(m, boss);
  m.intents = [intent];
  expect(intent.target).toBeNull();
  expect(intent.cells.length).toBe(24);

  const { ctx, rects } = mockCtx();
  const before = JSON.stringify(m);
  drawWarnings(ctx, m, { x: 14, y: 7 }, "areas");
  expect(JSON.stringify(m)).toBe(before);

  const pixels = rects.filter((r) => r.fill === AREA);
  expect(pixels.length).toBeGreaterThan(0);
  expect(pixels.every((r) => r.w === 1 && r.h === 1)).toBe(true);
  expect(pixels.length).toBeLessThan(intent.cells.length * 10);

  const visible = new Map(intent.cells.map((c) => [`${c.x},${c.y}`, c]));
  const has = (x: number, y: number) => visible.has(`${x},${y}`);
  const boundary = new Set<string>();
  const interior = new Set<string>();
  for (const c of visible.values()) {
    const allAround =
      has(c.x + 1, c.y) && has(c.x - 1, c.y) && has(c.x, c.y + 1) && has(c.x, c.y - 1);
    (allAround ? interior : boundary).add(`${c.x},${c.y}`);
  }
  const painted = cellsOf(m, pixels);
  expect(painted).toEqual(boundary);
  for (const key of interior) expect(painted.has(key)).toBe(false);

  // Cada píxel cae en el borde exterior de su casilla, nunca en el interior de la trama.
  for (const r of pixels) {
    const cell = cellAt(m, r.x, r.y);
    const c = visible.get(cell);
    if (!c) throw new Error(`Píxel de área fuera de las celdas del motor: ${cell}`);
    const origin = screenCell(m, c);
    const lx = r.x - origin.x;
    const ly = r.y - origin.y;
    expect(lx === 0 || lx === 15 || ly === 0 || ly === 15).toBe(true);
  }
  for (const c of visible.values()) {
    const key = `${c.x},${c.y}`;
    if (!boundary.has(key)) continue;
    const origin = screenCell(m, c);
    expect(
      pixels.some(
        (r) => r.x >= origin.x && r.x < origin.x + 16 && r.y >= origin.y && r.y < origin.y + 16,
      ),
    ).toBe(true);
  }
});

test("V49: el recorrido enlaza las casillas de la ruta del motor y entra y sale de Flame masivo", () => {
  const m = lanMatch(10, 7, 12);
  const hero = m.units.find((u) => u.key === "hero");
  if (!hero) throw new Error("Falta Novato");
  const destination: Cell = { x: 19, y: 7 };
  const route = pathTo(m, hero, destination);
  if (!route) throw new Error("La ruta debe existir");
  expect(route.length).toBe(9);

  const indices = route.map((c, i) => (inFlame(c) ? i : -1)).filter((i) => i >= 0);
  expect(indices.length).toBeGreaterThan(0);
  expect(indices[0]).toBeGreaterThan(0); // entra desde fuera
  expect(indices.at(-1)).toBeLessThan(route.length - 1); // sale antes del destino
  expect(route.at(indices[0] ?? 0)).toEqual({ x: 12, y: 7 });
  expect(route.at(indices.at(-1) ?? 0)).toEqual({ x: 17, y: 7 });

  const reachable = paths(m, hero);
  const { ctx, rects } = mockCtx();
  const before = JSON.stringify({ m, reachable });
  drawPath(ctx, m, destination, reachable);
  expect(JSON.stringify({ m, reachable })).toBe(before);

  const routeRects = rects.filter((r) => r.fill === ROUTE);
  expect(routeRects.length).toBeGreaterThan(0);
  expect(
    routeRects.every(
      (r) => (r.w === 18 && r.h === 2) || (r.w === 6 && r.h === 1) || (r.w === 1 && r.h === 4),
    ),
  ).toBe(true);
  const connectors = routeRects.filter((r) => r.w === 18 && r.h === 2);
  expect(connectors).toHaveLength(route.length);
  expect(routeRects).toHaveLength(route.length + route.length * 4);

  const expected = new Set(route.map((c) => `${c.x},${c.y}`));
  expected.add("10,7");
  expect(cellsOf(m, routeRects)).toEqual(expected);
  expect(routeRects).toContainEqual({ x: 55, y: 135, w: 18, h: 2, fill: ROUTE });

  for (const cell of route) {
    const s = screenCell(m, cell);
    expect(routeRects).toContainEqual({ x: s.x + 5, y: s.y + 5, w: 6, h: 1, fill: ROUTE });
    expect(routeRects).toContainEqual({ x: s.x + 5, y: s.y + 10, w: 6, h: 1, fill: ROUTE });
    expect(routeRects).toContainEqual({ x: s.x + 5, y: s.y + 6, w: 1, h: 4, fill: ROUTE });
    expect(routeRects).toContainEqual({ x: s.x + 10, y: s.y + 6, w: 1, h: 4, fill: ROUTE });
  }
  // El origen solo lleva el enlace, sin anillo.
  const originScreen = screenCell(m, { x: 10, y: 7 });
  const originRects = routeRects.filter(
    (r) =>
      r.x < originScreen.x + 16 &&
      r.x + r.w > originScreen.x &&
      r.y < originScreen.y + 16 &&
      r.y + r.h > originScreen.y,
  );
  expect(originRects).toEqual([{ x: 55, y: 135, w: 18, h: 2, fill: ROUTE }]);
});

test("V49: composición real de oportunidades con la cruz y la raya de TacticalScene", () => {
  const previous = game.state;
  try {
    const cells: Record<string, string[]> = {};
    for (const reduced of [false, true]) {
      const state = newGame();
      state.settings.reducedMotion = reduced;
      setState(state);
      const m = lanMatch(14, 6, 1, 13, 5);
      const scene = new TacticalScene(m, { enemies: ["gran-troll"], boss: true }, () => {});
      m.order = ["hero", "mate1", "mate2", "gran-troll"];
      scene["menu"]();
      scene["panel"] = "move";
      scene["cursor"] = { x: 13, y: 6 };
      const hero = m.units.find((u) => u.key === "hero");
      const route = hero ? pathTo(m, hero, { x: 13, y: 6 }) : null;
      expect(route).toEqual([{ x: 13, y: 6 }]);
      const rec = sceneRecorder();
      scene.draw(rec.ctx);
      const origin = screenCell(m, { x: 13, y: 6 });
      const cellPixels: string[] = [];
      for (let y = origin.y; y < origin.y + 16; y++)
        for (let x = origin.x; x < origin.x + 16; x++) cellPixels.push(rec.pixel(x, y));
      cells[String(reduced)] = cellPixels;

      // Un solo paso: anillo y enlace desde el origen sobreviven a la cruz de ataque.
      for (const [dx, dy] of [
        [5, 5],
        [10, 5],
        [5, 10],
        [10, 10],
      ] as const) {
        expect(rec.pixel(origin.x + dx, origin.y + dy)).toBe(ROUTE);
      }
      expect(rec.pixel(origin.x + 13, origin.y + 7)).toBe(ROUTE);
      // Cruz, raya de entorno, foco y punto disponible salen del dibujo real de scene.ts.
      expect(rec.count(origin.x, origin.y, 16, 16, ATTACK)).toBeGreaterThanOrEqual(32);
      expect(rec.count(origin.x, origin.y, 16, 16, DEVICE)).toBe(20);
      expect(rec.count(origin.x, origin.y, 16, 16, FOCUS)).toBeGreaterThanOrEqual(24);
      expect(rec.pixel(origin.x, origin.y + 1)).toBe(FOCUS);
      expect(rec.pixel(origin.x + 15, origin.y + 1)).toBe(FOCUS);
      expect(rec.count(origin.x, origin.y, 16, 16, AVAILABLE)).toBeGreaterThanOrEqual(4);
      expect(rec.count(0, 32, 256, 144, AREA)).toBeGreaterThan(0);
      // La ruta no tapa el punto disponible: sus esquinas siguen siendo cian.
      expect(rec.pixel(origin.x + 6, origin.y + 6)).toBe(AVAILABLE);
      expect(rec.pixel(origin.x + 9, origin.y + 6)).toBe(AVAILABLE);
    }
    expect(cells["true"]).toEqual(cells["false"]);
  } finally {
    setState(previous);
  }
});

test("V49: formas distintas en gris y los cuatro temas, deterministas y sin azar", () => {
  const m = lanMatch(10, 7, 12);
  const boss = m.units.find((u) => u.key === "gran-troll");
  const hero = m.units.find((u) => u.key === "hero");
  if (!boss || !hero) throw new Error("Faltan unidades");
  const areaIntent = trollIntent(m, boss);
  const dangerCells: Cell[] = [{ x: 14, y: 8 }];
  m.intents = [
    areaIntent,
    {
      actor: "gran-troll",
      name: "Zasca gigante",
      target: "hero",
      cells: dangerCells,
      damage: 12,
    },
  ];
  const destination: Cell = { x: 19, y: 7 };
  const reachable = paths(m, hero);

  const random = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("Las marcas no deben consumir azar");
  });
  let first: string | undefined;
  try {
    for (const [index] of WINDOW_THEMES.entries()) {
      setWindowTheme(index);
      const { ctx, rects, texts } = mockCtx();
      drawWarnings(ctx, m, { x: 14, y: 8 }, "areas");
      drawWarnings(ctx, m, { x: 14, y: 8 }, "markers");
      drawPath(ctx, m, destination, reachable);
      drawDanger(ctx, m, dangerCells);
      const signature = JSON.stringify({ rects, texts });
      first ??= signature;
      expect(signature).toBe(first);
    }
  } finally {
    random.mockRestore();
  }

  // Firmas de dimensión disjuntas: en gris cada marca se reconoce por su forma.
  const areaRec = mockCtx();
  drawWarnings(areaRec.ctx, m, { x: 14, y: 8 }, "areas");
  const markersRec = mockCtx();
  drawWarnings(markersRec.ctx, m, { x: 14, y: 8 }, "markers");
  const pathRec = mockCtx();
  drawPath(pathRec.ctx, m, destination, reachable);
  const dangerRec = mockCtx();
  drawDanger(dangerRec.ctx, m, dangerCells);

  const signatures = {
    area: dimsOf(areaRec.rects, AREA),
    direct: dimsOf(markersRec.rects, DIRECT),
    route: dimsOf(pathRec.rects, ROUTE),
    focus: dimsOf(pathRec.rects, FOCUS),
    available: dimsOf(pathRec.rects, AVAILABLE),
    danger: dimsOf(dangerRec.rects, DANGER_EDGE),
  };
  expect(signatures.area).toEqual(["1x1"]);
  expect(signatures.direct).toEqual(["1x1", "1x2", "1x3", "2x1", "2x2", "4x1"]);
  expect(signatures.route).toEqual(["18x2", "1x4", "6x1"]);
  expect(signatures.focus).toEqual(["1x5", "5x1"]);
  expect(signatures.available).toEqual(["4x4"]);
  expect(signatures.danger).toEqual(["16x1", "1x16"]);
  const serialized = Object.values(signatures).map((dims) => JSON.stringify(dims));
  expect(new Set(serialized).size).toBe(serialized.length);

  // Textos de aviso siguen intactos y caben en el ancho previsto.
  expect(measureText(warning(m, dangerCells))).toBeLessThanOrEqual(WARNING_MAX_WIDTH);
  expect(warning(m, [])).toBe("Sin afectados");
  expect(markersRec.rects.some((r) => r.fill === DIRECT && r.w === 4 && r.h === 1)).toBe(true);
  expect(pathRec.rects.some((r) => r.fill === AVAILABLE && r.w === 4 && r.h === 4)).toBe(true);
  expect(pathRec.rects.some((r) => r.fill === ROUTE && r.w === 6 && r.h === 1)).toBe(true);
  expect(pathRec.rects.some((r) => r.fill === FOCUS && (r.w === 5 || r.h === 5))).toBe(true);
  expect(dangerRec.rects.some((r) => r.fill === DANGER_EDGE)).toBe(true);
});
