import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Sheet } from "../src/engine/assets";
import * as assets from "../src/engine/assets";
import * as gfx from "../src/engine/gfx";
import * as input from "../src/engine/input";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";
import { WALK_CYCLE_DISTANCE, drawActor } from "../src/game/sprites";

// V18: la fase del paso depende de la distancia recorrida, no del reloj.
// Escena: plaza, fila 18 (pasillo abierto), sin NPC ni disparadores.

function isSheet(value: object): value is Sheet {
  return "tags" in value && "durations" in value && "frames" in value;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value;
}

function makeSheet(): Sheet {
  const sheet = {
    frames: Array.from({ length: 6 }, () => ({ x: 0, y: 0, w: 16, h: 32 })),
    durations: [0.6, 0.14, 0.14, 0.14, 0.14, 0.6],
    tags: new Map([
      ["idle-side", { from: 0, to: 0 }],
      ["walk-side", { from: 1, to: 4 }],
    ]),
    w: 16,
    h: 32,
  };
  if (!isSheet(sheet)) throw new Error("Hoja de prueba inválida");
  return sheet;
}

const pressed = () => false;

function walkFrame(distance: number, t = 0): number {
  let frame = -1;
  const get = spyOn(assets, "getSheet").mockReturnValue(makeSheet());
  const draw = spyOn(gfx, "drawFrame").mockImplementation((_ctx, _sheet, o) => {
    frame = o.frame;
  });
  const ctx = { fillText() {}, drawImage() {} };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  try {
    drawActor(ctx, {
      sheet: "chars/novato",
      tag: "walk-side",
      t,
      distance,
      x: 0,
      y: 0,
      color: "#fff",
    });
  } finally {
    get.mockRestore();
    draw.mockRestore();
  }
  return frame;
}

test("la fase del paso sale de la distancia y conserva los cuadros de la hoja", () => {
  expect(WALK_CYCLE_DISTANCE).toBe(40);
  expect([0, 10, 20, 30, 40].map((d) => walkFrame(d))).toEqual([1, 2, 3, 4, 1]);
  // El reloj no altera la fase cuando hay distancia.
  expect(walkFrame(25, 0)).toBe(walkFrame(25, 9.3));
});

type Keys = Set<input.Button>;

async function setup() {
  game.state = newGame();
  joinParty(game.state, "stiles");
  const scene = new FieldScene();
  await scene["load"]({ map: "plaza", x: 2, y: 18, dir: "right" });
  // Aislar el pasillo de la plaza de encuentros, portales y viandantes.
  scene["map"] = { ...scene["map"], npcs: [], spawns: [], triggers: [], warps: [] };
  scene["npcs"] = [];
  return scene;
}

function mocks(held: Keys) {
  return [
    spyOn(input, "isHeld").mockImplementation((k) => held.has(k)),
    spyOn(input, "wasPressed").mockImplementation(pressed),
    spyOn(input, "wasRepeated").mockImplementation(pressed),
    spyOn(tiles, "loadTileset").mockImplementation(async (id) => {
      const path = new URL(`../public/assets/tiles/${id}.tiles.json`, import.meta.url);
      const data = JSON.parse(readFileSync(path, "utf8"));
      return {
        id,
        image: null,
        columns: data.columns,
        size: data.tileSize,
        tiles: new Map(Object.entries(data.tiles)),
      };
    }),
  ];
}

/** Avanza hasta recorrer exactamente `extra` píxeles en el eje indicado. */
function walkExact(
  scene: FieldScene,
  held: Keys,
  dt: number,
  dir: "left" | "right",
  extra: number,
) {
  const p = scene["player"];
  const speed = (held.has("run") ? 124 : 72) * dt;
  const goal = p.x + (dir === "right" ? extra : -extra);
  while (Math.abs(goal - p.x) > 1e-9) {
    const remaining = Math.abs(goal - p.x);
    const step = Math.min(speed, remaining);
    held.add(dir);
    scene.update(step / (speed / dt));
    held.delete(dir);
  }
}

