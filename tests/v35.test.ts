import { expect, test } from "bun:test";
import { SCREEN_W } from "../src/engine/screen";
import { BattleScene } from "../src/game/battle";
import { game } from "../src/game/game";
import { drawBanhammerBackdrop } from "../src/game/mafia-art";
import { newGame } from "../src/game/state";

type Draw = { color: string; x: number; y: number; w: number; h: number };

const SHADOW = "rgba(16,10,6,0.62)";
const RIM = "rgba(128,32,40,0.72)";

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function frame(draw: (ctx: CanvasRenderingContext2D) => void): Draw[] {
  const calls: Draw[] = [];
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ color: this.fillStyle, x, y, w, h });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  draw(ctx);
  return calls;
}

function battleFrame(scene: BattleScene): Draw[] {
  const calls: Draw[] = [];
  const gradient = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    createLinearGradient: () => gradient,
    fillRect(x: number, y: number, w: number, h: number) {
      if (typeof this.fillStyle === "string") {
        calls.push({ color: this.fillStyle, x, y, w, h });
      }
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
  // @ts-expect-error -- El lienzo de prueba no necesita fuentes ni hojas cargadas.
  scene.draw(ctx);
  return calls;
}

function headY(calls: Draw[]): number | undefined {
  return calls.find((c) => c.color === SHADOW && c.x === 20 && c.w === 60)?.y;
}

test("V35: Banhammer presenta la paleta de la mansión sin tapar las barras", () => {
  const state = newGame();
  state.settings.reducedMotion = false;
  for (const intro of [0, 0.5]) {
    const calls = frame((ctx) => drawBanhammerBackdrop(ctx, state, intro));
    for (const color of [
      SHADOW,
      RIM,
      "#305888",
      "#68a0d0",
      "#802028",
      "#c84030",
      "#603018",
      "#d09050",
      "#f8f0d8",
      "#201810",
    ]) {
      expect(calls.some((c) => c.color === color)).toBe(true);
    }
    for (const c of calls) {
      expect(Number.isInteger(c.x) && Number.isInteger(c.y)).toBe(true);
      expect(c.w).toBeGreaterThan(0);
      expect(c.h).toBeGreaterThan(0);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(SCREEN_W);
      expect(c.y + c.h).toBeLessThanOrEqual(164);
    }
  }
  const a = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.5));
  const b = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.5));
  expect(b).toEqual(a);
});

test("V35: la sombra cae con el reloj de intro y con movimiento reducido queda fija", () => {
  const state = newGame();
  state.settings.reducedMotion = false;
  const at0 = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0));
  const atMid = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.25));
  const atEnd = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.5));
  const atLate = frame((ctx) => drawBanhammerBackdrop(ctx, state, 10));
  expect(atEnd).not.toEqual(at0);
  expect(atEnd).not.toEqual(atMid);
  expect(atLate).toEqual(atEnd);
  expect(headY(at0)).toBeLessThan(headY(atMid) ?? 0);
  expect(headY(atMid)).toBeLessThan(headY(atEnd) ?? 0);
  expect(at0.some((c) => c.color === "#f8f0d8" && c.x === 152 && c.y === 45)).toBe(false);
  expect(atEnd.some((c) => c.color === "#f8f0d8" && c.x === 152 && c.y === 45)).toBe(true);

  state.settings.reducedMotion = true;
  const still0 = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0));
  const stillMid = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.25));
  const stillEnd = frame((ctx) => drawBanhammerBackdrop(ctx, state, 0.5));
  expect(stillMid).toEqual(still0);
  expect(stillEnd).toEqual(still0);
  expect(headY(still0)).toBe(42);
  expect(still0.some((c) => c.color === "#f8f0d8" && c.x === 152 && c.y === 45)).toBe(true);
});

test("V35: solo el combate contra Banhammer añade la presentación bajo las barras", () => {
  const previous = game.state;
  try {
    const state = newGame();
    state.settings.reducedMotion = false;
    game.state = state;
    const scene = new BattleScene({
      encounter: { enemies: ["banhammer"], boss: true },
      backdrop: () => {},
    });
    const start = battleFrame(scene);
    expect(start.some((c) => c.color === SHADOW)).toBe(true);
    expect(start.some((c) => c.color === "#305888")).toBe(true);
    let lastArt = -1;
    start.forEach((c, i) => {
      if (c.color === SHADOW || c.color === RIM || c.color === "#305888") lastArt = i;
    });
    const firstBar = start.findIndex((c) => c.color === "#685878");
    expect(lastArt).toBeGreaterThanOrEqual(0);
    expect(firstBar).toBeGreaterThan(lastArt);
    for (const call of start) {
      if (call.color === SHADOW || call.color === RIM) {
        expect(call.y + call.h).toBeLessThanOrEqual(164);
      }
    }

    scene.update(0.25);
    expect(scene["phase"]).toBe("intro");
    const mid = battleFrame(scene);
    expect(headY(mid)).toBeGreaterThan(headY(start) ?? 0);
    scene.update(0.3);
    expect(scene["phase"]).toBe("run");
    const end = battleFrame(scene);
    expect(headY(end)).toBeGreaterThan(headY(mid) ?? 0);

    const other = new BattleScene({
      encounter: { enemies: ["gran-troll"], boss: true },
      backdrop: () => {},
    });
    const otherCalls = battleFrame(other);
    expect(otherCalls.some((c) => c.color === SHADOW || c.color === RIM)).toBe(false);
    expect(otherCalls.some((c) => c.color === "#305888")).toBe(false);
    expect(state.flags["oro-boss"]).toBeUndefined();
  } finally {
    game.state = previous;
  }
});
