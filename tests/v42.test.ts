import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import * as tiles from "../src/engine/tilemap";
import { EndingScene } from "../src/game/ending";
import { game, setState } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const original = game.state;
const load = spyOn(tiles, "loadTileset");
const press = spyOn(input, "wasPressed");
const title = spyOn(game.hooks, "title").mockImplementation(() => {});

afterAll(() => {
  load.mockRestore();
  press.mockRestore();
  title.mockRestore();
});

afterEach(() => {
  setState(original);
  load.mockClear();
  press.mockReset();
  title.mockClear();
});

function enter(reducedMotion = false) {
  const state = newGame();
  state.map = "nucleo";
  state.settings.reducedMotion = reducedMotion;
  joinParty(state, "mystee");
  state.flags = { timeline: 4, repaired: 1, answered: 1, mystee: 1 };
  setState(state);
  const scene = new EndingScene();
  scene.onEnter();
  return scene;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillText" in value && "fillRect" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "src" in value;
}

type Box = { x: number; y: number; w: number; h: number; fill: string; alpha: number };
type Draw = { sx: number; alpha: number };

function frame(scene: EndingScene) {
  const images: Draw[] = [];
  const text = new Set<string>();
  const boxes: Box[] = [];
  let alpha = 1;
  let fill = "#000000";
  const ctx = {
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(value: number) {
      alpha = value;
    },
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: string) {
      fill = value;
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillRect(x: number, y: number, w: number, h: number) {
      boxes.push({ x, y, w, h, fill, alpha });
    },
    fillText(line: string) {
      text.add(line);
    },
    drawImage(_image: unknown, sx: number) {
      images.push({ sx, alpha });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  scene.draw(ctx);
  return { images, text, boxes };
}

function lan(...names: string[]): tiles.Tileset {
  const image = { src: "lan.png" };
  if (!isImage(image)) throw new Error("Imagen de prueba inválida");
  return {
    id: "lan",
    size: 16,
    columns: 16,
    image,
    tiles: new Map(
      names.map((name, index) => [name, { index, frames: [], solid: false, fps: 0, over: false }]),
    ),
  };
}

function armRects(boxes: Box[]) {
  return boxes
    .filter((b) => (b.fill === "#f88820" || b.fill === "#a84810") && b.w <= 2)
    .map(({ x, y, w, h, fill }) => ({ x, y, w, h, fill }));
}

function hasBackrest(boxes: Box[]) {
  return [
    { x: 5, y: 2, w: 1, h: 1, fill: "#f0f0f8" },
    { x: 5, y: 3, w: 1, h: 4, fill: "#58e8a8" },
    { x: 10, y: 2, w: 1, h: 5, fill: "#208860" },
  ].every((want) =>
    boxes.some(
      (b) =>
        b.x === want.x &&
        b.y === want.y &&
        b.w === want.w &&
        b.h === want.h &&
        b.fill === want.fill,
    ),
  );
}

test("V42: el armazón de la silla se mantiene vacía y ocupada", async () => {
  load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
  const scene = enter();
  await Promise.resolve();
  scene.update(1);
  const empty = frame(scene);
  expect(empty.images.map((d) => d.sx)).toEqual([0, 16]);
  expect(armRects(empty.boxes).length).toBe(4);
  expect(hasBackrest(empty.boxes)).toBe(false);

  scene.update(2);
  const occupied = frame(scene);
  expect(occupied.images.map((d) => d.sx)).toEqual([0, 32]);
  expect(armRects(occupied.boxes)).toEqual(armRects(empty.boxes));
  expect(hasBackrest(occupied.boxes)).toBe(true);
  expect(occupied.text.has("Mystee: Justo a tiempo.")).toBe(true);
});

test("V42: la transición superpone la silla ocupada sobre el tile y termina pronto", async () => {
  load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
  const scene = enter();
  await Promise.resolve();
  scene.update(1);
  const empty = frame(scene);
  const emptyArms = armRects(empty.boxes);
  scene.update(1.45);
  const mid = frame(scene);
  expect(mid.images.map((d) => d.sx)).toEqual([0, 16, 32]);
  const blend = mid.images[2]?.alpha ?? 1;
  expect(blend).toBeGreaterThan(0);
  expect(blend).toBeLessThan(1);
  expect(hasBackrest(mid.boxes)).toBe(true);
  expect(armRects(mid.boxes)).toEqual(emptyArms);

  scene.update(0.3);
  const settled = frame(scene);
  expect(settled.images.map((d) => d.sx)).toEqual([0, 32]);
  expect(settled.images[1]?.alpha).toBe(1);
  expect(hasBackrest(settled.boxes)).toBe(true);
});

test("V42: con movimiento reducido la silla ocupada aparece sin fundido", async () => {
  load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
  const scene = enter(true);
  await Promise.resolve();
  scene.update(1);
  expect(frame(scene).images.map((d) => d.sx)).toEqual([0, 16]);
  scene.update(1.4);
  const occupied = frame(scene);
  expect(occupied.images.map((d) => d.sx)).toEqual([0, 32]);
  expect(occupied.images[1]?.alpha).toBe(1);
  expect(hasBackrest(occupied.boxes)).toBe(true);
  expect(armRects(occupied.boxes).length).toBe(4);
});

for (const button of ["confirm", "cancel"]) {
  test(`V42: ${button} omite la despedida a mitad de transición sin tocar los créditos`, async () => {
    load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
    const scene = enter();
    await Promise.resolve();
    scene.update(1);
    scene.update(1.45);
    press.mockImplementation((key) => key === button);
    scene.update(0.01);
    const skipped = frame(scene);
    expect(skipped.text.has("LAN 2005 / PC 07")).toBe(false);
    scene.update(2);
    const credits = frame(scene);
    expect(credits.text.has("MEDIAVIDA TRIGGER")).toBe(true);
    expect(credits.text.has("LAN 2005 / PC 07")).toBe(false);
    expect(title).not.toHaveBeenCalled();
  });
}
