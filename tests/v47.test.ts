import { expect, spyOn, test } from "bun:test";
import * as assets from "../src/engine/assets";
import { measureText } from "../src/engine/gfx";
import { joinParty, newGame } from "../src/game/state";
import { drawUnits } from "../src/game/tactics/actors";
import { createMatch } from "../src/game/tactics/match";
import { TACTICAL_TROLL } from "../art/src/enemies/gran-troll-pose";
import tacticalSheet from "../public/assets/enemies/gran-troll-tactical.json";
import { buildEnemies } from "../scripts/art/enemies";
import { ENEMIES } from "../src/data/enemies";

test("V47: la exportación normal incluye ambas hojas sin registrar otro enemigo", () => {
  const { sprites } = buildEnemies();
  const variants = sprites.filter((sprite) => sprite.id === TACTICAL_TROLL.id);
  expect(variants).toHaveLength(1);
  expect(variants[0]).toMatchObject({ group: "enemies", width: 32, height: 32, output: "sheet" });
  expect(variants[0]?.frames.map((frame) => frame.ms)).toEqual(
    tacticalSheet.frames.map((frame) => frame.duration),
  );
  expect(sprites.find((sprite) => sprite.id === "gran-troll")).toMatchObject({
    width: 64,
    height: 64,
  });
  expect(ENEMIES[TACTICAL_TROLL.id]).toBeUndefined();
});

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillRect" in value && "strokeRect" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function formation() {
  const state = newGame();
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");
  const m = createMatch(
    state,
    { enemies: ["gran-troll"], boss: true },
    {
      left: 7,
      top: 3,
      width: 16,
      height: 9,
      terrain: () => "floor",
    },
  );
  const [front, left, right, boss] = m.units;
  if (!front || !left || !right || !boss) throw Error("Faltan unidades");
  front.y++;
  left.x--;
  right.x++;
  m.order = [right.key];
  return { m, front, left, right, boss };
}

function render(key: string, time = 0, amount = 42) {
  const { m, front, left, right, boss } = formation();
  const images: number[][] = [],
    bars: number[][] = [],
    markers: number[][] = [],
    focus: number[][] = [];
  const text: number[] = [];
  const recorder = {
    fillStyle: "",
    drawImage(_: unknown, ...args: number[]) {
      images.push(args);
    },
    fillRect(...args: number[]) {
      if (this.fillStyle === "#58d858") bars.push(args);
      if (this.fillStyle === "#f8c060") markers.push(args);
    },
    fillText(_: string, x: number) {
      if (this.fillStyle === "#ffffff") text.push(x);
    },
    strokeRect(...args: number[]) {
      focus.push(args);
    },
  };
  const ctx = recorder;
  if (!isContext(ctx)) throw Error("Falta contexto");
  const spy = spyOn(assets, "getSheet").mockImplementation((id) => {
    const tactical = id === "enemies/gran-troll-tactical";
    const w = tactical ? 32 : 16;
    const image = { width: tactical ? 160 : 16, height: 32 };
    if (!isImage(image)) throw Error("Falta imagen");
    return {
      image,
      w,
      h: 32,
      durations: tacticalSheet.frames.map((f) => f.duration / 1000),
      frames: tactical ? tacticalSheet.frames.map((f) => f.frame) : [{ x: 0, y: 0, w, h: 32 }],
      tags: new Map(tacticalSheet.meta.frameTags.map((t) => [t.name, t])),
    };
  });
  try {
    drawUnits(ctx, m, time, undefined, { key, amount });
    for (const cell of [boss, left, right, front]) drawUnits.focus(ctx, m, cell);
  } finally {
    spy.mockRestore();
  }
  return { images, bars, markers, text, focus };
}

test("V47: los flancos desplazan juntos imagen, barra, marcador, daño y selección", () => {
  const { images, bars, markers, text, focus } = render(formation().right.key);
  for (const [i, cx] of [
    [1, 117],
    [2, 157],
  ] as const) {
    expect(images[i]?.[4]).toBe(cx - 8);
    expect(bars[i - 1]?.[0]).toBe(cx - 6);
    expect(focus[i]?.[0]).toBe(cx - 7.5);
  }
  expect(markers[0]?.[0]).toBe(154);
  expect(text).toEqual([Math.round(157 - measureText("42") / 2)]);
});

test("V47: barra bajo Novato y selección del rostro sin invadir su cabeza", () => {
  const { bars, focus } = render("e0");
  expect(bars[2]).toEqual([130, 129, 12, 3]);
  expect(focus[0]).toEqual([125.5, 80.5, 15, 15]);
  expect(focus[3]).toEqual([128.5, 112.5, 15, 15]);
});

test("V47: hoja nativa 32x32; hurt solo con daño y movimiento habilitado", () => {
  for (const grid of [...TACTICAL_TROLL.idle, ...TACTICAL_TROLL.attack, TACTICAL_TROLL.hurt]) {
    expect(grid.length).toBe(32);
    expect(grid.every((row) => row.length === 32)).toBe(true);
  }
  expect(render("e0", 0.2).images[0]).toEqual([128, 0, 32, 32, 120, 80, 32, 32]);
  expect(render("e0", 0).images[0]?.[0]).toBe(0);
  expect(render("e0", 0.2, -4).images[0]?.[0]).toBe(0);
});
