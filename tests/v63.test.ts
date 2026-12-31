import { expect, spyOn, test } from "bun:test";
import { buildEnemies } from "../scripts/art/enemies";
import * as assets from "../src/engine/assets";
import { bossSheet } from "../src/game/boss-damage";

const ids = ["gran-troll", "gran-troll-tactical", "banhammer", "ia-suprema", "lagvos"];

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

test("V63: el daño solo depende de los PV actuales, también al curar o reiniciar", () => {
  const sheet = spyOn(assets, "getSheet").mockReturnValue(null);
  try {
    const half = Object.freeze({ hp: 49, maxHp: 100 });
    expect(bossSheet("enemies/lagvos", half)).toBe("enemies/lagvos");
    const tags = new Map<string, { from: number; to: number }>();
    const image: object = { width: 320, height: 64 };
    if (!isImage(image)) throw Error("imagen de prueba");
    sheet.mockReturnValue({ tags, image, frames: [], durations: [], w: 64, h: 64 });
    expect(bossSheet("enemies/lagvos", half)).toBe("enemies/lagvos");
    tags.set("idle", { from: 0, to: 1 });
    for (const id of ids) {
      const base = `enemies/${id}`;
      for (const hp of [100, 51, 50, 49, 1, 51, 1, 0, 100]) {
        expect(bossSheet(base, Object.freeze({ hp, maxHp: 100 }))).toBe(
          hp === 49 || hp === 1 ? `${base}-damaged` : base,
        );
      }
    }
    expect(bossSheet("enemies/troll", half)).toBe("enemies/troll");
    expect(bossSheet("chars/novato", half)).toBe("chars/novato");
  } finally {
    sheet.mockRestore();
  }
});

test("V63: cinco hojas con reposo distinto en ambos cuadros y mismo ritmo, caja y paleta", () => {
  const { sprites } = buildEnemies();
  for (const id of ids) {
    const base = sprites.find((s) => s.id === id);
    const damaged = sprites.find((s) => s.id === `${id}-damaged`);
    if (!base || !damaged) throw Error(id);
    const { width, height, palette, tags } = base;
    expect(damaged).toMatchObject({ width, height, palette, tags });
    expect(damaged.frames.map((f) => f.ms)).toEqual(base.frames.map((f) => f.ms));
    for (const index of [0, 1]) expect(damaged.frames[index]).not.toEqual(base.frames[index]);
  }
});
