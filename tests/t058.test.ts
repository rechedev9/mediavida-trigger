import { describe, expect, test } from "bun:test";
import type { ScriptApi } from "../src/game/script-api";
import { newGame, parseSave, serialize, type GameState } from "../src/game/state";
import {
  confrontLie,
  LIE_ADMITTED,
  LIE_DECLINED,
  LIE_DENIED,
  LIE_FLAG,
  LIE_TOLD,
  tellLie,
} from "../src/game/tactics/lie";

type Call =
  | { kind: "say"; who: string | null; text: string }
  | { kind: "choose"; who: string | null; text: string; choices: string[] };

function harness(state: GameState = newGame(), answers: number[] = [0]) {
  const calls: Call[] = [];
  const queue = [...answers];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      calls.push({ kind: "say", who, text });
    },
    choose: async (o) => {
      calls.push({ kind: "choose", who: o.who, text: o.text, choices: o.choices });
      return queue.length > 0 ? (queue.shift() ?? 0) : 0;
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
  return { api, state, calls, queue };
}

describe("T58 mentir y afrontar la contradicción", () => {
  test("tellLie registra la afirmación en 2005 y no se repite", async () => {
    const h = harness();
    await tellLie(h.api);
    expect(h.state.flags[LIE_FLAG]).toBe(LIE_TOLD);
    expect(h.calls[0]?.kind).toBe("say");
    const choice = h.calls.find((c) => c.kind === "choose");
    expect(choice?.kind === "choose" ? choice.choices.length : 0).toBeGreaterThanOrEqual(2);
    const afterFirst = h.calls.length;
    await tellLie(h.api);
    expect(h.calls.length).toBe(afterFirst);
  });

  test("cargar un guardado conserva lo dicho y permite la confrontación", async () => {
    const h = harness();
    await tellLie(h.api);
    const loaded = parseSave(serialize(h.state));
    if (!loaded) throw new Error("El guardado no es válido");
    const h2 = harness(loaded);
    expect(loaded.flags[LIE_FLAG]).toBe(LIE_TOLD);
    await confrontLie(h2.api);
    expect(h2.calls.some((c) => c.kind === "choose")).toBe(true);
    expect(loaded.flags[LIE_FLAG]).toBe(LIE_ADMITTED);
  });

  test("admitir la mentira repara por diálogo, cambia la reacción y no toca otras rutas", async () => {
    const h = harness();
    h.state.flags.timeline = 2;
    h.state.flags.relay = 1;
    await tellLie(h.api);
    const before = { ...h.state.flags };
    h.queue.push(0);
    await confrontLie(h.api);
    expect(h.state.flags[LIE_FLAG]).toBe(LIE_ADMITTED);
    expect(h.state.flags.timeline).toBe(2);
    expect(h.state.flags.relay).toBe(1);
    expect(Object.keys(h.state.flags).toSorted()).toEqual(
      [...new Set([...Object.keys(before), LIE_FLAG])].toSorted(),
    );
    const lines = h.calls.filter((c) => c.kind === "say").map((c) => c.text);
    expect(lines.some((t) => /sinceridad|perdona/i.test(t))).toBe(true);
    expect(lines.some((t) => /sigue su curso/i.test(t))).toBe(true);
    const afterConfront = h.calls.length;
    await confrontLie(h.api);
    expect(h.calls.length).toBe(afterConfront);
  });

  test("mantener la versión da otra reacción y tampoco cierra la campaña", async () => {
    const h = harness();
    await tellLie(h.api);
    h.queue.push(1);
    await confrontLie(h.api);
    expect(h.state.flags[LIE_FLAG]).toBe(LIE_DENIED);
    const lines = h.calls.filter((c) => c.kind === "say").map((c) => c.text);
    expect(lines.some((t) => /La lista dice otra cosa/i.test(t))).toBe(true);
    expect(lines.some((t) => /sin cerrarte ninguna puerta/i.test(t))).toBe(true);
    const afterConfront = h.calls.length;
    await confrontLie(h.api);
    await tellLie(h.api);
    expect(h.calls.length).toBe(afterConfront);
  });

  test("no mentir no deja nada que afrontar y evita repetir la escena", async () => {
    const h = harness();
    h.queue.length = 0;
    h.queue.push(1);
    await tellLie(h.api);
    expect(h.state.flags[LIE_FLAG]).toBe(LIE_DECLINED);
    const afterTell = h.calls.length;
    await tellLie(h.api);
    await confrontLie(h.api);
    expect(h.calls.length).toBe(afterTell);
  });

  test("confrontLie sin afirmación previa no hace nada", async () => {
    const h = harness();
    await confrontLie(h.api);
    expect(h.calls).toEqual([]);
    expect(h.state.flags[LIE_FLAG]).toBeUndefined();
  });
});
