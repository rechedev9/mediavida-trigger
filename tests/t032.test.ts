import { expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { newGame } from "../src/game/state";
import {
  RELAY_FLAG,
  RELAY_ORDER,
  RELAY_SYMBOLS,
  relay,
  relayClueText,
  relaySymbolLabel,
  type RelaySymbolId,
} from "../src/game/tactics/relay";

type ChoiceCall = { who: string | null; text: string; choices: string[]; preselect?: number };

type HarnessOptions = {
  map: string;
  flags?: Record<string, number>;
  answer?: (call: ChoiceCall, index: number) => number;
};

function harness({ map, flags = {}, answer }: HarnessOptions) {
  const state = newGame();
  state.map = map;
  state.flags = { ...flags };
  const said: { who: string | null; text: string }[] = [];
  const choices: ChoiceCall[] = [];
  const effects = { flash: 0, shake: 0, wait: 0, sfx: 0 };
  const flagsDuringChoice: (number | undefined)[] = [];

  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      said.push({ who, text });
    },
    choose: async (call) => {
      const index = choices.length;
      choices.push(call);
      flagsDuringChoice.push(state.flags[RELAY_FLAG]);
      return answer ? answer(call, index) : 0;
    },
    wait: async () => {
      effects.wait++;
    },
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {
      effects.flash++;
    },
    shake: () => {
      effects.shake++;
    },
    music: () => {},
    sfx: () => {
      effects.sfx++;
    },
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: async () => {},
    give: async () => {},
    battle: async () => true,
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

  return { api, state, said, choices, effects, flagsDuringChoice };
}

function pick(answer: (call: ChoiceCall, index: number) => number) {
  return (call: ChoiceCall, index: number) => answer(call, index);
}

function optionFor(call: ChoiceCall, id: RelaySymbolId): number {
  const label = relaySymbolLabel(id);
  const index = call.choices.indexOf(label);
  if (index < 0) throw new Error(`Falta la opción ${label}`);
  return index;
}

