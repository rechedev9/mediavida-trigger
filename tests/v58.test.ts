import { afterEach, expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import { TILE } from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game, setState } from "../src/game/game";
import { newGame, type GameState } from "../src/game/state";
import {
  cuevaAiActive,
  cuevaBridgeDistance,
  cuevaWaterRects,
  drawCuevaArt,
} from "../src/game/cueva-art";
import { frame } from "../src/game/tactics/framing";
import { prepareBattle } from "../src/game/tactics/encounter";
import { TacticalScene } from "../src/game/tactics/scene";
import * as tiles from "../src/engine/tilemap";

type Mark = { x: number; y: number; w: number; h: number; color: string; alpha: number };

const CUEVA = mapDef("cueva");
const DRY = new Set(["#081008", "#808878", "#586050", "#a07840", "#d8b040"]);
const AQUA = new Set(["#081008", "#206858", "#50c8a0", "#e8f8e0"]);
const AI = new Set(["#48d8e8", "#a8f8f8", "#f8f8f8", "#e050d0"]);
const CAM = { x: 96, y: 48 };
const NEAR = { x: 14 * TILE + TILE / 2, y: 11 * TILE + TILE };
const FAR = { x: 4 * TILE + TILE / 2, y: 2 * TILE + TILE };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value && "globalAlpha" in value;
}

function recorder(): { ctx: CanvasRenderingContext2D; marks: Mark[] } {
  const marks: Mark[] = [];
  let fill: unknown = "#000000";
  let alpha = 1;
  const raw = {
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: unknown) {
      fill = value;
    },
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(value: number) {
      alpha = value;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      marks.push({ x, y, w, h, color: String(fill), alpha });
    },
  };
  if (!isContext(raw)) throw new Error("contexto de prueba inválido");
  return { ctx: raw, marks };
}

function stateWith(flags: Record<string, number> = {}, reducedMotion = false): GameState {
  const state = newGame();
  state.flags = { ...flags };
  state.settings.reducedMotion = reducedMotion;
  return state;
}

function tacticalCtx(): {
  ctx: CanvasRenderingContext2D;
  marks: Mark[];
  texts: { text: string; x: number; y: number; color: string }[];
} {
  const marks: Mark[] = [];
  const texts: { text: string; x: number; y: number; color: string }[] = [];
  let fill: unknown = "#000000";
  let stroke = "#000000";
  let alpha = 1;
  let tx = 0;
  let ty = 0;
  const stack: { fill: unknown; stroke: string; alpha: number; tx: number; ty: number }[] = [];
  const raw: Record<string, unknown> = {
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: unknown) {
      fill = value;
    },
    get strokeStyle() {
      return stroke;
    },
    set strokeStyle(value: unknown) {
      stroke = String(value);
    },
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(value: unknown) {
      alpha = Number(value);
    },
    font: "",
    textBaseline: "",
    lineWidth: 1,
    fillRect(x: number, y: number, w: number, h: number) {
      marks.push({ x: x + tx, y: y + ty, w, h, color: String(fill), alpha });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      marks.push({ x: x + tx, y: y + ty, w, h, color: stroke, alpha });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x: x + tx, y: y + ty, color: String(fill) });
    },
    drawImage() {},
    save() {
      stack.push({ fill, stroke, alpha, tx, ty });
    },
    restore() {
      const saved = stack.pop();
      if (saved) ({ fill, stroke, alpha, tx, ty } = saved);
    },
    translate(x: number, y: number) {
      tx += x;
      ty += y;
    },
    scale() {},
    beginPath() {},
    rect() {},
    clip() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };
  const proxy = new Proxy(raw, {
    get(t, prop) {
      if (prop in t) return Reflect.get(t, prop);
      return () => {};
    },
    set(t, prop, value) {
      return Reflect.set(t, prop, value);
    },
  });
  if (!isContext(proxy)) throw new Error("contexto táctico de prueba inválido");
  return { ctx: proxy, marks, texts };
}

