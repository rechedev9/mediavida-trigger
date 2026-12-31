import { afterAll, expect, spyOn, test } from "bun:test";
import type { Stats } from "../src/data/types";
import * as assets from "../src/engine/assets";
import type { Sheet } from "../src/engine/assets";
import { LINE_H, measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { drawUnits } from "../src/game/tactics/actors";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";
import { buildChars } from "../scripts/art/chars";
import { buildEnemies } from "../scripts/art/enemies";
import type { SpriteSpec } from "../scripts/art/sprite";

type ImageCall = {
  image: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  alpha: number;
};
type RectCall = { x: number; y: number; w: number; h: number; fill: string; alpha: number };
type TextCall = { text: string; x: number; y: number; color: string };

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value && "fillRect" in value;
}

function makeSheet(spec: SpriteSpec): Sheet {
  const raw: object = { width: spec.width * spec.frames.length, height: spec.height };
  if (!isImage(raw)) throw new Error(`imagen de prueba inválida para ${spec.id}`);
  return {
    image: raw,
    frames: spec.frames.map((_, i) => ({ x: i * spec.width, y: 0, w: spec.width, h: spec.height })),
    durations: spec.frames.map((f) => f.ms / 1000),
    tags: new Map(spec.tags.map((t) => [t.name, { from: t.from, to: t.to }])),
    w: spec.width,
    h: spec.height,
  };
}

const sheets = new Map<string, Sheet>();
for (const spec of buildChars().sprites) sheets.set(`chars/${spec.id}`, makeSheet(spec));
for (const spec of buildEnemies().sprites) sheets.set(`enemies/${spec.id}`, makeSheet(spec));

const getSheetSpy = spyOn(assets, "getSheet").mockImplementation((id) => sheets.get(id) ?? null);
afterAll(() => {
  getSheetSpy.mockRestore();
});

function sheet(id: string): Sheet {
  const found = sheets.get(id);
  if (!found) throw new Error(`Falta la hoja ${id}`);
  return found;
}

function makeCtx() {
  const images: ImageCall[] = [];
  const rects: RectCall[] = [];
  const texts: TextCall[] = [];
  let fillStyle: unknown = "#000000";
  let globalAlpha = 1;
  const raw: object = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(value: number) {
      globalAlpha = value;
    },
    font: "",
    textBaseline: "alphabetic",
    drawImage(
      image: HTMLImageElement,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ) {
      images.push({ image, sx, sy, sw, sh, dx, dy, dw, dh, alpha: globalAlpha });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(fillStyle), alpha: globalAlpha });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
  };
  if (!isContext(raw)) throw new Error("Contexto de prueba inválido");
  return { ctx: raw, images, rects, texts };
}

type Recorder = ReturnType<typeof makeCtx>;
type Moving = { key: string; position: Cell; anim: string };
type Hit = { key: string; amount: number };

function render(m: Match, time = 0, moving?: Moving, hit?: Hit, others?: readonly Hit[]): Recorder {
  const rec = makeCtx();
  drawUnits(rec.ctx, m, time, moving, hit, others);
  return rec;
}

function imageOf(rec: Recorder, sheetId: string): ImageCall {
  const target = sheet(sheetId).image;
  const found = rec.images.find((call) => call.image === target);
  if (!found) throw new Error(`No se dibujó ${sheetId}`);
  return found;
}

function mainText(rec: Recorder, text: string): TextCall | undefined {
  return rec.texts.find(
    (call) => call.text === text && (call.color === "#ffffff" || call.color === "#80f090"),
  );
}

const LEFT = 7;
const TOP = 4;
const STATS: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function board(): Board {
  return { left: LEFT, top: TOP, width: 16, height: 9, terrain: () => "floor" };
}

function unit(key: string, id: string, side: Unit["side"], over: Partial<Unit> = {}): Unit {
  return {
    key,
    id,
    side,
    name: id,
    level: 1,
    x: LEFT,
    y: TOP,
    hp: 50,
    maxHp: 100,
    mp: 0,
    maxMp: 0,
    stats: STATS,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...over,
  };
}

