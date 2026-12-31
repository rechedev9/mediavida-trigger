import { describe, expect, test } from "bun:test";
import { joinParty, newGame, parseSave, serialize, type GameState } from "../src/game/state";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { specFlag, specialize, specialty } from "../src/game/tactics/spec";
import type { Match, Unit } from "../src/game/tactics/types";
import type { Stats } from "../src/data/types";

const stats: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 12,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(key: string, id: string, side: "party" | "enemy" = "party"): Unit {
  return {
    key,
    id,
    side,
    name: id,
    x: 1,
    y: 1,
    level: 3,
    hp: 50,
    maxHp: 50,
    mp: 6,
    maxMp: 10,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

function match(flags: Record<string, number> = {}): Match {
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
    flags,
  };
}

function harness(state: GameState, picks: number[]) {
  const prompts: { who: string | null; text: string; choices: string[] }[] = [];
  const lines: string[] = [];
  const api: ScriptApi = {
    state,
    say: async (_who, text) => {
      lines.push(text);
    },
    choose: async (o) => {
      prompts.push({ who: o.who, text: o.text, choices: o.choices });
      return picks.shift() ?? o.choices.length - 1;
    },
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
    battle: async (_e: Encounter) => false,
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
  return { api, prompts, lines };
}

function partyState(): GameState {
  const state = newGame();
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");
  state.members.novato = { id: "novato", level: 7, xp: 12, hp: 33, mp: 4 };
  state.members.stiles = { id: "stiles", level: 5, xp: 3, hp: 21, mp: 0 };
  return state;
}

function snapshot(state: GameState) {
  return {
    members: structuredClone(state.members),
    order: [...state.order],
    items: structuredClone(state.items),
  };
}

describe("especializaciones reversibles en el guardado", () => {
  test("ofrece alcance o daño a Novato y STILES y el padre lo lee en el Match", async () => {
    const state = partyState();
    const before = snapshot(state);
    const { api, prompts, lines } = harness(state, [0, 1]);

    await specialize(api);

    expect(prompts.map((p) => p.who)).toEqual(["novato", "stiles"]);
    expect(prompts.every((p) => p.choices.length === 4)).toBe(true);
    expect(prompts[0]?.text).toContain("Bump");
    expect(prompts[1]?.text).toContain("Crítica Fría");
    expect(lines).toHaveLength(2);
    expect(snapshot(state)).toEqual(before);

    const flags = { ...state.flags };
    expect(flags[specFlag("novato")]).toBe(1);
    expect(flags[specFlag("stiles")]).toBe(2);
    const m = match(flags);
    expect(specialty(m, unit("novato", "novato"))).toBe("range");
    expect(specialty(m, unit("stiles", "stiles"))).toBe("power");
    expect(specialty(m, unit("tute", "tute07011988"))).toBeNull();
    expect(specialty(m, unit("stiles", "stiles", "enemy"))).toBeNull();
    expect(specialty(match(), unit("novato", "novato"))).toBeNull();

    const saved = parseSave(serialize(state));
    expect(saved).not.toBeNull();
    if (!saved) return;
    expect(saved.members).toEqual(before.members);
    expect(saved.order).toEqual(before.order);
    expect(saved.flags[specFlag("novato")]).toBe(1);
    expect(saved.flags[specFlag("stiles")]).toBe(2);
    expect(specialty(match(saved.flags), unit("novato", "novato"))).toBe("range");
  });

  test("volver al perfil original borra la especialización y conserva nivel, PM y técnicas", async () => {
    const state = partyState();
    await specialize(harness(state, [0, 1]).api);
    const leveled = snapshot(state);

    await specialize(harness(state, [2, 2]).api);

    expect(state.flags[specFlag("novato")]).toBe(0);
    expect(state.flags[specFlag("stiles")]).toBe(0);
    expect(specialty(match({ ...state.flags }), unit("novato", "novato"))).toBeNull();
    expect(specialty(match({ ...state.flags }), unit("stiles", "stiles"))).toBeNull();
    expect(snapshot(state)).toEqual(leveled);
    expect(state.members.novato?.level).toBe(7);
    expect(state.members.novato?.mp).toBe(4);
    expect(state.members.stiles?.level).toBe(5);
    expect(state.members.stiles?.mp).toBe(0);
    expect(state.order).toEqual(["novato", "stiles", "tute07011988"]);
  });

  test("cambiar de opinión alterna entre alcance y daño sin acumular", async () => {
    const state = partyState();
    await specialize(harness(state, [0, 2]).api);
    await specialize(harness(state, [1, 0]).api);
    const m = match({ ...state.flags });

    expect(specialty(m, unit("novato", "novato"))).toBe("power");
    expect(specialty(m, unit("stiles", "stiles"))).toBe("range");

    await specialize(harness(state, [2, 1]).api);
    const changed = match({ ...state.flags });
    expect(specialty(changed, unit("novato", "novato"))).toBeNull();
    expect(specialty(changed, unit("stiles", "stiles"))).toBe("power");
  });

  test("mantener como está (o cancelar) no altera la elección actual", async () => {
    const state = partyState();
    await specialize(harness(state, [1, 0]).api);

    const kept = harness(state, [3, 3]);
    await specialize(kept.api);
    expect(kept.lines).toHaveLength(0);
    expect(state.flags[specFlag("novato")]).toBe(2);
    expect(state.flags[specFlag("stiles")]).toBe(1);

    const cancelled = harness(state, []);
    await specialize(cancelled.api);
    expect(state.flags[specFlag("novato")]).toBe(2);
    expect(state.flags[specFlag("stiles")]).toBe(1);
  });

  test("solo ofrece los compañeros presentes y tolera flags raros", async () => {
    const state = newGame();
    const { api, prompts } = harness(state, [0]);
    await specialize(api);

    expect(prompts.map((p) => p.who)).toEqual(["novato"]);
    expect(specialty(match({ ...state.flags }), unit("novato", "novato"))).toBe("range");
    expect(specialty(match({ [specFlag("stiles")]: 9 }), unit("stiles", "stiles"))).toBeNull();
    expect(specialty(match({ [specFlag("stiles")]: 2 }), unit("stiles-b2", "stiles"))).toBe(
      "power",
    );
  });
});
