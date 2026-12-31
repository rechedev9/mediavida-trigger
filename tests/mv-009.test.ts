import { expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import { campaignMap, timeline } from "../src/data/timeline";
import { FieldScene } from "../src/game/field";
import { type GameState, flag, joinParty, newGame, parseSave, serialize } from "../src/game/state";
import { SAVE_AFTER_GRAN_TROLL, SAVE_IN_NUCLEO } from "./fixtures/temporal";

function load(text: string) {
  const state = parseSave(text);
  if (!state) throw new Error("Partida ilegible");
  return state;
}

function scene(state: GameState, ...answers: string[]) {
  return new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say() {}
    override async flash() {}
    override sfx() {}
    override async join(id: string) {
      joinParty(state, id);
    }
    override async choose({ choices }: { choices: string[] }) {
      const answer = answers.shift();
      if (!answer) throw new Error(`Elección inesperada: ${choices.join(", ")}`);
      expect(choices).toContain(answer);
      // DialogueScene resuelve Cancelar con la última opción.
      if (answer === "Volver" || answer === "Decidir después") {
        expect(choices.at(-1)).toBe(answer);
        return choices.length - 1;
      }
      return choices.indexOf(answer);
    }
  })();
}

function canLeave(state: GameState) {
  const exit = campaignMap(lan, state).warps.find((w) => w.to === "fin");
  if (!exit) throw new Error("Falta la salida de la LAN");
  return !exit.requires || !!flag(state, exit.requires);
}

function talk(id: string, api: FieldScene) {
  const script = campaignMap(lan, api.state).npcs.find((npc) => npc.id === id)?.talk;
  if (!script) throw new Error(`Falta el diálogo de ${id}`);
  return script(api);
}

test("aplazar, guardar, reclutar a Mystee y confirmar con el Viejo Mod", async () => {
  const state = newGame();
  state.map = "lan";
  expect(canLeave(state)).toBe(false);
  const after = lan.spawns.find((spawn) => spawn.id === "boss")?.after;
  if (!after) throw new Error("Falta la escena del Gran Troll");
  await after(scene(state, "Decidir después"));
  expect(state.flags["lan-boss"]).toBe(1);
  expect(state.flags["timeline-pending"]).toBe(1);
  expect(canLeave(state)).toBe(false);

  const saved = load(serialize(state));
  expect(canLeave(saved)).toBe(false);
  await talk("mystee", scene(saved));
  expect(saved.order).toContain("mystee");
  await talk("viejo-mod", scene(saved, "Investigar con Mystee", "Volver", "Decidir después"));
  expect(saved.flags.timeline).toBeUndefined();
  expect(canLeave(saved)).toBe(false);

  await talk("viejo-mod", scene(saved, "Investigar con Mystee", "Confirmar"));
  expect(timeline(saved)).toBe("trace");
  expect(flag(saved, "timeline-pending")).toBe(0);
  expect(canLeave(saved)).toBe(true);
  await talk("viejo-mod", scene(load(serialize(saved))));
});

for (const text of [SAVE_AFTER_GRAN_TROLL, SAVE_IN_NUCLEO]) {
  test(`campaña anterior desde ${load(text).map}: el Mod mantiene la salida y el progreso`, async () => {
    const state = load(text);
    state.map = "lan";
    const before = serialize(state);
    expect(canLeave(state)).toBe(true);
    await talk("viejo-mod", scene(state));
    expect(serialize(state)).toBe(before);
    expect(canLeave(state)).toBe(true);
  });
}
