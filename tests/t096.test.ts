import { afterEach, describe, expect, spyOn, test } from "bun:test";
import type { MapDef, SpawnDef } from "../src/data/map-types";
import { MAPS, mapDef } from "../src/data/maps";
import { isRecord } from "../src/engine/guards";
import type { ScriptApi } from "../src/game/script-api";
import { camp, tacticalCampaign } from "../src/game/tactics/campaign";
import { negotiate, prepareBattle } from "../src/game/tactics/encounter";
import { isTacticalEncounter, tacticalEnabled } from "../src/game/tactics/mode";
import { outcome, writeBack } from "../src/game/tactics/outcome";
import { reward } from "../src/game/tactics/rewards";
import * as saves from "../src/game/state";
import type { GameState, MemberState } from "../src/game/state";
import { SAVE_AFTER_GRAN_TROLL, SAVE_BEFORE_LAN, SAVE_IN_NUCLEO } from "./fixtures/temporal";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

function restoreStorage() {
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
}

// Installs a synthetic location and restores the previous one, so nested switches work.
function installSearch(search: string): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  return () => {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  };
}

function withSearch<T>(search: string, fn: () => T): T {
  const restore = installSearch(search);
  try {
    return fn();
  } finally {
    restore();
  }
}

async function withSearchAsync<T>(search: string, fn: () => Promise<T>): Promise<T> {
  const restore = installSearch(search);
  try {
    return await fn();
  } finally {
    restore();
  }
}

function withMemoryStorage<T>(fn: () => T): T {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
  try {
    return fn();
  } finally {
    restoreStorage();
  }
}

// Drops are irrelevant here; 0.99 keeps inventory comparisons exact.
function withNoDrops<T>(fn: () => T): T {
  const random = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    return fn();
  } finally {
    random.mockRestore();
  }
}

afterEach(() => {
  restoreLocation();
  restoreStorage();
});

function openSave(text: string): GameState {
  const state = saves.parseSave(text);
  if (!state) throw new Error("Guardado ilegible");
  return state;
}

type RawSaveState = {
  heroName: string;
  members: Record<string, MemberState>;
  order: string[];
  items: Record<string, number>;
  karma: number;
  flags: Record<string, number>;
  map: string;
};

function numberMap(value: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) if (typeof entry === "number") out[key] = entry;
  return out;
}

function memberMap(value: unknown): Record<string, MemberState> {
  if (!isRecord(value)) throw new Error("Miembros ilegibles");
  const out: Record<string, MemberState> = {};
  for (const [id, entry] of Object.entries(value)) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      typeof entry.level !== "number" ||
      typeof entry.xp !== "number" ||
      typeof entry.hp !== "number" ||
      typeof entry.mp !== "number"
    )
      throw new Error(`Miembro ilegible: ${id}`);
    out[id] = {
      id: entry.id,
      level: entry.level,
      xp: entry.xp,
      hp: entry.hp,
      mp: entry.mp,
    };
  }
  return out;
}

function rawState(text: string): RawSaveState {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed) || !isRecord(parsed.state)) throw new Error("Fixture ilegible");
  const state = parsed.state;
  if (
    typeof state.heroName !== "string" ||
    !Array.isArray(state.order) ||
    !isRecord(state.items) ||
    typeof state.karma !== "number" ||
    !isRecord(state.flags) ||
    typeof state.map !== "string"
  )
    throw new Error("Fixture ilegible");
  return {
    heroName: state.heroName,
    members: memberMap(state.members),
    order: state.order.filter((id): id is string => typeof id === "string"),
    items: numberMap(state.items),
    karma: state.karma,
    flags: numberMap(state.flags),
    map: state.map,
  };
}

function spawnOf(map: MapDef, id: string): SpawnDef {
  const spawn = map.spawns.find((candidate) => candidate.id === id);
  if (!spawn) throw new Error(`Falta el encuentro ${map.id}/${id}`);
  return spawn;
}

