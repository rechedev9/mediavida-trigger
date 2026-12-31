import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { loadGame, newGame, saveGame } from "../src/game/state";
import { tacticalCampaign } from "../src/game/tactics/campaign";
import { demoState } from "../src/game/tactics/demo";
import { tacticalEnabled } from "../src/game/tactics/mode";

test("T100: el registro y las papeletas solo ofrecen Examinar en su modo", async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "location");
  const previous = game.state;
  const location = { search: "" };
  const load = spyOn(tiles, "loadTileset").mockImplementation(async (id) => ({
    id,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  }));
  try {
    Object.defineProperty(globalThis, "location", { configurable: true, value: location });
    for (const map of ["lan", "mafia"]) {
      const id = map === "lan" ? "registro-lan" : "papeletas-125";
      const desk = mapDef(map).npcs.find((n) => n.id === id);
      if (!desk) throw new Error(`Falta ${id}`);
      for (const search of ["", "?tactics=1", "?tactics=all"]) {
        location.search = search;
        game.state = newGame();
        const scene = new FieldScene();
        await scene["load"]({ map, x: desk.x, y: desk.y - 1, dir: "down" });
        const enabled = search === "?tactics=all" || (map === "lan" && search === "?tactics=1");
        expect(scene["npcs"].find((n) => n.id === id)?.visible).toBe(enabled);
        expect(scene["interaction"]()?.label === "Examinar").toBe(enabled);
      }
    }
  } finally {
    load.mockRestore();
    game.state = previous;
    if (saved) Object.defineProperty(globalThis, "location", saved);
    else Reflect.deleteProperty(globalThis, "location");
  }
});

test("T100: retirar los parámetros recupera el guardado normal y conserva los acuerdos", () => {
  const keys = ["location", "localStorage"] as const;
  const saved = keys.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  const store = new Map<string, string>();
  const location = { search: "?tactics=all" };
  try {
    Object.defineProperty(globalThis, "location", { configurable: true, value: location });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        setItem: (key: string, text: string) => store.set(key, text),
        getItem: (key: string) => store.get(key) ?? null,
      },
    });
    const state = newGame();
    state.flags["agreement:lan:boss"] = 1;
    expect(tacticalCampaign()).toBe(true);
    expect(saveGame(state)).toBe(true);
    const normal = store.get("mediavida-trigger.save.v1");
    expect(normal).toBeDefined();
    for (const suffix of ["", "&tactics=1", "&tactics=all"]) {
      location.search = `?demo=lan${suffix}`;
      const demo = demoState();
      if (!demo) throw new Error("Falta la partida desechable");
      expect(tacticalEnabled()).toBe(suffix !== "");
      expect(saveGame(demo)).toBe(true);
      expect(loadGame()?.map).toBe("lan");
      expect(store.get("mediavida-trigger.save.v1")).toBe(normal);
    }
    expect(store.size).toBe(2);
    location.search = "";
    expect(tacticalEnabled()).toBe(false);
    expect(tacticalCampaign()).toBe(false);
    expect(demoState()).toBeNull();
    expect(loadGame()).toEqual(state);
    Reflect.deleteProperty(globalThis, "localStorage");
    expect(saveGame(state)).toBe(false);
    expect(loadGame()).toBeNull();
  } finally {
    keys.forEach((key, i) => {
      const descriptor = saved[i];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});
