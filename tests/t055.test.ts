import { expect, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import type { ScriptApi } from "../src/game/script-api";
import { type GameState, newGame, parseSave, serialize, setFlag } from "../src/game/state";
import { PROOF_FLAG, citeProof } from "../src/game/tactics/proof";

const done = async () => {};
const noop = () => {};

type ChoiceCall = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

function setup(
  flags: Record<string, number>,
  answer: number | ((call: ChoiceCall) => number),
  state: GameState = newGame(),
) {
  for (const [name, value] of Object.entries(flags)) setFlag(state, name, value);
  const said: { who: string | null; text: string }[] = [];
  const choices: ChoiceCall[] = [];
  let battles = 0;
  let heals = 0;
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      said.push({ who, text });
    },
    choose: async (o) => {
      choices.push({ ...o, choices: [...o.choices] });
      return typeof answer === "function" ? answer(o) : answer;
    },
    wait: done,
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value) => setFlag(state, name, value),
    join: done,
    give: done,
    battle: async () => {
      battles++;
      return true;
    },
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: () => {
      heals++;
    },
    shop: done,
    saveMenu: done,
    ending: done,
  };
  return { api, state, said, choices, battles: () => battles, heals: () => heals };
}

const correct = (call: ChoiceCall) => {
  const index = call.choices.findIndex((label) => /lo abrió otro/.test(label));
  if (index < 0) throw new Error("Falta la réplica que cita el registro");
  return index;
};

test("T55: sin la prueba no hay escena y el combate sigue disponible", async () => {
  for (const flags of [{}, { [PROOF_FLAG]: 0 }]) {
    const run = setup({ ...flags }, () => {
      throw new Error("No debería abrirse el selector sin prueba");
    });
    const before = serialize(run.state);
    expect(await citeProof(run.api)).toBe(false);
    expect(run.said).toEqual([]);
    expect(run.choices).toEqual([]);
    expect(run.battles()).toBe(0);
    expect(serialize(run.state)).toBe(before);
  }
});

test("T55: con prueba se presenta el registro y se desmonta la contradicción sin pelear ni tocar PV", async () => {
  const run = setup({ [PROOF_FLAG]: 1 }, correct);
  const before = serialize(run.state);
  const hpBefore = Object.fromEntries(
    Object.entries(run.state.members).map(([id, m]) => [id, m.hp]),
  );

  expect(await citeProof(run.api)).toBe(true);

  const all = run.said.map((line) => `${line.who}: ${line.text}`).join("\n");
  expect(all).toContain("gran-troll");
  expect(all).toContain("MÍO");
  expect(all).toContain("registro");
  expect(all).toContain("prueba");
  expect(all).toContain("anterior a tu primer mensaje");
  expect(all).toContain("sin pelear");
  expect(run.choices).toHaveLength(1);
  const call = run.choices[0];
  if (!call) throw new Error("Falta el selector de la disputa");
  expect(call.choices).toHaveLength(3);
  for (const label of call.choices) expect(measureText(label)).toBeLessThan(220);
  expect(call.choices[0]).toBe("Citar el registro: lo abrió otro");
  expect(call.choices[1]).toBe("Decir que solo prueba un bumpeo");
  expect(call.choices[2]).toBe("Dejarlo estar y luchar");
  expect(call.preselect).toBe(call.choices.length - 1);
  expect(run.battles()).toBe(0);
  expect(run.heals()).toBe(0);
  expect(serialize(run.state)).toBe(before);
  for (const [id, hp] of Object.entries(hpBefore)) {
    expect(run.state.members[id]?.hp).toBe(hp);
  }
  expect(run.state.flags["lan-boss"]).toBeUndefined();
  expect(run.state.flags.timeline).toBeUndefined();
  expect(run.state.flags["timeline-pending"]).toBeUndefined();
  expect(run.state.flags.eternal).toBeUndefined();
});

test("T55: fallar o cancelar devuelve false y deja luchar sin mutar la partida", async () => {
  for (const answer of [1, 2, (call: ChoiceCall) => call.choices.length - 1]) {
    const run = setup({ [PROOF_FLAG]: 1 }, answer);
    const before = serialize(run.state);
    expect(await citeProof(run.api)).toBe(false);
    expect(run.battles()).toBe(0);
    expect(run.said.at(-1)?.who).toBe("gran-troll@alegria");
    expect(run.said.at(-1)?.text).toContain("El hilo es mío");
    expect(serialize(run.state)).toBe(before);
  }
});

test("T55: recargar y repetir no duplica recompensas ni decisiones posteriores", async () => {
  const run = setup({ [PROOF_FLAG]: 1 }, correct);
  expect(await citeProof(run.api)).toBe(true);
  const snapshot = serialize(run.state);

  const restored = parseSave(snapshot);
  if (!restored) throw new Error("No se pudo recargar la partida");
  const reloaded = setup({}, correct, restored);
  const before = serialize(reloaded.state);
  expect(await citeProof(reloaded.api)).toBe(true);
  expect(serialize(reloaded.state)).toBe(before);
  expect(reloaded.state.karma).toBe(run.state.karma);
  expect(reloaded.state.items).toEqual(run.state.items);
  expect(reloaded.state.flags.timeline).toBeUndefined();
  expect(reloaded.state.flags["timeline-pending"]).toBeUndefined();
  expect(reloaded.state.flags["lan-boss"]).toBeUndefined();
  expect(reloaded.battles()).toBe(0);
});