async function renderTacticalScene(reduced: boolean, time: number) {
  const state = stateWith({ timeline: 2 }, reduced);
  setState(state);
  game.time = 0;
  game.shake = 0;
  game.fade = { color: "#000000", alpha: 0 };
  game.timers.clear();
  const field = new FieldScene();
  await field["load"]({ map: "cueva", x: 14, y: 11, dir: "up" });
  field["banner"] = 0;
  field["lanStompRemaining"] = 0;
  const spawn = CUEVA.spawns.find((s) => s.id === "boss");
  if (!spawn) throw new Error("Falta la IA Suprema");
  const match = prepareBattle(state, CUEVA, spawn.encounter, spawn);
  if (!match) throw new Error("No se preparó el tablero táctico de cueva");
  const leader = match.units.find((u) => u.key === match.order[0]) ?? spawn;
  const cam = frame(match, leader);
  field["cam"].x = cam.x;
  field["cam"].y = cam.y;
  game.time = time;
  const backdrop = (ctx: CanvasRenderingContext2D) => {
    const previous = field["cam"];
    field["cam"] = { x: cam.x, y: cam.y };
    try {
      field["drawWorld"](ctx, { actors: false });
    } finally {
      field["cam"] = previous;
    }
  };
  const scene = new TacticalScene(match, spawn.encounter, backdrop);
  scene["time"] = time;
  scene["wait"] = 0;
  scene["walk"] = null;
  scene["note"] = "";
  const rec = tacticalCtx();
  scene.draw(rec.ctx);
  return { state, cam, marks: rec.marks, texts: rec.texts };
}

function render(
  map: MapDef,
  state: GameState,
  o: {
    cx?: number;
    cy?: number;
    t?: number;
    group?: { x: number; y: number } | null;
    reducedMotion?: boolean;
  } = {},
): Mark[] {
  state.settings.reducedMotion = o.reducedMotion ?? state.settings.reducedMotion;
  const { ctx, marks } = recorder();
  drawCuevaArt(ctx, map, state, o.cx ?? CAM.x, o.cy ?? CAM.y, o.t ?? 1, o.group ?? NEAR);
  return marks;
}

function inside(r: Mark, x: number, y: number, w: number, h: number): boolean {
  return r.x >= x && r.y >= y && r.x + r.w <= x + w && r.y + r.h <= y + h;
}

function inWater(map: MapDef, m: Mark, cx = 0, cy = 0): boolean {
  const world: Mark = { ...m, x: m.x + cx, y: m.y + cy };
  return cuevaWaterRects(map).some((r) => inside(world, r.x, r.y, r.w, r.h));
}

function inGrate(map: MapDef, m: Mark, cx = 0, cy = 0): boolean {
  const world: Mark = { ...m, x: m.x + cx, y: m.y + cy };
  for (let y = 0; y < map.ground.length; y++) {
    const row = map.ground[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      if (map.legend[row[x] ?? ""]?.tile !== "grate") continue;
      if (inside(world, x * TILE, y * TILE, TILE, TILE)) return true;
    }
  }
  return false;
}

afterEach(() => {
  // Ninguna prueba deja el estado global cambiado.
  setState(newGame());
});

test("V58: solo cueva, sin azar, sin tocar estado ni mapa y con píxeles enteros", () => {
  const other = { ...CUEVA, id: "plaza" } satisfies MapDef;
  const state = stateWith();
  const mapBefore = JSON.stringify({
    ground: CUEVA.ground,
    legend: CUEVA.legend,
    spawns: CUEVA.spawns,
  });
  const stateBefore = JSON.stringify(state);
  const rng = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("Math.random no debe usarse en cueva-art");
  });
  try {
    const a = render(CUEVA, state);
    const b = render(CUEVA, state);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    expect(render(other, state)).toHaveLength(0);
    expect(render(CUEVA, state, { cx: Number.NaN })).toHaveLength(0);
    expect(render(CUEVA, state, { cx: 5000, cy: 5000 })).toHaveLength(0);
    for (const m of a) {
      expect(Number.isInteger(m.x) && Number.isInteger(m.y)).toBe(true);
      expect(Number.isInteger(m.w) && Number.isInteger(m.h)).toBe(true);
      expect(m.w).toBeGreaterThan(0);
      expect(m.h).toBeGreaterThan(0);
      expect(m.alpha).toBeGreaterThan(0);
      expect(m.alpha).toBeLessThanOrEqual(1);
      expect(/^#[0-9a-f]{6}$/.test(m.color)).toBe(true);
      for (let i = 1; i < 7; i += 2) {
        expect(Number.parseInt(m.color.slice(i, i + 2), 16) % 8).toBe(0);
      }
    }
    expect(JSON.stringify(state)).toBe(stateBefore);
    expect(
      JSON.stringify({ ground: CUEVA.ground, legend: CUEVA.legend, spawns: CUEVA.spawns }),
    ).toBe(mapBefore);
  } finally {
    rng.mockRestore();
  }
});

