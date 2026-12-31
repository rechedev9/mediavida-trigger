import { describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import { gainXp, xpToNext } from "../src/game/combat";
import type { Encounter } from "../src/game/script-api";
import { joinParty, newGame, type GameState } from "../src/game/state";
import { milestones } from "../src/game/tactics/milestone";
import { reward, type EncounterResult } from "../src/game/tactics/rewards";

// T85: simulación de progresión sin repetir salas. No es una partida real:
// aplica `reward` y `milestones(s: GameState): string[]` reales sobre los
// encuentros de los mapas; no ejecuta FieldScene, tablero, ATB ni combates.

function grantDirectXp(s: GameState, xp: number): void {
  for (const id of s.order) {
    const member = s.members[id];
    if (!member) continue;
    const next = gainXp({ level: member.level, xp: member.xp, gained: xp });
    member.level = next.level;
    member.xp = next.xp;
  }
}

type Step = {
  map: string;
  key?: string;
  encounter?: Encounter;
  result?: EncounterResult;
  flags?: Record<string, number>;
  join?: string[];
};

function spawn(map: string, id: string) {
  const found = mapDef(map).spawns.find((s) => s.id === id);
  if (!found) throw new Error(`Falta el encuentro ${map}:${id}`);
  return found;
}

function spawnStep(
  map: string,
  id: string,
  extra: Omit<Partial<Step>, "map" | "key" | "encounter"> = {},
): Step {
  const found = spawn(map, id);
  return { map, key: `${map}:${id}`, encounter: found.encounter, ...extra };
}

function eventStep(map: string, flags: Record<string, number>, join: string[] = []): Step {
  return { map, flags, join };
}

const PLAZA_INTRO: Step = {
  map: "plaza",
  key: "plaza:intro",
  encounter: { enemies: ["spambot", "spambot"] },
  flags: { portal1: 1 },
};

const NATURAL_ROUTE: readonly Step[] = [
  eventStep("plaza", { stiles: 1, tute: 1 }),
  PLAZA_INTRO,
  eventStep("lan", { "lan-intro": 1 }),
  spawnStep("lan", "s4"),
  spawnStep("lan", "s5"),
  spawnStep("lan", "s2"),
  spawnStep("lan", "boss", { flags: { "lan-boss": 1, timeline: 2 } }),
  eventStep("lan", { "lan-proof": 1 }),
  eventStep("fin", { "fin-intro": 1 }),
  eventStep("oro", { "oro-intro": 1, don_verde: 1 }, ["don_verde"]),
  spawnStep("oro", "s1"),
  eventStep("oro", { cryoned: 1, "mafia-open": 1 }, ["cryoned"]),
  spawnStep("mafia", "s1"),
  spawnStep("mafia", "s2"),
  eventStep("mafia", { "vote-proof": 1 }),
  spawnStep("mafia", "boss", { flags: { "oro-boss": 1 } }),
  eventStep("futuro", { "futuro-intro": 1, xboss: 1 }, ["xboss"]),
  eventStep("cueva", { "cueva-intro": 1 }),
  spawnStep("cueva", "boss", { flags: { "ia-boss": 1 } }),
  eventStep("nucleo", { "nucleo-intro": 1 }),
  spawnStep("nucleo", "boss"),
];

const FULL_ROUTE: readonly Step[] = [
  eventStep("plaza", { stiles: 1, tute: 1 }),
  PLAZA_INTRO,
  eventStep("lan", { "lan-intro": 1 }),
  spawnStep("lan", "s1"),
  spawnStep("lan", "s2"),
  spawnStep("lan", "s3"),
  spawnStep("lan", "s4"),
  spawnStep("lan", "s5"),
  spawnStep("lan", "boss", { flags: { "lan-boss": 1, timeline: 2 } }),
  eventStep("lan", { "lan-proof": 1 }),
  eventStep("fin", { "fin-intro": 1 }),
  eventStep("oro", { "oro-intro": 1, don_verde: 1 }, ["don_verde"]),
  spawnStep("oro", "s1"),
  spawnStep("oro", "s2"),
  spawnStep("oro", "s3"),
  spawnStep("oro", "s4"),
  spawnStep("oro", "s5"),
  eventStep("oro", { cryoned: 1, "mafia-open": 1 }, ["cryoned"]),
  spawnStep("mafia", "s1"),
  spawnStep("mafia", "s2"),
  eventStep("mafia", { "vote-proof": 1 }),
  spawnStep("mafia", "boss", { flags: { "oro-boss": 1 } }),
  eventStep("futuro", { "futuro-intro": 1, xboss: 1 }, ["xboss"]),
  spawnStep("futuro", "s1"),
  spawnStep("futuro", "s2"),
  spawnStep("futuro", "s3"),
  spawnStep("futuro", "s4"),
  spawnStep("futuro", "s5"),
  eventStep("cueva", { "cueva-intro": 1 }),
  spawnStep("cueva", "s1"),
  spawnStep("cueva", "s2"),
  spawnStep("cueva", "s3"),
  spawnStep("cueva", "s4"),
  spawnStep("cueva", "boss", { flags: { "ia-boss": 1 } }),
  eventStep("nucleo", { "nucleo-intro": 1 }),
  spawnStep("nucleo", "boss"),
];

const CONSUMABLES = ["cafe", "cafe-doble", "cerveza", "desbaneo"] as const;
const KEY_ITEMS = ["maquina-bump"] as const;

type Simulation = {
  name: string;
  state: GameState;
  activeLevels: number[];
  levels: Record<string, number>;
  consumables: Record<string, number>;
  keyItems: Record<string, number>;
  items: Record<string, number>;
  karma: number;
  victories: number;
  victoryKeys: string[];
  bosses: string[];
  encounters: string[];
  xpGained: number;
  rewardXp: number;
  milestoneXp: number;
  milestoneLines: string[];
};

function freshParty(): GameState {
  const s = newGame();
  joinParty(s, "stiles");
  joinParty(s, "tute07011988");
  return s;
}

function totalXp(s: GameState): number {
  const member = s.members.novato;
  if (!member) throw new Error("Falta Novato en la simulación");
  let total = member.xp;
  for (let level = 1; level < member.level; level++) total += xpToNext(level);
  return total;
}

function pick(items: Record<string, number>, ids: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) out[id] = items[id] ?? 0;
  return out;
}