function match(units: Unit[], order: string[] = units.map((u) => u.key)): Match {
  return {
    board: board(),
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

test("T68: dibuja los sprites reales en el tablero x0 y32 de 16x9 casillas de 16 px", () => {
  const hero = unit("novato", "novato", "party", { x: LEFT, y: TOP });
  const foe = unit("e0", "spambot", "enemy", { x: LEFT + 15, y: TOP + 8 });
  const m = match([hero, foe], ["novato"]);
  const before = JSON.stringify(m);
  const rec = render(m, 0);

  expect(getSheetSpy).toHaveBeenCalledWith("chars/novato");
  expect(getSheetSpy).toHaveBeenCalledWith("enemies/spambot");
  expect(rec.images).toHaveLength(2);
  expect(JSON.stringify(m)).toBe(before);

  const heroCall = imageOf(rec, "chars/novato");
  expect(heroCall).toMatchObject({
    sx: 0,
    sy: 0,
    sw: 16,
    sh: 32,
    dx: 0,
    dy: 16,
    dw: 16,
    dh: 32,
  });
  const foeCall = imageOf(rec, "enemies/spambot");
  expect(foeCall).toMatchObject({
    sx: 0,
    sy: 0,
    sw: 24,
    sh: 24,
    dx: 236,
    dy: 152,
    dw: 24,
    dh: 24,
  });

  for (const r of rec.rects) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(SCREEN_W);
    expect(r.y + r.h).toBeLessThanOrEqual(SCREEN_H);
  }
  expect(rec.texts).toEqual([]);
});

test("T68: se conserva el tamaño nativo hasta 32×32 y se reducen los jefes mayores", () => {
  const cases: { id: string; sheet?: string; w: number; h: number; reduce: boolean }[] = [
    { id: "gran-troll", sheet: "gran-troll-tactical", w: 32, h: 32, reduce: false },
    { id: "banhammer", w: 64, h: 72, reduce: true },
    { id: "ia-suprema", w: 80, h: 80, reduce: true },
    { id: "lagvos", w: 96, h: 96, reduce: true },
    { id: "troll", w: 32, h: 32, reduce: false },
    { id: "spambot", w: 24, h: 24, reduce: false },
  ];
  for (const c of cases) {
    const foe = unit("e0", c.id, "enemy", { x: LEFT + 5, y: TOP + 4 });
    const rec = render(match([foe]), 0);
    const call = imageOf(rec, `enemies/${c.sheet ?? c.id}`);
    expect(call.sw).toBe(c.w);
    expect(call.sh).toBe(c.h);
    expect(call.dw).toBeGreaterThan(0);
    expect(call.dh).toBeGreaterThan(0);
    expect(call.dw).toBeLessThanOrEqual(32);
    expect(call.dh).toBeLessThanOrEqual(32);
    if (c.reduce) {
      expect(call.dw).toBeLessThan(c.w);
      expect(call.dh).toBeLessThan(c.h);
    } else {
      expect(call.dw).toBe(c.w);
      expect(call.dh).toBe(c.h);
    }
    expect(Math.abs(call.dw / call.dh - c.w / c.h)).toBeLessThan(0.06);
    expect(call.dx + call.dw / 2).toBe(5 * 16 + 8);
    expect(call.dy + call.dh).toBe(32 + 4 * 16 + 16);
    if (c.id === "banhammer") expect({ dw: call.dw, dh: call.dh }).toEqual({ dw: 28, dh: 32 });
    if (c.id === "lagvos" || c.id === "ia-suprema") {
      expect({ dw: call.dw, dh: call.dh }).toEqual({ dw: 32, dh: 32 });
    }
  }
});

test("T68: sin PNG o JSON táctico usa la hoja clásica con el mismo anclaje", () => {
  const id = "enemies/gran-troll-tactical";
  const native = sheet(id);
  const foe = unit("e0", "gran-troll", "enemy", { x: LEFT + 5, y: TOP + 4 });
  try {
    sheets.delete(id);
    for (const missing of ["png", "json"]) {
      // Sin metadatos el cargador interpreta toda la tira como un único fotograma.
      if (missing === "json") {
        sheets.set(id, {
          ...native,
          w: 160,
          frames: [{ x: 0, y: 0, w: 160, h: 32 }],
          tags: new Map(),
        });
      }
      const rec = render(match([foe]), 0);
      expect(imageOf(rec, "enemies/gran-troll")).toMatchObject({
        sw: 64,
        sh: 64,
        dw: 32,
        dh: 32,
        dx: 72,
        dy: 80,
      });
    }
  } finally {
    sheets.set(id, native);
  }
});

test("T68: barras de PV, activo y animación congelada con time=0", () => {
  const hero = unit("novato", "novato", "party", { x: LEFT + 2, y: TOP + 2, hp: 50, maxHp: 100 });
  const foe = unit("e0", "spambot", "enemy", { x: LEFT + 6, y: TOP + 4, hp: 25, maxHp: 100 });
  const m = match([hero, foe], ["novato", "e0"]);
  const still = render(m, 0);

  const partyBar = still.rects.filter((r) => r.fill === "#58d858");
  expect(partyBar).toHaveLength(1);
  expect(partyBar[0]).toMatchObject({
    x: 40 - 6,
    y: 32 + 2 * 16 + 16 - 32 - 5,
    w: 6,
    h: 3,
  });
  const enemyBar = still.rects.filter((r) => r.fill === "#e85848");
  expect(enemyBar).toHaveLength(1);
  expect(enemyBar[0]).toMatchObject({
    x: 6 * 16 + 8 - 6,
    y: 32 + 4 * 16 + 16 - 24 - 5,
    w: 3,
    h: 3,
  });

  const marker = still.rects.filter((r) => r.fill === "#f8c060");
  expect(marker).toHaveLength(4);
  for (const r of marker) {
    expect(r.x).toBeGreaterThanOrEqual(40 - 4);
    expect(r.x + r.w).toBeLessThanOrEqual(40 + 5);
  }
  const stillRects = JSON.stringify(still.rects);
  expect(JSON.stringify(render(m, 0).rects)).toBe(stillRects);
  expect(JSON.stringify(render(m, -2).rects)).toBe(stillRects);
  expect(JSON.stringify(render(m, Number.NaN).rects)).toBe(stillRects);

  const idle = sheet("chars/novato");
  const idleTag = idle.tags.get("idle-down");
  if (!idleTag) throw new Error("Falta idle-down");
  expect(imageOf(still, "chars/novato").sx).toBe(idle.frames[idleTag.from]?.x ?? 0);

  const advanced = render(m, (idle.durations[idleTag.from] ?? 0) + 0.001);
  expect(imageOf(advanced, "chars/novato").sx).toBe(idle.frames[idleTag.from + 1]?.x ?? 0);
  const bobbed = render(m, 0.3);
  expect(bobbed.rects.filter((r) => r.fill === "#f8c060")[0]?.y).toBe((marker[0]?.y ?? 0) - 1);

  const hitStill = render(m, 0, undefined, { key: "e0", amount: 7 });
  expect(imageOf(hitStill, "enemies/spambot").alpha).toBe(1);
  const hitBlink = render(m, 0.3, undefined, { key: "e0", amount: 7 });
  expect(imageOf(hitBlink, "enemies/spambot").alpha).toBeLessThan(1);
});

test("T68: un blanco empujado sigue su posición y animación sin volver a la casilla inicial", () => {
  const hero = unit("novato", "novato", "party", { x: LEFT + 3, y: TOP + 3 });
  const m = match([hero], ["novato"]);
  const moving: Moving = {
    key: "novato",
    position: { x: LEFT + 5.5, y: TOP + 3 },
    anim: "walk-side",
  };
  const rec = render(m, 0.1, moving, { key: "novato", amount: 17 });

  expect(rec.images).toHaveLength(1);
  const call = imageOf(rec, "chars/novato");
  const walk = sheet("chars/novato");
  const walkTag = walk.tags.get("walk-side");
  if (!walkTag) throw new Error("Falta walk-side");
  expect(call.dx).toBe(88);
  expect(call.dy).toBe(64);
  expect(call.dw).toBe(16);
  expect(call.dh).toBe(32);
  const walkFrames = walk.frames.slice(walkTag.from, walkTag.to + 1).map((f) => f.x);
  expect(walkFrames).toContain(call.sx);

  const main = mainText(rec, "17");
  expect(main).toBeDefined();
  expect(main?.x).toBe(90);
  expect(main?.y).toBe(37);
  expect({ x: hero.x, y: hero.y }).toEqual({ x: LEFT + 3, y: TOP + 3 });

  hero.x = LEFT + 6;
  const after = render(m, 0, undefined, { key: "novato", amount: 17 });
  const afterCall = imageOf(after, "chars/novato");
  expect(afterCall.dx).toBe(96);
  expect(afterCall.dy).toBe(64);
  expect(mainText(after, "17")?.x).toBe(98);

  const foe = unit("e0", "spambot", "enemy", { x: LEFT + 10, y: TOP + 2 });
  const two = match([hero, foe], ["novato"]);
  const mixed = render(two, 0, moving, { key: "e0", amount: 9 });
  expect(imageOf(mixed, "enemies/spambot").dx).toBe(10 * 16 + 8 - 12);
  expect(mainText(mixed, "9")?.x).toBe(10 * 16 + 8 - 3);

  const enemyMoving: Moving = {
    key: "e0",
    position: { x: LEFT + 9, y: TOP + 4 },
    anim: "walk-side",
  };
  const movingFoe = render(two, 0.1, enemyMoving);
  expect(movingFoe.images).toHaveLength(2);
  expect(imageOf(movingFoe, "enemies/spambot")).toMatchObject({ sx: 0, dx: 140, dy: 88 });
});

test("T68: las cifras de daño no se recortan en los cuatro bordes del tablero", () => {
  const corners = [
    { x: LEFT, y: TOP, side: "left", vertical: "top" },
    { x: LEFT + 15, y: TOP, side: "right", vertical: "top" },
    { x: LEFT, y: TOP + 8, side: "left", vertical: "bottom" },
    { x: LEFT + 15, y: TOP + 8, side: "right", vertical: "bottom" },
  ];
  const amount = 1234;
  const label = String(amount);
  const width = measureText(label);
  expect(width).toBeGreaterThan(0);

  for (const c of corners) {
    const hero = unit("novato", "novato", "party", { x: c.x, y: c.y });
    const rec = render(match([hero], ["novato"]), 0, undefined, { key: "novato", amount });
    const texts = rec.texts.filter((t) => t.text === label);
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x + width).toBeLessThanOrEqual(SCREEN_W);
      expect(t.y).toBeGreaterThanOrEqual(32);
      expect(t.y + LINE_H).toBeLessThanOrEqual(SCREEN_H - 1);
    }
    const main = mainText(rec, label);
    expect(main).toBeDefined();
    if (!main) continue;
    if (c.side === "left") expect(main.x).toBe(2);
    else expect(main.x).toBe(SCREEN_W - width - 3);
    if (c.vertical === "top") expect(main.y).toBe(33);
    else expect(main.y).toBe(144 - 28 + 1);
  }
});

