import { expect, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { flag, newGame, setFlag, type GameState } from "../src/game/state";
import { BARGAIN_FLAG, BARGAIN_PRICE, bargain } from "../src/game/tactics/bargain";

type ChoiceOptions = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

function stubApi(
  state: GameState,
  picks: number[],
  prompts: ChoiceOptions[],
  lines: string[],
): ScriptApi {
  return {
    state,
    say: async (who, text) => {
      lines.push(`${who ?? ""}:${text}`);
    },
    choose: async (o) => {
      prompts.push(o);
      const pick = picks.shift();
      return pick ?? o.choices.length - 1;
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
    join: async () => {},
    give: async () => {
      throw new Error("bargain no debe dar objetos");
    },
    battle: async (_e: Encounter) => {
      throw new Error("bargain no debe iniciar combate");
    },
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
}

function noDirectRewards(before: GameState, after: GameState): void {
  expect(after.items).toEqual(before.items);
  expect(after.members).toEqual(before.members);
  expect(after.order).toEqual(before.order);
}

function labelsFit(prompts: ChoiceOptions[]): void {
  const labels = prompts.flatMap((prompt) => prompt.choices);
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) expect(measureText(label)).toBeLessThan(220);
}

test("T57: la prueba lan-proof resuelve s3 gratis y anuncia XP y karma", async () => {
  const state = newGame();
  const before = structuredClone(state);
  setFlag(state, "lan-proof");
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];

  expect(await bargain(stubApi(state, [0], prompts, lines))).toBe(true);

  expect(prompts[0]?.choices[0]).toContain("prueba");
  expect(prompts[0]?.choices[0]).toContain("gratis");
  expect(prompts[0]?.choices[0]).toContain("premio");
  expect(prompts[0]?.text).toContain("XP y el karma del encuentro");
  expect(prompts[0]?.text).not.toContain("sin recompensas");
  expect(state.karma).toBe(before.karma);
  expect(flag(state, BARGAIN_FLAG)).toBe(1);
  expect(flag(state, "s3-bargain-paid")).toBe(0);
  expect(lines.some((line) => line.includes("XP y el karma"))).toBe(true);
  labelsFit(prompts);
  noDirectRewards(before, state);
});

test("T57: sin prueba, la presión deja flag y da premio sin cobrar karma", async () => {
  const state = newGame();
  const before = structuredClone(state);
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];

  expect(await bargain(stubApi(state, [0], prompts, lines))).toBe(true);

  expect(prompts[0]?.choices[0]).toContain("Presionar");
  expect(prompts[0]?.choices[0]).toContain("marca");
  expect(prompts[0]?.choices[0]).toContain("premio");
  expect(prompts[0]?.text).toContain("miedo");
  expect(prompts[0]?.text).toContain("XP y el karma del encuentro");
  expect(state.karma).toBe(before.karma);
  expect(flag(state, BARGAIN_FLAG)).toBe(2);
  expect(flag(state, "s3-bargain-pressure")).toBe(1);
  expect(lines.some((line) => line.includes("XP y el karma"))).toBe(true);
  labelsFit(prompts);
  noDirectRewards(before, state);
});

test("T57: el pago de 30 exige saldo, se cobra una sola vez y también da premio", async () => {
  const state = newGame();
  const before = structuredClone(state);
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];

  expect(await bargain(stubApi(state, [1], prompts, lines))).toBe(true);

  expect(BARGAIN_PRICE).toBe(30);
  expect(prompts[0]?.choices[1]).toContain("30 de karma");
  expect(prompts[0]?.choices[1]).toContain("único");
  expect(prompts[0]?.choices[1]).toContain("premio");
  expect(prompts[0]?.text).toContain("30 de karma");
  expect(prompts[0]?.text).toContain("una sola vez");
  expect(prompts[0]?.text).toContain("XP y el karma del encuentro");
  expect(prompts[0]?.text).not.toContain("sin recompensas");
  expect(state.karma).toBe(before.karma - BARGAIN_PRICE);
  expect(flag(state, BARGAIN_FLAG)).toBe(3);
  expect(flag(state, "s3-bargain-paid")).toBe(1);
  expect(lines.some((line) => line.includes("XP y el karma"))).toBe(true);
  labelsFit(prompts);
  noDirectRewards(before, state);

  const charged = state.karma;
  expect(await bargain(stubApi(state, [1], prompts, lines))).toBe(true);
  expect(state.karma).toBe(charged);
});

test("T57: sin saldo no cobra, no obliga a recargar y deja otra vía abierta", async () => {
  const state = newGame();
  state.karma = BARGAIN_PRICE - 1;
  const before = structuredClone(state);
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];

  expect(await bargain(stubApi(state, [1, 0], prompts, lines))).toBe(true);

  expect(state.karma).toBe(before.karma);
  expect(lines.some((line) => line.includes("no hace falta recargar"))).toBe(true);
  expect(prompts).toHaveLength(2);
  expect(prompts[1]?.choices.some((choice) => choice.startsWith("Pagar"))).toBe(false);
  expect(prompts[1]?.choices[0]).toContain("Presionar");
  expect(flag(state, BARGAIN_FLAG)).toBe(2);
  expect(flag(state, "s3-bargain-pressure")).toBe(1);
  expect(flag(state, "s3-bargain-paid")).toBe(0);
  labelsFit(prompts);
  noDirectRewards(before, state);
});

test("T57: negarse a pactar deja el combate pendiente sin tocar karma", async () => {
  const state = newGame();
  const before = structuredClone(state);
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];

  expect(await bargain(stubApi(state, [], prompts, lines))).toBe(false);

  expect(state.karma).toBe(before.karma);
  expect(flag(state, BARGAIN_FLAG)).toBe(0);
  expect(flag(state, "s3-bargain-paid")).toBe(0);
  labelsFit(prompts);
  noDirectRewards(before, state);
});