function encounterXp(encounter: Encounter): number {
  return encounter.enemies.reduce((sum, id) => sum + enemyDef(id).xp, 0);
}

function simulate(
  name: string,
  steps: readonly Step[],
  opts: { useMilestones: boolean; seed?: number; state?: GameState },
): Simulation {
  const s = opts.state ?? freshParty();
  let seed = opts.seed ?? 25;
  const random = spyOn(Math, "random").mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  let victories = 0;
  let rewardXp = 0;
  let milestoneXp = 0;
  let xpGained = 0;
  const victoryKeys: string[] = [];
  const bosses: string[] = [];
  const encounters: string[] = [];
  const milestoneLines: string[] = [];
  const seen = new Set<string>();
  try {
    for (const step of steps) {
      s.map = step.map;
      for (const id of step.join ?? []) joinParty(s, id);
      for (const [flag, value] of Object.entries(step.flags ?? {})) s.flags[flag] = value;
      if (step.encounter) {
        const key = step.key;
        if (!key) throw new Error(`Encuentro sin clave en ${step.map}`);
        const before = totalXp(s);
        const lines = reward(s, step.encounter, key, step.result ?? "win");
        const gained = totalXp(s) - before;
        if (lines.length > 0 && !seen.has(key)) {
          seen.add(key);
          victories++;
          victoryKeys.push(key);
          encounters.push(key);
          rewardXp += gained;
          xpGained += gained;
          if (step.encounter.boss) bosses.push(...step.encounter.enemies);
        }
      }
      if (opts.useMilestones) {
        const before = totalXp(s);
        const lines = milestones(s);
        const gained = totalXp(s) - before;
        if (lines.length > 0) {
          milestoneLines.push(...lines);
          milestoneXp += gained;
          xpGained += gained;
        }
      }
    }
  } finally {
    random.mockRestore();
  }
  const activeLevels = s.order.slice(0, 3).map((id) => s.members[id]?.level ?? 0);
  const levels: Record<string, number> = {};
  for (const [id, member] of Object.entries(s.members)) levels[id] = member.level;
  return {
    name,
    state: s,
    activeLevels,
    levels,
    consumables: pick(s.items, CONSUMABLES),
    keyItems: pick(s.items, KEY_ITEMS),
    items: structuredClone(s.items),
    karma: s.karma,
    victories,
    victoryKeys,
    bosses,
    encounters,
    xpGained,
    rewardXp,
    milestoneXp,
    milestoneLines,
  };
}