test("V58: rejillas secas y agua húmeda quedan separadas y recortadas a su zona", () => {
  const state = stateWith({ "ia-boss": 1 });
  const marks = render(CUEVA, state);
  expect(marks.length).toBeGreaterThan(0);
  let dry = 0;
  let aqua = 0;
  for (const m of marks) {
    const water = inWater(CUEVA, m, CAM.x, CAM.y);
    const grate = inGrate(CUEVA, m, CAM.x, CAM.y);
    expect(water || grate).toBe(true);
    if (water) {
      expect(AQUA.has(m.color) || AI.has(m.color)).toBe(true);
      expect(DRY.has(m.color) && m.color !== "#081008").toBe(false);
      aqua++;
    }
    if (grate && !water) {
      expect(DRY.has(m.color)).toBe(true);
      expect(AQUA.has(m.color) && m.color !== "#081008").toBe(false);
      dry++;
    }
  }
  expect(dry).toBeGreaterThan(0);
  expect(aqua).toBeGreaterThan(0);
  // El agua empieza dentro de la orilla (5 px de banco + contorno), nunca encima.
  const water = cuevaWaterRects(CUEVA);
  expect(water.length).toBeGreaterThan(0);
  for (const r of water) {
    const tx = Math.floor(r.x / TILE);
    const ty = Math.floor(r.y / TILE);
    expect(CUEVA.ground[ty]?.[tx]).toBe("~");
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
    const left = CUEVA.ground[ty]?.[tx - 1];
    if (left !== "~") expect(r.x - tx * TILE).toBeGreaterThanOrEqual(5);
  }
  // Con movimiento reducido (sin animación) los bordes siguen presentes.
  const still = render(CUEVA, state, { reducedMotion: true, t: 0.2 });
  const stillLater = render(CUEVA, state, { reducedMotion: true, t: 3.7 });
  expect(still).toEqual(stillLater);
  expect(
    still.some((m) => m.color === "#081008" || m.color === "#50c8a0" || m.color === "#e8f8e0"),
  ).toBe(true);
});

test("V58: el reflejo de la IA se recorta al agua y desaparece al retirarse", () => {
  const active = stateWith();
  const retired = stateWith({ "ia-boss": 1 });
  expect(cuevaAiActive(CUEVA, active)).toBe(true);
  expect(cuevaAiActive(CUEVA, retired)).toBe(false);
  const on = render(CUEVA, active);
  const off = render(CUEVA, retired);
  expect(on.length).toBeGreaterThan(off.length);
  expect(on.slice(0, off.length)).toEqual(off);
  const reflection = on.slice(off.length);
  expect(reflection.length).toBeGreaterThan(0);
  for (const m of reflection) {
    expect(AI.has(m.color)).toBe(true);
    expect(inWater(CUEVA, m, CAM.x, CAM.y)).toBe(true);
  }
  // Acuerdo o `requires` pendiente también retiran la luz.
  const deal = stateWith({ "agreement:cueva:boss": 1 });
  expect(cuevaAiActive(CUEVA, deal)).toBe(false);
  expect(render(CUEVA, deal).some((m) => AI.has(m.color))).toBe(false);
  const gated: MapDef = {
    ...CUEVA,
    spawns: CUEVA.spawns.map((s) => (s.show === "ia-suprema" ? { ...s, requires: "firma" } : s)),
  };
  expect(cuevaAiActive(gated, active)).toBe(false);
  expect(cuevaAiActive(gated, stateWith({ firma: 1 }))).toBe(true);
  // Solo la IA de la cueva; otros mapas no reciben reflejo.
  expect(cuevaAiActive({ ...CUEVA, id: "futuro" }, active)).toBe(false);
  // Fuera del alcance del reflejo no se pinta luz.
  const water = cuevaWaterRects(CUEVA);
  const farCell = water.find((r) => r.tx <= 2);
  expect(farCell).toBeDefined();
  if (farCell) {
    const farMark = on
      .slice(off.length)
      .some((m) =>
        inside(
          { ...m, x: m.x + CAM.x, y: m.y + CAM.y },
          farCell.x,
          farCell.y,
          farCell.w,
          farCell.h,
        ),
      );
    expect(farMark).toBe(false);
  }
});