for (const rate of [60, 120]) {
  test(`misma distancia a ${rate} Hz: líder y seguidor avanzan su fase por igual a pie y corriendo`, async () => {
    for (const run of [false, true]) {
      const held: Keys = new Set();
      if (run) held.add("run");
      const spies = mocks(held);
      try {
        const scene = await setup();
        const p = scene["player"];
        const follower = scene["followers"][0];
        if (!follower) throw new Error("Falta seguidor");
        let followerPath = 0;
        const fx = follower.x;
        const fy = follower.y;
        const dt = 1 / rate;
        const goal = p.x + 55;
        while (Math.abs(goal - p.x) > 1e-9) {
          const oldX = follower.x;
          const oldY = follower.y;
          const step = Math.min((run ? 124 : 72) * dt, Math.abs(goal - p.x));
          held.add("right");
          scene.update(step / (run ? 124 : 72));
          held.delete("right");
          followerPath += Math.hypot(follower.x - oldX, follower.y - oldY);
        }
        scene.update(dt); // soltar: el líder para y el seguidor queda en reposo
        expect(p.moving).toBe(false);
        expect(p.x).toBeCloseTo(40 + 55, 8);
        expect(p.dist).toBeCloseTo(55, 8);
        expect(walkFrame(p.dist)).toBe(2);
        expect(follower.moving).toBe(false);
        expect(followerPath).toBeCloseTo(follower.dist, 9);
        expect(follower.dist).toBeGreaterThan(0);
        expect(Math.hypot(follower.x - fx, follower.y - fy)).toBeGreaterThan(0);
        expect(follower.dist).toBeLessThanOrEqual(p.dist + 1e-9);
        expect(walkFrame(follower.dist)).toBe(
          1 + Math.floor(((follower.dist / WALK_CYCLE_DISTANCE) % 1) * 4),
        );
        expect(fy).toBe(follower.y);
      } finally {
        for (const s of spies) s.mockRestore();
      }
    }
  });
}

test("parar, girar y chocar contra una pared no reinician ni avanzan la fase", async () => {
  const held: Keys = new Set();
  const spies = mocks(held);
  try {
    const scene = await setup();
    const p = scene["player"];
    walkExact(scene, held, 1 / 60, "right", 15);
    expect(p.dist).toBeCloseTo(15, 8);

    for (let i = 0; i < 8; i++) scene.update(1 / 60);
    expect(p.moving).toBe(false);
    expect(p.dist).toBeCloseTo(15, 8);

    // Girar y volver: la fase suma distancia, no se reinicia.
    held.add("left");
    for (let i = 0; i < 6; i++) scene.update(1 / 60);
    held.delete("left");
    expect(p.dir).toBe("left");
    expect(p.dist).toBeCloseTo(15 + 6 * (72 / 60), 8);
    const turned = p.dist;

    // Pared: empujar hacia la izquierda contra el borde sólido no avanza la fase.
    p.x = 21;
    for (let i = 0; i < 30; i++) {
      held.add("left");
      scene.update(1 / 60);
    }
    held.delete("left");
    expect(p.x).toBe(21);
    expect(p.moving).toBe(false);
    expect(p.dist).toBeCloseTo(turned, 8);

    // Al soltarse de la pared continúa desde la misma fase.
    walkExact(scene, held, 1 / 60, "right", 10);
    expect(p.dist).toBeCloseTo(turned + 10, 8);
    expect(walkFrame(p.dist)).toBe(walkFrame(turned + 10));

    // El guion de paseo también acumula distancia real.
    const before = p.dist;
    const walking = scene.playerWalk(["right"]);
    await Promise.resolve();
    await Promise.resolve();
    game.timers.update(0.125);
    game.timers.update(0.125);
    await walking;
    expect(p.x).toBeCloseTo(47, 8);
    expect(p.dist).toBeCloseTo(before + 16, 8);
  } finally {
    for (const s of spies) s.mockRestore();
  }
});
