import { afterEach, expect, spyOn, test } from "bun:test";
import { techDef } from "../src/data/techs";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { Timers } from "../src/engine/tween";
import { BattleScene, DELTA_FX_COLOR, HUCHA_FX_COLOR } from "../src/game/battle";
import { game, setState } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const originalState = game.state;
const originalTimers = game.timers;

afterEach(() => {
  game.timers.clear();
  game.timers = originalTimers;
  setState(originalState);
});

type RectCall = { x: number; y: number; w: number; h: number; fill: unknown };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "createLinearGradient" in value && "fillText" in value;
}

function makeRecorder() {
  let fillStyle: unknown = "#000000";
  let globalAlpha = 1;
  const rects: RectCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v: number) {
      globalAlpha = v;
    },
    font: "",
    textBaseline: "",
    strokeStyle: "",
    lineWidth: 1,
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: fillStyle });
    },
    strokeRect() {},
    fillText() {},
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    ellipse() {},
    fill() {},
    closePath() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, rects };
}

function arena(ids: string[], enemies: string[], reducedMotion = false) {
  const state = newGame();
  for (const id of ids) if (id !== "novato") joinParty(state, id);
  state.settings.reducedMotion = reducedMotion;
  setState(state);
  game.timers = new Timers();
  const scene = new BattleScene({ encounter: { enemies }, backdrop: () => {} });
  for (const f of scene["fighters"]) {
    f.x = f.homeX;
    f.y = f.homeY;
    if (f.side === "enemy") f.alpha = 1;
  }
  const party = scene["party"];
  for (const f of party) {
    f.level = 12;
    f.mp = 40;
    f.maxMp = 40;
  }
  const foes = scene["foes"];
  return { scene, party, foes };
}

type Unit = ReturnType<typeof arena>["party"][number];

function unit(party: Unit[], id: string): Unit {
  const f = party.find((u) => u.id === id);
  if (!f) throw new Error(`Falta ${id}`);
  return f;
}

function fxRects(rects: RectCall[], color: string): RectCall[] {
  return rects.filter((r) => r.fill === color);
}

function sorted(rects: RectCall[], color: string, direction: "x" | "y") {
  const list = fxRects(rects, color);
  const start = list.map((r) => r[direction]);
  const end = list.map((r) => r[direction] + (direction === "x" ? r.w : r.h));
  return { min: Math.min(...start), max: Math.max(...end) };
}

function withinScreen(rects: RectCall[]): boolean {
  return rects.every(
    (r) =>
      Number.isFinite(r.x) &&
      Number.isFinite(r.y) &&
      r.x >= 0 &&
      r.y >= 0 &&
      r.x + r.w <= SCREEN_W &&
      r.y + r.h <= SCREEN_H,
  );
}

