import { enemyDef } from "../../data/enemies";
import { HERO_ID, memberDef } from "../../data/party";
import { maxHp, maxMp, memberStats } from "../combat";
import type { Encounter } from "../script-api";
import { activeIds, type GameState } from "../state";
import type { Board, Match, Unit } from "./types";

const START_STEPS = 4;

function freshUnit(unit: Omit<Unit, "steps" | "action" | "bonus" | "reaction" | "reserved">): Unit {
  return {
    ...unit,
    steps: START_STEPS,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

/** Crea el estado aislado de un encuentro por turnos a partir del grupo activo. */
export function createMatch(state: GameState, encounter: Encounter, board: Board): Match {
  const center = {
    x: board.left + Math.floor(board.width / 2),
    y: board.top + Math.floor(board.height / 2),
  };
  const units: Unit[] = [];

  for (const id of activeIds(state)) {
    const member = state.members[id];
    if (!member) continue;
    const def = memberDef(id);
    units.push(
      freshUnit({
        ...center,
        key: id,
        id,
        side: "party",
        name: id === HERO_ID ? state.heroName : def.name,
        level: member.level,
        hp: member.hp,
        maxHp: maxHp(def, member.level),
        mp: member.mp,
        maxMp: maxMp(def, member.level),
        stats: memberStats(def, member.level),
      }),
    );
  }

  encounter.enemies.forEach((id, index) => {
    const def = enemyDef(id);
    units.push(
      freshUnit({
        ...center,
        key: `e${index}`,
        id,
        side: "enemy",
        name: def.name,
        level: def.level,
        hp: def.hp,
        maxHp: def.hp,
        mp: 0,
        maxMp: 0,
        stats: { ...def.stats },
      }),
    );
  });

  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
  };
}
