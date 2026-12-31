import { afterEach, expect, test } from "bun:test";
import { WINDOW_THEMES, measureText, setWindowTheme } from "../src/engine/gfx";
import { fadeTo, game, reducedMotion, setState, shake } from "../src/game/game";
import { newGame, parseSave, serialize } from "../src/game/state";
import { drawUnits } from "../src/game/tactics/actors";
import { finishTurn } from "../src/game/tactics/budget";
import { drawPath } from "../src/game/tactics/cursor";
import { drawDanger } from "../src/game/tactics/danger";
import { drawHelp } from "../src/game/tactics/help";
import { drawOrder } from "../src/game/tactics/ribbon";
import {
  SHELTER_BG,
  SHELTER_COLOR,
  SHELTER_RADIUS,
  SHELTER_TEXT,
  drawShelter,
} from "../src/game/tactics/shelter";
import type { Board, Cell, Intent, Match, Unit } from "../src/game/tactics/types";
import { drawWarnings } from "../src/game/tactics/warnings";
import { Walk } from "../src/game/tactics/walk";

type Rect = { x: number; y: number; w: number; h: number; fill: string; alpha: number };
type TextCall = { text: string; x: number; y: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value && "createLinearGradient" in value;
}

function mockCtx(): { ctx: CanvasRenderingContext2D; rects: Rect[]; texts: TextCall[] } {
  const rects: Rect[] = [];
  const texts: TextCall[] = [];
  let fillStyle: unknown = "";
  let globalAlpha = 1;
  const gradient = { addColorStop() {} };
  const raw = {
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
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(fillStyle), alpha: globalAlpha });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
    createLinearGradient() {
      return gradient;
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

const FLOOR: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

const FOCUS = "#f8f8f8";
const AVAILABLE = "#5fd7ff";
const ROUTE = "#ffb000";
const DANGER_FILL = "rgba(255, 70, 70, 0.28)";
const DANGER_EDGE = "#ff5a5a";
const ALLY_MARK = "#ff4d4d";
const RIVAL_MARK = "#ffd166";
const DIRECT = "#ff8a5c";
const AREA = "#ffd166";
const ACTIVE_BG = "#3c2818";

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
    level: 1,
    x,
    y,
    hp: 20,
    maxHp: 20,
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

function match(units: Unit[], intents: Intent[] = [], order?: string[]): Match {
  return {
    board: FLOOR,
    units,
    devices: [],
    intents,
    round: 1,
    order: order ?? units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function linear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function channel(hex: string, shift: number): number {
  return (Number.parseInt(hex.slice(1), 16) >> shift) & 255;
}

function luminance(hex: string): number {
  return (
    0.2126 * linear(channel(hex, 16) / 255) +
    0.7152 * linear(channel(hex, 8) / 255) +
    0.0722 * linear(channel(hex, 0) / 255)
  );
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function markerY(rec: { rects: Rect[] }): number | undefined {
  return rec.rects.find((r) => r.fill === "#f8c060")?.y;
}

function withTables(m: Match, ...tables: Cell[]): Match {
  return {
    ...m,
    board: {
      ...m.board,
      terrain: (p: Cell) => (tables.some((t) => t.x === p.x && t.y === p.y) ? "table" : "floor"),
    },
  };
}

function shelterSignatures(m: Match): { labels: string[]; bgCount: number } {
  const rec = mockCtx();
  drawShelter(rec.ctx, m);
  return {
    labels: rec.texts.map((t) => t.text),
    bgCount: rec.rects.filter((r) => r.fill === SHELTER_BG).length,
  };
}

const originalState = game.state;

afterEach(() => {
  setWindowTheme(0);
  setState(originalState);
  game.timers.clear();
  game.shake = 0;
  game.fade.color = "#000000";
  game.fade.alpha = 0;
});

test("T66: los cuatro temas usan su acento y dejan visible foco, cola y peligro", () => {
  expect(WINDOW_THEMES).toHaveLength(4);
  const hero = unit("hero", "Novato", "party", 2, 2);
  const foe = unit("goblin", "Duende", "enemy", 7, 2);
  const m = match([hero, foe], [], ["hero", "goblin"]);

  for (const [index, theme] of WINDOW_THEMES.entries()) {
    setWindowTheme(index);

    const ribbon = mockCtx();
    drawOrder(ribbon.ctx, m);
    const accent = ribbon.rects.filter((r) => r.fill === theme.tint);
    expect(accent.length).toBeGreaterThanOrEqual(4);
    expect(accent.some((r) => r.x === 2 && r.y === 1 && r.w === 125 && r.h === 1)).toBe(true);
    expect(accent.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 256 && r.y + r.h <= 16)).toBe(
      true,
    );
    expect(ribbon.texts.some((t) => t.text === "Novato" && t.color === "#ffffff")).toBe(true);

    const path = mockCtx();
    const paths: Cell[][] = [
      [
        { x: 3, y: 2 },
        { x: 4, y: 2 },
      ],
      [{ x: 2, y: 3 }],
    ];
    drawPath(path.ctx, m, { x: 3, y: 2 }, paths);
    const focus = path.rects.filter((r) => r.fill === FOCUS);
    expect(focus).toHaveLength(8);
    expect(focus.every((r) => r.x >= 48 && r.x + r.w <= 64 && r.y >= 64 && r.y + r.h <= 80)).toBe(
      true,
    );

    const danger = mockCtx();
    drawDanger(danger.ctx, m, [
      { x: 2, y: 2 },
      { x: 7, y: 2 },
    ]);
    expect(danger.rects.some((r) => r.fill === DANGER_EDGE)).toBe(true);
    expect(danger.rects.some((r) => r.fill === ALLY_MARK)).toBe(true);
    expect(danger.rects.some((r) => r.fill === RIVAL_MARK)).toBe(true);
    expect(
      danger.rects.every((r) => r.x >= 0 && r.y >= 32 && r.x + r.w <= 256 && r.y + r.h <= 176),
    ).toBe(true);

    for (const color of [FOCUS, DANGER_EDGE, DIRECT, AREA]) {
      expect(contrast(color, theme.top)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, theme.bottom)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast("#ffffff", ACTIVE_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.tint, ACTIVE_BG)).toBeGreaterThanOrEqual(4.5);
  }
});

test("T66: alcance, ruta, selección, amenaza y peligro se distinguen por su forma", () => {
  const hero = unit("hero", "Novato", "party", 2, 2);
  const troll = unit("troll", "Troll", "enemy", 7, 2);
  const mage = unit("mage", "Maga", "enemy", 12, 7);
  const m = match([hero, troll, mage], [], ["hero", "troll", "mage"]);

  const path = mockCtx();
  const paths: Cell[][] = [
    [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ],
    [{ x: 2, y: 3 }],
  ];
  drawPath(path.ctx, m, { x: 3, y: 2 }, paths);

  const reachable = path.rects.filter((r) => r.fill === AVAILABLE);
  expect(reachable.length).toBeGreaterThanOrEqual(2);
  expect(reachable.every((r) => r.w === 4 && r.h === 4)).toBe(true);
  const route = path.rects.filter((r) => r.fill === ROUTE);
  expect(route).toEqual([
    { x: 39, y: 71, w: 18, h: 2, fill: ROUTE, alpha: 1 },
    { x: 53, y: 69, w: 6, h: 1, fill: ROUTE, alpha: 1 },
    { x: 53, y: 74, w: 6, h: 1, fill: ROUTE, alpha: 1 },
    { x: 53, y: 70, w: 1, h: 4, fill: ROUTE, alpha: 1 },
    { x: 58, y: 70, w: 1, h: 4, fill: ROUTE, alpha: 1 },
  ]);
  const focus = path.rects.filter((r) => r.fill === FOCUS);
  expect(focus).toHaveLength(8);
  expect(focus.every((r) => (r.w === 1 && r.h <= 5) || (r.h === 1 && r.w <= 5))).toBe(true);
  expect(focus.some((r) => r.w > 1 && r.h > 1)).toBe(false);

  const directIntent: Intent = {
    actor: "troll",
    name: "Zasca",
    target: "hero",
    cells: [{ x: 2, y: 2 }],
    damage: 5,
  };
  const areaIntent: Intent = {
    actor: "mage",
    name: "Oleada",
    target: null,
    cells: [
      { x: 7, y: 6 },
      { x: 8, y: 6 },
    ],
    damage: 3,
  };
  const threatened = match(
    [hero, troll, mage],
    [directIntent, areaIntent],
    ["hero", "troll", "mage"],
  );
  const threats = mockCtx();
  drawWarnings(threats.ctx, threatened, { x: 2, y: 2 });

  const direct = threats.rects.filter((r) => r.fill === DIRECT);
  expect(direct.some((r) => r.w === 4 && r.h === 1)).toBe(true);
  expect(direct.some((r) => r.x === 39 && r.y === 71 && r.w === 2 && r.h === 2)).toBe(true);
  const area = threats.rects.filter((r) => r.fill === AREA);
  const areaCells = area.filter((r) => r.x >= 112 && r.x < 144 && r.y >= 128 && r.y < 144);
  expect(areaCells.length).toBeGreaterThan(10);
  expect(areaCells.every((r) => r.w === 1 && r.h === 1)).toBe(true);
  expect(area.some((r) => r.w === 5 && r.h === 1)).toBe(true);

  const danger = mockCtx();
  drawDanger(danger.ctx, threatened, [
    { x: 2, y: 2 },
    { x: 7, y: 2 },
  ]);
  const cells = danger.rects.filter((r) => r.fill === DANGER_FILL);
  expect(cells).toEqual([
    { x: 32, y: 64, w: 16, h: 16, fill: DANGER_FILL, alpha: 1 },
    { x: 112, y: 64, w: 16, h: 16, fill: DANGER_FILL, alpha: 1 },
  ]);
  const edges = danger.rects.filter((r) => r.fill === DANGER_EDGE);
  expect(edges).toHaveLength(8);
  expect(edges.every((r) => (r.w === 16 && r.h === 1) || (r.w === 1 && r.h === 16))).toBe(true);
  const ally = danger.rects.filter((r) => r.fill === ALLY_MARK);
  expect(ally.some((r) => r.w === 2 && r.h === 5)).toBe(true);
  expect(ally.some((r) => r.w === 2 && r.h === 2)).toBe(true);
  const rival = danger.rects.filter((r) => r.fill === RIVAL_MARK);
  expect(rival.some((r) => r.w === 8 && r.h === 2)).toBe(true);
});

test("T66: la ayuda de peligro y cobertura se lee en los cuatro temas", () => {
  for (const [index, theme] of WINDOW_THEMES.entries()) {
    setWindowTheme(index);
    const help = mockCtx();
    drawHelp(help.ctx, 1);
    const shown = [...new Set(help.texts.map((t) => t.text))].join(" ");
    expect(shown).toContain("Peligro y cobertura");
    expect(shown).toContain("mesa");
    expect(shown).toContain("cobertura");
    expect(contrast("#f8c060", theme.top)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#f8c060", theme.bottom)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(FOCUS, theme.top)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(FOCUS, theme.bottom)).toBeGreaterThanOrEqual(4.5);
  }
});

test("T66: drawShelter dibuja escudo y porcentaje en y32 sobre la casilla protegida", () => {
  const hero = unit("hero", "Novato", "party", 2, 2);
  const uncovered = unit("mage", "Maga", "party", 10, 7);
  const foe = unit("goblin", "Duende", "enemy", 4, 2);
  const base = withTables(match([hero, uncovered, foe], [], ["hero", "mage", "goblin"]), {
    x: 3,
    y: 2,
  });
  const before = JSON.stringify(base);
  const rec = mockCtx();
  drawShelter(rec.ctx, base);
  expect(JSON.stringify(base)).toBe(before);

  const again = mockCtx();
  drawShelter(again.ctx, base);
  expect(again.rects).toEqual(rec.rects);
  expect(again.texts).toEqual(rec.texts);

  const backgrounds = rec.rects.filter((r) => r.fill === SHELTER_BG);
  expect(backgrounds).toHaveLength(1);
  const badge = backgrounds[0];
  if (!badge) throw new Error("Falta la insignia de escudo");
  expect(badge).toMatchObject({ x: 33, y: 65, h: 12 });
  expect(badge.w).toBe(1 + 7 + 1 + measureText("35%") + 1);
  expect(badge.x + badge.w).toBeLessThanOrEqual(256);
  expect(badge.y + badge.h).toBeLessThanOrEqual(176);

  const shield = rec.rects.filter((r) => r.fill === SHELTER_COLOR);
  expect(shield).toHaveLength(42);
  expect(shield.every((r) => r.w === 1 && r.h === 1)).toBe(true);
  const xs = shield.map((r) => r.x);
  const ys = shield.map((r) => r.y);
  expect(Math.min(...xs)).toBe(badge.x + 1);
  expect(Math.max(...xs)).toBe(badge.x + 7);
  expect(Math.min(...ys)).toBe(badge.y + 1);
  expect(Math.max(...ys)).toBe(badge.y + 8);
  expect(shield.some((r) => r.x === badge.x + 1 && r.y === badge.y + 1)).toBe(false);
  expect(shield.some((r) => r.x === badge.x + 2 && r.y === badge.y + 1)).toBe(true);
  expect(shield.some((r) => r.x === badge.x + 4 && r.y === badge.y + 8)).toBe(true);

  expect(rec.texts).toHaveLength(1);
  const label = rec.texts[0];
  expect(label).toMatchObject({
    text: "35%",
    x: badge.x + 9,
    y: badge.y + 1,
    color: SHELTER_TEXT,
  });

  const edgeHero = unit("edge", "Borde", "party", 15, 8);
  const edgeFoe = unit("edge-foe", "Rival", "enemy", 13, 8);
  const edge = withTables(match([edgeHero, edgeFoe]), { x: 14, y: 8 });
  const edgeRec = mockCtx();
  drawShelter(edgeRec.ctx, edge);
  const edgeBadge = edgeRec.rects.find((r) => r.fill === SHELTER_BG);
  if (!edgeBadge) throw new Error("Falta la insignia del borde");
  expect(edgeBadge.x + edgeBadge.w).toBe(256);
  expect(edgeBadge.y).toBe(161);
  for (const r of edgeRec.rects) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(32);
    expect(r.x + r.w).toBeLessThanOrEqual(256);
    expect(r.y + r.h).toBeLessThanOrEqual(176);
  }
  expect(edgeRec.texts.map((t) => t.text)).toEqual(["35%"]);
});

test("T66: drawShelter exige cover>0 contra rival dirigido o cercano y vivo", () => {
  const nearby = withTables(
    match([unit("hero", "Novato", "party", 2, 2), unit("goblin", "Duende", "enemy", 4, 2)]),
    { x: 3, y: 2 },
  );
  expect(shelterSignatures(nearby)).toEqual({ labels: ["35%"], bgCount: 1 });

  const boundary = withTables(
    match([
      unit("hero", "Novato", "party", 1, 1),
      unit("goblin", "Duende", "enemy", 1 + SHELTER_RADIUS, 1),
    ]),
    { x: 3, y: 1 },
  );
  expect(shelterSignatures(boundary).bgCount).toBe(1);

  const far = withTables(
    match([unit("hero", "Novato", "party", 1, 1), unit("goblin", "Duende", "enemy", 8, 1)]),
    { x: 4, y: 1 },
  );
  expect(shelterSignatures(far)).toEqual({ labels: [], bgCount: 0 });

  const directed = withTables(
    match(
      [unit("hero", "Novato", "party", 1, 1), unit("goblin", "Duende", "enemy", 8, 1)],
      [{ actor: "goblin", name: "Zasca", target: "hero", cells: [{ x: 1, y: 1 }], damage: 5 }],
    ),
    { x: 4, y: 1 },
  );
  expect(shelterSignatures(directed)).toEqual({ labels: ["35%"], bgCount: 1 });

  const areaOnly = withTables(
    match(
      [unit("hero", "Novato", "party", 1, 1), unit("goblin", "Duende", "enemy", 8, 1)],
      [{ actor: "goblin", name: "Oleada", target: null, cells: [{ x: 1, y: 1 }], damage: 5 }],
    ),
    { x: 4, y: 1 },
  );
  expect(shelterSignatures(areaOnly).bgCount).toBe(0);

  const noCover = match(
    [unit("hero", "Novato", "party", 2, 2), unit("goblin", "Duende", "enemy", 4, 2)],
    [{ actor: "goblin", name: "Zasca", target: "hero", cells: [{ x: 2, y: 2 }], damage: 5 }],
  );
  expect(shelterSignatures(noCover).bgCount).toBe(0);

  const deadParty = withTables(
    match([
      unit("hero", "Novato", "party", 2, 2, { hp: 0 }),
      unit("goblin", "Duende", "enemy", 4, 2),
    ]),
    { x: 3, y: 2 },
  );
  expect(shelterSignatures(deadParty).bgCount).toBe(0);

  const deadEnemy = withTables(
    match([
      unit("hero", "Novato", "party", 2, 2),
      unit("goblin", "Duende", "enemy", 4, 2, { hp: 0 }),
    ]),
    { x: 3, y: 2 },
  );
  expect(shelterSignatures(deadEnemy).bgCount).toBe(0);

  const deadTarget = withTables(
    match(
      [unit("hero", "Novato", "party", 1, 1), unit("goblin", "Duende", "enemy", 8, 1, { hp: 0 })],
      [{ actor: "goblin", name: "Zasca", target: "hero", cells: [{ x: 1, y: 1 }], damage: 5 }],
    ),
    { x: 4, y: 1 },
  );
  expect(shelterSignatures(deadTarget).bgCount).toBe(0);
});

test("T66: el escudo de cobertura mantiene forma y contraste en los cuatro temas", () => {
  const hero = unit("hero", "Novato", "party", 2, 2);
  const foe = unit("goblin", "Duende", "enemy", 4, 2);
  const m = withTables(match([hero, foe]), { x: 3, y: 2 });
  let first: string | undefined;
  for (const [index, theme] of WINDOW_THEMES.entries()) {
    setWindowTheme(index);
    const rec = mockCtx();
    drawShelter(rec.ctx, m);
    expect(rec.texts.map((t) => t.text)).toEqual(["35%"]);
    expect(rec.rects.filter((r) => r.fill === SHELTER_COLOR)).toHaveLength(42);
    expect(rec.rects.filter((r) => r.fill === SHELTER_BG)).toHaveLength(1);
    const signature = JSON.stringify({ rects: rec.rects, texts: rec.texts });
    first ??= signature;
    expect(signature).toBe(first);
    for (const color of [SHELTER_COLOR, SHELTER_TEXT]) {
      expect(contrast(color, theme.top)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, theme.bottom)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(SHELTER_COLOR, SHELTER_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(SHELTER_TEXT, SHELTER_BG)).toBeGreaterThanOrEqual(4.5);
  }
});

test("T66: la preferencia guardada de movimiento reducido evita destellos", async () => {
  const savedOn = newGame();
  savedOn.settings.reducedMotion = true;
  const restoredOn = parseSave(serialize(savedOn));
  expect(restoredOn?.settings.reducedMotion).toBe(true);
  if (!restoredOn) throw new Error("No se pudo restaurar la partida con movimiento reducido");
  setState(restoredOn);
  expect(reducedMotion()).toBe(true);

  game.timers.clear();
  game.fade.alpha = 0;
  game.fade.color = "#000000";
  const flash = fadeTo({ alpha: 1, seconds: 0.05, color: "#ffffff" });
  game.timers.update(0.05);
  await flash;
  expect(game.fade.alpha).toBeGreaterThan(0);
  expect(game.fade.alpha).toBeLessThanOrEqual(0.25);
  shake(1);
  expect(game.shake).toBe(0);

  const savedOff = newGame();
  savedOff.settings.reducedMotion = false;
  const previousMatchMedia = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  try {
    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }),
    });
    const restoredOff = parseSave(serialize(savedOff));
    expect(restoredOff?.settings.reducedMotion).toBe(false);
    if (restoredOff) {
      setState(restoredOff);
      expect(reducedMotion()).toBe(false);
    }
  } finally {
    if (previousMatchMedia) Object.defineProperty(globalThis, "matchMedia", previousMatchMedia);
    else Reflect.deleteProperty(globalThis, "matchMedia");
  }
});

