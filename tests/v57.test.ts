import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { drawRuins } from "../src/game/ruins";
import { newGame } from "../src/game/state";

function isCanvas(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function render(timeline: number, extra: Record<string, number> = {}, time = 0, reduced = true) {
  const state = newGame();
  state.flags = { timeline, ...extra };
  state.settings.reducedMotion = reduced;
  const map = campaignMap(mapDef("futuro"), state);
  const pixels = new Map<number, string>();
  for (const cy of [0, 96]) {
    const camera = {
      fillStyle: "",
      fillRect(x: number, y: number, w: number, h: number) {
        for (let j = y; j < y + h; j++)
          for (let i = x; i < x + w; i++) pixels.set((j + cy) * 480 + i + 104, this.fillStyle);
      },
    };
    if (!isCanvas(camera)) throw new Error("Lienzo de prueba inválido");
    drawRuins(camera, map, state, 104, cy, time);
  }
  return (x: number, y: number, w = 16, h = 16) =>
    Array.from({ length: w * h }, (_, i) =>
      pixels.get((y * 16 + Math.floor(i / w)) * 480 + x * 16 + (i % w)),
    );
}

// Umbral único de luminancia: ninguna información de matiz o fase.
function mask(colors: (string | undefined)[]) {
  return colors
    .map((hex) => {
      const rgb = parseInt(hex?.slice(1) ?? "0", 16);
      return (rgb >> 16) * 3 + ((rgb >> 8) & 255) * 6 + (rgb & 255) > 1300 ? "#" : ".";
    })
    .join("");
}

test("V57: proyecciones distinguibles en monocromo y repetidor fiel a los cuatro canales", () => {
  const closed = render(1),
    bot = render(2),
    archive = render(3),
    idle = render(4),
    human = render(4, { repaired: 1 });
  const relay = render(2, { relay: 1 }),
    lan = render(3, { repaired: 1 });
  const icons = [closed, bot, archive, idle, human].map((view) => mask(view(13, 7)));
  expect(new Set(icons).size).toBe(5);
  for (const x of [13, 14, 15, 16]) {
    expect(relay(x, 7)).toEqual((x < 15 ? human : bot)(x, 7));
    expect(lan(x, 7)).toEqual((x < 15 ? archive : human)(x, 7));
    for (const view of [closed, bot, archive, idle, human, relay, lan]) {
      expect(view(x + 4, 19)).toEqual(view(x, 7));
      expect(view(14, 10, 32).every((c) => !c)).toBe(true);
    }
  }
});

test("V57: la ventilación y los barridos se detienen en reposo y sin alimentación", () => {
  for (const timeline of [1, 2, 3, 4]) {
    const a = render(timeline, {}, 0, false);
    const b = render(timeline, {}, 0.3, false);
    const still = render(timeline, {}, 0.3);
    for (const [x, y, w, h] of [
      [10, 3, 32, 32],
      [13, 7, 64, 16],
    ] as const) {
      expect(still(x, y, w, h)).toEqual(a(x, y, w, h));
      expect(a(x, y, w, h).join() === b(x, y, w, h).join()).toBe(timeline === 1);
      if (y === 7) expect(mask(a(x, y, w, h))).toBe(mask(b(x, y, w, h)));
    }
  }
});
