import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import * as campaign from "../src/data/timeline";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { newGame } from "../src/game/state";

test("la LAN resuelve las salidas al cambiar de estado, sin reconstruir actores por fotograma", async () => {
  const previous = game.state;
  const base = mapDef("lan");
  const exits = base.warps.map((warp) => ({ ...warp }));
  const ids = base.npcs.map((npc) => npc.id);
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: base.tileset,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  });
  const variant = spyOn(campaign, "campaignMap");
  try {
    game.state = newGame();
    const scene = new FieldScene();
    const enter = () => scene["load"]({ map: "lan", x: 10, y: 10, dir: "down" });
    await enter();
    const actors = scene["npcs"];
    scene.setFlag("lan-boss");
    expect(scene["map"].warps).toEqual(campaign.campaignMap(base, game.state).warps);
    variant.mockClear();
    scene.setFlag("timeline", 1);
    expect(variant).toHaveBeenCalledWith(base, game.state);
    expect(scene["map"].warps).toEqual(exits);
    variant.mockClear();
    for (let i = 0; i < 60; i++) scene["checkWarps"]();
    expect(variant).not.toHaveBeenCalled();
    expect(scene["npcs"]).toBe(actors);
    await enter();
    expect(scene["npcs"].map((npc) => npc.id)).toEqual(ids);
    expect(base.npcs.map((npc) => npc.id)).toEqual(ids);
    expect(base.warps).toEqual(exits);
  } finally {
    variant.mockRestore();
    load.mockRestore();
    game.state = previous;
  }
});