function snapshot(scene: BattleScene): RectCall[] {
  const rec = makeRecorder();
  scene.draw(rec.ctx);
  return rec.rects;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function near(rects: RectCall[], p: { x: number; y: number }, radius: number): boolean {
  return rects.some((r) => {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    return Math.hypot(cx - p.x, cy - p.y) <= radius;
  });
}

async function drive(
  task: Promise<void>,
  dt: number,
  probe?: (elapsed: number) => void,
): Promise<number> {
  let done = false;
  void task.then(() => {
    done = true;
  });
  let elapsed = 0;
  for (let i = 0; i < 5000; i++) {
    if (done) break;
    game.timers.update(dt);
    elapsed += dt;
    for (let j = 0; j < 24; j++) await Promise.resolve();
    if (!done && probe) probe(elapsed);
  }
  if (!done) throw new Error("La técnica no terminó");
  return elapsed;
}

async function referenceTicks(
  actorId: string,
  techId: string,
  enemies: string[],
  ids = ["novato"],
): Promise<number> {
  const { scene, party } = arena(ids, enemies);
  const tech = techDef(techId);
  const actor = unit(party, actorId);
  if (!tech) throw new Error(`Falta ${techId}`);
  const targets = scene["foes"];
  if (targets.length === 0) throw new Error("Faltan objetivos");
  const elapsed = await drive(
    scene["doTech"]({ kind: "tech", actor, tech, partners: [], targets }),
    0.005,
  );
  return Math.round(elapsed / 0.005);
}

test("V33: Hucha Eléctrica (doble) flanquea, golpea y vuelve sin cambiar duración ni PM", async () => {
  const reference = await referenceTicks("novato", "rayo-quote", ["troll"]);
  const { scene, party, foes } = arena(["novato", "stiles", "tute07011988"], ["troll"]);
  const actor = unit(party, "novato");
  const partner = unit(party, "tute07011988");
  const bystander = unit(party, "stiles");
  const target = foes[0];
  const tech = techDef("hucha-electrica");
  if (!target || !tech) throw new Error("Falta la técnica o el objetivo");
  bystander.mp = 17;
  const hpBefore = target.hp;
  const rng = spyOn(Math, "random").mockReturnValue(0.5);
  try {
    let cueInfo:
      | { kind: string; points: { x: number; y: number }[]; strike: { x: number; y: number }[] }
      | undefined;
    let prepRects: RectCall[] | undefined;
    let contactRects: RectCall[] | undefined;
    const maxDist: Record<string, number> = {};
    let minPoints = Infinity;
    let minStrike = Infinity;
    let leftOfField = false;
    const elapsed = await drive(
      scene["doTech"]({ kind: "tech", actor, tech, partners: [partner], targets: [target] }),
      0.005,
      () => {
        for (const f of party) {
          maxDist[f.id] = Math.max(
            maxDist[f.id] ?? 0,
            dist({ x: f.x, y: f.y }, { x: f.homeX, y: f.homeY }),
          );
          if (f.x < 0 || f.x > SCREEN_W || f.y < 0 || f.y > 164) leftOfField = true;
        }
        const cue = scene["comboFx"];
        if (!cue) return;
        if (!cueInfo) {
          cueInfo = {
            kind: cue.kind,
            points: cue.points.map((p) => ({ ...p })),
            strike: cue.strike.map((p) => ({ ...p })),
          };
        }
        const point = cueInfo.points[0];
        const strike = cueInfo.strike[0];
        if (point && strike) {
          minPoints = Math.min(minPoints, dist(actor, point), dist(partner, point));
          minStrike = Math.min(minStrike, dist(actor, strike), dist(partner, strike));
        }
        if (!prepRects && cue.t >= 0.2 && cue.t < 0.35) prepRects = snapshot(scene);
        if (!contactRects && cue.t >= 0.35 && cue.t < 0.43) contactRects = snapshot(scene);
      },
    );
    const ticks = Math.round(elapsed / 0.005);
    const left = cueInfo?.points[0];
    const right = cueInfo?.points[1];
    if (!cueInfo || !left || !right || !prepRects || !contactRects) {
      throw new Error("No se observó la coreografía completa");
    }
    expect(cueInfo.kind).toBe("hucha");
    expect(cueInfo.points).toHaveLength(2);
    expect(left.x).toBeLessThan(target.homeX - 10);
    expect(right.x).toBeGreaterThan(target.homeX + 10);
    expect(minPoints).toBeLessThan(1);
    expect(minStrike).toBeLessThan(1);
    expect(maxDist[actor.id] ?? 0).toBeGreaterThan(40);
    expect(maxDist[partner.id] ?? 0).toBeGreaterThan(40);
    expect(maxDist[bystander.id] ?? 0).toBe(0);
    expect(leftOfField).toBe(false);
    expect(actor.x).toBe(actor.homeX);
    expect(actor.y).toBe(actor.homeY);
    expect(partner.x).toBe(partner.homeX);
    expect(partner.y).toBe(partner.homeY);
    expect(target.hp).toBeLessThan(hpBefore);
    expect(actor.mp).toBe(37);
    expect(partner.mp).toBe(37);
    expect(bystander.mp).toBe(17);
    expect(ticks).toBe(reference);
    expect(elapsed).toBeGreaterThan(0.72);
    expect(elapsed).toBeLessThan(0.745);
    expect(fxRects(prepRects, HUCHA_FX_COLOR).length).toBeGreaterThan(0);
    const contact = fxRects(contactRects, HUCHA_FX_COLOR);
    expect(contact.length).toBeGreaterThan(10);
    expect(fxRects(contactRects, DELTA_FX_COLOR)).toHaveLength(0);
    expect(withinScreen(contact)).toBe(true);
    const x = sorted(contactRects, HUCHA_FX_COLOR, "x");
    const y = sorted(contactRects, HUCHA_FX_COLOR, "y");
    expect(x.min).toBeLessThan(target.homeX - 10);
    expect(x.max).toBeGreaterThan(target.homeX + 10);
    expect(x.max - x.min).toBeGreaterThan(y.max - y.min);
  } finally {
    rng.mockRestore();
  }
});

test("V33: Delta MV (triple) forma triángulo, golpea objetivos extremos y vuelve", async () => {
  const reference = await referenceTicks("novato", "chispazo", [
    "troll",
    "troll",
    "troll",
    "troll",
  ]);
  const { scene, party, foes } = arena(
    ["novato", "stiles", "tute07011988"],
    ["troll", "troll", "troll", "troll"],
  );
  const corners: [number, number][] = [
    [4, 44],
    [252, 44],
    [4, 158],
    [252, 158],
  ];
  for (const [i, foe] of foes.entries()) {
    const spot = corners[i];
    if (!spot) continue;
    foe.homeX = spot[0];
    foe.homeY = spot[1];
    foe.x = foe.homeX;
    foe.y = foe.homeY;
  }
  for (const f of party) {
    f.acting = true;
    f.atb = 1;
  }
  const actor = unit(party, "novato");
  const stiles = unit(party, "stiles");
  const tute = unit(party, "tute07011988");
  const users = [actor, stiles, tute];
  const tech = techDef("delta-mv");
  if (!tech) throw new Error("Falta Delta MV");
  const hpBefore = foes.map((f) => f.hp);
  const firstFoe = foes[0];
  if (!firstFoe) throw new Error("Falta el primer objetivo");
  const sentinel = { kind: "attack" as const, actor, target: firstFoe };
  const queue = scene["queue"];
  queue.push(sentinel);
  const queueBefore = queue.length;
  const rng = spyOn(Math, "random").mockReturnValue(0.5);
  try {
    let cueInfo:
      | {
          kind: string;
          points: { x: number; y: number }[];
          strike: { x: number; y: number }[];
          targets: number;
        }
      | undefined;
    let prepRects: RectCall[] | undefined;
    let contactRects: RectCall[] | undefined;
    let lateRects: RectCall[] | undefined;
    const maxDist: Record<string, number> = {};
    let minPoints = Infinity;
    let minStrike = Infinity;
    let outside = false;
    const elapsed = await drive(
      scene["execute"]({
        kind: "tech",
        actor,
        tech,
        partners: [stiles, tute],
        targets: foes,
      }),
      0.005,
      () => {
        for (const f of party) {
          maxDist[f.id] = Math.max(
            maxDist[f.id] ?? 0,
            dist({ x: f.x, y: f.y }, { x: f.homeX, y: f.homeY }),
          );
          if (f.x < 0 || f.x > SCREEN_W || f.y < 0 || f.y > 164) outside = true;
        }
        const cue = scene["comboFx"];
        if (!cue) return;
        if (!cueInfo) {
          cueInfo = {
            kind: cue.kind,
            points: cue.points.map((p) => ({ ...p })),
            strike: cue.strike.map((p) => ({ ...p })),
            targets: cue.targets.length,
          };
        }
        for (const [i, u] of cue.users.entries()) {
          const point = cueInfo.points[i];
          const strike = cueInfo.strike[i];
          if (point) minPoints = Math.min(minPoints, dist(u, point));
          if (strike) minStrike = Math.min(minStrike, dist(u, strike));
        }
        if (!prepRects && cue.t >= 0.2 && cue.t < 0.35) prepRects = snapshot(scene);
        if (!contactRects && cue.t >= 0.35 && cue.t < 0.43) contactRects = snapshot(scene);
        if (!lateRects && cue.t >= 0.59 && cue.t < 0.67) lateRects = snapshot(scene);
      },
    );
    const ticks = Math.round(elapsed / 0.005);
    const pts = cueInfo?.points;
    if (!cueInfo || !pts || pts.length !== 3 || !prepRects || !contactRects) {
      throw new Error("No se observó la coreografía completa");
    }
    const [a, b, c] = pts;
    if (!a || !b || !c) throw new Error("Falta un vértice");
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
    expect(cueInfo.kind).toBe("delta");
    expect(cueInfo.targets).toBe(4);
    expect(area).toBeGreaterThan(300);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(SCREEN_W);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(164);
    }
    expect(minPoints).toBeLessThan(1);
    expect(minStrike).toBeLessThan(1);
    for (const u of users) expect(maxDist[u.id] ?? 0).toBeGreaterThan(20);
    expect(outside).toBe(false);
    expect(queue.length).toBe(queueBefore);
    expect(queue[0]).toBe(sentinel);
    for (const u of users) {
      expect(u.x).toBe(u.homeX);
      expect(u.y).toBe(u.homeY);
      expect(u.mp).toBe(32);
      expect(u.atb).toBe(0);
      expect(u.acting).toBe(false);
    }
    for (const [i, foe] of foes.entries()) {
      expect(foe.hp).toBeLessThan(hpBefore[i] ?? 0);
    }
    expect(ticks).toBe(reference);
    expect(elapsed).toBeGreaterThan(0.96);
    expect(elapsed).toBeLessThan(0.985);
    const prep = fxRects(prepRects, DELTA_FX_COLOR);
    expect(prep.length).toBeGreaterThan(0);
    expect(fxRects(prepRects, HUCHA_FX_COLOR)).toHaveLength(0);
    const contact = fxRects(contactRects, DELTA_FX_COLOR);
    expect(contact.length).toBeGreaterThan(10);
    expect(fxRects(contactRects, HUCHA_FX_COLOR)).toHaveLength(0);
    expect(withinScreen(contact)).toBe(true);
    expect(withinScreen(fxRects(lateRects ?? contactRects, DELTA_FX_COLOR))).toBe(true);
    const late = lateRects ?? contactRects;
    // Los tres vértices, las aristas del triángulo y el primer objetivo tienen tinta del efecto.
    const anchors = pts.map((p) => ({ x: p.x, y: p.y - 13 }));
    for (const v of anchors) expect(near(contact, v, 7)).toBe(true);
    const edges: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 0],
    ];
    for (const [i, j] of edges) {
      const from = anchors[i];
      const to = anchors[j];
      if (!from || !to) throw new Error("Falta un vértice");
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      expect(near(contact, mid, 5)).toBe(true);
    }
    expect(near(contact, { x: 4, y: 44 - 16 }, 11)).toBe(true);
    // Varios objetivos reciben rayos dentro de la ventana de contacto.
    const hitCenters = [0, 1, 2, 3].map((i) => {
      const foe = foes[i];
      return foe ? { x: foe.homeX, y: foe.homeY - foe.size[1] / 2 } : { x: 0, y: 0 };
    });
    const reached = hitCenters.filter((p) => near(late, p, 10)).length;
    expect(reached).toBeGreaterThanOrEqual(2);
  } finally {
    rng.mockRestore();
  }
});

