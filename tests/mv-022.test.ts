import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import type { ScriptApi } from "../src/game/script-api";
import { flag, type GameState, newGame, parseSave, serialize, setFlag } from "../src/game/state";

function apiFor(state: GameState, answers: string[] = []) {
  const lines: string[] = [];
  const api: ScriptApi = {
    state,
    say: async (_who, text) => {
      lines.push(text);
    },
    choose: async ({ choices }) => {
      const answer = answers.shift();
      if (!answer) throw new Error(`Elección inesperada: ${choices.join(", ")}`);
      expect(choices).toContain(answer);
      return choices.indexOf(answer);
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
  return { api, lines, rest: () => expect(answers).toHaveLength(0) };
}

async function talk(state: GameState, map: MapDef, id: string, ...answers: string[]) {
  const npc = map.npcs.find((n) => n.id === id);
  if (!npc?.talk) throw new Error(`Falta ${map.id}/${id}`);
  const run = apiFor(state, answers);
  await npc.talk(run.api);
  run.rest();
  return run.lines.join(" ");
}

async function helpJastro(state: GameState) {
  await talk(state, mapDef("oro"), "jastro", "Pasar lista");
  expect(state.flags["lista-jastro"]).toBe(1);
  expect(state.flags.relay).toBeUndefined();
  await talk(state, mapDef("oro"), "kaos");
  await talk(state, mapDef("oro"), "hda");
  expect(state.flags["firma-kaos"]).toBe(1);
  expect(state.flags["firma-hda"]).toBe(1);
  expect(state.flags.relay).toBeUndefined();
  await talk(state, mapDef("oro"), "jastro");
  expect(state.flags.relay).toBe(1);
}

test("Jastro obtiene dos firmas y activa el relay; 2036 reconoce a los firmantes", async () => {
  const state = newGame();
  state.flags.timeline = 2;
  await helpJastro(state);
  const loaded = parseSave(serialize(state));
  if (!loaded) throw new Error("No se pudo recargar la partida");
  expect(loaded.flags.relay).toBe(1);
  loaded.flags["futuro-intro"] = 1;

  const xboss = await talk(loaded, mapDef("futuro"), "xboss");
  expect(xboss).toContain("Reconozco las firmas de Jastro");
  expect(xboss).toContain("Kaos y hda");
  expect(xboss).not.toContain("¿Humanos?");

  const saved = await talk(loaded, mapDef("futuro"), "futuro-1");
  expect(saved).toContain("Kaos y hda firmaron por mí");
  expect(saved).toContain("Gracias por salvarme");

  const onEnter = mapDef("futuro").onEnter;
  if (!onEnter) throw new Error("Falta la introducción de futuro");
  const enter = apiFor(loaded);
  await onEnter(enter.api);
  expect(enter.lines).toHaveLength(0);
});

test("Sin ayudar a Jastro, 2036 no reconoce firmas", async () => {
  for (const flags of [{}, { relay: 1 }, { "firma-kaos": 1, "firma-hda": 1 }]) {
    const state = newGame();
    state.flags.timeline = 2;
    Object.assign(state.flags, flags);
    state.flags["futuro-intro"] = 1;
    expect(await talk(state, mapDef("futuro"), "xboss")).toContain("¿Humanos?");
    expect(await talk(state, mapDef("futuro"), "futuro-1")).not.toContain("Gracias por salvarme");
  }
});

test("Tras reparar, la señal se reconoce aunque la introducción ya se haya visto", async () => {
  const state = newGame();
  state.flags.timeline = 2;
  await helpJastro(state);
  state.flags.repaired = 1;
  state.flags["futuro-intro"] = 1;

  const xboss = await talk(state, mapDef("futuro"), "xboss");
  expect(xboss).toContain("Reconozco las firmas de Jastro");
  expect(xboss).toContain("canal con la LAN");
  expect(xboss).toContain("terminal inferior izquierda");

  const witness = await talk(state, mapDef("futuro"), "futuro-2");
  expect(witness).toContain("escribiendo desde la LAN");

  const onEnter = mapDef("futuro").onEnter;
  if (!onEnter) throw new Error("Falta la introducción de futuro");
  const enter = apiFor(state);
  await onEnter(enter.api);
  expect(enter.lines).toHaveLength(0);

  const freshRepaired = newGame();
  freshRepaired.flags.timeline = 4;
  freshRepaired.flags.repaired = 1;
  const fresh = apiFor(freshRepaired);
  await onEnter(fresh.api);
  expect(fresh.lines.join(" ")).toContain("señal de la LAN sigue viva");
});

test("En la ruta de cierre no aparecen firmas ni señal", async () => {
  const state = newGame();
  state.flags.timeline = 1;
  state.flags.relay = 1;
  state.flags["firma-kaos"] = 1;
  state.flags["firma-hda"] = 1;
  state.flags.repaired = 1;
  state.flags["futuro-intro"] = 1;
  const xboss = await talk(state, mapDef("futuro"), "xboss");
  expect(xboss).toContain("Cerrasteis el hilo");
  expect(xboss).not.toContain("Reconozco las firmas");
  expect(xboss).not.toContain("terminal inferior izquierda");
  expect(await talk(state, mapDef("futuro"), "futuro-1")).not.toContain("Gracias por salvarme");
  expect(await talk(state, mapDef("futuro"), "futuro-2")).not.toContain("LAN");
});
