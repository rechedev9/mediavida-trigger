import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Sheet } from "../src/engine/assets";
import * as assets from "../src/engine/assets";
import * as gfx from "../src/engine/gfx";
import * as input from "../src/engine/input";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { MenuScene } from "../src/game/menu";
import { joinParty, newGame } from "../src/game/state";
import {
  drawActor,
  IDLE_GESTURE_DURATION,
  IDLE_GESTURE_OFFSETS,
  IDLE_GESTURE_PERIOD,
} from "../src/game/sprites";
import { buildChars } from "../scripts/art/chars";
import { validateSprite, type SpriteSpec } from "../scripts/art/sprite";

// V19: gestos de reposo propios de los siete compañeros.
// Escena de referencia: plaza, fila 18 (grupo en reposo) y combate para confirmar
// que la pose idle-side de batalla sigue en el cuadro neutro.

const PARTY_IDS = [
  "novato",
  "stiles",
  "tute07011988",
  "don_verde",
  "cryoned",
  "mystee",
  "xboss",
] as const;
const IDLE_VIEWS = ["down", "up", "side"] as const;
const TAG_NAMES = [
  "idle-down",
  "walk-down",
  "idle-up",
  "walk-up",
  "idle-side",
  "walk-side",
  "attack",
  "hurt",
  "cast",
  "ko",
  "victory",
] as const;
const PARTY_EXTRA_TAGS = ["weary", "recover", "weary-down", "hurt-down", "recover-down"] as const;

const sprites = buildChars().sprites;

function sprite(id: string): SpriteSpec {
  const found = sprites.find((s) => s.id === id);
  if (!found) throw new Error(`falta el sprite ${id}`);
  return found;
}

function tagRange(id: string, name: string): { from: number; to: number } {
  const tag = sprite(id).tags.find((t) => t.name === name);
  if (!tag) throw new Error(`${id}: falta el tag ${name}`);
  return { from: tag.from, to: tag.to };
}

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function makeSheet(s: SpriteSpec): Sheet {
  const raw = { width: s.width * s.frames.length, height: s.height };
  if (!isImage(raw)) throw new Error(`imagen de prueba inválida para ${s.id}`);
  return {
    image: raw,
    frames: s.frames.map((_, i) => ({ x: i * s.width, y: 0, w: s.width, h: s.height })),
    durations: s.frames.map((f) => f.ms / 1000),
    tags: new Map(s.tags.map((t) => [t.name, { from: t.from, to: t.to }])),
    w: s.width,
    h: s.height,
  };
}

const sheetMap = new Map<string, Sheet>(sprites.map((s) => [`chars/${s.id}`, makeSheet(s)]));

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value;
}

const rawCtx: object = { fillText() {}, drawImage() {} };
if (!isContext(rawCtx)) throw new Error("contexto de prueba inválido");
const CTX = rawCtx;

const originalState = game.state;
const originalTime = game.time;
const dummyScene = { transparent: false, update() {}, draw() {} };
const held = new Set<input.Button>();
let pressedButton: input.Button | null = null;

const getSheetSpy = spyOn(assets, "getSheet").mockImplementation((id) => sheetMap.get(id) ?? null);
let lastFrame = -1;
const drawFrameSpy = spyOn(gfx, "drawFrame").mockImplementation((_ctx, _sheet, o) => {
  lastFrame = o.frame;
});
const inputSpies = [
  spyOn(input, "isHeld").mockImplementation((k) => held.has(k)),
  spyOn(input, "wasPressed").mockImplementation((k) => pressedButton === k),
  spyOn(input, "wasRepeated").mockImplementation(() => false),
];
const tilesSpy = spyOn(tiles, "loadTileset").mockImplementation(async (id) => ({
  id,
  image: null,
  columns: 16,
  size: tiles.TILE,
  tiles: new Map(),
}));

beforeEach(() => {
  held.clear();
  pressedButton = null;
  game.state = newGame();
  game.state.settings.reducedMotion = false;
  game.time = 0;
  game.stack.reset(dummyScene);
});

