import type { MapDef, SpawnDef } from "../../data/map-types";
import type { Encounter, ScriptApi } from "../script-api";
import type { GameState } from "../state";
import { bargain } from "./bargain";
import { makeBoard } from "./board";
import { createDevices } from "./devices";
import { placeUnits } from "./formation";
import { logic } from "./logic";
import { createMatch } from "./match";
import { parley } from "./parley";
import { trial } from "./trial";
import { witness } from "./witness";
import { safeBoard } from "./safety";
import { fanDirection, seedSmoke } from "./smoke";

export async function negotiate(
  api: ScriptApi,
  spawn: SpawnDef,
): Promise<"fight" | "deal" | "leave"> {
  const map = api.state.map;
  if (api.flag(`agreement:${map}:${spawn.id}`)) return "deal";
  if (spawn.show === "gran-troll") {
    if (await witness(api)) return "deal";
    return parley(api);
  }
  if (spawn.show === "banhammer" && (await trial(api))) return "deal";
  if (spawn.show === "ia-suprema" && (await logic(api))) return "deal";
  if (map === "lan" && spawn.id === "s3" && (await bargain(api))) return "deal";
  return "fight";
}

export function prepareBattle(state: GameState, map: MapDef, e: Encounter, spawn?: SpawnDef) {
  const center = spawn ?? { x: state.x, y: state.y - 2 };
  const m = createMatch(state, e, makeBoard(map, center));
  m.flags = { ...state.flags };
  if (map.id === "lan" && spawn?.id === "s3") m.flags["optional-thread"] = 1;
  m.devices = createDevices(m.board, map.id);
  const fan = m.devices.find((d) => d.kind === "fan");
  if (fan) {
    const dir = fanDirection(m, fan);
    seedSmoke(
      m,
      [1, 2].map((n) => ({ x: fan.x + n * dir.x, y: fan.y + n * dir.y })),
    );
  }
  return placeUnits(m, state, center) && safeBoard(m) ? m : null;
}
