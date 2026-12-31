import { expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { type GameState, joinParty, newGame } from "../src/game/state";
import { witness } from "../src/game/tactics/witness";

type ChoiceCall = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

const done = async () => {};
const noop = () => {};

function setup(
  flags: Record<string, number>,
  chooseResult: number | ((o: ChoiceCall) => number) = 0,
  members: string[] = [],
) {
  const state: GameState = newGame();
  state.flags = { ...flags };
  for (const id of members) joinParty(state, id);
  const said: { who: string | null; text: string }[] = [];
  const choices: ChoiceCall[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      said.push({ who, text });
    },
    choose: async (o) => {
      choices.push(o);
      return typeof chooseResult === "function" ? chooseResult(o) : chooseResult;
    },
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
  return { api, state, said, choices };
}

test("T56: sin prueba no ofrece testimonios ni toca la partida", async () => {
  for (const flags of [{}, { mystee: 1 }, { tute: 1 }]) {
    const run = setup(
      { ...flags },
      () => {
        throw new Error("No debería abrirse el selector");
      },
      ["tute07011988"],
    );
    const before = JSON.stringify(run.state);
    expect(await witness(run.api)).toBe(false);
    expect(run.said).toEqual([]);
    expect(run.choices).toEqual([]);
    expect(JSON.stringify(run.state)).toBe(before);
  }
});

test("T56: sin Mystee ni Tute devuelve false y deja el fallback de parley()", async () => {
  const run = setup({ "lan-proof": 1 }, () => {
    throw new Error("No debería abrirse el selector");
  });
  const before = JSON.stringify(run.state);
  expect(await witness(run.api)).toBe(false);
  expect(run.said).toEqual([]);
  expect(run.choices).toEqual([]);
  expect(JSON.stringify(run.state)).toBe(before);
});

test("T56: con Mystee reclutada por miembro también reconoce la prueba", async () => {
  const run = setup({ "lan-proof": 1 }, 0, ["mystee"]);
  expect(await witness(run.api)).toBe(true);
  expect(run.said[0]?.who).toBe("mystee@preocupacion");
  expect(run.choices).toHaveLength(1);
});

test("T56: sin Mystee, Tute replica con la prueba y permite acuerdo sin mutar victoria", async () => {
  const run = setup({ "lan-proof": 1, tute: 1, timeline: 4, repaired: 1 }, 0, ["tute07011988"]);
  const before = JSON.stringify(run.state);

  expect(await witness(run.api)).toBe(true);

  expect(run.said).toHaveLength(2);
  expect(run.said[0]?.who).toContain("tute07011988@");
  expect(run.said[0]?.text).toContain("registro");
  expect(run.said[0]?.text).toContain("prueba");
  expect(run.said[1]?.who).toContain("tute07011988@");
  expect(run.said[1]?.text).toContain("anterior a tu primer mensaje");
  expect(run.choices).toHaveLength(1);
  const choice = run.choices[0];
  expect(choice?.choices[0]).toMatch(/Tute presente el registro/);
  expect(choice?.choices.at(-1)).toMatch(/sin su réplica/);
  expect(choice?.preselect).toBe(1);
  expect(run.state.flags["lan-boss"]).toBeUndefined();
  expect(run.state.flags.answered).toBeUndefined();
  expect(run.state.flags["timeline-pending"]).toBeUndefined();
  expect(JSON.stringify(run.state)).toBe(before);
});

test("T56: Tute sin prueba no replica y con Mystee tiene prioridad el testimonio de Mystee", async () => {
  const noProof = setup({ tute: 1 }, 0, ["tute07011988"]);
  expect(await witness(noProof.api)).toBe(false);
  expect(noProof.said).toEqual([]);

  const both = setup({ "lan-proof": 1, mystee: 1, tute: 1 }, 0, ["mystee", "tute07011988"]);
  expect(await witness(both.api)).toBe(true);
  expect(both.said.every((line) => line.who?.startsWith("mystee"))).toBe(true);
});

test("T56: aceptar la corroboración de Mystee devuelve acuerdo sin marcar victoria", async () => {
  const run = setup({ mystee: 1, "lan-proof": 1, timeline: 4, repaired: 1 }, 0);
  const before = JSON.stringify(run.state);

  expect(await witness(run.api)).toBe(true);

  expect(run.said).toHaveLength(2);
  expect(run.said[0]?.who).toContain("mystee@");
  expect(run.said[1]?.who).toContain("mystee@");
  expect(run.choices).toHaveLength(1);
  const choice = run.choices[0];
  expect(choice?.choices[0]).toMatch(/Mystee corrobore/);
  expect(choice?.choices.at(-1)).toMatch(/sin su testimonio/);
  expect(choice?.preselect).toBe(1);
  expect(run.state.flags["lan-boss"]).toBeUndefined();
  expect(run.state.flags.answered).toBeUndefined();
  expect(run.state.flags["timeline-pending"]).toBeUndefined();
  expect(JSON.stringify(run.state)).toBe(before);
});

test("T56: rechazar o cancelar mantiene el combate disponible sin mutar el estado", async () => {
  for (const answer of [1, (o: ChoiceCall) => o.choices.length - 1]) {
    for (const [flags, members] of [
      [{ mystee: 1, "lan-proof": 1 }, []],
      [{ "lan-proof": 1 }, ["tute07011988"]],
    ] as const) {
      const run = setup({ ...flags }, answer, [...members]);
      const before = JSON.stringify(run.state);
      expect(await witness(run.api)).toBe(false);
      expect(run.said).toHaveLength(1);
      expect(run.choices).toHaveLength(1);
      expect(JSON.stringify(run.state)).toBe(before);
    }
  }
});
