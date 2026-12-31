import { expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { newGame, type GameState } from "../src/game/state";
import { FIRE_SHIELD_FLAG, FIRE_SHIELD_MAX, bond, fireShield } from "../src/game/tactics/bond";
import type { Match } from "../src/game/tactics/types";

type Spoken = { who: string | null; text: string };

function makeApi(
  state: GameState = newGame(),
  onSay: (who: string | null, text: string) => Promise<void> = async () => {},
): { api: ScriptApi; state: GameState; spoken: Spoken[] } {
  const spoken: Spoken[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      spoken.push({ who, text });
      await onSay(who, text);
    },
    choose: async () => 0,
    wait: async () => {},
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {},
    shake: () => {},
    music: () => {},
    sfx: () => {},
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: async () => {},
    give: async () => {},
    battle: async () => true,
    warp: async () => {},
    npcWalk: async () => {},
    npcFace: () => {},
    npcShow: () => {},
    npcPlace: () => {},
    playerWalk: async () => {},
    playerFace: () => {},
    healParty: () => {},
    shop: async () => {},
    saveMenu: async () => {},
    ending: async () => {},
  };
  return { api, state, spoken };
}

function makeMatch(flags: Record<string, number> = {}): Match {
  return {
    board: {
      left: 0,
      top: 0,
      width: 16,
      height: 9,
      terrain: () => "floor",
    },
    units: [],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: { ...flags },
  };
}

test("bond muestra una escena breve de Don_Verde y Cryoned en la mansión y desbloquea la protección", async () => {
  const { api, state, spoken } = makeApi();
  await bond(api);

  expect(state.flags[FIRE_SHIELD_FLAG]).toBe(1);
  expect(spoken.length).toBeGreaterThanOrEqual(2);
  expect(spoken.length).toBeLessThanOrEqual(4);
  expect(spoken.some((line) => line.who?.startsWith("don_verde"))).toBe(true);
  expect(spoken.some((line) => line.who?.startsWith("cryoned"))).toBe(true);
  expect(spoken.map((line) => line.text).join(" ")).toContain("fuego");
  expect(spoken.map((line) => line.text).join(" ")).toContain("mansión");
});

test("bond es idempotente y no repite la escena si la protección ya está activa", async () => {
  const { api, spoken } = makeApi();
  await bond(api);
  const first = spoken.length;
  await bond(api);
  expect(spoken.length).toBe(first);
});

test("saltar o interrumpir la escena mantiene el desbloqueo; cargar una partida anterior permite repetirla", async () => {
  const interrupted = makeApi(newGame(), async () => {
    throw new Error("escena saltada");
  });
  let failed = false;
  try {
    await bond(interrupted.api);
  } catch {
    failed = true;
  }
  expect(failed).toBe(true);
  expect(interrupted.state.flags[FIRE_SHIELD_FLAG]).toBe(1);

  const skipped = makeApi(interrupted.state);
  await bond(skipped.api);
  expect(skipped.spoken).toHaveLength(0);

  const olderSave = makeApi();
  await bond(olderSave.api);
  expect(olderSave.state.flags[FIRE_SHIELD_FLAG]).toBe(1);
  expect(olderSave.spoken.length).toBeGreaterThan(0);
});

test("fireShield reduce el fuego en 0.3 tras el desbloqueo y 0 sin él", () => {
  expect(fireShield(makeMatch())).toBe(0);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: 0 }))).toBe(0);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: -1 }))).toBe(0);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: Number.NaN }))).toBe(0);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: 1 }))).toBe(FIRE_SHIELD_MAX);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: 5 }))).toBe(FIRE_SHIELD_MAX);
  expect(fireShield(makeMatch({ [FIRE_SHIELD_FLAG]: 0.5 }))).toBeCloseTo(0.15, 10);
});

test("bond habilita la reducción en una pelea posterior y fireShield no muta el combate", async () => {
  const { api, state } = makeApi();
  const before = makeMatch();
  expect(fireShield(before)).toBe(0);
  await bond(api);

  const later = makeMatch(state.flags);
  const flagsBefore = { ...later.flags };
  const unitsBefore = later.units;
  const logBefore = later.log;
  expect(fireShield(later)).toBe(0.3);
  expect(fireShield(later)).toBeGreaterThanOrEqual(0);
  expect(fireShield(later)).toBeLessThanOrEqual(0.3);
  expect(later.flags).toEqual(flagsBefore);
  expect(later.units).toBe(unitsBefore);
  expect(later.log).toBe(logBefore);
  expect(later.round).toBe(1);
  expect(later.order).toEqual([]);
  expect(before.flags).toEqual({});
});
