import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { measureText, wrapText } from "../src/engine/gfx";
import { initInput, updateInput } from "../src/engine/input";
import { paginateLines, selectorLayout, choose } from "../src/game/dialogue";
import { game } from "../src/game/game";

type Handler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;
const listeners = new Map<string, Handler>();

function key(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

function openDialogue(o: { who: string | null; text: string; choices: string[] }) {
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  const picked = choose(o);
  const scene = game.stack.top;
  if (!scene) throw new Error("dialogue did not open");
  scene.update(10);
  return { scene, picked };
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  initInput(() => {});
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

const FIVE = [
  "Cerrar el hilo",
  "Dejarlo abierto",
  "Guardar una copia",
  "Investigar con Mystee",
  "Decidir después",
];

describe("dialogue selector", () => {
  test("five options fit the screen and the portrait box", () => {
    const r = selectorLayout(FIVE);
    expect(r.w).toBeGreaterThanOrEqual(measureText("Investigar con Mystee") + 30);
    expect(r.h).toBe(5 * 12 + 12);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(256);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(156);
  });

  test("pagination keeps every line and respects the body height", () => {
    const pages = paginateLines(["a", "b", "c", "d", "e"], 3);
    expect(pages.map((p) => p.length)).toEqual([3, 2]);
    expect(pages.flat()).toEqual(["a", "b", "c", "d", "e"]);

    const lines = wrapText(
      "Queda un mensaje en la cola del servidor. Lleva toda la noche intentando salir.",
      186,
    );
    const spread = paginateLines(lines, 3);
    expect(spread.flat()).toEqual(lines);
    for (const page of spread) expect(page.length).toBeLessThanOrEqual(3);
    expect(paginateLines([], 3)).toEqual([[]]);
  });

  test("cancel resolves the safe exit, the last option", async () => {
    const { scene, picked } = openDialogue({
      who: "viejo-mod",
      text: "¿Qué hacemos con el hilo?",
      choices: FIVE,
    });
    key("keydown", "KeyX");
    updateInput(0);
    scene.update(0);
    key("keyup", "KeyX");
    expect(await picked).toBe(FIVE.length - 1);

    const confirm = openDialogue({
      who: null,
      text: "¿Qué hacemos con el hilo?",
      choices: FIVE,
    });
    key("keydown", "KeyZ");
    updateInput(0);
    confirm.scene.update(0);
    key("keyup", "KeyZ");
    expect(await confirm.picked).toBe(0);
  });
});
