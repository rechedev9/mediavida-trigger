import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { memberDef, memberName } from "../src/data/party";
import { maxHp, maxMp, memberStats } from "../src/game/combat";
import type { Encounter } from "../src/game/script-api";
import { joinParty, newGame, type GameState, type MemberState } from "../src/game/state";
import { createMatch } from "../src/game/tactics/match";
import type { Board, Match, Unit } from "../src/game/tactics/types";

function board(left = 10, top = 20, width = 16, height = 9): Board {
  return { left, top, width, height, terrain: () => "floor" };
}

function member(state: GameState, id: string): MemberState {
  const found = state.members[id];
  if (!found) throw new Error(`Falta ${id}`);
  return found;
}

function unit(match: Match, key: string): Unit {
  const found = match.units.find((u) => u.key === key);
  if (!found) throw new Error(`Falta ${key}`);
  return found;
}

function partyState() {
  const state = newGame();
  state.heroName = "Reche";
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");
  joinParty(state, "don_verde");
  state.order = ["novato", "stiles", "tute07011988", "don_verde"];
  member(state, "novato").level = 4;
  member(state, "novato").hp = 37;
  member(state, "novato").mp = 5;
  member(state, "stiles").level = 3;
  member(state, "stiles").hp = 12;
  member(state, "stiles").mp = 0;
  return state;
}

test("createMatch importa solo el grupo activo y lo centra en el tablero", () => {
  const state = partyState();
  const encounter: Encounter = { enemies: ["spambot", "clon"], boss: true };
  const before = JSON.stringify(state);
  const match = createMatch(state, encounter, board());

  expect(match.units.map((u) => [u.key, u.id, u.side])).toEqual([
    ["novato", "novato", "party"],
    ["stiles", "stiles", "party"],
    ["tute07011988", "tute07011988", "party"],
    ["e0", "spambot", "enemy"],
    ["e1", "clon", "enemy"],
  ]);

  for (const u of match.units) {
    expect(u.x).toBe(18);
    expect(u.y).toBe(24);
  }

  const hero = unit(match, "novato");
  const heroDef = memberDef("novato");
  expect(hero).toMatchObject({
    name: "Reche",
    level: 4,
    hp: 37,
    maxHp: maxHp(heroDef, 4),
    mp: 5,
    maxMp: maxMp(heroDef, 4),
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  });
  expect(hero.stats).toEqual(memberStats(heroDef, 4));

  const stiles = unit(match, "stiles");
  expect(stiles).toMatchObject({ name: "STILES", level: 3, hp: 12, mp: 0 });
  expect(stiles.maxHp).toBe(maxHp(memberDef("stiles"), 3));

  const spambot = enemyDef("spambot");
  const enemy = unit(match, "e0");
  expect(enemy).toMatchObject({
    name: spambot.name,
    level: spambot.level,
    hp: spambot.hp,
    maxHp: spambot.hp,
    mp: 0,
    maxMp: 0,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  });
  expect(enemy.stats).toEqual(spambot.stats);
  expect(JSON.stringify(state)).toBe(before);
});

test("createMatch deja vacíos orden, intenciones, dispositivos, registro y flags", () => {
  const state = newGame();
  const map = board(-4, 6, 7, 5);
  const match = createMatch(state, { enemies: [] }, map);

  expect(match.board).toBe(map);
  expect(match.units).toHaveLength(1);
  expect(match.units[0]).toMatchObject({ x: -1, y: 8 });
  expect(match.units[0]?.name).toBe(memberName("novato"));
  expect(match.order).toEqual([]);
  expect(match.intents).toEqual([]);
  expect(match.devices).toEqual([]);
  expect(match.log).toEqual([]);
  expect(match.flags).toEqual({});
  expect(match.round).toBe(1);
});

test("dos encuentros no comparten estado ni modifican al grupo real", () => {
  const state = partyState();
  const snapshot = JSON.stringify(state);
  const encounter: Encounter = { enemies: ["spambot", "clon"] };
  const a = createMatch(state, encounter, board());
  const b = createMatch(state, encounter, board());

  expect(a).not.toBe(b);
  expect(a.units).not.toBe(b.units);
  expect(unit(a, "novato")).not.toBe(unit(b, "novato"));
  expect(unit(a, "novato").stats).not.toBe(unit(b, "novato").stats);
  expect(unit(a, "e0").stats).not.toBe(enemyDef("spambot").stats);

  unit(a, "novato").hp = 1;
  unit(a, "novato").x = 0;
  unit(a, "e0").stats.fuerza = 999;
  a.order.push("novato");
  a.intents.push({ actor: "e0", name: "Golpe", target: "novato", cells: [], damage: 3 });
  a.devices.push({ id: "regleta", kind: "power", on: true, x: 0, y: 0 });
  a.log.push("Golpe");
  a.flags.victoria = 1;
  a.round = 5;

  expect(unit(b, "novato").hp).toBe(37);
  expect(unit(b, "novato").x).toBe(18);
  expect(unit(b, "e0").stats.fuerza).toBe(enemyDef("spambot").stats.fuerza);
  expect(b.order).toEqual([]);
  expect(b.intents).toEqual([]);
  expect(b.devices).toEqual([]);
  expect(b.log).toEqual([]);
  expect(b.flags).toEqual({});
  expect(b.round).toBe(1);
  expect(JSON.stringify(state)).toBe(snapshot);

  const c = createMatch(state, encounter, board());
  expect(unit(c, "novato").hp).toBe(37);
  expect(unit(c, "e0").stats.fuerza).toBe(enemyDef("spambot").stats.fuerza);
});

test("createMatch omite ids activos sin miembro guardado", () => {
  const state = newGame();
  state.order = ["fantasma", "novato"];
  const match = createMatch(state, { enemies: ["spambot"] }, board());
  expect(match.units.map((u) => u.key)).toEqual(["novato", "e0"]);
});