test("V58: las ondas cambian al acercarse al puente y se congelan con movimiento reducido", () => {
  expect(cuevaBridgeDistance(CUEVA, NEAR)).toBeLessThan(cuevaBridgeDistance(CUEVA, FAR));
  const retired = stateWith({ "ia-boss": 1 });
  const near = render(CUEVA, retired, { group: NEAR, t: 1.2 });
  const far = render(CUEVA, retired, { group: FAR, t: 1.2 });
  expect(near).not.toEqual(far);
  expect(near.length).not.toBe(far.length);
  // Sin IA no hay color de reflejo, pero el agua y sus ondas siguen ahí.
  expect(near.some((m) => AI.has(m.color))).toBe(false);
  expect(far.some((m) => AI.has(m.color))).toBe(false);
  expect(near.some((m) => m.color === "#50c8a0" || m.color === "#e8f8e0")).toBe(true);
  // La animación normal cambia; con movimiento reducido queda fija.
  const live = stateWith();
  const liveA = render(CUEVA, live, { group: NEAR, t: 0.2 });
  const liveB = render(CUEVA, live, { group: NEAR, t: 2.8 });
  expect(liveA).not.toEqual(liveB);
  const stillA = render(CUEVA, live, { group: NEAR, t: 0.2, reducedMotion: true });
  const stillB = render(CUEVA, live, { group: NEAR, t: 2.8, reducedMotion: true });
  expect(stillA).toEqual(stillB);
  expect(stillA.some((m) => AI.has(m.color))).toBe(true);
  expect(stillA.some((m) => m.color === "#50c8a0" || m.color === "#e8f8e0")).toBe(true);
});

test("V58: FieldScene dibuja el fondo táctico de cueva con el estado real de la IA", async () => {
  const previousState = game.state;
  const previousTime = game.time;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: "cueva",
    image: null,
    size: TILE,
    columns: 16,
    tiles: new Map(),
  });
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  try {
    const state = stateWith({ timeline: 2 });
    setState(state);
    game.time = 1;
    const scene = new FieldScene();
    await scene["load"]({ map: "cueva", x: 14, y: 11, dir: "up" });
    const spawn = CUEVA.spawns.find((s) => s.show === "ia-suprema");
    if (!spawn) throw new Error("Falta la IA Suprema");
    const match = prepareBattle(state, CUEVA, spawn.encounter, spawn);
    if (!match) throw new Error("No se preparó el tablero táctico de cueva");
    const leader = match.units.find((u) => u.key === match.order[0]) ?? spawn;
    const cam = frame(match, leader);
    scene["cam"].x = cam.x;
    scene["cam"].y = cam.y;
    const live = recorder();
    scene["drawWorld"](live.ctx, { actors: false });
    const liveAi = live.marks.filter((m) => AI.has(m.color));
    expect(liveAi.length).toBeGreaterThan(0);
    for (const m of liveAi) expect(inWater(CUEVA, m, cam.x, cam.y)).toBe(true);

    // El mismo fondo, ya retirada la IA: sin reflejo.
    state.flags["ia-boss"] = 1;
    const gone = recorder();
    scene["drawWorld"](gone.ctx, { actors: false });
    expect(gone.marks.filter((m) => AI.has(m.color))).toHaveLength(0);

    // El enganche pasa la posición del grupo: mismo fondo y cámara, ondas distintas.
    game.time = 1.2;
    scene["player"].x = NEAR.x;
    scene["player"].y = NEAR.y;
    const near = recorder();
    scene["drawWorld"](near.ctx, { actors: false });
    scene["player"].x = FAR.x;
    scene["player"].y = FAR.y;
    const far = recorder();
    scene["drawWorld"](far.ctx, { actors: false });
    expect(near.marks).not.toEqual(far.marks);
    const waterNear = near.marks.filter((m) => inWater(CUEVA, m, cam.x, cam.y));
    expect(waterNear.length).toBeGreaterThan(0);
    expect(near.marks.some((m) => AI.has(m.color))).toBe(false);

    expect(tile).toHaveBeenCalled();
  } finally {
    load.mockRestore();
    tile.mockRestore();
    game.state = previousState;
    game.time = previousTime;
  }
});