afterEach(() => {
  held.clear();
  pressedButton = null;
  game.state = originalState;
  game.time = originalTime;
  game.stack.reset(dummyScene);
});

afterAll(() => {
  getSheetSpy.mockRestore();
  drawFrameSpy.mockRestore();
  for (const spy of inputSpies) spy.mockRestore();
  tilesSpy.mockRestore();
});

type FrameCall = {
  sheet: string;
  tag: string;
  t?: number;
  distance?: number;
  idleGesture?: boolean;
};

function frameOf(call: FrameCall): number {
  lastFrame = -1;
  drawActor(CTX, {
    sheet: call.sheet,
    tag: call.tag,
    t: call.t ?? 0,
    ...(call.distance === undefined ? {} : { distance: call.distance }),
    ...(call.idleGesture === undefined ? {} : { idleGesture: call.idleGesture }),
    x: 0,
    y: 0,
    color: "#ffffff",
  });
  if (lastFrame < 0) throw new Error(`no se dibujó ${call.sheet}/${call.tag}`);
  return lastFrame;
}

async function fieldScene(extra: readonly string[] = []): Promise<FieldScene> {
  const state = newGame();
  for (const id of extra) joinParty(state, id);
  game.state = state;
  game.stack.reset(dummyScene);
  const scene = new FieldScene();
  await scene["load"]({ map: "plaza", x: 2, y: 18, dir: "right" });
  scene["map"] = { ...scene["map"], npcs: [], spawns: [], triggers: [], warps: [] };
  scene["npcs"] = [];
  return scene;
}

function advance(scene: FieldScene, seconds: number, step = 0.05): void {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(step, left);
    scene.update(dt);
    left -= dt;
  }
}

function offsetOf(sheet: string): number {
  const offset = IDLE_GESTURE_OFFSETS[sheet];
  if (offset === undefined) throw new Error(`falta desfase para ${sheet}`);
  return offset;
}

/** La party activa son 3, pero la escena de grupo puede mostrar a los 7 compañeros. */
function fillAllFollowers(scene: FieldScene): void {
  const lead = scene["player"];
  scene["followers"] = PARTY_IDS.slice(1).map((id) => ({
    ...lead,
    id,
    sheet: `chars/${id}`,
    moving: false,
    t: 0,
    dist: 0,
    gestureT: offsetOf(`chars/${id}`),
  }));
}

function fieldIdleFrame(scene: FieldScene, actor: FieldScene["player"]): number {
  return frameOf({
    sheet: actor.sheet,
    tag: "idle-down",
    distance: actor.dist,
    idleGesture: scene["idleGestureOn"](actor),
  });
}

function unionPixels(s: SpriteSpec, index: number): Uint8Array {
  const frame = s.frames[index];
  if (!frame) throw new Error(`${s.id}: falta el cuadro ${index}`);
  const out = new Uint8Array(s.width * s.height);
  for (const name of s.layers) {
    const cel = frame.cels[name];
    if (!cel) continue;
    for (let i = 0; i < out.length; i++) if (cel.px[i] !== 0) out[i] = cel.px[i] ?? 0;
  }
  return out;
}

