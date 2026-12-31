import { memberDef } from "../../data/party";
import { maxHp, maxMp } from "../combat";
import { newGame, type GameState } from "../state";

const DEMO_PARTY = ["novato", "stiles", "tute07011988"] as const;
const DEMO_LEVEL = 4;
/** Centro del pasillo frente al escenario: a 32 px del jefe, fuera del radio de 22 px. */
const DEMO_X = 15;
const DEMO_Y = 5;

function demoParam(): string | null {
  try {
    const search = globalThis.location?.search;
    if (typeof search !== "string") return null;
    return new URLSearchParams(search).get("demo");
  } catch {
    return null;
  }
}

/**
 * Partida desechable de la demo del Gran Troll, activa solo con `?demo=lan`.
 * El modo táctico se activa aparte con `?tactics=1`; sin ese parámetro se
 * conserva el selector ATB. Empieza en la LAN, sin la intro, junto al
 * escenario y fuera del radio que dispara cualquier encuentro.
 */
export function demoState(): GameState | null {
  if (demoParam() !== "lan") return null;

  const state = newGame();
  state.heroName = "Novato";
  state.members = {};
  for (const id of DEMO_PARTY) {
    const def = memberDef(id);
    state.members[id] = {
      id,
      level: DEMO_LEVEL,
      xp: 0,
      hp: maxHp(def, DEMO_LEVEL),
      mp: maxMp(def, DEMO_LEVEL),
    };
  }
  state.order = [...DEMO_PARTY];
  state.items = { cafe: 4, cerveza: 2, desbaneo: 1 };
  state.karma = 50;
  state.flags = {
    intro: 1,
    stiles: 1,
    tute: 1,
    portal1: 1,
    "lan-intro": 1,
  };
  state.map = "lan";
  state.x = DEMO_X;
  state.y = DEMO_Y;
  state.dir = "up";
  state.playtime = 0;
  return state;
}
