import { describe, expect, test } from "bun:test";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { flag, newGame, parseSave, serialize, setFlag, type GameState } from "../src/game/state";
import { logic } from "../src/game/tactics/logic";
import { RELAY_FLAG } from "../src/game/tactics/relay";

type ChoiceOptions = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

function forbidden(name: string) {
  return () => {
    throw new Error(`logic no debe llamar a ${name}`);
  };
}

function setup(state: GameState, picks: number[]) {
  const prompts: ChoiceOptions[] = [];
  const lines: { who: string | null; text: string }[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      lines.push({ who, text });
    },
    choose: async (o) => {
      prompts.push(o);
      return picks.shift() ?? o.choices.length - 1;
    },
    wait: async () => {},
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {},
    shake: () => {},
    music: () => {},
    sfx: () => {},
    flag: (name) => flag(state, name),
    setFlag: (name, value) => setFlag(state, name, value),
    join: async () => forbidden("join")(),
    give: async () => forbidden("give")(),
    battle: async (_e: Encounter) => forbidden("battle")(),
    warp: async () => forbidden("warp")(),
    npcWalk: async () => {},
    npcFace: () => {},
    npcShow: () => {},
    npcPlace: () => {},
    playerWalk: async () => {},
    playerFace: () => {},
    healParty: forbidden("healParty"),
    shop: async () => {},
    saveMenu: async () => {},
    ending: async () => forbidden("ending")(),
  };
  return { api, prompts, lines };
}

function snapshot(state: GameState) {
  return {
    karma: state.karma,
    items: structuredClone(state.items),
    members: structuredClone(state.members),
    order: [...state.order],
    flags: { ...state.flags },
    map: state.map,
  };
}

describe("T79: salida lógica ante la IA Suprema", () => {
  test("sin prueba devuelve false sin abrir selector ni mutar la partida", async () => {
    for (const flags of [{}, { record: 0, [RELAY_FLAG]: 0 }]) {
      const state = newGame();
      state.flags = { ...flags };
      state.map = "cueva";
      const before = snapshot(state);
      const run = setup(state, []);

      expect(await logic(run.api)).toBe(false);
      expect(run.prompts).toEqual([]);
      expect(run.lines).toEqual([]);
      expect(snapshot(state)).toEqual(before);
    }
  });

  test("el registro de 2011 demuestra la contradicción y devuelve acuerdo", async () => {
    const state = newGame();
    setFlag(state, "record");
    state.map = "cueva";
    const before = snapshot(state);
    const run = setup(state, [0]);

    expect(await logic(run.api)).toBe(true);
    expect(run.prompts).toHaveLength(1);
    expect(run.prompts[0]?.choices[0]).toContain("registro de hda (2011)");
    expect(run.prompts[0]?.choices.at(-1)).toBe("Luchar");
    expect(run.lines.some((line) => line.who === "novato" && line.text.includes("2005"))).toBe(
      true,
    );
    expect(run.lines.some((line) => line.text.includes("Contradicción detectada"))).toBe(true);
    expect(snapshot(state)).toEqual(before);
    const saved = parseSave(serialize(state));
    expect(saved).not.toBeNull();
    expect(saved ? flag(saved, "record") : 0).toBe(1);
  });

  test("el repetidor de 2036 también sirve como prueba de acuerdo", async () => {
    const state = newGame();
    setFlag(state, RELAY_FLAG);
    state.map = "cueva";
    const before = snapshot(state);
    const run = setup(state, [0]);

    expect(await logic(run.api)).toBe(true);
    expect(run.prompts[0]?.choices[0]).toContain("repetidor (2005-2036)");
    expect(run.lines.some((line) => line.text.includes("señal"))).toBe(true);
    expect(run.lines.some((line) => line.text.includes("Cedo el paso al Núcleo"))).toBe(true);
    expect(snapshot(state)).toEqual(before);
  });

  test("con ambas pruebas ofrece las dos y luchar o cancelar mantiene el combate", async () => {
    for (const picks of [[2], [], [99]]) {
      const state = newGame();
      setFlag(state, "record");
      setFlag(state, RELAY_FLAG);
      const before = snapshot(state);
      const run = setup(state, picks);

      expect(await logic(run.api)).toBe(false);
      expect(run.prompts).toHaveLength(1);
      expect(run.prompts[0]?.choices).toHaveLength(3);
      expect(run.prompts[0]?.choices[0]).toContain("registro");
      expect(run.prompts[0]?.choices[1]).toContain("repetidor");
      expect(run.lines).toHaveLength(1);
      expect(snapshot(state)).toEqual(before);
    }
  });

  test("la elección concreta decide entre acuerdo y lucha", async () => {
    const state = newGame();
    setFlag(state, "record");
    setFlag(state, RELAY_FLAG);

    const relay = setup(state, [1]);
    expect(await logic(relay.api)).toBe(true);
    expect(relay.lines.some((line) => line.text.includes("señal"))).toBe(true);

    const fight = setup(state, [2]);
    expect(await logic(fight.api)).toBe(false);
    expect(fight.lines).toHaveLength(1);
  });

  test("un acuerdo ya guardado no repite el diálogo", async () => {
    const state = newGame();
    setFlag(state, "record");
    setFlag(state, "agreement:cueva:boss");
    const run = setup(state, []);

    expect(await logic(run.api)).toBe(true);
    expect(run.prompts).toEqual([]);
    expect(run.lines).toEqual([]);
  });
});
