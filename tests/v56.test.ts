import { expect, spyOn, test } from "bun:test";
import atlas from "../public/assets/tiles/lan.tiles.json";
import { mapDef } from "../src/data/maps";
import { mafia } from "../src/data/maps/mafia";
import * as assets from "../src/engine/assets";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { drawMafia } from "../src/game/mafia-art";
import { newGame } from "../src/game/state";
import { drawTimeline } from "../src/game/timeline-art";

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "src" in value;
}

test("V56: los monitores de la LAN se detienen y reanudan al cambiar el ajuste", () => {
  const state = newGame();
  const map = mapDef("lan");
  const frames: number[] = [];
  const ctx = {
    fillStyle: "",
    fillRect() {},
    drawImage(_image: unknown, sx: number, sy: number) {
      frames.push((sy * atlas.columns + sx) / atlas.tileSize);
    },
  };
  if (!isContext(ctx)) throw Error("Contexto de prueba inválido");
  const image = { src: "tiles/lan.png" };
  if (!isImage(image)) throw Error("Imagen de prueba inválida");
  const getImage = spyOn(assets, "getImage").mockReturnValue(image);
  const getData = spyOn(assets, "getData").mockReturnValue(atlas);
  const draw = (t: number) => {
    frames.length = 0;
    drawTimeline(ctx, map, state, 120, 0, t);
    return [...frames];
  };
  try {
    state.settings.reducedMotion = false;
    const initial = draw(0);
    const animated = draw(1);
    expect(initial).toContain(atlas.tiles["desk-pc"].index);
    expect(animated).not.toEqual(draw(1.45));
    state.settings.reducedMotion = true;
    expect(draw(1)).toEqual(initial);
    expect(draw(1.45)).toEqual(initial);
    state.settings.reducedMotion = false;
    expect(draw(1)).toEqual(animated);
  } finally {
    getImage.mockRestore();
    getData.mockRestore();
  }
});

function frame(t: number, still: boolean, cleared = false, cx = 0, cy = 0) {
  const state = newGame();
  state.settings.reducedMotion = still;
  if (cleared) state.flags["oro-boss"] = 1;
  const pixels = new Map<number, string>();
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) pixels.set((j + cy) * 320 + i + cx, this.fillStyle);
    },
  };
  if (!isContext(ctx)) throw Error("Contexto de prueba inválido");
  drawMafia(ctx, mafia, state, cx, cy, t);
  return (x: number, y: number) => pixels.get(y * 320 + x);
}

test("V56: el hogar conserva la llama fija con movimiento reducido antes y después", () => {
  for (const cleared of [false, true]) {
    const hearth = (t: number, still: boolean) => {
      const pixel = frame(t, still, cleared, 24);
      return Array.from({ length: 28 * 16 }, (_, i) =>
        pixel(114 + (i % 28), 12 + Math.floor(i / 28)),
      );
    };
    const fire = hearth(0, true);
    expect(fire).toContain("#f88820");
    expect(hearth(0.45, true)).toEqual(fire);
    expect(hearth(0.45, false)).not.toEqual(fire);
  }
});

test("V56: cruces de la prueba y flecha de salida contrastan sin color y siguen sus casillas", () => {
  const proof = mafia.npcs.find((n) => n.id === "papeletas-125");
  const exit = mafia.warps.find((w) => w.to === "oro");
  if (!proof || !exit) throw Error("Falta la prueba o la salida");
  for (const cx of [0, 24, 40]) {
    const pixel = frame(0, true, false, cx, 32);
    const x = proof.x * 16,
      y = proof.y * 16;
    expect(pixel(x + 9, y + 8)).toBe("#201828");
    expect(pixel(x + 10, y + 8)).toBe("#f8f0d8");
    expect(pixel(exit.x * 16 + 15, exit.y * 16 + 12)).toBe("#f8f0d8");
    expect(pixel(exit.x * 16 + 14, exit.y * 16 + 12)).toBe("#201828");
    expect(frame(0, true, true, cx, 32)(x + 9, y + 8)).not.toBe("#201828");
  }
});

test("V56: la tarima deja libres los cofres y el guardado", () => {
  for (const { x, y } of [...mafia.chests, ...mafia.saves]) {
    const pixel = frame(0, true, false, x > 15 ? 64 : 0, 32);
    for (let i = 0; i < 256; i++)
      expect(pixel(x * 16 + (i % 16), y * 16 + Math.floor(i / 16))).toBeUndefined();
  }
});

test("V56: el ajuste inmoviliza suelo, guardado, cofres y ambas capas sin parar el reloj", () => {
  const field = new FieldScene();
  const state = newGame();
  Object.defineProperty(field, "state", { value: state });
  const names = ["ground", "save", "chest", "chest-open", "back", "front"];
  field["map"] = { ...mafia, id: "test", saves: [{ x: 1, y: 0 }] };
  state.flags["chest:test:b"] = 1;
  Object.assign(field, {
    cells: [[{ draw: "ground", solid: false }]],
    over: [["back", "front"]],
    set: {
      image: {},
      size: 16,
      columns: 16,
      tiles: new Map(
        names.map((name, i) => [
          name,
          {
            frames: [i, i + 8],
            fps: 2,
            over: name === "front" || name === "ground",
          },
        ]),
      ),
    },
  });
  const frames: number[] = [];
  const ctx = {
    fillStyle: "",
    fillRect() {},
    drawImage(_image: unknown, sx: number) {
      frames.push(sx / 16);
    },
  };
  if (!isContext(ctx)) throw Error("Contexto de prueba inválido");
  const previous = game.time;
  try {
    for (const reduced of [false, true, false]) {
      state.settings.reducedMotion = reduced;
      frames.length = 0;
      game.time = 0.75;
      field.drawWorld(ctx, { actors: false });
      expect(game.time).toBe(0.75);
      expect(frames).toEqual([0, 1, 2, 3, 4, 5, 0].map((i) => (reduced ? i : i + 8)));
    }
  } finally {
    game.time = previous;
  }
});
