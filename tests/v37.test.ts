import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { draw, fadeTo, game, reducedMotion, setState, shake } from "../src/game/game";
import { MenuScene } from "../src/game/menu";
import { newGame, parseSave, serialize } from "../src/game/state";
import { SAVE_BEFORE_LAN } from "./fixtures/temporal";

const originalState = game.state;
const originalMatchMedia = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
const repeated = spyOn(input, "wasRepeated");
const pressed = spyOn(input, "wasPressed");

function systemReducedMotion(matches: boolean): void {
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: matches && query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
}

afterEach(() => {
  setState(originalState);
  game.timers.clear();
  game.shake = 0;
  game.fade.color = "#000000";
  game.fade.alpha = 0;
  repeated.mockReset();
  pressed.mockReset();
});

afterAll(() => {
  repeated.mockRestore();
  pressed.mockRestore();
  if (originalMatchMedia) Object.defineProperty(globalThis, "matchMedia", originalMatchMedia);
  else Reflect.deleteProperty(globalThis, "matchMedia");
});

test("V37: sin preferencia guardada se usa prefers-reduced-motion", () => {
  systemReducedMotion(true);
  expect(newGame().settings.reducedMotion).toBe(true);
  const oldSave = parseSave(SAVE_BEFORE_LAN);
  expect(oldSave).not.toBeNull();
  expect(oldSave?.settings.reducedMotion).toBe(true);

  systemReducedMotion(false);
  expect(newGame().settings.reducedMotion).toBe(false);
  expect(parseSave(SAVE_BEFORE_LAN)?.settings.reducedMotion).toBe(false);
});

test("V37: la preferencia manual se conserva al guardar y cargar", () => {
  systemReducedMotion(false);
  const state = newGame();
  state.settings.reducedMotion = true;
  const restored = parseSave(serialize(state));
  expect(restored?.settings.reducedMotion).toBe(true);

  systemReducedMotion(true);
  const other = newGame();
  other.settings.reducedMotion = false;
  expect(parseSave(serialize(other))?.settings.reducedMotion).toBe(false);
});

function isCanvasContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "createLinearGradient" in value;
}

function makeContext(onTranslate: () => void): CanvasRenderingContext2D {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillRect() {},
    strokeRect() {},
    createLinearGradient: () => gradient,
    fillText() {},
    save() {},
    restore() {},
    translate: onTranslate,
    scale() {},
    drawImage() {},
    canvas: { width: 256, height: 224 },
  };
  if (!isCanvasContext(ctx)) throw new Error("Contexto de prueba inválido");
  return ctx;
}

function drawWithoutStack(ctx: CanvasRenderingContext2D): void {
  const entries = game.stack["entries"];
  game.stack["entries"] = [];
  try {
    draw(ctx);
  } finally {
    game.stack["entries"] = entries;
  }
}

test("V37: con movimiento reducido no tiembla la camara ni hay flash intenso", async () => {
  systemReducedMotion(false);
  const state = newGame();
  state.settings.reducedMotion = true;
  setState(state);
  expect(reducedMotion()).toBe(true);

  shake(1);
  expect(game.shake).toBe(0);
  game.shake = 1;
  let translates = 0;
  drawWithoutStack(
    makeContext(() => {
      translates++;
    }),
  );
  expect(translates).toBe(0);
  game.shake = 0;

  game.timers.clear();
  game.fade.alpha = 0;
  const flash = fadeTo({ alpha: 0.9, seconds: 0.08, color: "#ffffff" });
  game.timers.update(0.08);
  await flash;
  expect(game.fade.alpha).toBeGreaterThan(0);
  expect(game.fade.alpha).toBeLessThanOrEqual(0.25);

  const door = fadeTo({ alpha: 1, seconds: 0.2, color: "#000000" });
  game.timers.update(0.2);
  await door;
  expect(game.fade.alpha).toBe(1);
});

test("V37: sin reduccion se mantiene el temblor y el flash original", async () => {
  systemReducedMotion(false);
  const state = newGame();
  state.settings.reducedMotion = false;
  setState(state);
  expect(reducedMotion()).toBe(false);

  shake(0.5);
  expect(game.shake).toBe(0.5);
  let translates = 0;
  drawWithoutStack(
    makeContext(() => {
      translates++;
    }),
  );
  expect(translates).toBe(1);

  game.timers.clear();
  game.fade.alpha = 0;
  const flash = fadeTo({ alpha: 0.9, seconds: 0.08, color: "#ffffff" });
  game.timers.update(0.08);
  await flash;
  expect(game.fade.alpha).toBeCloseTo(0.9);
});

test("V37: el menu ofrece Movimiento normal o reducido y lo guarda en el estado", () => {
  systemReducedMotion(false);
  const state = newGame();
  state.settings.reducedMotion = false;
  setState(state);
  const scene = new MenuScene();
  scene["mode"] = "options";
  scene["option"] = 4;
  repeated.mockImplementation((key) => key === "right");
  scene.update(0.016);
  expect(state.settings.reducedMotion).toBe(true);

  const lines: { text: string; x: number; y: number }[] = [];
  const ctx = makeContext(() => {});
  ctx.fillText = (text: string, x: number, y: number) => {
    lines.push({ text, x, y });
  };
  scene.draw(ctx);
  const labels = lines.filter((l) => l.x >= 92 && l.x <= 252 && l.y >= 4 && l.y <= 100);
  expect(labels.some((l) => l.text === "Movimiento")).toBe(true);
  expect(labels.some((l) => l.text === "Reducido")).toBe(true);
  expect(labels.every((l) => l.y + 12 <= 100)).toBe(true);

  repeated.mockImplementation(() => false);
  pressed.mockImplementation((key) => key === "confirm");
  scene.update(0.016);
  expect(state.settings.reducedMotion).toBe(false);
});