test("T68: una unidad caída usa su pose KO, se atenúa y no recibe el marcador de activa", () => {
  const fallen = unit("novato", "novato", "party", { x: LEFT + 1, y: TOP + 1, hp: 0, maxHp: 100 });
  const rec = render(match([fallen], ["novato"]), 0);
  const ko = sheet("chars/novato");
  const koTag = ko.tags.get("ko");
  if (!koTag) throw new Error("Falta ko");
  const call = imageOf(rec, "chars/novato");
  expect(call.sx).toBe(ko.frames[koTag.from]?.x ?? 0);
  expect(call.alpha).toBe(0.55);
  expect(rec.rects.some((r) => r.fill === "#f8c060")).toBe(false);
  const bar = rec.rects.filter((r) => r.fill === "#58d858");
  expect(bar.length).toBeGreaterThan(0);
  expect(bar.every((r) => r.w === 0)).toBe(true);
  expect(rec.texts).toEqual([]);
});

test("T68: sin hoja dibuja un marcador de posición y no añade textos ni UI ajena", () => {
  const ally = unit("p0", "fantasma", "party", { x: LEFT, y: TOP + 8 });
  const foe = unit("e0", "sin-arte", "enemy", { x: LEFT + 10, y: TOP + 4 });
  const rec = render(match([ally, foe], ["p0"]), 0);
  expect(rec.images).toEqual([]);
  expect(rec.texts).toEqual([]);
  expect(rec.rects.some((r) => r.fill === "#181010")).toBe(true);
  expect(rec.rects.some((r) => r.fill === "#8888a8")).toBe(true);
  expect(rec.rects.some((r) => r.fill === "#f8c060")).toBe(true);
  for (const r of rec.rects) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(SCREEN_W);
    expect(r.y + r.h).toBeLessThanOrEqual(SCREEN_H);
  }
});

