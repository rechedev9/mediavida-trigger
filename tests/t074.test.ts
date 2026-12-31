import { expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import {
  ballotFlag,
  contest,
  isVoteIntent,
  openVote,
  pendingFlag,
  voteIntent,
  voteTally,
} from "../src/game/tactics/vote";
import type { Intent, Match, Unit } from "../src/game/tactics/types";

const stats: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(
  key: string,
  name: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  hp = 30,
): Unit {
  return {
    key,
    id: key,
    side,
    name,
    x,
    y,
    level: 3,
    hp,
    maxHp: 30,
    mp: 5,
    maxMp: 10,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

function match(units: Unit[], round = 1): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function snapshot(m: Match): string {
  return JSON.stringify({
    units: m.units,
    intents: m.intents,
    flags: m.flags,
    order: m.order,
    round: m.round,
    log: m.log,
  });
}

test("T74 voteIntent es dirigido, puro y muestra acusado, votos y plazo", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const stiles = unit("stiles", "Stiles", "party", 7, 4);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, stiles, banhammer]);
  const before = snapshot(m);

  const intent = voteIntent(m, banhammer);

  expect(intent.actor).toBe("e0");
  expect(intent.target).toBe("novato");
  expect(intent.cells).toEqual([{ x: 5, y: 2 }]);
  expect(intent.damage).toBe(0);
  expect(isVoteIntent(intent)).toBe(true);
  expect(intent.name).toContain("Novato");
  expect(intent.name).toMatch(/Votos 1-1/);
  expect(intent.name).toContain("plazo ronda 2");
  expect(intent.name).toContain("Stiles en contra");
  expect(intent.name).toContain("Banhammer a favor");
  expect(snapshot(m)).toBe(before);
  expect(voteIntent(m, banhammer)).toEqual(intent);
});

test("T74 un participante fuera de combate no impide resolver la votación", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const stiles = unit("stiles", "Stiles", "party", 7, 4, 0);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, stiles, banhammer], 3);

  const tally = voteTally(m, banhammer, novato);
  expect(tally.counted.map((entry) => entry.voter.key)).toEqual(["e0"]);
  expect(tally.excluded.map((voter) => voter.key)).toEqual(["stiles"]);
  expect(tally.favor).toBe(1);
  expect(tally.against).toBe(0);
  expect(tally.passes).toBe(true);
  expect(tally.deadline).toBe(4);

  const intent = voteIntent(m, banhammer);
  expect(intent.target).toBe("novato");
  expect(intent.name).toMatch(/Votos 1-0/);
  expect(intent.name).toContain("plazo ronda 4");
  expect(intent.name).toContain("fuera de combate: Stiles");
  expect(intent.name).not.toContain("Stiles en contra");
});

test("T74 las papeletas explícitas cambian el recuento y el empate rechaza", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const stiles = unit("stiles", "Stiles", "party", 7, 4);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, stiles, banhammer]);

  const tie = voteTally(m, banhammer, novato);
  expect(tie.favor).toBe(1);
  expect(tie.against).toBe(1);
  expect(tie.passes).toBe(false);

  m.flags[ballotFlag("novato", "stiles")] = 1;
  const flipped = voteTally(m, banhammer, novato);
  expect(flipped.favor).toBe(2);
  expect(flipped.against).toBe(0);
  expect(flipped.passes).toBe(true);
  expect(voteIntent(m, banhammer).name).toContain("Stiles a favor");

  m.flags[ballotFlag("novato", "stiles")] = 0;
  const abstained = voteTally(m, banhammer, novato);
  expect(abstained.abstentions).toBe(1);
  expect(abstained.favor).toBe(1);
  expect(abstained.against).toBe(0);
  expect(voteIntent(m, banhammer).name).toContain("Stiles se abstiene");
});

test("T74 una votación abierta conserva acusado y plazo aunque el actor se mueva", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const stiles = unit("stiles", "Stiles", "party", 7, 4);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, stiles, banhammer]);

  expect(openVote(m, novato, 2)).toBe(3);
  expect(openVote(m, novato, 5)).toBe(3);
  expect(m.flags[pendingFlag("novato")]).toBe(3);

  const first = voteIntent(m, banhammer);
  expect(first.target).toBe("novato");
  expect(first.name).toContain("plazo ronda 3");
  m.intents.push(first);
  banhammer.x = 7;
  banhammer.y = 4;
  expect(voteIntent(m, banhammer)).toEqual(first);
});

test("T74 contest gasta solo la acción principal y anula la votación pendiente", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const stiles = unit("stiles", "Stiles", "party", 7, 4);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, stiles, banhammer]);
  const attack: Intent = {
    actor: "e0",
    name: "Enlace raro",
    target: "novato",
    cells: [{ x: 5, y: 2 }],
    damage: 5,
  };
  m.intents.push(voteIntent(m, banhammer), attack);

  expect(contest(m, novato)).toBe(true);
  expect(novato.action).toBe(false);
  expect(novato.bonus).toBe(true);
  expect(novato.reaction).toBe(true);
  expect(novato.steps).toBe(4);
  expect(stiles.action).toBe(true);
  expect(banhammer.action).toBe(true);
  expect(m.intents).toEqual([attack]);

  const after = snapshot(m);
  expect(contest(m, stiles)).toBe(false);
  expect(snapshot(m)).toBe(after);
});

test("T74 contest también borra la sanción abierta con plazo", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, banhammer], 2);
  openVote(m, novato, 2);
  m.intents.push(voteIntent(m, banhammer));
  const stiles = unit("stiles", "Stiles", "party", 7, 4, 0);
  m.units.push(stiles);

  expect(contest(m, stiles)).toBe(false);
  expect(m.flags[pendingFlag("novato")]).toBe(4);
  expect(m.intents).toHaveLength(1);

  expect(contest(m, novato)).toBe(true);
  expect(novato.action).toBe(false);
  expect(m.flags[pendingFlag("novato")]).toBeUndefined();
  expect(m.intents).toEqual([]);
});

test("T74 contest sin sanción pendiente o sin acción no muta el encuentro", () => {
  const novato = unit("novato", "Novato", "party", 5, 2);
  const banhammer = unit("e0", "Banhammer", "enemy", 5, 4);
  const m = match([novato, banhammer]);
  const before = snapshot(m);

  expect(contest(m, novato)).toBe(false);
  expect(snapshot(m)).toBe(before);

  m.intents.push(voteIntent(m, banhammer));
  novato.action = false;
  const withoutAction = snapshot(m);
  expect(contest(m, novato)).toBe(false);
  expect(snapshot(m)).toBe(withoutAction);

  novato.action = true;
  novato.hp = 0;
  const dead = snapshot(m);
  expect(contest(m, novato)).toBe(false);
  expect(snapshot(m)).toBe(dead);

  const outsider = unit("fuera", "Fuera", "party", 1, 1);
  const withAction = snapshot(m);
  expect(contest(m, outsider)).toBe(false);
  expect(snapshot(m)).toBe(withAction);
});
