import { expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { newGame, serialize } from "../src/game/state";
import { parley } from "../src/game/tactics/parley";

function unexpected(): never {
  throw new Error("Acción inesperada durante la parley");
}

type ChoiceCall = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number | undefined;
};

function fakeApi(answer: (call: ChoiceCall, callIndex: number) => number, hasProof: boolean) {
  const calls: ChoiceCall[] = [];
  const said: { who: string | null; text: string }[] = [];
  const state = newGame();
  if (hasProof) state.flags["lan-proof"] = 1;
  const api: ScriptApi = {
    state,
    choose: async (o) => {
      const call = { who: o.who, text: o.text, choices: [...o.choices], preselect: o.preselect };
      calls.push(call);
      return answer(call, calls.length - 1);
    },
    fadeOut: unexpected,
    fadeIn: unexpected,
    flash: unexpected,
    music: unexpected,
    sfx: unexpected,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: unexpected,
    join: unexpected,
    give: unexpected,
    battle: unexpected,
    warp: unexpected,
    npcWalk: unexpected,
    npcFace: unexpected,
    npcShow: unexpected,
    npcPlace: unexpected,
    playerWalk: unexpected,
    playerFace: unexpected,
    healParty: unexpected,
    shop: unexpected,
    saveMenu: unexpected,
    ending: unexpected,
    shake: unexpected,
    wait: unexpected,
    async say(who, text) {
      said.push({ who, text });
    },
  };
  return { api, calls, said, state };
}

test("sin prueba permite investigar antes de luchar o retirarse", async () => {
  for (const [index, expected] of [
    [0, "fight"],
    [1, "leave"],
    [2, "leave"],
  ] as const) {
    const { api, calls, said } = fakeApi(() => index, false);
    expect(await parley(api)).toBe(expected);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.choices).toEqual(["Luchar ahora", "Buscar el registro", "Retirarse"]);
    expect(said).toHaveLength(index === 1 ? 3 : 2);
    expect(said[0]?.who).toBe("gran-troll");
  }
});

test("cancelar elige retirarse, nunca una respuesta irreversible", async () => {
  for (const hasProof of [false, true]) {
    const { api, calls, said } = fakeApi((call) => call.choices.length - 1, hasProof);
    expect(await parley(api)).toBe("leave");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.choices.at(-1)).toBe("Retirarse");
    expect(calls[0]?.preselect).toBe((calls[0]?.choices.length ?? 0) - 1);
    expect(said.some((line) => line.who === "tute07011988")).toBe(false);
  }
});

test("con prueba aparece la réplica para presentarla y devuelve deal", async () => {
  const { api, calls, said, state } = fakeApi((_, callIndex) => (callIndex === 0 ? 1 : 0), true);
  const before = serialize(state);
  expect(await parley(api)).toBe("deal");
  expect(calls).toHaveLength(2);
  expect(calls[0]?.choices).toEqual(["Luchar ahora", "Presentar la prueba", "Retirarse"]);
  expect(calls[0]?.preselect).toBe(2);
  expect(calls[1]?.choices[0]).toBe("Citar el registro: lo abrió otro");
  expect(said.some((line) => line.who === "tute07011988")).toBe(true);
  expect(said.at(-1)?.text).toContain("se aparta del escenario sin pelear");
  expect(serialize(state)).toBe(before);
});

test("si la cita falla se puede seguir luchando o retirándose sin salir herido", async () => {
  const { api, calls, said, state } = fakeApi(
    (_, callIndex) => (callIndex === 0 ? 1 : callIndex === 1 ? 1 : 0),
    true,
  );
  const before = serialize(state);
  expect(await parley(api)).toBe("fight");
  expect(calls).toHaveLength(3);
  expect(calls[1]?.choices).toHaveLength(3);
  expect(calls[2]?.choices).toEqual(["Luchar ahora", "Retirarse"]);
  expect(calls[2]?.preselect).toBe(1);
  expect(said.at(-1)?.who).toBe("gran-troll@alegria");
  expect(said.at(-1)?.text).toContain("El hilo es mío");
  expect(serialize(state)).toBe(before);
});

test("entrar en combate conserva el estado del grupo y no inicia ni duplica el encuentro", async () => {
  const { api, state, calls, said } = fakeApi(() => 0, true);
  state.members.novato = { id: "novato", level: 1, xp: 0, hp: 7, mp: 2 };
  state.order.push("stiles");
  state.members.stiles = { id: "stiles", level: 3, xp: 4, hp: 11, mp: 5 };
  state.flags["lan-intro"] = 1;
  const before = serialize(state);

  expect(await parley(api)).toBe("fight");
  expect(calls).toHaveLength(1);
  expect(calls[0]?.choices).toEqual(["Luchar ahora", "Presentar la prueba", "Retirarse"]);
  expect(said.some((line) => line.who === "tute07011988")).toBe(false);
  expect(serialize(state)).toBe(before);
});