test("V33: Hucha Eléctrica con objetivo grande y pegado al borde no sale de pantalla", async () => {
  const { scene, party, foes } = arena(["novato", "stiles", "tute07011988"], ["lagvos"]);
  const foe = foes[0];
  if (!foe) throw new Error("Falta Lagvos");
  foe.homeX = 4;
  foe.homeY = 156;
  foe.x = foe.homeX;
  foe.y = foe.homeY;
  const actor = unit(party, "novato");
  const partner = unit(party, "tute07011988");
  const tech = techDef("hucha-electrica");
  if (!tech) throw new Error("Falta Hucha Eléctrica");
  let prepRects: RectCall[] | undefined;
  let contactRects: RectCall[] | undefined;
  let points: { x: number; y: number }[] = [];
  const elapsed = await drive(
    scene["doTech"]({ kind: "tech", actor, tech, partners: [partner], targets: [foe] }),
    0.005,
    () => {
      const cue = scene["comboFx"];
      if (!cue) return;
      points = cue.points.map((p) => ({ ...p }));
      if (!prepRects && cue.t >= 0.2 && cue.t < 0.35) prepRects = snapshot(scene);
      if (!contactRects && cue.t >= 0.35 && cue.t < 0.43) contactRects = snapshot(scene);
    },
  );
  if (!prepRects || !contactRects) throw new Error("No se observó la coreografía");
  expect(points).toHaveLength(2);
  for (const p of points) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(SCREEN_W);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(164);
  }
  expect(withinScreen(fxRects(prepRects, HUCHA_FX_COLOR))).toBe(true);
  expect(withinScreen(fxRects(contactRects, HUCHA_FX_COLOR))).toBe(true);
  expect(actor.x).toBe(actor.homeX);
  expect(partner.x).toBe(partner.homeX);
  expect(elapsed).toBeGreaterThan(0.72);
  expect(elapsed).toBeLessThan(0.745);
});

