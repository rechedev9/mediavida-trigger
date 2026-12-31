import { expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { SceneStack } from "../src/engine/scene";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { FieldScene } from "../src/game/field";
import { game, update } from "../src/game/game";
import { crossesEra } from "../src/game/portal-crossing";
import { joinParty, newGame } from "../src/game/state";

test("V64: solo los portales enlazan épocas", () => {
  expect(crossesEra("plaza", "lan")).toBe(true);
  expect(crossesEra("oro", "mafia")).toBe(false);
  expect(crossesEra("futuro", "cueva")).toBe(false);
  expect(crossesEra("oro", "oro")).toBe(false);
});

async function step() {
  update(1 / 60);
  await Bun.sleep(0);
}

async function travel(
  from: "lan" | "fin",
  mode: "normal" | "confirm" | "cancel" | "reduced",
  intro = false,
) {
  const previous = { ...game };
  const load = spyOn(tiles, "loadTileset").mockImplementation(async (id) => ({
    id,
    image: null,
    size: 16,
    columns: 16,
    tiles: new Map(),
  }));
  let pressed: input.Button | undefined;
  const press = spyOn(input, "wasPressed").mockImplementation((button) => button === pressed);
  const held = spyOn(input, "isHeld").mockImplementation((button) => button === pressed);
  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    game.state = newGame();
    joinParty(game.state, "stiles");
    joinParty(game.state, "tute07011988");
    game.state.settings.reducedMotion = mode === "reduced";
    game.state.flags = { "lan-boss": 1, "lan-intro": intro ? 0 : 1, "fin-intro": 1 };
    const field = new FieldScene();
    game.stack.push(field);
    await field["load"](
      from === "lan"
        ? { map: from, x: 14, y: 19, dir: "down" }
        : { map: from, x: 9, y: 3, dir: "up" },
    );
    field["checkWarps"]();
    expect(field["busy"]).toBe(1);
    let frames = 0;
    while (field["crossing"] && frames < 50) {
      frames++;
      pressed =
        mode === "confirm" && frames === 4
          ? "confirm"
          : mode === "cancel" && frames === 23
            ? "cancel"
            : undefined;
      await step();
    }
    expect(field["crossing"]).toBeUndefined();
    pressed = undefined;
    if (intro) {
      for (let i = 0; i < 22; i++) await step();
      expect(game.stack.size).toBe(2);
      const dialogue = game.stack.top;
      if (!dialogue || !("shown" in dialogue) || typeof dialogue.shown !== "number")
        throw new Error("Falta diálogo");
      expect(dialogue.shown).toBeGreaterThan(0);
      expect(dialogue.shown).toBeLessThan(8);
      pressed = "confirm";
      await step();
      expect(dialogue.shown).toBeGreaterThan(8);
      expect(game.stack.top).toBe(dialogue);
    } else {
      expect(field["busy"]).toBe(0);
      expect(game.stack.top).toBe(field);
    }
    const { map, x, y, dir } = game.state;
    const landing = {
      map,
      x,
      y,
      dir,
      cam: { ...field["cam"] },
      px: field["player"].x,
      py: field["player"].y,
      followers: field["followers"].map((f) => ({ x: f.x, y: f.y, dir: f.dir })),
    };
    if (!intro) {
      pressed = "left";
      await step();
      expect(field["player"].x).toBeLessThan(landing.px);
    }
    return { frames, landing };
  } finally {
    load.mockRestore();
    press.mockRestore();
    held.mockRestore();
    Object.assign(game, previous);
  }
}

for (const from of ["lan", "fin"] as const) {
  test(`V64: desde ${from}, cámara, grupo y control tras omitir en ambas mitades o reducir movimiento`, async () => {
    const full = await travel(from, "normal");
    expect(full.frames).toBeGreaterThanOrEqual(36);
    expect(full.landing.map).toBe(from === "lan" ? "fin" : "lan");
    for (const mode of ["confirm", "cancel", "reduced"] as const) {
      const result = await travel(from, mode);
      expect(result.landing).toEqual(full.landing);
      expect(result.frames).toBe(mode === "confirm" ? 4 : mode === "cancel" ? 23 : 1);
    }
  });
}

test("V64: omitir no completa la primera frase de Stiles", async () => {
  await travel("fin", "confirm", true);
});
