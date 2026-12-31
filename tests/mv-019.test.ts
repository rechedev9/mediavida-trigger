import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { newGame } from "../src/game/state";

for (const route of [2, 3, 4]) {
  test(`Núcleo, ruta ${route}: pista, acceso seguro y desconexión`, async () => {
    const previous = game.state;
    const load = spyOn(tiles, "loadTileset").mockResolvedValue({
      id: mapDef("nucleo").tileset,
      image: null,
      size: tiles.TILE,
      columns: 16,
      tiles: new Map(),
    });
    try {
      game.state = newGame();
      const scene = new FieldScene();
      scene.setFlag("timeline", route);
      scene.setFlag("ia-boss");
      const lines: string[] = [];
      scene.say = async (_, text) => {
        lines.push(text);
      };
      scene.wait = scene.flash = async () => {};
      scene.sfx = () => {};
      scene.choose = async () => 0;
      scene.warp = async (target) =>
        scene["load"]({ ...target, dir: target.dir ?? scene.state.dir });
      const enter = async () => {
        await mapDef("cueva")
          .npcs.find((n) => n.showIf === "ia-boss")
          ?.talk?.(scene);
        expect(scene.state.map).toBe("nucleo");
        lines.length = 0;
        await scene["map"].onEnter?.(scene);
      };
      await enter();
      if (route !== 2) {
        expect(scene.flag("nucleo-intro")).toBeTruthy();
        scene.setFlag("repaired");
        await enter();
      }
      expect(lines.join(" ")).toContain("terminal de abajo a la izquierda");
      lines.length = 0;
      await scene["map"].onEnter?.(scene);
      expect(lines).toHaveLength(0);

      const player = scene["player"];
      const run = scene["run"].bind(scene);
      let action: Promise<void> | undefined;
      scene["run"] = (script) => (action = run(script));
      const walk = (dx: number, dy: number, count: number) => {
        for (let i = 0; i < count * tiles.TILE; i++) {
          expect(action).toBeUndefined();
          const x = player.x + dx,
            y = player.y + dy;
          expect(scene["blockedBy"]({ x, y, self: player })).toBe(false);
          Object.assign(player, { x, y });
          scene["checkSpawns"]();
          scene["checkWarps"]();
          if (action) break;
        }
      };
      const finish = async () => {
        expect(action).toBeDefined();
        await action;
        action = undefined;
        expect(scene["busy"]).toBe(0);
      };
      walk(-1, 0, 7);
      expect(action).toBeUndefined();
      player.dir = "up";
      const before = structuredClone(scene.state);
      let disconnected = false;
      scene.choose = async ({ choices }) => {
        disconnected = choices.includes("Desconectar");
        return choices.indexOf("Desconectar");
      };
      scene.ending = async () => {
        throw new Error("Final al desconectar");
      };
      scene["interact"]();
      await finish();
      expect(disconnected).toBe(true);
      expect(scene.state).toEqual(before);

      let saved = false;
      scene.saveMenu = async () => {
        saved = true;
      };
      walk(1, 0, 11);
      expect(action).toBeUndefined();
      scene["interact"]();
      await finish();
      expect(saved).toBe(true);
      walk(-1, 0, 4);
      const junction = { x: player.x, y: player.y };
      let destination = "";
      scene.warp = async (target) => {
        destination = target.map;
      };
      walk(0, 1, 2);
      await finish();
      expect(destination).toBe("cueva");
      Object.assign(player, junction);
      let fought = false;
      scene.battle = async (encounter) => {
        fought = encounter.enemies.includes("lagvos");
        return false;
      };
      walk(0, -1, 7);
      await finish();
      expect(fought).toBe(true);
    } finally {
      load.mockRestore();
      game.state = previous;
    }
  });
}
