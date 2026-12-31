import { expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { type GameState, newGame, serialize } from "../src/game/state";
import { trial } from "../src/game/tactics/trial";

type ChoiceOptions = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

type ChoiceCall = {
  who: string | null;
  text: string;
  choices: string[];
  preselect: number | undefined;
};

function unexpected(name: string) {
  return () => {
    throw new Error(`trial no debe usar ${name}`);
  };
}

function setup(flags: Record<string, number>, answer: number | ((o: ChoiceOptions) => number) = 0) {
  const state: GameState = newGame();
  state.flags = { ...flags };
  const said: { who: string | null; text: string }[] = [];
  const choices: ChoiceCall[] = [];
  const events: string[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      events.push("say");
      said.push({ who, text });
    },
    choose: async (o) => {
      events.push("choose");
      choices.push({ who: o.who, text: o.text, choices: [...o.choices], preselect: o.preselect });
      return typeof answer === "function" ? answer(o) : answer;
    },
    wait: unexpected("wait"),
    fadeOut: unexpected("fadeOut"),
    fadeIn: unexpected("fadeIn"),
    flash: unexpected("flash"),
    shake: unexpected("shake"),
    music: unexpected("music"),
    sfx: unexpected("sfx"),
    flag: (name) => state.flags[name] ?? 0,
    setFlag: unexpected("setFlag"),
    join: unexpected("join"),
    give: unexpected("give"),
    battle: unexpected("battle"),
    warp: unexpected("warp"),
    npcWalk: unexpected("npcWalk"),
    npcFace: unexpected("npcFace"),
    npcShow: unexpected("npcShow"),
    npcPlace: unexpected("npcPlace"),
    playerWalk: unexpected("playerWalk"),
    playerFace: unexpected("playerFace"),
    healParty: unexpected("healParty"),
    shop: unexpected("shop"),
    saveMenu: unexpected("saveMenu"),
    ending: unexpected("ending"),
  };
  return { api, state, said, choices, events };
}

test("T76: sin vote-proof no hay diálogo de testigo ni acuerdo y el combate sigue disponible", async () => {
  for (const flags of [{}, { "vote-proof": 0 }, { "oro-boss": 1 }] as const) {
    const run = setup({ ...flags });
    const before = serialize(run.state);

    expect(await trial(run.api)).toBe(false);
    expect(run.said).toEqual([]);
    expect(run.choices).toEqual([]);
    expect(serialize(run.state)).toBe(before);
  }
});

test("T76: con vote-proof el testigo habla antes de elegir y aceptar devuelve acuerdo sin mutar la partida", async () => {
  const run = setup({ "vote-proof": 1, timeline: 3 }, 0);
  const before = serialize(run.state);

  expect(await trial(run.api)).toBe(true);

  expect(run.events).toEqual(["say", "choose", "say"]);
  expect(run.said).toHaveLength(2);
  expect(run.said[0]?.who).toContain("aldeano@");
  expect(run.said[1]?.who).toContain("aldeano@");
  expect(run.choices).toHaveLength(1);
  const choice = run.choices[0];
  expect(choice?.choices[0]).toMatch(/apoyo al Banhammer/i);
  expect(choice?.choices.at(-1)).toMatch(/combate/i);
  expect(choice?.preselect).toBe(1);
  expect(serialize(run.state)).toBe(before);
});

test("T76: el testigo recuerda la presión de 2005 y acepta las papeletas", async () => {
  const run = setup({ "vote-proof": 1, "s3-bargain-pressure": 1 });
  expect(await trial(run.api)).toBe(true);
  expect(run.said[0]?.text).toContain("miedo");
  expect(run.events).toEqual(["say", "say", "choose", "say"]);
});

test("T76: rechazar o cancelar mantiene la vía de combate sin mutar ni entregar nada", async () => {
  for (const answer of [1, (o: ChoiceOptions) => o.choices.length - 1] as const) {
    const run = setup({ "vote-proof": 1 }, answer);
    const before = serialize(run.state);

    expect(await trial(run.api)).toBe(false);

    expect(run.events).toEqual(["say", "choose"]);
    expect(run.said).toHaveLength(1);
    expect(run.choices).toHaveLength(1);
    expect(serialize(run.state)).toBe(before);
  }
});