// Same encounter selection as field.ts: campaign mode covers every map; demo mode only LAN's troll.
function tacticalSelection(mapId: string, spawn: SpawnDef): boolean {
  return tacticalCampaign() || isTacticalEncounter(mapId, spawn.encounter);
}

function inventoryPreserved(
  before: Record<string, number>,
  after: Record<string, number>,
): boolean {
  for (const [id, count] of Object.entries(before)) if ((after[id] ?? 0) < count) return false;
  return true;
}

function winMatch(state: GameState, m: NonNullable<ReturnType<typeof prepareBattle>>): void {
  const ally = m.units.find((unit) => unit.side === "party");
  if (!ally) throw new Error("Falta una unidad aliada");
  ally.hp = Math.max(1, Math.floor(ally.maxHp / 3));
  ally.mp = 0;
  for (const unit of m.units) if (unit.side === "enemy") unit.hp = 0;
  expect(outcome(m)).toBe("win");
  writeBack(state, m);
  expect(state.members[ally.id]?.hp).toBe(ally.hp);
  expect(state.members[ally.id]?.mp).toBe(0);
}

const done = async () => {};
const noop = () => {};

function apiStub(
  state: GameState,
  handlers: {
    choose?: ScriptApi["choose"];
    say?: ScriptApi["say"];
    saveMenu?: ScriptApi["saveMenu"];
  } = {},
): ScriptApi {
  return {
    state,
    say:
      handlers.say ??
      (async (_who, text) => {
        throw new Error(`Diálogo inesperado: ${text}`);
      }),
    choose:
      handlers.choose ??
      (async (o) => {
        throw new Error(`Elección inesperada: ${o.text}`);
      }),
    wait: done,
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: done,
    give: done,
    battle: async () => {
      throw new Error("Combate inesperado");
    },
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: noop,
    shop: done,
    saveMenu: handlers.saveMenu ?? done,
    ending: done,
  };
}