test("T68: cerca del HUD las cifras quedan en y>=32 sin recortarse y las filas bajas conservan su altura", () => {
  const rows = [
    { row: 0, y: 32 },
    { row: 2, y: 32 },
    { row: 3, y: 36 },
    { row: 8, y: 116 },
  ];
  for (const r of rows) {
    for (const amount of [12345, -98765]) {
      const label = amount < 0 ? `+${Math.abs(amount)}` : String(amount);
      const width = measureText(label);
      for (const col of [0, 15]) {
        const hero = unit("novato", "novato", "party", { x: LEFT + col, y: TOP + r.row });
        const rec = render(match([hero], ["novato"]), 0, undefined, { key: "novato", amount });
        const main = mainText(rec, label);
        expect(main).toBeDefined();
        if (!main) continue;
        expect(main.y).toBe(r.y + 1);
        expect(main.x).toBe(col === 0 ? 2 : SCREEN_W - width - 3);
        expect(main.color).toBe(amount < 0 ? "#80f090" : "#ffffff");
        for (const t of rec.texts.filter((call) => call.text === label)) {
          expect(t.x).toBeGreaterThanOrEqual(2);
          expect(t.x + width).toBeLessThanOrEqual(SCREEN_W - 1);
          expect(t.y).toBeGreaterThanOrEqual(33);
          expect(t.y - 1 + LINE_H).toBeLessThanOrEqual(SCREEN_H);
        }
      }
    }
  }
});

