import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import * as tiles from "../src/engine/tilemap";
import { EndingScene } from "../src/game/ending";
import { game, setState } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const original = game.state;
const load = spyOn(tiles, "loadTileset");
const press = spyOn(input, "wasPressed");
const title = spyOn(game.hooks, "title");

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

function enter(flags: Record<string, number> = { timeline: 4, repaired: 1, answered: 1 }) {
  const state = newGame();
  state.map = "nucleo";
  joinParty(state, "mystee");
  state.flags = { ...flags, mystee: 1 };
  setState(state);
  const scene = new EndingScene();
  scene.onEnter();
  return scene;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillText" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "src" in value;
}

function frame(scene: EndingScene) {
  const images: number[] = [];
  const text = new Set<string>();
  const boxes: number[][] = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillRect(...rect: number[]) {
      boxes.push(rect);
    },
    fillText(line: string) {
      text.add(line);
    },
    drawImage(_image: unknown, sx: number) {
      images.push(sx);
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

test("MV-040: desde el Núcleo carga la LAN y ocupa la silla antes de los créditos", async () => {
  load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
  const scene = enter();
  expect(load).toHaveBeenCalledWith("lan");
  await Promise.resolve();
  scene.update(1);
  expect(frame(scene).images).toEqual([0, 16]);
  scene.update(2);
  expect(frame(scene).images).toEqual([0, 32]);
  expect(frame(scene).text.has("MEDIAVIDA TRIGGER")).toBe(false);
  scene.update(4);
  expect(frame(scene).text.has("MEDIAVIDA TRIGGER")).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
  expect(game.state.map).toBe("nucleo");
  scene.update(60);
  expect(frame(scene).text.has("FIN")).toBe(true);
  press.mockImplementation((key) => key === "confirm");
  scene.update(0.01);
  expect(title).toHaveBeenCalledTimes(1);
});

test("MV-040: silla distinguible con la hoja antigua o sin conexión", async () => {
  load.mockResolvedValueOnce(lan("desk-pc", "chair")).mockRejectedValueOnce(new Error("offline"));
  for (const images of [[0, 16], []]) {
    const scene = enter();
    await Promise.resolve();
    scene.update(1);
    const empty = frame(scene);
    expect(empty.images).toEqual(images);
    scene.update(2);
    const occupied = frame(scene);
    expect(occupied.images).toEqual(images);
    expect(occupied.boxes).not.toEqual(empty.boxes);
  }
});

for (const button of ["confirm", "cancel"]) {
  test(`MV-040: ${button} omite incluso mientras carga y conserva los créditos`, async () => {
    load.mockResolvedValue(lan("desk-pc-linked", "chair-last", "chair-occupied"));
    const scene = enter();
    press.mockImplementation((key) => key === button);
    scene.update(0.01);
    await Promise.resolve();
    scene.update(2);
    expect(frame(scene).text.has("MEDIAVIDA TRIGGER")).toBe(true);
    expect(title).not.toHaveBeenCalled();
  });
}

test("MV-040: los demás finales empiezan directamente con los créditos", () => {
  for (const flags of [
    {},
    { timeline: 1 },
    { timeline: 2 },
    { timeline: 2, relay: 1 },
    { timeline: 2, eternal: 1 },
    { timeline: 3 },
    { timeline: 3, repaired: 1, answered: 1 },
    { timeline: 4, repaired: 1 },
    { timeline: 4, answered: 1 },
  ]) {
    const scene = enter(flags);
    scene.update(2);
    expect(frame(scene).text.has("MEDIAVIDA TRIGGER")).toBe(true);
  }
  expect(load).not.toHaveBeenCalled();
});