test("V33: Hucha Eléctrica en extremos x=4 y x=252 mantiene brillo y sombra dentro de pantalla", async () => {
  const cases: [number, number][] = [
    [4, 100],
    [SCREEN_W - 4, 100],
    [100, 4],
    [100, 160],
  ];
  for (const [x, y] of cases) {
    const { scene, party, foes } = arena(["novato", "stiles", "tute07011988"], ["troll"]);
    const foe = foes[0];
    if (!foe) throw new Error("Falta el objetivo");
    foe.homeX = x;
    foe.homeY = y;
    foe.x = x;
    foe.y = y;
    const actor = unit(party, "novato");
    const partner = unit(party, "tute07011988");
    const tech = techDef("hucha-electrica");
    if (!tech) throw new Error("Falta Hucha Eléctrica");
    const effectRects: RectCall[] = [];
    let contactSamples = 0;
    const elapsed = await drive(
      scene["doTech"]({ kind: "tech", actor, tech, partners: [partner], targets: [foe] }),
      0.005,
      () => {
        const cue = scene["comboFx"];
        if (!cue || cue.t < 0.35 || cue.t >= cue.total - 0.3) return;
        contactSamples++;
        for (const r of snapshot(scene)) {
          if (r.fill === HUCHA_FX_COLOR || r.fill === "#181020") effectRects.push(r);
        }
      },
    );
    expect(contactSamples).toBeGreaterThan(0);
    expect(effectRects.length).toBeGreaterThan(0);
    expect(withinScreen(effectRects)).toBe(true);
    expect(Math.max(...effectRects.map((r) => r.w))).toBeGreaterThanOrEqual(19);
    expect(actor.x).toBe(actor.homeX);
    expect(actor.y).toBe(actor.homeY);
    expect(partner.x).toBe(partner.homeX);
    expect(partner.y).toBe(partner.homeY);
    expect(elapsed).toBeGreaterThan(0.72);
    expect(elapsed).toBeLessThan(0.745);
  }
});

