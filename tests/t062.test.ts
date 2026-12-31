import { expect, test } from "bun:test";
import { drawWarnings } from "../src/game/tactics/warnings";
import type { Cell, Intent, Match, Unit } from "../src/game/tactics/types";

type Rect = { x: number; y: number; w: number; h: number; fill: string };
type Text = { text: string; x: number; y: number; fill: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value;
}

function mockCtx(): { ctx: CanvasRenderingContext2D; rects: Rect[]; texts: Text[] } {
  const rects: Rect[] = [];
  const texts: Text[] = [];
  const raw = {
    fillStyle: "",
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: raw.fillStyle });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, fill: raw.fillStyle });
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

function unit(key: string, name: string, side: Unit["side"], x: number, y: number, hp = 10): Unit {
  return {
    key,
    id: key,
    side,
    name,
    x,
    y,
    level: 1,
    hp,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

function match(units: Unit[], intents: Intent[], order: string[] = []): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents,
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

function hasRect(rects: Rect[], x: number, y: number, w: number, h: number): boolean {
  return rects.some((r) => r.x === x && r.y === y && r.w === w && r.h === h);
}

function headerTexts(texts: Text[]): string {
  return [...new Set(texts.map((t) => t.text))].join("\n");
}

test("T62: el golpe directo marca objetivo, icono compacto y línea superior", () => {
  const troll = unit("troll", "Troll", "enemy", 3, 3);
  const hero = unit("hero", "Novato", "party", 6, 2);
  const intent: Intent = {
    actor: "troll",
    name: "Zasca",
    target: "hero",
    cells: [{ x: 6, y: 2 }],
    damage: 12,
  };
  const m = match([troll, hero], [intent], ["troll"]);
  const { ctx, rects, texts } = mockCtx();

  drawWarnings(ctx, m, { x: 0, y: 0 });

  // Objetivo directo en (6,2) -> pantalla (96,64): esquinas sólidas y cruz central.
  expect(hasRect(rects, 96, 64, 4, 1)).toBe(true);
  expect(hasRect(rects, 108, 64, 4, 1)).toBe(true);
  expect(hasRect(rects, 96, 79, 4, 1)).toBe(true);
  expect(hasRect(rects, 108, 79, 4, 1)).toBe(true);
  expect(hasRect(rects, 103, 71, 2, 2)).toBe(true);
  // No se dibuja trama de zona en el objetivo directo.
  expect(hasRect(rects, 100, 64, 1, 1)).toBe(false);

  // Icono compacto del atacante (3,3) -> (48,80), esquina superior derecha de la celda.
  expect(hasRect(rects, 58, 81, 5, 5)).toBe(true);
  // El icono directo no usa el píxel superior central del rombo de zona.
  expect(rects.some((r) => r.x === 60 && r.y === 81 && r.fill === "#ff8a5c")).toBe(false);

  const text = headerTexts(texts);
  expect(text).toContain("Troll");
  expect(text).toContain("Zasca");
  expect(text).toContain("Novato");
  expect(text).toContain("12");
  for (const t of texts) {
    expect(t.y).toBeGreaterThanOrEqual(16);
    expect(t.y).toBeLessThanOrEqual(31);
    expect(t.x).toBeGreaterThanOrEqual(0);
  }
});

test("T62: la zona peligrosa usa trama punteada y al enfocar al atacante muestra su intención", () => {
  const troll = unit("troll", "Troll", "enemy", 2, 2);
  const mago = unit("mago", "Mago", "enemy", 9, 6);
  const hero = unit("hero", "Novato", "party", 6, 2);
  const direct: Intent = {
    actor: "troll",
    name: "Zasca",
    target: "hero",
    cells: [{ x: 6, y: 2 }],
    damage: 12,
  };
  const area: Intent = {
    actor: "mago",
    name: "Flame",
    target: null,
    cells: [
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ],
    damage: 8,
  };
  const m = match([troll, mago, hero], [direct, area], ["troll", "mago"]);
  const { ctx, rects, texts } = mockCtx();

  drawWarnings(ctx, m, { x: 9, y: 6 });

  // Zona (5,4)->(80,96) y (6,4)->(96,96): contorno discontinuo solo en el borde exterior.
  expect(hasRect(rects, 80, 96, 1, 1)).toBe(true);
  expect(hasRect(rects, 80, 97, 1, 1)).toBe(true);
  expect(hasRect(rects, 96, 96, 1, 1)).toBe(true);
  expect(hasRect(rects, 111, 111, 1, 1)).toBe(true);
  // Sin trama diagonal ni borde en la arista compartida entre ambas casillas.
  expect(hasRect(rects, 81, 97, 1, 1)).toBe(false);
  expect(hasRect(rects, 95, 104, 1, 1)).toBe(false);
  expect(hasRect(rects, 96, 104, 1, 1)).toBe(false);
  expect(hasRect(rects, 80, 96, 4, 1)).toBe(false);
  expect(hasRect(rects, 87, 103, 2, 2)).toBe(false);

  // Icono de zona en (9,6) -> (144,128): rombo con píxel superior central.
  expect(hasRect(rects, 154, 129, 5, 5)).toBe(true);
  expect(rects.some((r) => r.x === 156 && r.y === 129 && r.fill === "#ffd166")).toBe(true);

  const focused = headerTexts(texts);
  expect(focused).toContain("Mago");
  expect(focused).toContain("Flame");
  expect(focused).toContain("zona peligrosa");
  expect(focused).toContain("8");

  const fallback = mockCtx();
  drawWarnings(fallback.ctx, m, { x: 15, y: 8 });
  const next = headerTexts(fallback.texts);
  expect(next).toContain("Troll");
  expect(next).toContain("Zasca");
  expect(next).toContain("Novato");
  expect(next).not.toContain("zona peligrosa");

  const focusedDirect = mockCtx();
  drawWarnings(focusedDirect.ctx, m, { x: 2, y: 2 });
  expect(headerTexts(focusedDirect.texts)).toContain("Zasca");
});

test("T62: sin intenciones vivas no dibuja nada y las celdas fuera del tablero se ignoran", () => {
  const hero = unit("hero", "Novato", "party", 6, 2);
  const empty = mockCtx();
  drawWarnings(empty.ctx, match([hero], []), { x: 6, y: 2 });
  expect(empty.rects).toHaveLength(0);
  expect(empty.texts).toHaveLength(0);

  const dead = unit("dead", "Muerto", "enemy", 3, 3, 0);
  const deadRun = mockCtx();
  drawWarnings(
    deadRun.ctx,
    match(
      [dead, hero],
      [{ actor: "dead", name: "Zasca", target: "hero", cells: [{ x: 6, y: 2 }], damage: 5 }],
    ),
    { x: 3, y: 3 },
  );
  expect(deadRun.rects).toHaveLength(0);
  expect(deadRun.texts).toHaveLength(0);

  const mago = unit("mago", "Mago", "enemy", 1, 1);
  const cells: Cell[] = [
    { x: -1, y: 0 },
    { x: 16, y: 0 },
  ];
  const m = match([mago, hero], [{ actor: "mago", name: "Flame", target: null, cells, damage: 4 }]);
  const before = JSON.stringify(m);
  const out = mockCtx();
  drawWarnings(out.ctx, m, { x: 1, y: 1 });
  expect(JSON.stringify(m)).toBe(before);
  // Fuera del tablero solo queda el icono del atacante y la cabecera.
  expect(out.rects).toHaveLength(12);
  expect(out.rects.every((r) => r.x >= 0 && r.x < 256 && r.y >= 16)).toBe(true);
});
