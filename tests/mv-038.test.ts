import { afterAll, beforeAll, expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import { measureText } from "../src/engine/gfx";
import { BattleScene, GUARD_COLOR } from "../src/game/battle";
import { game } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const BOX = { x: 4, y: 164, w: 172, h: 56 };
const NAME_X = BOX.x + 20;
const HP_RIGHT = BOX.x + 114;
const MP_RIGHT = BOX.x + 138;
const ATB = { x: BOX.x + 145, yOffset: 4, w: 21, h: 3 };

type Rect = { x: number; y: number; w: number; h: number };
type RectCall = Rect & { fill: unknown };
type TextCall = { text: string; x: number; y: number; color: string };

let active: ReturnType<typeof makeRecorder> | null = null;

function makeRecorder() {
  let fillStyle: unknown = "#000000";
  const rects: RectCall[] = [];
  const texts: TextCall[] = [];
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
    createLinearGradient() {
      return { addColorStop() {} };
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

function setup(ids: string[] = ["novato"]) {
  const previous = game.state;
  game.state = newGame();
  for (const id of ids) {
    if (id !== "novato") joinParty(game.state, id);
  }
  const scene = new BattleScene({ encounter: { enemies: [] }, backdrop: () => {} });
  const party = scene["party"];
  for (const f of party) f.mp = 20;
  return {
    scene,
    party,
    restore: () => {
      game.timers.clear();
      game.state = previous;
    },
  };
}

async function settle(promise: Promise<void>): Promise<void> {
  let finished = false;
  void promise.then(
    () => {
      finished = true;
    },
    () => {
      finished = true;
    },
  );
  for (let i = 0; i < 1000; i++) {
    game.timers.update(0.05);
    await Promise.resolve();
    if (finished) {
      await promise;
      return;
    }
  }
  throw new Error("La acción no terminó");
}

type Fighter = ReturnType<typeof setup>["party"][number];

async function applyGuard(scene: BattleScene, actor: Fighter): Promise<void> {
  const tech = techDef("ahorro");
  if (!tech) throw new Error("Falta Ahorro");
  const targets = scene["party"].filter((f) => f.hp > 0);
  await settle(scene["doTech"]({ kind: "tech", actor, tech, partners: [], targets }));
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

function guardRects(rec: ReturnType<typeof makeRecorder>, rowY: number) {
  return rec.rects.filter((r) => r.fill === GUARD_COLOR && r.y >= rowY && r.y < rowY + 12);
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

function overlapsValueOrName(badge: Rect, f: Fighter, rowY: number) {
  const nameW = measureText(f.name);
  const hpText = String(f.hp);
  const hpW = measureText(hpText);
  const mpText = String(f.mp);
  const mpW = measureText(mpText);
  return [
    { x: NAME_X, y: rowY, w: nameW, h: 12 },
    { x: HP_RIGHT - hpW, y: rowY, w: hpW, h: 12 },
    { x: MP_RIGHT - mpW, y: rowY, w: mpW, h: 12 },
    { x: ATB.x - 1, y: rowY + ATB.yOffset - 1, w: ATB.w + 2, h: ATB.h + 2 },
  ].some((r) => overlaps(badge, r));
}

test("la guardia aparece al aplicarla, persiste y no tapa PV, PM ni ATB", async () => {
  const { scene, party, restore } = setup(["novato", "tute07011988"]);
  try {
    const hero = party[0];
    const tute = party[1];
    if (!hero || !tute) throw new Error("Faltan combatientes");
    expect(guardRects(drawStatus(scene), BOX.y + 8)).toHaveLength(0);
    expect(guardRects(drawStatus(scene), BOX.y + 22)).toHaveLength(0);

    await applyGuard(scene, tute);
    expect(tute.guard).toBeCloseTo(0.3);
    expect(hero.guard).toBeCloseTo(0.3);

    for (let frame = 0; frame < 3; frame++) {
      const rec = drawStatus(scene);
      party.forEach((f, i) => {
        const rowY = BOX.y + 8 + 14 * i;
        const marks = guardRects(rec, rowY);
        expect(marks.length).toBeGreaterThanOrEqual(4);
        const badge = bbox(marks);
        expect(badge.w).toBe(5);
        expect(badge.h).toBe(6);
        expect(badge.x).toBeGreaterThanOrEqual(BOX.x);
        expect(badge.x + badge.w).toBeLessThanOrEqual(BOX.x + BOX.w);
        expect(overlapsValueOrName(badge, f, rowY)).toBe(false);
      });
    }

    const rec = drawStatus(scene);
    expect(rec.texts.some((t) => t.text === String(tute.hp) && t.color !== "#181010")).toBe(true);
    expect(rec.texts.some((t) => t.text === String(tute.mp) && t.color !== "#181010")).toBe(true);
    expect(rec.rects.some((r) => r.fill === "#f8c040" || r.fill === "#58a0f8")).toBe(true);
  } finally {
    restore();
  }
});

test("un nombre ancho y PV de cuatro cifras mantienen el indicador fuera de los números", async () => {
  const { scene, party, restore } = setup(["novato", "tute07011988"]);
  try {
    const tute = party[1];
    if (!tute) throw new Error("Falta tute07011988");
    await applyGuard(scene, tute);
    tute.hp = 1234;
    const rec = drawStatus(scene);
    const marks = guardRects(rec, BOX.y + 8 + 14);
    expect(marks.length).toBeGreaterThanOrEqual(4);
    const badge = bbox(marks);
    expect(badge.x).toBeGreaterThanOrEqual(BOX.x);
    expect(badge.x + badge.w).toBeLessThanOrEqual(BOX.x + BOX.w);
    expect(overlapsValueOrName(badge, tute, BOX.y + 8 + 14)).toBe(false);
  } finally {
    restore();
  }
});

test("la guardia deja de mostrarse al expirar a cero", async () => {
  const { scene, party, restore } = setup();
  try {
    const hero = party[0];
    if (!hero) throw new Error("Falta el protagonista");
    await applyGuard(scene, hero);
    expect(hero.guard).toBeCloseTo(0.3);
    expect(guardRects(drawStatus(scene), BOX.y + 8).length).toBeGreaterThan(0);

    hero.guard = 0;
    expect(guardRects(drawStatus(scene), BOX.y + 8)).toHaveLength(0);
  } finally {
    restore();
  }
});

test("caer KO oculta la guardia sin alterar el estado que queda guardado", async () => {
  const { scene, party, restore } = setup();
  try {
    const hero = party[0];
    if (!hero) throw new Error("Falta el protagonista");
    await applyGuard(scene, hero);
    expect(guardRects(drawStatus(scene), BOX.y + 8).length).toBeGreaterThan(0);

    hero.hp = 0;
    scene["knockOut"](hero);
    expect(hero.guard).toBeCloseTo(0.3);
    expect(guardRects(drawStatus(scene), BOX.y + 8)).toHaveLength(0);
  } finally {
    restore();
  }
});
