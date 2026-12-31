import { describe, expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { cueva } from "../src/data/maps/cueva";
import { fin } from "../src/data/maps/fin";
import type { ScriptApi } from "../src/game/script-api";
import { addItem } from "../src/game/inventory";
import { flag, type GameState, newGame, setFlag } from "../src/game/state";

function npcTalk(map: MapDef, id: string) {
  const npc = map.npcs.find((n) => n.id === id);
  if (!npc?.talk) throw new Error(`Missing talk script for ${map.id}/${id}`);
  return npc.talk;
}

const finTalk = npcTalk(fin, "viejo-mod");
const cuevaTalk = npcTalk(cueva, "viejo-mod");

function stateWith(flags: Record<string, number>, items: string[] = []): GameState {
  const state = newGame();
  for (const [name, value] of Object.entries(flags)) setFlag(state, name, value);
  for (const item of items) addItem(state, item);
  return state;
}

async function talk(script: (api: ScriptApi) => Promise<void>, state: GameState, choice = 1) {
  const said: string[] = [];
  const choices: { text: string; choices: string[] }[] = [];
  const warped: { map: string; x: number; y: number; dir?: string }[] = [];
  const api: ScriptApi = {
    state,
    say: async (_who, text) => {
      said.push(text);
    },
    choose: async ({ text, choices: options }) => {
      choices.push({ text, choices: options });
      return choice;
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
    warp: async (o) => {
      warped.push(o);
    },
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
  await script(api);
  return { said: said.join("\n"), choices, warped };
}

describe("MV-015 pistas del Viejo Mod", () => {
  test("El Fin del Hilo distingue guardiana desconectada, registro, pieza y reparación", async () => {
    const closed = await talk(finTalk, stateWith({ timeline: 1, "oro-boss": 1 }));
    expect(closed.said).toContain("guardiana está desconectada");
    expect(closed.said).toContain("xBoSS");
    expect(closed.said).toContain("Núcleo");
    expect(closed.said).not.toContain("cueva");
    expect(closed.said).not.toContain("IA Suprema");

    const closedEarly = await talk(finTalk, stateWith({ timeline: 1 }));
    expect(closedEarly.said).toContain("guardiana está desconectada");
    expect(closedEarly.said).toContain("2011");
    expect(closedEarly.said).not.toContain("cueva");

    const record = await talk(finTalk, stateWith({ timeline: 3, "oro-boss": 1 }));
    expect(record.said).toContain("registro de hda");
    expect(record.said).toContain("2011");
    expect(record.said).not.toContain("Falta la pieza");

    const piece = await talk(finTalk, stateWith({ timeline: 4, "oro-boss": 1, record: 1 }));
    expect(piece.said).toContain("Falta la pieza");
    expect(piece.said).toContain("Banhammer");

    const repaired = await talk(
      finTalk,
      stateWith({ timeline: 3, "oro-boss": 1, "ia-boss": 1, record: 1, repaired: 1 }),
    );
    expect(repaired.said).toContain("reparado");
    expect(repaired.said).toContain("terminal");
    expect(repaired.said).toContain("abajo a la izquierda");
    expect(repaired.said).not.toContain("Falta la pieza");

    expect(new Set([closed.said, record.said, piece.said, repaired.said]).size).toBe(4);
  });

  test("El Fin del Hilo no manda a la cueva en la ruta de cierre y sí en las demás", async () => {
    const open = await talk(finTalk, stateWith({ timeline: 2, "oro-boss": 1 }));
    expect(open.said).toContain("IA Suprema");
    expect(open.said).toContain("2036");

    const openReady = await talk(finTalk, stateWith({ timeline: 2, "oro-boss": 1, "ia-boss": 1 }));
    expect(openReady.said).toContain("cueva");
  });

  test("Las Alcantarillas distinguen registro y pieza pendientes, y reparación terminada", async () => {
    const record = await talk(cuevaTalk, stateWith({ timeline: 3, "ia-boss": 1 }));
    expect(record.said).toContain("registro de hda");
    expect(record.said).toContain("2011");
    expect(record.said).not.toContain("Falta la pieza");

    const piece = await talk(cuevaTalk, stateWith({ timeline: 4, "ia-boss": 1, record: 1 }));
    expect(piece.said).toContain("Falta la pieza");
    expect(piece.said).toContain("Banhammer");

    const ready = await talk(
      cuevaTalk,
      stateWith({ timeline: 3, "ia-boss": 1, record: 1 }, ["maquina-bump"]),
    );
    expect(ready.said).toContain("Tenéis el registro y la pieza");

    const repaired = await talk(
      cuevaTalk,
      stateWith({ timeline: 3, "ia-boss": 1, record: 1, repaired: 1 }),
    );
    expect(repaired.said).toContain("reparado");
    expect(repaired.said).toContain("terminal");
    expect(repaired.said).toContain("abajo a la izquierda");

    const closed = await talk(cuevaTalk, stateWith({ timeline: 1, "ia-boss": 1 }));
    expect(closed.said).toContain("guardiana está desconectada");
    expect(closed.said).toContain("xBoSS");
    expect(closed.said).not.toContain("cueva");

    expect(new Set([record.said, piece.said, ready.said, repaired.said, closed.said]).size).toBe(5);
  });

  test("La cueva no anuncia un punto sin retorno inexistente y permite volver", async () => {
    const stay = await talk(cuevaTalk, stateWith({ timeline: 2, "ia-boss": 1 }), 1);
    expect(stay.said).not.toContain("vuelta atrás");
    expect(stay.choices[0]?.text).toContain("Podéis volver y guardar");
    expect(stay.choices[0]?.choices).toEqual(["Entrar", "Todavía no"]);
    expect(stay.warped).toEqual([]);

    const enter = await talk(cuevaTalk, stateWith({ timeline: 2, "ia-boss": 1 }), 0);
    expect(enter.warped).toEqual([{ map: "nucleo", x: 10, y: 12, dir: "up" }]);
  });
});