test("T66: con movimiento reducido el tablero se congela y el turno se completa", () => {
  const hero = unit("hero", "Novato", "party", 3, 3, { id: "novato" });
  const foe = unit("goblin", "Duende", "enemy", 7, 3, { id: "spambot" });
  const m = match([hero, foe], [], ["hero", "goblin"]);
  const moving = { key: "hero", position: { x: 4, y: 3 }, anim: "walk-side" };
  const hit = { key: "goblin", amount: 12 };

  const still = mockCtx();
  drawUnits(still.ctx, m, 0, moving, hit);
  const repeated = mockCtx();
  drawUnits(repeated.ctx, m, 0, moving, hit);
  expect(still.rects).toEqual(repeated.rects);
  expect(still.texts).toEqual(repeated.texts);
  expect(still.texts.some((t) => t.text === "12")).toBe(true);
  const stillOutline = still.rects.filter((r) => r.fill === "#181010");
  expect(stillOutline.length).toBeGreaterThan(0);
  expect(stillOutline.every((r) => r.alpha === 1)).toBe(true);

  const animated = mockCtx();
  drawUnits(animated.ctx, m, 0.3, moving, hit);
  expect(animated.rects).not.toEqual(still.rects);
  expect(animated.rects.some((r) => r.fill === "#181010" && r.alpha < 1)).toBe(true);
  expect(markerY(animated)).not.toBe(markerY(still));

  const walker = unit("hero", "Novato", "party", 3, 3, { id: "novato", steps: 4 });
  const walkMatch = match([walker, foe], [], ["hero", "goblin"]);
  const walk = new Walk(
    walker,
    [
      { x: 4, y: 3 },
      { x: 5, y: 3 },
    ],
    true,
  );
  expect(walk.update(0)).toBe(true);
  expect({ x: walker.x, y: walker.y }).toEqual({ x: 5, y: 3 });
  expect(walker.steps).toBe(2);
  expect(walk.position).toEqual({ x: 5, y: 3 });
  expect(walk.anim).toBe("idle-side");
  finishTurn(walkMatch);
  expect(walkMatch.order).toEqual(["goblin"]);
  const ribbon = mockCtx();
  drawOrder(ribbon.ctx, walkMatch);
  expect(ribbon.texts.some((t) => t.text === "Duende")).toBe(true);

  const slowWalker = unit("hero", "Novato", "party", 3, 3, { id: "novato", steps: 4 });
  const slow = new Walk(
    slowWalker,
    [
      { x: 4, y: 3 },
      { x: 5, y: 3 },
    ],
    false,
  );
  expect(slow.update(0)).toBe(false);
  expect({ x: slowWalker.x, y: slowWalker.y }).toEqual({ x: 3, y: 3 });
  expect(slowWalker.steps).toBe(4);
});
