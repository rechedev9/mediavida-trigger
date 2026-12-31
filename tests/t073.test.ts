import { afterEach, describe, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import { TILE } from "../src/engine/tilemap";
import { maxHp, maxMp } from "../src/game/combat";
import type { ScriptApi } from "../src/game/script-api";
import { parseSave, serialize, type GameState } from "../src/game/state";
import { demoState } from "../src/game/tactics/demo";
import { isTacticalEncounter, tacticalEnabled } from "../src/game/tactics/mode";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

function withSearch(search: string, fn: () => void) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    fn();
  } finally {
    restoreLocation();
  }
}

afterEach(restoreLocation);

const done = async () => {};
const noop = () => {};

function enterHarness(state: GameState) {
  const calls: string[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      calls.push(`say:${who ?? ""}:${text}`);
    },
    choose: async () => 0,
    wait: async () => {
      calls.push("wait");
    },
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      calls.push(`flag:${name}`);
      state.flags[name] = value;
    },
    join: done,
    give: done,
    battle: async () => true,
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: noop,
    shop: done,
    saveMenu: done,
    ending: done,
  };
  return { api, calls };
}

describe("T73 demo desechable de la LAN", () => {
  test("solo se activa con ?demo=lan y tolera otros parámetros", () => {
    Reflect.deleteProperty(globalThis, "location");
    expect(demoState()).toBeNull();

    Object.defineProperty(globalThis, "location", {
      configurable: true,
      get() {
        throw new Error("sin location");
      },
    });
    expect(demoState()).toBeNull();

    for (const search of ["", "?tactics=1", "?demo=", "?demo=lan2", "?demo=LAN", "?foo=lan"]) {
      withSearch(search, () => expect(demoState()).toBeNull());
    }

    for (const search of ["?demo=lan", "?tactics=1&demo=lan", "?demo=lan&tactics=1"]) {
      withSearch(search, () => expect(demoState()).not.toBeNull());
    }
  });

  test("es una partida de nivel 4 con Novato, STILES y Tute llenos y recursos suficientes", () => {
    withSearch("?demo=lan&tactics=1", () => {
      const state = demoState();
      if (!state) throw new Error("La demo debería estar activa");

      expect(state.heroName).toBe("Novato");
      expect(state.order).toEqual(["novato", "stiles", "tute07011988"]);
      expect(Object.keys(state.members).toSorted()).toEqual(["novato", "stiles", "tute07011988"]);

      for (const id of state.order) {
        const member = state.members[id];
        const def = memberDef(id);
        if (!member) throw new Error(`Falta ${id}`);
        expect(member.level).toBe(4);
        expect(member.xp).toBe(0);
        expect(member.hp).toBe(maxHp(def, 4));
        expect(member.mp).toBe(maxMp(def, 4));
        expect(member.hp).toBeGreaterThan(0);
      }

      expect((state.items.cafe ?? 0) >= 4).toBe(true);
      expect((state.items.cerveza ?? 0) >= 2).toBe(true);
      expect((state.items.desbaneo ?? 0) >= 1).toBe(true);
      expect(state.karma).toBeGreaterThanOrEqual(30);
      expect(["wait", "active"]).toContain(state.settings.battleMode);
    });
  });

  test("empieza en la LAN junto al escenario, sin intro, sin combate a la vista y sin victoria previa", async () => {
    const lan = mapDef("lan");
    const boss = lan.spawns.find((spawn) => spawn.show === "gran-troll");
    if (!boss) throw new Error("Falta el Gran Troll en la LAN");

    withSearch("?demo=lan&tactics=1", () => {
      const state = demoState();
      if (!state) throw new Error("La demo debería estar activa");

      expect(state.map).toBe("lan");
      expect(state.dir).toBe("up");
      expect(state.flags["lan-intro"]).toBe(1);
      expect(state.flags.stiles).toBe(1);
      expect(state.flags.tute).toBe(1);
      expect(state.flags["lan-boss"]).toBeUndefined();
      expect(state.flags["lan-proof"]).toBeUndefined();
      expect(state.flags["agreement:lan:boss"]).toBeUndefined();
      expect(state.playtime).toBe(0);

      const symbol = Array.from(lan.ground[state.y] ?? "")[state.x];
      const entry = symbol === undefined ? undefined : lan.legend[symbol];
      expect(entry).toBeDefined();
      expect(entry?.solid).toBe(false);

      const px = state.x * TILE + TILE / 2;
      const py = state.y * TILE + TILE;
      for (const spawn of lan.spawns) {
        const sx = spawn.x * TILE + TILE / 2;
        const sy = spawn.y * TILE + TILE;
        expect(Math.hypot(sx - px, sy - py)).toBeGreaterThan(22);
      }
      const bx = boss.x * TILE + TILE / 2;
      const by = boss.y * TILE + TILE;
      expect(Math.hypot(bx - px, by - py)).toBeLessThanOrEqual(2 * TILE);
      for (const npc of lan.npcs) {
        expect(npc.x === state.x && npc.y === state.y).toBe(false);
      }

      expect(tacticalEnabled()).toBe(true);
      expect(isTacticalEncounter(state.map, boss.encounter)).toBe(true);
    });

    withSearch("?demo=lan", () => {
      const state = demoState();
      if (!state) throw new Error("La demo debería estar activa");
      expect(tacticalEnabled()).toBe(false);
      expect(isTacticalEncounter(state.map, boss.encounter)).toBe(false);
      expect(state.map).toBe("lan");
      expect(state.flags["lan-intro"]).toBe(1);
    });
  });

  test("la intro de la LAN no se ejecuta y cada llamada devuelve una partida independiente", async () => {
    const lan = mapDef("lan");
    if (!lan.onEnter) throw new Error("La LAN debería tener intro");

    await withSearchAsync("?demo=lan&tactics=1", async () => {
      const first = demoState();
      const second = demoState();
      if (!first || !second) throw new Error("La demo debería estar activa");
      expect(first).not.toBe(second);
      expect(first.flags).not.toBe(second.flags);
      expect(first.members).not.toBe(second.members);
      expect(first.items).not.toBe(second.items);

      const run = enterHarness(first);
      await lan.onEnter?.(run.api);
      expect(run.calls).toEqual([]);

      const saved = parseSave(serialize(first));
      expect(saved).toEqual(first);

      const novato = first.members.novato;
      if (!novato) throw new Error("Falta Novato");
      const full = novato.hp;
      novato.hp = 1;
      first.flags["lan-boss"] = 1;
      expect(second.members.novato?.hp).toBe(full);
      expect(second.flags["lan-boss"]).toBeUndefined();
    });
  });
});

async function withSearchAsync(search: string, fn: () => Promise<void>) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    await fn();
  } finally {
    restoreLocation();
  }
}