function diffPixels(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

test("V19: los siete gestos caben en dos cuadros por idle sin romper tags ni peso", () => {
  for (const s of sprites) {
    expect(() => validateSprite(s)).not.toThrow();
    const extra = PARTY_IDS.some((id) => id === s.id) ? PARTY_EXTRA_TAGS : [];
    expect(s.tags.map((t) => t.name)).toEqual([...TAG_NAMES, ...extra]);
    for (const tag of extra) {
      const range = tagRange(s.id, tag);
      expect(range.to - range.from + 1).toBe(1);
    }
    for (const view of IDLE_VIEWS) {
      const range = tagRange(s.id, `idle-${view}`);
      const count = range.to - range.from + 1;
      expect(count === 1 || count === 2).toBe(true);
    }
    for (const tag of ["walk-down", "walk-up", "walk-side"]) {
      const range = tagRange(s.id, tag);
      expect(range.to - range.from + 1).toBe(4);
    }
    for (const [tag, count] of [
      ["attack", 3],
      ["hurt", 1],
      ["cast", 2],
      ["ko", 1],
      ["victory", 2],
    ] as const) {
      const range = tagRange(s.id, tag);
      expect(range.to - range.from + 1).toBe(count);
    }
  }

  let totalFrames = 0;
  for (const s of sprites) totalFrames += s.frames.length;
  // 433 originales + 21 gestos de V19 + 35 poses de V60 (5 por compañero).
  expect(totalFrames).toBe(489);
  for (const id of PARTY_IDS) {
    const s = sprite(id);
    expect(s.frames).toHaveLength(32);
    for (const view of IDLE_VIEWS) {
      const range = tagRange(id, `idle-${view}`);
      expect(range.to - range.from + 1).toBe(2);
      const neutral = unionPixels(s, range.from);
      const gesture = unionPixels(s, range.to);
      expect(diffPixels(neutral, gesture)).toBeGreaterThan(0);
    }
  }
  // Los NPC conservan su idle de 1 cuadro (Kabraxis mantiene su saludo de 2).
  expect(tagRange("npc-vendedor", "idle-down").to).toBe(tagRange("npc-vendedor", "idle-down").from);
  expect(
    tagRange("npc-kabraxis", "idle-down").to - tagRange("npc-kabraxis", "idle-down").from + 1,
  ).toBe(2);
});

test("V19: drawActor solo usa el gesto con idleGesture; combate y V18 no cambian", () => {
  for (const id of PARTY_IDS) {
    const side = tagRange(id, "idle-side");
    const sheet = `chars/${id}`;
    // Batalla/final no pasan idleGesture: siempre cuadro neutro.
    expect(frameOf({ sheet, tag: "idle-side", t: 1.2 })).toBe(side.from);
    expect(frameOf({ sheet, tag: "idle-side", idleGesture: false })).toBe(side.from);
    expect(frameOf({ sheet, tag: "idle-side", idleGesture: true })).toBe(side.from + 1);
    // attack no es idle: no recibe gesto.
    expect(frameOf({ sheet, tag: "attack", t: 0.05, idleGesture: true })).toBe(
      tagRange(id, "attack").from,
    );
  }
  // La fase de paso sigue saliendo de la distancia (V18).
  const walk = tagRange("novato", "walk-side");
  for (const [distance, offset] of [
    [0, 0],
    [10, 1],
    [20, 2],
    [30, 3],
    [40, 0],
  ] as const) {
    expect(
      frameOf({ sheet: "chars/novato", tag: "walk-side", distance, t: 99, idleGesture: true }),
    ).toBe(walk.from + offset);
  }
});

test("V19: en grupo los siete desfases son deterministas y ningún gesto coincide", async () => {
  const scene = await fieldScene(PARTY_IDS.slice(1));
  fillAllFollowers(scene);
  const actors = [scene["player"], ...scene["followers"]];
  expect(actors.map((a) => a.sheet)).toEqual(PARTY_IDS.map((id) => `chars/${id}`));
  expect(actors.map((a) => a.gestureT)).toEqual(PARTY_IDS.map((id) => offsetOf(`chars/${id}`)));

  const fired = new Map<string, number>(PARTY_IDS.map((id) => [id, 0]));
  const patterns = new Set<string>();
  let maxActive = 0;
  for (let tick = 0; tick < Math.round(IDLE_GESTURE_PERIOD / 0.05); tick++) {
    const active: boolean[] = [];
    for (const actor of actors) {
      const range = tagRange(actor.sheet.slice("chars/".length), "idle-down");
      const on = fieldIdleFrame(scene, actor) === range.from + 1;
      active.push(on);
      if (on) {
        const id = actor.sheet.slice("chars/".length);
        fired.set(id, (fired.get(id) ?? 0) + 1);
      }
    }
    const count = active.filter(Boolean).length;
    maxActive = Math.max(maxActive, count);
    patterns.add(active.map((v) => (v ? "1" : "0")).join(""));
    advance(scene, 0.05, 0.05);
  }
  // Ventanas de 0,8 s cada 7,2 s con desfases separados: nunca dos a la vez.
  expect(maxActive).toBe(1);
  expect(patterns.size).toBeGreaterThanOrEqual(7);
  for (const id of PARTY_IDS) expect(fired.get(id) ?? 0).toBeGreaterThan(0);

  // Otra escena con el mismo grupo arranca con las mismas fases (sin estado global).
  const again = await fieldScene(PARTY_IDS.slice(1));
  fillAllFollowers(again);
  expect([again["player"], ...again["followers"]].map((a) => a.gestureT)).toEqual(
    PARTY_IDS.map((id) => offsetOf(`chars/${id}`)),
  );
});

test("V19: parar el paso dentro de la ventana de 0,8 s cancela el pulso hasta el siguiente ciclo", async () => {
  const scene = await fieldScene();
  const player = scene["player"];
  const idle = tagRange("novato", "idle-down");
  const walk = tagRange("novato", "walk-side");

  advance(scene, 0.4, 0.05);
  expect(player.gestureT).toBeCloseTo(0.4, 8);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from + 1);

  held.add("right");
  scene.update(0.1);
  held.delete("right");
  expect(player.moving).toBe(true);
  expect(player.gestureT).toBeCloseTo(IDLE_GESTURE_DURATION, 8);
  const movingFrame = frameOf({
    sheet: player.sheet,
    tag: "walk-side",
    distance: player.dist,
    idleGesture: scene["idleGestureOn"](player),
  });
  expect(movingFrame).toBeGreaterThanOrEqual(walk.from);
  expect(movingFrame).toBeLessThanOrEqual(walk.to);

  // Al soltar dentro de la misma ventana ya no reaparece el cuadro intermedio.
  scene.update(0.05);
  expect(player.moving).toBe(false);
  expect(player.gestureT).toBeCloseTo(IDLE_GESTURE_DURATION + 0.05, 8);
  for (let i = 0; i < 10; i++) {
    expect(fieldIdleFrame(scene, player)).toBe(idle.from);
    scene.update(0.05);
  }
  // Al llegar el siguiente ciclo el gesto vuelve.
  advance(scene, IDLE_GESTURE_PERIOD - player.gestureT + 0.1, 0.05);
  expect(player.gestureT).toBeLessThan(IDLE_GESTURE_DURATION);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from + 1);
});