test("los tres símbolos son distintos, usan glifos ASCII y el orden usa cada uno una vez", () => {
  expect(RELAY_SYMBOLS).toHaveLength(3);
  expect(new Set(RELAY_SYMBOLS.map((s) => s.id)).size).toBe(3);
  expect(new Set(RELAY_SYMBOLS.map((s) => s.name)).size).toBe(3);
  for (const symbol of RELAY_SYMBOLS) {
    expect(symbol.name.length).toBeGreaterThan(0);
    expect(symbol.glyph).toMatch(/^[\x20-\x7e]+$/);
    expect(symbol.glyph).not.toMatch(/#[0-9a-f]{3,6}/i);
  }
  expect([...RELAY_ORDER].toSorted()).toEqual(RELAY_SYMBOLS.map((s) => s.id).toSorted());

  const clue = relayClueText();
  const positions = RELAY_ORDER.map((id) => clue.indexOf(relaySymbolLabel(id)));
  expect(positions.every((p) => p >= 0)).toBe(true);
  expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  expect(clue).not.toMatch(/#[0-9a-f]{3,6}/i);
  expect(clue.includes("\x1b[")).toBe(false);
});

test("en la LAN muestra la pista consultable sin color, animación ni activar el repetidor", async () => {
  const h = harness({ map: "lan" });
  await relay(h.api);

  expect(h.said).toHaveLength(1);
  expect(h.said[0]).toEqual({ who: null, text: relayClueText() });
  expect(h.choices).toHaveLength(0);
  expect(h.state.flags[RELAY_FLAG]).toBeUndefined();
  expect(h.effects).toEqual({ flash: 0, shake: 0, wait: 0, sfx: 0 });

  // La pista se puede volver a consultar las veces que haga falta.
  await relay(h.api);
  expect(h.said).toHaveLength(2);
  expect(h.said[1]?.text).toBe(relayClueText());
});

test("en 2036 acertar el orden activa tactical-relay una sola vez y sin animaciones", async () => {
  const h = harness({
    map: "futuro",
    answer: pick((call, index) => optionFor(call, RELAY_ORDER[index] ?? RELAY_ORDER[0])),
  });
  await relay(h.api);

  expect(h.choices).toHaveLength(3);
  expect(h.state.flags[RELAY_FLAG]).toBe(1);
  expect(h.flagsDuringChoice).toEqual([undefined, undefined, undefined]);
  expect(h.said.some((line) => line.text.includes("enlazado"))).toBe(true);
  expect(h.effects).toEqual({ flash: 0, shake: 0, wait: 0, sfx: 0 });

  const saidBefore = h.said.length;
  await relay(h.api);
  expect(h.choices).toHaveLength(3);
  expect(h.said).toHaveLength(saidBefore);
  expect(h.state.flags[RELAY_FLAG]).toBe(1);
});

test("fallar reinicia la secuencia, no activa la bandera y permite reintentar hasta acertar", async () => {
  const wrongAtStart = RELAY_ORDER[1];
  const wrongAtSecond = RELAY_ORDER[0];
  const plan: RelaySymbolId[] = [
    wrongAtStart,
    RELAY_ORDER[0],
    wrongAtSecond,
    RELAY_ORDER[0],
    RELAY_ORDER[1],
    RELAY_ORDER[2],
  ];
  const h = harness({
    map: "futuro",
    answer: pick((call, index) => optionFor(call, plan[index] ?? RELAY_ORDER[0])),
  });
  await relay(h.api);

  expect(h.choices).toHaveLength(6);
  expect(h.flagsDuringChoice).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(h.choices[1]?.text).toContain("1/3");
  expect(h.choices[2]?.text).toContain("2/3");
  expect(h.choices[3]?.text).toContain("1/3");
  expect(h.said.filter((line) => line.text.includes("rechaza")).length).toBe(2);
  expect(h.state.flags[RELAY_FLAG]).toBe(1);
});

test("omitir conserva la ruta viable y se puede volver a intentar más tarde", async () => {
  const skip = harness({
    map: "futuro",
    answer: pick((call) => call.choices.length - 1),
  });
  await relay(skip.api);

  expect(skip.choices).toHaveLength(1);
  expect(skip.choices[0]?.choices.at(-1)).toContain("Omitir");
  expect(skip.state.flags[RELAY_FLAG]).toBeUndefined();
  expect(skip.said.some((line) => line.text.includes("otra forma"))).toBe(true);

  // Cancelar el selector equivale a la última opción; no deja el puzle bloqueado.
  const cancel = harness({ map: "futuro", answer: pick((call) => call.choices.length - 1) });
  await relay(cancel.api);
  expect(cancel.state.flags[RELAY_FLAG]).toBeUndefined();

  const retry = harness({
    map: "futuro",
    answer: pick((call, index) => optionFor(call, RELAY_ORDER[index] ?? RELAY_ORDER[0])),
  });
  await relay(retry.api);
  expect(retry.state.flags[RELAY_FLAG]).toBe(1);
});

test("consultar la pista durante el puzle no gasta intentos ni cambia el progreso", async () => {
  const h = harness({
    map: "futuro",
    answer: pick((call, index) => {
      if (index === 0) {
        const clue = call.choices.findIndex((choice) => choice.includes("Consultar la pista"));
        if (clue < 0) throw new Error("Falta la opción de consultar la pista");
        return clue;
      }
      const step = index - 1;
      return optionFor(call, RELAY_ORDER[step] ?? RELAY_ORDER[0]);
    }),
  });
  await relay(h.api);

  expect(h.choices).toHaveLength(4);
  expect(h.choices.map((c) => c.text.match(/\((\d)\/3\)/)?.[1])).toEqual(["1", "1", "2", "3"]);
  expect(h.said.filter((line) => line.text === relayClueText())).toHaveLength(1);
  expect(h.said.some((line) => line.text.includes("rechaza"))).toBe(false);
  expect(h.state.flags[RELAY_FLAG]).toBe(1);
});

test("fuera de la LAN y el futuro no hace nada", async () => {
  const h = harness({ map: "plaza" });
  await relay(h.api);
  expect(h.said).toHaveLength(0);
  expect(h.choices).toHaveLength(0);
  expect(h.state.flags[RELAY_FLAG]).toBeUndefined();
});
