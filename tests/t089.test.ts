import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import * as input from "../src/engine/input";
import { SceneStack } from "../src/engine/scene";
import { game } from "../src/game/game";
import type { Encounter } from "../src/game/script-api";
import { joinParty, newGame, type GameState } from "../src/game/state";
import { prepareBattle } from "../src/game/tactics/encounter";
import { TacticalScene } from "../src/game/tactics/scene";
import { tacticalCommand } from "./tactical-pilot";

type KeyHandler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;
type Run = {
  result: string;
  frames: number;
  seconds: number;
  waitSeconds: number;
  walkSeconds: number;
  enemySeconds: number;
  deadSeconds: number;
  presses: number;
  confirms: number;
  directions: number;
  otherPresses: number;
  menuOpens: number;
  playerActions: number;
  playerMoves: number;
  enemyActions: number;
  rounds: number;
  logLines: number;
  finalUnits: { key: string; hp: number; mp: number; x: number; y: number }[];
};

const STEP = 1 / 60;
const MAX_SECONDS = 300;
const REPORT = process.env.MV_T89_REPORT === "1";
const ENCOUNTER: Encounter = { enemies: ["spambot", "spambot"] };
const CODES = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  confirm: "KeyZ",
  cancel: "KeyX",
  menu: "KeyC",
  run: "ShiftLeft",
} satisfies Record<input.Button, string>;

const listeners = new Map<string, KeyHandler>();