test("V19: cerrar diálogo a 0,40→0,45 s cancela el pulso y no salta al cuadro intermedio", async () => {
  const scene = await fieldScene();
  const player = scene["player"];
  const idle = tagRange("novato", "idle-down");

  advance(scene, 0.4, 0.05);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from + 1);
  game.time = 0.4;

  const pending = scene.say("novato", "Hola");
  expect(game.stack.size).toBe(2);
  expect(player.gestureT).toBeCloseTo(IDLE_GESTURE_DURATION, 8);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from);

  const top = game.stack.top;
  if (!top) throw new Error("no se abrió el diálogo");
  game.time = 0.45;
  game.stack.finish(top);
  await pending;
  expect(game.stack.size).toBe(1);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from);

  // Aunque el campo siga avanzando dentro de la antigua ventana, sigue en neutro.
  advance(scene, 0.3, 0.05);
  expect(player.gestureT).toBeGreaterThan(IDLE_GESTURE_DURATION);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from);

  // El gesto solo vuelve al comenzar el siguiente ciclo.
  advance(scene, IDLE_GESTURE_PERIOD - player.gestureT + 0.1, 0.05);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from + 1);
});

test("V19: volver del menú preserva la fase por identidad y alinea a los nuevos", async () => {
  const scene = await fieldScene(["stiles"]);
  const player = scene["player"];
  advance(scene, 1.0, 0.05);
  const beforePlayer = player.gestureT;
  const beforeStiles = scene["followers"][0]?.gestureT;
  expect(beforePlayer).toBeCloseTo(1.0, 8);
  expect(beforeStiles).toBeCloseTo(2.0, 8);

  pressedButton = "menu";
  scene.update(1 / 60);
  pressedButton = null;
  const menu = game.stack.top;
  expect(menu).toBeInstanceOf(MenuScene);
  if (!menu) throw new Error("no se abrió el menú");
  game.stack.finish(menu);
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(scene["busy"]).toBe(0);

  const stiles = scene["followers"][0];
  if (!stiles) throw new Error("falta el seguidor stiles");
  expect(player.gestureT).toBeCloseTo(beforePlayer + 1 / 60, 8);
  expect(stiles.gestureT).toBeCloseTo((beforeStiles ?? 0) + 1 / 60, 8);
  // Antes del arreglo stiles volvía a 1.0 (fase de novato) y ambos pulsaban 16 ticks.
  expect(Math.abs(stiles.gestureT - player.gestureT)).toBeCloseTo(1.0, 8);

  const novatoIdle = tagRange("novato", "idle-down");
  const stilesIdle = tagRange("stiles", "idle-down");
  let together = 0;
  let novatoTicks = 0;
  let stilesTicks = 0;
  for (let tick = 0; tick < Math.round(IDLE_GESTURE_PERIOD / 0.05); tick++) {
    const novatoOn = fieldIdleFrame(scene, player) === novatoIdle.from + 1;
    const stilesOn = fieldIdleFrame(scene, stiles) === stilesIdle.from + 1;
    if (novatoOn && stilesOn) together++;
    if (novatoOn) novatoTicks++;
    if (stilesOn) stilesTicks++;
    advance(scene, 0.05, 0.05);
  }
  expect(together).toBe(0);
  expect(novatoTicks).toBeGreaterThan(0);
  expect(stilesTicks).toBeGreaterThan(0);

  // Un miembro nuevo toma la fase actual del grupo y no se solapa con los existentes.
  joinParty(game.state, "tute07011988");
  const playerPhase = player.gestureT;
  const stilesPhase = stiles.gestureT;
  scene["rebuildFollowers"](true);
  const followers = scene["followers"];
  expect(followers.map((f) => f.id)).toEqual(["stiles", "tute07011988"]);
  const kept = followers.find((f) => f.id === "stiles");
  const added = followers.find((f) => f.id === "tute07011988");
  if (!kept || !added) throw new Error("faltan seguidores tras el alta");
  expect(kept.gestureT).toBe(stilesPhase);
  const expected =
    (((playerPhase + (offsetOf("chars/tute07011988") - offsetOf("chars/novato"))) %
      IDLE_GESTURE_PERIOD) +
      IDLE_GESTURE_PERIOD) %
    IDLE_GESTURE_PERIOD;
  expect(added.gestureT).toBeCloseTo(expected, 8);

  let maxActive = 0;
  for (let tick = 0; tick < Math.round(IDLE_GESTURE_PERIOD / 0.05); tick++) {
    const group = [player, ...followers];
    const active = group.filter((actor) => {
      const idle = tagRange(actor.sheet.slice("chars/".length), "idle-down");
      return fieldIdleFrame(scene, actor) === idle.from + 1;
    }).length;
    maxActive = Math.max(maxActive, active);
    advance(scene, 0.05, 0.05);
  }
  expect(maxActive).toBe(1);
});

test("V19: movimiento reducido desactiva los gestos sin afectar al paso", async () => {
  const scene = await fieldScene();
  const player = scene["player"];
  const idle = tagRange("novato", "idle-down");
  advance(scene, 0.4, 0.05);
  expect(fieldIdleFrame(scene, player)).toBe(idle.from + 1);

  game.state.settings.reducedMotion = true;
  expect(fieldIdleFrame(scene, player)).toBe(idle.from);
  held.add("right");
  scene.update(0.05);
  held.delete("right");
  const walk = tagRange("novato", "walk-side");
  const moving = frameOf({
    sheet: player.sheet,
    tag: "walk-side",
    distance: 10,
    idleGesture: scene["idleGestureOn"](player),
  });
  expect(moving).toBeGreaterThanOrEqual(walk.from);
  expect(moving).toBeLessThanOrEqual(walk.to);
});
