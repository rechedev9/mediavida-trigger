import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { speaker } from "../src/data/speakers";
import type { ScriptApi } from "../src/game/script-api";
import { newGame } from "../src/game/state";

function unexpected(): never {
  throw new Error("Acción inesperada durante la presentación");
}

test("Gran Troll se presenta en el escenario y espera la última réplica antes del ATB", async () => {
  const lan = mapDef("lan");
  const boss = lan.spawns.find((spawn) => spawn.show === "gran-troll");
  if (!boss?.before) throw new Error("Falta la presentación del Gran Troll");
  expect(boss.encounter).toEqual({ enemies: ["gran-troll"], boss: true });
  expect(lan.legend[lan.ground[boss.y]?.[boss.x] ?? ""]?.tile).toBe("stage");
  expect(speaker("gran-troll").name).toBe("Gran Troll");

  const events: (string | null)[] = [];
  const api: ScriptApi = {
    state: newGame(),
    choose: unexpected,
    fadeOut: unexpected,
    fadeIn: unexpected,
    flash: unexpected,
    music: unexpected,
    sfx: unexpected,
    flag: unexpected,
    setFlag: unexpected,
    join: unexpected,
    give: unexpected,
    battle: unexpected,
    warp: unexpected,
    npcWalk: unexpected,
    npcFace: unexpected,
    npcShow: unexpected,
    npcPlace: unexpected,
    playerWalk: unexpected,
    playerFace: unexpected,
    healParty: unexpected,
    shop: unexpected,
    saveMenu: unexpected,
    ending: unexpected,
    shake() {
      events.push("shake");
    },
    async wait() {
      events.push("wait");
    },
    async say(who, text) {
      events.push(who);
      if (who === null) expect(text).toContain("CRT");
      expect(text).not.toContain("Gran Troll:");
      await Bun.sleep(0);
      events.push("cerrado");
    },
  };
  await boss.before(api);
  expect(events).toEqual([
    "shake",
    "wait",
    null,
    "cerrado",
    "gran-troll",
    "cerrado",
    "tute07011988",
    "cerrado",
    "gran-troll",
    "cerrado",
  ]);
});