describe("T96: guardados y cambios de modo fuera de la LAN", () => {
  test("sin parámetro se juega ATB; ?tactics=1 solo la demo y ?tactics=all toda la campaña", () => {
    const lanBoss = spawnOf(mapDef("lan"), "boss");
    const cases: [string, boolean, boolean, boolean][] = [
      ["", false, false, false],
      ["?tactics=0", false, false, false],
      ["?tactics=true", false, false, false],
      ["?tactics=ALL", false, false, false],
      ["?tactics=allx", false, false, false],
      ["?tactics=1", true, false, true],
      ["?foo=1&tactics=1", true, false, true],
      ["?tactics=all", true, true, true],
      ["?foo=1&tactics=all", true, true, true],
    ];
    for (const [search, enabled, campaign, lanTroll] of cases) {
      withSearch(search, () => {
        expect(tacticalEnabled()).toBe(enabled);
        expect(tacticalCampaign()).toBe(campaign);
        expect(isTacticalEncounter("lan", lanBoss.encounter)).toBe(lanTroll);
        for (const map of Object.values(MAPS)) {
          for (const spawn of map.spawns) {
            const expected =
              campaign ||
              (lanTroll && map.id === "lan" && spawn.encounter.enemies.includes("gran-troll"));
            expect(tacticalSelection(map.id, spawn)).toBe(expected);
          }
        }
      });
    }
  });

  test("los guardados antiguos sin opción táctica abren en ATB y conservan inventario, banderas y jefes", () => {
    const fixtures = [
      ["antes de la LAN", SAVE_BEFORE_LAN],
      ["tras el Gran Troll", SAVE_AFTER_GRAN_TROLL],
      ["en el Núcleo", SAVE_IN_NUCLEO],
    ] as const;
    for (const [, text] of fixtures) {
      const raw = rawState(text);
      for (const search of ["", "?tactics=1", "?tactics=all"]) {
        withSearch(search, () => {
          const state = openSave(text);
          expect(state.heroName).toBe(raw.heroName);
          expect(state.members).toEqual(raw.members);
          expect(state.order).toEqual(raw.order);
          expect(state.items).toEqual(raw.items);
          expect(state.karma).toBe(raw.karma);
          expect(state.flags).toEqual(raw.flags);
          expect(state.map).toBe(raw.map);
          expect(state.settings.battleMode).toBe("wait");
          if (search === "") {
            expect(tacticalEnabled()).toBe(false);
            expect(tacticalCampaign()).toBe(false);
            for (const spawn of mapDef(state.map).spawns)
              expect(tacticalSelection(state.map, spawn)).toBe(false);
          }
          // Guardar de nuevo y recargar no pierde nada ni revive jefes ya marcados.
          const reloaded = openSave(saves.serialize(state));
          expect(reloaded).toEqual(state);
          for (const key of ["lan-boss", "oro-boss", "ia-boss"]) {
            if (raw.flags[key]) expect(reloaded.flags[key]).toBe(raw.flags[key]);
          }
        });
      }
    }
  });

  test("una partida nueva guardada antes y después del Gran Troll en ?tactics=1 se recarga en ATB sin duplicar", () => {
    withNoDrops(() => {
      const lan = mapDef("lan");
      const boss = spawnOf(lan, "boss");
      const key = `${lan.id}:${boss.id}`;
      withMemoryStorage(() => {
        withSearch("?tactics=1", () => {
          expect(tacticalEnabled()).toBe(true);
          expect(tacticalCampaign()).toBe(false);
          const state = openSave(SAVE_BEFORE_LAN);
          state.map = "lan";
          state.x = 15;
          state.y = 4;
          state.dir = "down";
          const itemsBefore = { ...state.items };

          // Antes del encuentro: se guarda y se vuelve a cargar en el mismo modo.
          expect(saves.saveGame(state)).toBe(true);
          expect(saves.loadGame()).toEqual(state);

          const m = prepareBattle(state, lan, boss.encounter, boss);
          if (!m) throw new Error("No se pudo preparar el combate de la LAN");
          expect(m.units.some((unit) => unit.side === "enemy" && unit.id === "gran-troll")).toBe(
            true,
          );

          // Cambiar el modo a mitad del combate no altera el Match ni el guardado en curso.
          const active = JSON.stringify(m);
          const frozen = saves.serialize(state);
          for (const other of ["", "?tactics=all"]) {
            withSearch(other, () => {
              expect(JSON.stringify(m)).toBe(active);
              expect(saves.serialize(state)).toBe(frozen);
            });
          }
          expect(tacticalEnabled()).toBe(true);
          expect(tacticalCampaign()).toBe(false);

          winMatch(state, m);
          expect(state.items).toEqual(itemsBefore);
          const lines = reward(state, boss.encounter, key, "win");
          expect(lines.length).toBeGreaterThan(0);
          expect(inventoryPreserved(itemsBefore, state.items)).toBe(true);
          expect(state.items.desbaneo).toBe((itemsBefore.desbaneo ?? 0) + 1);
          const itemsAfter = { ...state.items };
          if (boss.flag) state.flags[boss.flag] = 1;
          const afterWin = saves.serialize(state);
          expect(reward(state, boss.encounter, key, "win")).toEqual([]);
          expect(saves.serialize(state)).toBe(afterWin);

          // Después del encuentro: guardar y abrir sin parámetros mantiene todo en ATB.
          expect(saves.saveGame(state)).toBe(true);
          withSearch("", () => {
            expect(tacticalEnabled()).toBe(false);
            expect(tacticalCampaign()).toBe(false);
            expect(tacticalSelection(lan.id, boss)).toBe(false);
            const loaded = saves.loadGame();
            if (!loaded) throw new Error("No se pudo cargar el guardado");
            expect(loaded).toEqual(state);
            expect(loaded.items).toEqual(itemsAfter);
            expect(loaded.flags["lan-boss"]).toBe(1);
            expect(reward(loaded, boss.encounter, key, "win")).toEqual([]);
            expect(saves.serialize(loaded)).toBe(afterWin);
          });
          for (const search of ["?tactics=1", "?tactics=all"]) {
            withSearch(search, () => expect(saves.loadGame()).toEqual(state));
          }
        });
      });
    });
  });

  test("resolver un jefe fuera de la LAN con ?tactics=all no revive jefes ni duplica recompensas", () => {
    withNoDrops(() => {
      const nucleo = mapDef("nucleo");
      const boss = spawnOf(nucleo, "boss");
      const key = `${nucleo.id}:${boss.id}`;
      const state = openSave(SAVE_IN_NUCLEO);
      const oldBossFlags = ["lan-boss", "oro-boss", "ia-boss"] as const;
      for (const name of oldBossFlags) expect(state.flags[name]).toBe(1);
      expect(state.flags.lagvos).toBeUndefined();
      const itemsBefore = { ...state.items };
      const karmaBefore = state.karma;

      withSearch("?tactics=all", () => {
        expect(tacticalCampaign()).toBe(true);
        expect(tacticalSelection(nucleo.id, boss)).toBe(true);
        const m = prepareBattle(state, nucleo, boss.encounter, boss);
        if (!m) throw new Error("No se pudo preparar el combate del Núcleo");
        expect(m.units.some((unit) => unit.side === "enemy" && unit.id === "lagvos")).toBe(true);

        // Cambiar de modo durante el combate no toca el Match activo; el siguiente sí usa el modo nuevo.
        const active = JSON.stringify(m);
        const frozen = saves.serialize(state);
        for (const other of ["", "?tactics=1"]) {
          withSearch(other, () => {
            expect(JSON.stringify(m)).toBe(active);
            expect(saves.serialize(state)).toBe(frozen);
            expect(tacticalCampaign()).toBe(false);
            expect(tacticalSelection(nucleo.id, boss)).toBe(false);
          });
        }
        expect(tacticalCampaign()).toBe(true);
        expect(JSON.stringify(m)).toBe(active);

        winMatch(state, m);
        expect(state.items).toEqual(itemsBefore);
        const lines = reward(state, boss.encounter, key, "win");
        expect(lines.length).toBeGreaterThan(0);
        expect(state.karma).toBeGreaterThanOrEqual(karmaBefore);
        expect(state.items).toEqual(itemsBefore);
        if (boss.flag) state.flags[boss.flag] = 1;
        expect(state.flags.lagvos).toBe(1);
        for (const name of oldBossFlags) expect(state.flags[name]).toBe(1);
        const afterWin = saves.serialize(state);
        expect(reward(state, boss.encounter, key, "win")).toEqual([]);
        expect(saves.serialize(state)).toBe(afterWin);

        for (const search of ["", "?tactics=1", "?tactics=all"]) {
          withSearch(search, () => {
            const loaded = openSave(afterWin);
            expect(loaded).toEqual(state);
            expect(loaded.items).toEqual(itemsBefore);
            expect(loaded.flags.lagvos).toBe(1);
            for (const name of oldBossFlags) expect(loaded.flags[name]).toBe(1);
            expect(tacticalSelection(nucleo.id, boss)).toBe(search === "?tactics=all");
            expect(reward(loaded, boss.encounter, key, "win")).toEqual([]);
            expect(reward(loaded, boss.encounter, key, "deal")).toEqual([]);
            expect(saves.serialize(loaded)).toBe(afterWin);
          });
        }
      });
    });
  });

  test("un encuentro normal en la mansión conserva inventario y recompensa una sola vez tras cambiar a ATB", () => {
    withNoDrops(() => {
      const mafia = mapDef("mafia");
      const spawn = spawnOf(mafia, "s1");
      const key = `${mafia.id}:${spawn.id}`;
      withMemoryStorage(() => {
        withSearch("?tactics=all", () => {
          const state = openSave(SAVE_AFTER_GRAN_TROLL);
          state.map = "mafia";
          state.x = 8;
          state.y = 12;
          state.dir = "down";
          const itemsBefore = { ...state.items };
          expect(saves.saveGame(state)).toBe(true);
          expect(saves.loadGame()).toEqual(state);

          const m = prepareBattle(state, mafia, spawn.encounter, spawn);
          if (!m) throw new Error("No se pudo preparar el combate de la mansión");
          winMatch(state, m);
          expect(state.items).toEqual(itemsBefore);
          expect(reward(state, spawn.encounter, key, "win").length).toBeGreaterThan(0);
          expect(state.items).toEqual(itemsBefore);
          const afterWin = saves.serialize(state);
          expect(reward(state, spawn.encounter, key, "win")).toEqual([]);
          expect(saves.saveGame(state)).toBe(true);

          withSearch("", () => {
            expect(tacticalCampaign()).toBe(false);
            const loaded = saves.loadGame();
            if (!loaded) throw new Error("No se pudo cargar el guardado");
            expect(loaded).toEqual(state);
            expect(loaded.items).toEqual(itemsBefore);
            expect(reward(loaded, spawn.encounter, key, "win")).toEqual([]);
            expect(saves.serialize(loaded)).toBe(afterWin);
          });
        });
      });
    });
  });

  test("un acuerdo con jefe guardado no se repite ni revive al cambiar de modo", async () => {
    const mafia = mapDef("mafia");
    const boss = spawnOf(mafia, "boss");
    const afterDeal = withNoDrops(() => {
      const state = openSave(SAVE_AFTER_GRAN_TROLL);
      state.map = "mafia";
      const itemsBefore = { ...state.items };
      const lines = reward(state, boss.encounter, `${mafia.id}:${boss.id}`, "deal");
      expect(lines.length).toBeGreaterThan(0);
      state.flags[`agreement:${mafia.id}:${boss.id}`] = 1;
      if (boss.flag) state.flags[boss.flag] = 1;
      expect(state.items["maquina-bump"]).toBe((itemsBefore["maquina-bump"] ?? 0) + 1);
      return saves.serialize(state);
    });

    await withSearchAsync("?tactics=all", async () => {
      const loaded = openSave(afterDeal);
      const api = apiStub(loaded);
      expect(await negotiate(api, boss)).toBe("deal");
      expect(loaded.flags[`agreement:${mafia.id}:${boss.id}`]).toBe(1);
      expect(loaded.flags["oro-boss"]).toBe(1);
      expect(saves.serialize(loaded)).toBe(afterDeal);
      expect(reward(loaded, boss.encounter, `${mafia.id}:${boss.id}`, "deal")).toEqual([]);
      expect(saves.serialize(loaded)).toBe(afterDeal);
    });
    withSearch("", () => {
      expect(tacticalCampaign()).toBe(false);
      const loaded = openSave(afterDeal);
      expect(loaded.flags[`agreement:${mafia.id}:${boss.id}`]).toBe(1);
      expect(loaded.flags["oro-boss"]).toBe(1);
    });
  });

  test("el descanso con guardado táctico fuera de la LAN no modifica la partida", async () => {
    const state = openSave(SAVE_IN_NUCLEO);
    state.map = "mafia";
    const before = saves.serialize(state);
    const choices: string[][] = [];
    let saved = 0;
    const api = apiStub(state, {
      choose: async (o) => {
        choices.push([...o.choices]);
        return 0;
      },
      saveMenu: async () => {
        saved++;
      },
    });
    await withSearchAsync("?tactics=all", async () => {
      expect(tacticalCampaign()).toBe(true);
      await camp(api);
      expect(choices).toEqual([["Guardar", "Especialización", "Volver"]]);
      expect(saved).toBe(1);
      expect(saves.serialize(state)).toBe(before);
    });
    withSearch("?tactics=1", () => expect(tacticalCampaign()).toBe(false));
    withSearch("", () => expect(tacticalCampaign()).toBe(false));
  });
});
