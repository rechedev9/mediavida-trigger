import { expect, spyOn, test } from "bun:test";
import atlas from "../public/assets/tiles/lan.tiles.json";
import { lan, LAN_OPTIONAL_PC } from "../src/data/maps/lan";
import * as assets from "../src/engine/assets";
import { SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";
import { abandonedSeat } from "../src/game/lan-desks";
import { drawLanGuests } from "../src/game/lan-guests";
import { newGame } from "../src/game/state";

const names = new Map(Object.entries(atlas.tiles).map(([name, tile]) => [tile.index, name]));

function isImage(value: object): value is HTMLImageElement {
  return "naturalWidth" in value && "naturalHeight" in value;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillRect" in value;
}

function render(t: number, reducedMotion = true) {
  const state = newGame();
  state.map = "lan";
  state.settings.reducedMotion = reducedMotion;
  const desks: Record<string, string | undefined> = {};
  const guests = new Set<string>();
  const strokes: number[][] = [];
  const sheet = {
    naturalWidth: atlas.columns * TILE,
    naturalHeight: (Math.floor(Math.max(...names.keys()) / atlas.columns) + 1) * TILE,
  };
  if (!isImage(sheet)) throw new Error("Atlas de prueba inválido");
  const image = spyOn(assets, "getImage").mockReturnValue(sheet);
  const data = spyOn(assets, "getData").mockReturnValue(atlas);
  try {
    // Dos cámaras contiguas cubren los dos lados de la sala sin repetir puestos.
    for (const cx of [0, SCREEN_W]) {
      const ctx = {
        globalAlpha: 0.9,
        drawImage(
          _img: unknown,
          sx: number,
          sy: number,
          w: number,
          h: number,
          x: number,
          y: number,
        ) {
          expect([w, h]).toEqual([TILE, TILE]);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(SCREEN_W);
          const key = `${(x + cx) / TILE},${y / TILE}`;
          expect(desks).not.toHaveProperty(key);
          desks[key] = names.get((sy / TILE) * atlas.columns + sx / TILE);
        },
        fillRect(x: number, y: number, w: number, h: number) {
          guests.add(`${Math.floor((x + cx) / TILE)},${Math.floor(y / TILE)}`);
          strokes.push([x + cx, y, w, h]);
        },
      };
      if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
      drawLanGuests(ctx, lan, state, cx, 0, t);
      expect(ctx.globalAlpha).toBe(0.9);
    }
  } finally {
    image.mockRestore();
    data.mockRestore();
  }
  return { desks, guests, strokes };
}

test("V45: siete bancadas del atlas, solo sobre mesas sólidas y sin alterar el paso", () => {
  const before = JSON.stringify(lan);
  const { desks } = render(0);
  expect(JSON.stringify(lan)).toBe(before);
  expect(desks).toEqual({
    "7,6": "clan-lead",
    "8,6": "clan-cans",
    "9,6": "clan-hda",
    "10,6": "clan-cans",
    "2,9": "clan-lead",
    "3,9": "clan-hda",
    "4,9": "clan-cans",
    "5,9": "clan-lead",
    "7,12": "clan-cans",
    "8,12": "clan-lead",
    "20,6": "tech-fan",
    "21,6": "tech-ports",
    "23,6": "tech-fan",
    "20,12": "tech-ports",
    "22,12": "tech-fan",
    "23,12": "tech-fan",
    "20,9": "pizza-open",
    "21,9": "pizza-side",
    "4,12": "pizza-side",
    "5,12": "pizza-open",
  });
  for (const key of Object.keys(desks)) {
    const [x = -1, y = -1] = key.split(",").map(Number);
    expect(lan.ground[y]?.[x]).toBe("P");
  }
  expect(lan.legend.P?.solid).toBe(true);
  for (const cell of ["h", "f", ",", "-"]) expect(lan.legend[cell]?.solid).toBe(false);
  const { tileX, tileY, standX, standY } = LAN_OPTIONAL_PC;
  expect(desks).not.toHaveProperty(`${tileX},${tileY}`);
  expect(lan.ground[standY]?.[standX]).toBe("h");
});

test("V45: solo las cuatro sillas de pizza se abandonan y quedan sin asistentes", () => {
  const { guests } = render(0);
  expect(guests.size).toBeGreaterThan(0);
  const empty = new Set(["4,13", "5,13", "20,10", "21,10"]);
  lan.ground.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      expect(abandonedSeat(x, y)).toBe(empty.has(`${x},${y}`));
    }
  });
  for (const key of [...empty, "8,10", "9,10", "10,13"]) expect(guests.has(key)).toBe(false);
});

test("V45: decoración fija y gestos congelados con movimiento reducido", () => {
  expect(render(0.37)).toEqual(render(0));
  const a = render(0, false);
  const b = render(0.37, false);
  expect(b.desks).toEqual(a.desks);
  expect(b.strokes).not.toEqual(a.strokes);
});
