import { expect, test } from "bun:test";
import { joinParty, newGame, type GameState, type MemberState } from "../src/game/state";
import type { Encounter } from "../src/game/script-api";
import { createMatch } from "../src/game/tactics/match";
import { outcome, writeBack } from "../src/game/tactics/outcome";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const board: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

function member(state: GameState, id: string): MemberState {
  const found = state.members[id];
  if (!found) throw new Error(`Falta el miembro ${id}`);
  return found;
}

function unit(key: string, side: Unit["side"], overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 1,
    x: 0,
    y: 0,
    hp: 10,
    maxHp: 10,
    mp: 5,
    maxMp: 5,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[]): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

test("T9: outcome devuelve null mientras ambos bandos tienen unidades en pie", () => {
  const m = match([
    unit("novato", "party"),
    unit("stiles", "party", { hp: 0 }),
    unit("e0", "enemy", { hp: 1 }),
    unit("e1", "enemy", { hp: 0 }),
  ]);
  expect(outcome(m)).toBeNull();
});

test("T9: outcome declara victoria al caer todos los rivales aunque el grupo tenga bajas", () => {
  const m = match([
    unit("novato", "party", { hp: 0 }),
    unit("stiles", "party", { hp: 3 }),
    unit("e0", "enemy", { hp: 0 }),
    unit("e1", "enemy", { hp: -4 }),
  ]);
  expect(outcome(m)).toBe("win");
});

test("T9: outcome declara derrota si cae todo el grupo y queda algún rival vivo", () => {
  const m = match([
    unit("novato", "party", { hp: 0 }),
    unit("stiles", "party", { hp: -1 }),
    unit("e0", "enemy", { hp: 0 }),
    unit("e1", "enemy", { hp: 2 }),
  ]);
  expect(outcome(m)).toBe("lose");
});

test("T9: outcome no altera el encuentro y prioriza la victoria si caen ambos bandos", () => {
  const m = match([unit("novato", "party", { hp: 0 }), unit("e0", "enemy", { hp: 0 })]);
  const before = JSON.stringify({
    units: m.units,
    round: m.round,
    order: m.order,
    flags: m.flags,
  });
  expect(outcome(m)).toBe("win");
  expect(JSON.stringify({ units: m.units, round: m.round, order: m.order, flags: m.flags })).toBe(
    before,
  );
});

test("T9: writeBack vuelca solo PV y PM reales del grupo activo", () => {
  const state = newGame();
  joinParty(state, "stiles");
  state.order = ["novato", "stiles"];
  member(state, "novato").hp = 80;
  member(state, "novato").mp = 8;
  member(state, "novato").xp = 11;
  member(state, "stiles").level = 3;
  member(state, "stiles").xp = 7;
  const encounter: Encounter = { enemies: ["spambot"] };
  const m = createMatch(state, encounter, board);

  const [hero, ally, foe] = m.units;
  if (!hero || !ally || !foe) throw new Error("Faltan unidades en el encuentro");
  hero.hp = 23;
  hero.mp = 2;
  ally.hp = 0;
  ally.mp = 9;
  foe.hp = 0;
  const before = structuredClone(state);

  writeBack(state, m);

  expect(member(state, "novato")).toEqual({ ...member(before, "novato"), hp: 23, mp: 2 });
  expect(member(state, "stiles")).toEqual({ ...member(before, "stiles"), hp: 0, mp: 9 });
  expect(member(state, "stiles").level).toBe(member(before, "stiles").level);
  expect(member(state, "stiles").xp).toBe(member(before, "stiles").xp);
  expect(state.items).toEqual(before.items);
  expect(state.karma).toBe(before.karma);
  expect(state.flags).toEqual(before.flags);
  expect(state.heroName).toBe(before.heroName);
});

test("T9: writeBack limita PV y PM a sus máximos y no toca miembros ajenos ni enemigos", () => {
  const state = newGame();
  joinParty(state, "stiles");
  state.order = ["novato"];
  const stilesBefore = structuredClone(member(state, "stiles"));
  const m = match([
    unit("p0", "party", { id: "novato", hp: 999, maxHp: 80, mp: -3, maxMp: 8 }),
    unit("fantasma", "party", { hp: 4, mp: 1 }),
    unit("stiles", "enemy", { hp: 1, mp: 1 }),
  ]);

  writeBack(state, m);

  expect(member(state, "novato").hp).toBe(80);
  expect(member(state, "novato").mp).toBe(0);
  expect(member(state, "stiles")).toEqual(stilesBefore);

  const keyFallback = match([unit("novato", "party", { hp: 12, maxHp: 80, mp: 40, maxMp: 8 })]);
  writeBack(state, keyFallback);
  expect(member(state, "novato").hp).toBe(12);
  expect(member(state, "novato").mp).toBe(8);

  const snapshot = structuredClone(state);
  writeBack(state, keyFallback);
  expect(state).toEqual(snapshot);
});
