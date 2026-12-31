import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { EndingScene } from "../src/game/ending";
import { game, setState } from "../src/game/game";
import { newGame } from "../src/game/state";

const original = game.state;
const press = spyOn(input, "wasPressed");
const title = spyOn(game.hooks, "title").mockImplementation(() => {});

afterEach(() => {
  setState(original);
  press.mockReset();
  title.mockClear();
});

afterAll(() => {
  press.mockRestore();
  title.mockRestore();
});

function enter() {
  const state = newGame();
  state.map = "nucleo";
  state.flags.timeline = 1;
  setState(state);
  const scene = new EndingScene();
  scene.onEnter();
  return scene;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value;
}

function frame(scene: EndingScene) {
  const lines = new Set<string>();
  let cursor: number | undefined;
  const ctx = {
    fillRect(x: number, y: number) {
      if (y === 174) cursor = x;
    },
    fillText(line: string) {
      lines.add(line);
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  scene.draw(ctx);
  return { lines, cursor };
}

test("MV-045: Novato escribe, avanza el cursor y deja abierto el hilo", () => {
  const scene = enter();
  const empty = frame(scene);
  expect(empty.lines.has("La Plaza del Pueblo / 2026")).toBe(true);
  expect(empty.cursor).toBeDefined();
  scene.update(0.75);
  expect(frame(scene).cursor).toBeUndefined();
  press.mockImplementation((key) => key === "confirm");
  scene.update(0.3);
  const written = frame(scene);
  expect(written.lines.has("¿Jugamos mañana?")).toBe(true);
  expect(written.cursor).toBeGreaterThan(empty.cursor ?? 0);
  scene.update(0.01);
  scene.update(3);
  expect(frame(scene).lines.has("El último usuario")).toBe(true);
  expect(game.state.map).toBe("nucleo");
});

test("MV-045: cancelar omite la Plaza sin salir al título", () => {
  const scene = enter();
  press.mockImplementation((key) => key === "cancel");
  scene.update(0.01);
  scene.update(3);
  expect(frame(scene).lines.has("El último usuario")).toBe(true);
  expect(title).not.toHaveBeenCalled();
});

test("MV-045: sin pulsaciones hay créditos, FIN y retorno a los 120 s", () => {
  const scene = enter();
  scene.update(8);
  expect(frame(scene).lines.has("El último usuario")).toBe(true);
  scene.update(28);
  expect(frame(scene).lines.has("FIN")).toBe(true);
  scene.update(83);
  expect(title).not.toHaveBeenCalled();
  scene.update(2);
  expect(title).toHaveBeenCalledTimes(1);
});