function sendKey(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: KeyHandler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  input.initInput(() => {});
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

function plazaState(reducedMotion: boolean): GameState {
  const state = newGame();
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");
  state.x = 14;
  state.y = 6;
  state.settings.reducedMotion = reducedMotion;
  return state;
}

function frame(scene: TacticalScene, button: input.Button | undefined, seconds: number): void {
  const code = button === undefined ? undefined : CODES[button];
  if (code) sendKey("keydown", code);
  try {
    input.updateInput(seconds);
    scene.update(seconds);
  } finally {
    if (code) {
      sendKey("keyup", code);
      input.updateInput(0);
    }
  }
}

async function measure(reducedMotion: boolean): Promise<Run> {
  const state = plazaState(reducedMotion);
  const spawn = { id: "vitrina", x: 14, y: 6, show: "spambot", encounter: ENCOUNTER };
  const match = prepareBattle(state, mapDef("plaza"), ENCOUNTER, spawn);
  if (!match) throw new Error("La Plaza no pudo preparar el encuentro de dos spambots");

  const previousState = game.state;
  const previousStack = game.stack;
  game.state = state;
  game.stack = new SceneStack();
  try {
    const scene = new TacticalScene(match, ENCOUNTER, () => {});
    const done = game.stack.run(scene);
    let frames = 0;
    let waitFrames = 0;
    let walkFrames = 0;
    let enemyFrames = 0;
    let deadFrames = 0;
    let presses = 0;
    let confirms = 0;
    let directions = 0;
    let otherPresses = 0;
    let menuOpens = 0;
    let playerActions = 0;
    let playerMoves = 0;
    let enemyActions = 0;

    const limit = Math.round(MAX_SECONDS / STEP);
    while (game.stack.top === scene && frames < limit) {
      const actor = match.units.find((u) => u.key === match.order[0]);
      const waiting = scene["wait"] > 0;
      const walking = scene["walk"] !== null;
      const noTurn = actor === undefined || actor.side === "enemy";
      if (waiting) waitFrames++;
      if (walking) walkFrames++;
      if (noTurn) enemyFrames++;
      if (waiting || walking || noTurn) deadFrames++;

      const button = tacticalCommand(scene);
      if (button !== undefined) {
        presses++;
        if (button === "confirm") confirms++;
        else if (button === "up" || button === "down" || button === "left" || button === "right")
          directions++;
        else otherPresses++;
      }

      const beforeWait = scene["wait"];
      const beforePanel = scene["panel"];
      const playerControl = actor !== undefined && actor.side === "party" && !waiting && !walking;
      const beforeWalk = scene["walk"];
      frame(scene, button, STEP);
      frames++;

      if (playerControl && scene["wait"] > beforeWait) playerActions++;
      if (playerControl && beforeWalk === null && scene["walk"] !== null) playerMoves++;
      if (actor?.side === "enemy" && scene["wait"] > beforeWait) enemyActions++;
      if (beforePanel === "menu" && scene["panel"] === "orders") menuOpens++;
    }

    if (game.stack.top === scene) throw new Error(`Encuentro sin resolver tras ${MAX_SECONDS} s`);
    const result = String(await done);
    const alive = match.units.map((u) => ({
      key: u.key,
      hp: u.hp,
      mp: u.mp,
      x: u.x,
      y: u.y,
    }));
    return {
      result,
      frames,
      seconds: frames * STEP,
      waitSeconds: waitFrames * STEP,
      walkSeconds: walkFrames * STEP,
      enemySeconds: enemyFrames * STEP,
      deadSeconds: deadFrames * STEP,
      presses,
      confirms,
      directions,
      otherPresses,
      menuOpens,
      playerActions,
      playerMoves,
      enemyActions,
      rounds: match.round,
      logLines: match.log.length,
      finalUnits: alive,
    };
  } finally {
    game.state = previousState;
    game.stack = previousStack;
    input.updateInput(0);
  }
}

describe("T89 ritmo de los encuentros menores", () => {
  test("mide el encuentro real de dos spambots de la Plaza hasta volver a tener el control", async () => {
    const run = await measure(false);
    expect(run.result).toBe("win");
    expect(run.frames).toBeGreaterThan(0);
    expect(run.seconds).toBeGreaterThan(0);
    expect(run.seconds).toBeLessThan(MAX_SECONDS);
    expect(run.presses).toBeGreaterThan(0);
    expect(run.playerActions).toBeGreaterThan(0);
    expect(run.deadSeconds).toBeLessThanOrEqual(run.seconds);
    expect(run.waitSeconds + run.walkSeconds).toBeLessThanOrEqual(run.deadSeconds + 1e-9);
    expect(run.presses).toBe(run.confirms + run.directions + run.otherPresses);
    if (REPORT) {
      const reduced = await measure(true);
      console.log(`T89_REPORT ${JSON.stringify({ base: run, reduced }, null, 2)}`);
    }
  });

  test("repetir el encuentro con el mismo piloto da el mismo resultado sin azar", async () => {
    const first = await measure(false);
    const second = await measure(false);
    expect(second).toEqual(first);
  });

  test("el movimiento reducido baja los tiempos muertos sin cambiar las decisiones", async () => {
    const base = await measure(false);
    const reduced = await measure(true);
    expect(reduced.result).toBe(base.result);
    expect(reduced.waitSeconds).toBeLessThan(base.waitSeconds);
    expect(reduced.deadSeconds).toBeLessThan(base.deadSeconds);
    expect(reduced.seconds).toBeLessThan(base.seconds);
    expect(reduced.presses).toBe(base.presses);
    expect(reduced.playerActions).toBe(base.playerActions);
    expect(reduced.enemyActions).toBe(base.enemyActions);
  });

  test("separa los pasos de menú de los turnos resueltos por el encuentro", async () => {
    const run = await measure(false);
    expect(run.presses).toBeGreaterThanOrEqual(run.playerActions + run.menuOpens);
    expect(run.menuOpens).toBeGreaterThanOrEqual(0);
    expect(run.directions + run.confirms).toBeGreaterThan(0);
    expect(run.rounds).toBeGreaterThanOrEqual(1);
    expect(run.logLines).toBeGreaterThan(0);
    expect(run.finalUnits.filter((u) => u.key.startsWith("e")).every((u) => u.hp <= 0)).toBe(true);
  });
});