test("V58: la táctica real de cueva con reducción de F2 congela el fondo y conserva casillas y contorno", async () => {
  const previousState = game.state;
  const previousTime = game.time;
  const previousFade = game.fade;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: "cueva",
    image: null,
    size: TILE,
    columns: 16,
    tiles: new Map(),
  });
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  try {
    // El primer dibujo de una escena táctica calienta cachés de sprites; se descarta.
    await renderTacticalScene(true, 1.25);
    const reducedA = await renderTacticalScene(true, 1.25);
    const reducedB = await renderTacticalScene(true, 2.85);
    expect(reducedA.state.settings.reducedMotion).toBe(true);
    expect(reducedA.marks.length).toBeGreaterThan(0);
    expect(reducedA.marks).toEqual(reducedB.marks);
    expect(reducedA.texts).toEqual(reducedB.texts);

    // Sin reducción, la misma escena cambia con el tiempo (no está congelada por azar).
    const liveA = await renderTacticalScene(false, 1.25);
    const liveB = await renderTacticalScene(false, 2.85);
    expect(liveA.marks).not.toEqual(liveB.marks);

    // El contorno de zona peligrosa (#ffd166) sigue visible y alineado a las casillas.
    const contour = reducedA.marks.filter(
      (m) => m.color === "#ffd166" && m.x >= 0 && m.x < 256 && m.y >= 32 && m.y < 176,
    );
    const edge = contour.filter(
      (m) =>
        m.x % TILE === 0 ||
        m.x % TILE === TILE - 1 ||
        (m.y - 32) % TILE === 0 ||
        (m.y - 32) % TILE === TILE - 1,
    );
    expect(contour.length).toBeGreaterThanOrEqual(20);
    expect(edge.length / contour.length).toBeGreaterThanOrEqual(0.8);
    const texts = reducedA.texts.map((t) => t.text).join(" ");
    expect(texts).toContain("IA Suprema");
    expect(texts).toContain("zona");
    expect(texts).toContain("base");

    // El fondo táctico de cueva mantiene el reflejo de la IA dentro del agua y la
    // separación seco/húmedo bajo la interfaz, también con movimiento reducido.
    const reflectionMarks = reducedA.marks.filter(
      (m) => m.alpha < 1 && ["#48d8e8", "#a8f8f8", "#e050d0"].includes(m.color),
    );
    expect(reflectionMarks.length).toBeGreaterThan(0);
    for (const m of reflectionMarks)
      expect(inWater(CUEVA, m, reducedA.cam.x, reducedA.cam.y)).toBe(true);
    expect(reducedA.marks.some((m) => DRY.has(m.color))).toBe(true);
    expect(reducedA.marks.some((m) => AQUA.has(m.color))).toBe(true);
  } finally {
    load.mockRestore();
    tile.mockRestore();
    game.state = previousState;
    game.time = previousTime;
    game.fade = previousFade;
  }
});