test("T68: varios impactos simultáneos se anclan a su unidad y las curas muestran +", () => {
  const hero = unit("novato", "novato", "party", { x: LEFT + 1, y: TOP + 1, hp: 40, maxHp: 100 });
  const ally = unit("stiles", "stiles", "party", { x: LEFT + 2, y: TOP + 4, hp: 80, maxHp: 100 });
  const e0 = unit("e0", "spambot", "enemy", { x: LEFT + 8, y: TOP + 2, hp: 30, maxHp: 100 });
  const e1 = unit("e1", "troll", "enemy", { x: LEFT + 12, y: TOP + 6, hp: 60, maxHp: 100 });
  const untouched = unit("p4", "don_verde", "party", { x: LEFT + 5, y: TOP + 5 });
  const m = match([hero, ally, e0, e1, untouched], ["novato"]);
  const others: Hit[] = [
    { key: "novato", amount: -8 },
    { key: "stiles", amount: -120 },
    { key: "e1", amount: 345 },
  ];
  const rec = render(m, 0.3, undefined, { key: "e0", amount: 12 }, others);

  expect(mainText(rec, "12")).toMatchObject({ x: 130, y: 33, color: "#ffffff" });
  expect(mainText(rec, "+8")).toMatchObject({ x: 18, y: 33, color: "#80f090" });
  expect(mainText(rec, "+120")).toMatchObject({ x: 28, y: 53, color: "#80f090" });
  expect(mainText(rec, "345")).toMatchObject({ x: 191, y: 85, color: "#ffffff" });
  const popups = rec.texts.filter((call) => call.color === "#ffffff" || call.color === "#80f090");
  expect(popups).toHaveLength(4);
  expect(rec.texts.some((call) => call.text === "+0" || call.text === "0")).toBe(false);

  expect(imageOf(rec, "chars/novato").alpha).toBe(0.45);
  expect(imageOf(rec, "chars/stiles").alpha).toBe(0.45);
  expect(imageOf(rec, "enemies/spambot").alpha).toBe(0.45);
  expect(imageOf(rec, "enemies/troll").alpha).toBe(0.45);
  expect(imageOf(rec, "chars/don_verde").alpha).toBe(1);

  // Con movimiento reducido no hay parpadeo y las cuatro cifras siguen presentes.
  const frozen = render(m, 0, undefined, { key: "e0", amount: 12 }, others);
  expect(frozen.images.every((call) => call.alpha === 1)).toBe(true);
  expect(
    frozen.texts.filter((call) => call.color === "#ffffff" || call.color === "#80f090"),
  ).toHaveLength(4);

  // Sin impacto inicial, los demás también se dibujan; importes no finitos o claves ausentes se ignoran.
  const onlyOthers = render(m, 0.3, undefined, undefined, [
    { key: "e0", amount: 5 },
    { key: "e1", amount: Number.NaN },
    { key: "fantasma", amount: 99 },
  ]);
  expect(mainText(onlyOthers, "5")).toMatchObject({ x: 133, y: 33, color: "#ffffff" });
  expect(onlyOthers.texts.some((call) => call.text === "99")).toBe(false);
  expect(onlyOthers.texts.some((call) => call.text === "NaN")).toBe(false);
  expect(imageOf(onlyOthers, "enemies/spambot").alpha).toBe(0.45);
  expect(imageOf(onlyOthers, "enemies/troll").alpha).toBe(1);
});