describe("T85 simulación de progresión sin repetir salas", () => {
  test("la pasada natural sin hitos se queda en 9 y los hitos la llevan al 11 de v43", () => {
    const base = simulate("natural sin hitos", NATURAL_ROUTE, { useMilestones: false });
    const withMilestones = simulate("natural con hitos", NATURAL_ROUTE, {
      useMilestones: true,
    });
    expect(base.rewardXp).toBe(1411);
    expect(base.activeLevels).toEqual([9, 9, 9]);
    expect(base.levels).toEqual({
      novato: 9,
      stiles: 9,
      tute07011988: 9,
      don_verde: 9,
      cryoned: 9,
      xboss: 9,
    });
    expect(base.victories).toBe(11);
    expect(base.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
    expect(base.consumables).toEqual({ cafe: 7, "cafe-doble": 2, cerveza: 1, desbaneo: 2 });
    expect(base.karma).toBe(936);
    expect(base.milestoneLines).toEqual([]);
    expect(withMilestones.rewardXp).toBe(1411);
    expect(withMilestones.milestoneXp).toBe(610);
    expect(withMilestones.xpGained).toBe(2021);
    expect(withMilestones.activeLevels).toEqual([11, 11, 11]);
    expect(withMilestones.levels).toEqual({
      novato: 11,
      stiles: 11,
      tute07011988: 11,
      don_verde: 11,
      cryoned: 10,
      xboss: 10,
    });
    expect(withMilestones.victories).toBe(base.victories);
    expect(withMilestones.encounters).toEqual(base.encounters);
    expect(new Set(withMilestones.encounters).size).toBe(withMilestones.encounters.length);
    expect(withMilestones.consumables).toEqual(base.consumables);
    expect(withMilestones.karma).toBe(base.karma);
    expect(withMilestones.milestoneLines[0]).toContain("Hito:");
    // 610 XP de hitos sustituyen a los 820 XP de cinco repeticiones de Mafia.
    expect(withMilestones.milestoneXp).toBeLessThan(5 * 164);
  });

  test("contraste con v43: seis visitas llegan al 11 repitiendo 820 XP y siete al 12", () => {
    const v43Source = readFileSync(new URL("./v43.test.ts", import.meta.url), "utf8");
    expect(v43Source).toContain('const visits = scenario === "unsigned" ? 7 : 6;');
    expect(v43Source).toContain("expect(result.levels).toEqual([12, 12, 12]);");
    expect(v43Source.match(/\[11, 11, 11\]/g)).toHaveLength(3);

    const s1 = spawn("mafia", "s1");
    const s2 = spawn("mafia", "s2");
    const grind = encounterXp(s1.encounter) + encounterXp(s2.encounter);
    expect(grind).toBe(164);

    const six = simulate("natural + 5 repeticiones", NATURAL_ROUTE, { useMilestones: false });
    grantDirectXp(six.state, 5 * grind);
    expect(six.state.order.slice(0, 3).map((id) => six.state.members[id]?.level)).toEqual([
      11, 11, 11,
    ]);

    const seven = simulate("natural + 6 repeticiones", NATURAL_ROUTE, { useMilestones: false });
    grantDirectXp(seven.state, 6 * grind);
    expect(seven.state.order.slice(0, 3).map((id) => seven.state.members[id]?.level)).toEqual([
      12, 12, 12,
    ]);
  });

  test("explorar una vez cada sala llega al 12 sin repeticiones ni hitos", () => {
    const full = simulate("exploración completa", FULL_ROUTE, { useMilestones: false });
    const again = simulate("exploración completa (repetición)", FULL_ROUTE, {
      useMilestones: false,
    });
    expect(full.victories).toBe(26);
    expect(full.encounters).toHaveLength(26);
    expect(new Set(full.encounters).size).toBe(26);
    expect(full.rewardXp).toBe(2673);
    expect(full.activeLevels).toEqual([12, 12, 12]);
    expect(full.levels).toEqual({
      novato: 12,
      stiles: 12,
      tute07011988: 12,
      don_verde: 12,
      cryoned: 12,
      xboss: 12,
    });
    expect(full.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
    expect(full.keyItems["maquina-bump"]).toBe(1);
    expect(full.consumables).toEqual({ cafe: 10, "cafe-doble": 4, cerveza: 4, desbaneo: 5 });
    expect(full.karma).toBe(1701);
    expect(again.consumables).toEqual(full.consumables);
    expect(again.items).toEqual(full.items);
    expect(again.karma).toBe(full.karma);
    expect(again.milestoneLines).toEqual([]);
  });

  test("repetir la misma ruta no vuelve a dar victorias, XP, karma ni objetos", () => {
    const first = simulate("primera pasada", NATURAL_ROUTE, { useMilestones: true });
    const second = simulate("segunda pasada", NATURAL_ROUTE, {
      useMilestones: true,
      state: first.state,
    });
    expect(second.victories).toBe(0);
    expect(second.encounters).toEqual([]);
    expect(second.xpGained).toBe(0);
    expect(second.rewardXp).toBe(0);
    expect(second.milestoneXp).toBe(0);
    expect(second.milestoneLines).toEqual([]);
    expect(second.items).toEqual(first.items);
    expect(second.karma).toBe(first.karma);
    expect(second.activeLevels).toEqual(first.activeLevels);
  });

  test("reward no premia dos veces el mismo encuentro, ni al alternar victoria y acuerdo", () => {
    const random = spyOn(Math, "random").mockImplementation(() => 0.99);
    try {
      const s = freshParty();
      s.map = "mafia";
      const reporton = spawn("mafia", "s1").encounter;
      const first = reward(s, reporton, "mafia:s1", "win");
      expect(first.length).toBeGreaterThan(0);
      const snapshot = structuredClone(s);
      expect(reward(s, reporton, "mafia:s1", "win")).toEqual([]);
      expect(reward(s, reporton, "mafia:s1", "deal")).toEqual([]);
      expect(reward(s, reporton, "mafia:s1", "paid")).toEqual([]);
      expect(s).toEqual(snapshot);
    } finally {
      random.mockRestore();
    }
  });

  test("los hitos reales usan milestones(s: GameState): string[] y son únicos por objetivo", () => {
    const s = freshParty();
    s.flags["portal1"] = 1;
    const lines = milestones(s);
    expect(lines.filter((line) => line.startsWith("Hito:"))).toHaveLength(1);
    expect(lines[0]).toContain("+60 XP");
    expect(s.members.novato?.level).toBe(2);
    expect(milestones(s)).toEqual([]);
    s.flags["portal1"] = 2;
    const snapshot = structuredClone(s);
    expect(milestones(s)).toEqual([]);
    expect(s).toEqual(snapshot);
  });
});