test("V33: con movimiento reducido nadie se desplaza y las secuencias siguen dibujándose", async () => {
  const cases = [
    {
      techId: "hucha-electrica",
      actor: "novato",
      partners: ["tute07011988"],
      enemies: ["troll"],
      color: HUCHA_FX_COLOR,
      other: DELTA_FX_COLOR,
    },
    {
      techId: "delta-mv",
      actor: "novato",
      partners: ["stiles", "tute07011988"],
      enemies: ["troll", "troll"],
      color: DELTA_FX_COLOR,
      other: HUCHA_FX_COLOR,
    },
  ];
  for (const item of cases) {
    const { scene, party, foes } = arena(["novato", "stiles", "tute07011988"], item.enemies, true);
    const actor = unit(party, item.actor);
    const partners = item.partners.map((id) => unit(party, id));
    const tech = techDef(item.techId);
    if (!tech) throw new Error(`Falta ${item.techId}`);
    let movedDuring = 0;
    let cueMoved: boolean | undefined;
    let prepA: RectCall[] | undefined;
    let prepB: RectCall[] | undefined;
    let contactA: RectCall[] | undefined;
    let contactB: RectCall[] | undefined;
    const elapsed = await drive(
      scene["doTech"]({ kind: "tech", actor, tech, partners, targets: foes }),
      0.005,
      () => {
        for (const f of party) {
          if (f.x !== f.homeX || f.y !== f.homeY) movedDuring++;
        }
        const cue = scene["comboFx"];
        if (!cue) return;
        cueMoved = cue.moved;
        if (!prepA && cue.t >= 0.1 && cue.t < 0.2) prepA = snapshot(scene);
        if (!prepB && cue.t >= 0.2 && cue.t < 0.35) prepB = snapshot(scene);
        if (!contactA && cue.t >= 0.35 && cue.t < 0.38) contactA = snapshot(scene);
        if (!contactB && cue.t >= 0.38 && cue.t < 0.43) contactB = snapshot(scene);
      },
    );
    expect(movedDuring).toBe(0);
    expect(cueMoved).toBe(false);
    if (!prepA || !prepB || !contactA || !contactB) {
      throw new Error("Faltan instantáneas con movimiento reducido");
    }
    expect(fxRects(prepA, item.color)).toEqual(fxRects(prepB, item.color));
    expect(fxRects(contactA, item.color)).toEqual(fxRects(contactB, item.color));
    const marks = fxRects(contactA, item.color);
    expect(marks.length).toBeGreaterThan(0);
    expect(fxRects(contactA, item.other)).toHaveLength(0);
    expect(withinScreen(marks)).toBe(true);
    for (const f of party) {
      expect(f.x).toBe(f.homeX);
      expect(f.y).toBe(f.homeY);
    }
    expect(elapsed).toBeGreaterThan(0.72);
    expect(elapsed).toBeLessThan(0.82);
    expect(actor.mp).toBe(40 - tech.mp);
    for (const p of partners) expect(p.mp).toBe(40 - tech.mp);
  }
});
