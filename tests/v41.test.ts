import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { TILE_KEY } from "../art/src/tiles/key";
import { PLAZA } from "../art/src/tiles/plaza";
import type { TileDef } from "../art/src/types";
import * as input from "../src/engine/input";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { EndingScene } from "../src/game/ending";
import { game, setState } from "../src/game/game";
import { newGame } from "../src/game/state";

const original = game.state;
const press = spyOn(input, "wasPressed");

afterEach(() => {
  setState(original);
  press.mockReset();
});

afterAll(() => {
  press.mockRestore();
});

function tile(name: string): TileDef {
  const found = PLAZA.tiles.find((t): t is TileDef => "name" in t && t.name === name);
  if (!found) throw new Error(`Falta el tile ${name}`);
  return found;
}

function gridOf(name: string): readonly string[] {
  const def = tile(name);
  const grid = def.grid ?? def.frames?.[0];
  if (!grid) throw new Error("Tile sin pixeles");
  return grid;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillText" in value;
}

type Rendered = {
  pixels: (string | undefined)[];
  texts: string[];
  cursor: number | undefined;
};

function render(scene: EndingScene): Rendered {
  const pixels: (string | undefined)[] = Array.from(
    { length: SCREEN_W * SCREEN_H },
    () => undefined,
  );
  const texts: string[] = [];
  let cursor: number | undefined;
  const ctx = {
    fillStyle: "#000000",
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      const color = ctx.fillStyle;
      if (y === 174) cursor = x;
      for (let yy = Math.max(0, y); yy < Math.min(SCREEN_H, y + h); yy++) {
        for (let xx = Math.max(0, x); xx < Math.min(SCREEN_W, x + w); xx++) {
          pixels[yy * SCREEN_W + xx] = color;
        }
      }
    },
    fillText(line: string) {
      texts.push(line);
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba invalido");
  scene.draw(ctx);
  return { pixels, texts, cursor };
}

function enter(reducedMotion = false): EndingScene {
  const state = newGame();
  state.map = "nucleo";
  state.flags.timeline = 1;
  state.settings.reducedMotion = reducedMotion;
  setState(state);
  const scene = new EndingScene();
  scene.onEnter();
  return scene;
}

function isAnimatedDrop(x: number, y: number): boolean {
  return (x >= 137 && x < 139 && y >= 68 && y < 89) || (x >= 148 && x < 150 && y >= 70 && y < 91);
}

function expectTileAt(frame: Rendered, name: string, x: number, y: number) {
  const grid = gridOf(name);
  grid.forEach((row, ry) =>
    Array.from(row).forEach((ch, rx) => {
      if (ch === "." || isAnimatedDrop(x + rx, y + ry)) return;
      const slot = TILE_KEY[ch];
      expect(slot).toBeDefined();
      expect(frame.pixels[(y + ry) * SCREEN_W + x + rx]).toBe(PLAZA.palette[slot ?? -1]);
    }),
  );
}

// V41: la despedida enseña el puesto K (13, 9) junto a la fuente, como en V21.
test("V41: la Plaza se reconoce por el puesto K y la fuente sin leer la cabecera", () => {
  const frame = render(enter());
  // Awning in the cell above the counter (map "above"), counter on K (13, 9).
  expectTileAt(frame, "fountain-awning", 112, 80);
  expectTileAt(frame, "fountain-stall", 112, 96);
  // 2x2 fountain on map cells (14, 7), (15, 7), (14, 8), (15, 8).
  expectTileAt(frame, "fountain-nw", 128, 64);
  expectTileAt(frame, "fountain-ne", 144, 64);
  expectTileAt(frame, "fountain-sw", 128, 80);
  expectTileAt(frame, "fountain-se", 144, 80);
  // The stall carries the orange/white awning and blue striped counter.
  const aroundK = new Set<string>();
  for (let y = 80; y < 112; y++) {
    for (let x = 112; x < 128; x++) aroundK.add(frame.pixels[y * SCREEN_W + x] ?? "");
  }
  expect(aroundK.has("#e86830")).toBe(true);
  expect(aroundK.has("#f8f8f0")).toBe(true);
  expect(aroundK.has("#68b0f0")).toBe(true);
  expect(aroundK.has("#3068b8")).toBe(true);
});

test("V41: al escribir aparece la respuesta con burbuja y cursor visible", () => {
  press.mockImplementation((key) => key === "confirm");
  const scene = enter();
  const empty = render(scene);
  scene.update(0.3);
  const written = render(scene);
  expect(written.texts).toContain("¿Jugamos mañana?");
  expect(written.cursor).toBeGreaterThan(empty.cursor ?? 0);
  let bubble = false;
  for (let y = 100; y < 124; y++) {
    for (let x = 144; x < 176; x++) {
      if (written.pixels[y * SCREEN_W + x] === "#f8f8f0") bubble = true;
    }
  }
  expect(bubble).toBe(true);
});

test("V41: movimiento reducido congela el agua, el gesto y el cursor", () => {
  const still = enter(true);
  press.mockImplementationOnce((key) => key === "confirm");
  still.update(0.2);
  press.mockImplementation(() => false);
  const stillA = render(still);
  still.update(1.1);
  const stillB = render(still);
  expect(stillB.pixels).toEqual(stillA.pixels);
  expect(stillA.cursor).toBeDefined();
  expect(stillB.cursor).toBe(stillA.cursor);

  const moving = enter(false);
  press.mockImplementationOnce((key) => key === "confirm");
  moving.update(0.2);
  press.mockImplementation(() => false);
  const movingA = render(moving);
  moving.update(1.1);
  const movingB = render(moving);
  expect(movingB.pixels).not.toEqual(movingA.pixels);
});
