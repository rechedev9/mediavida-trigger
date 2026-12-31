import { expect, test } from "bun:test";
import { type GameState, newGame, parseSave, serialize } from "../src/game/state";
import { oro } from "../src/data/maps/oro";
import { FieldScene } from "../src/game/field";

async function talk(state: GameState, id: string, answer?: string) {
  const lines: string[] = [];
  const api = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(_who: string | null, text: string) {
      lines.push(text);
    }
    override async choose({ choices }: { choices: string[] }) {
      if (!answer || !choices.includes(answer))
        throw new Error(`Elección inesperada: ${choices.join(", ")}`);
      return choices.indexOf(answer);
    }
    override sfx() {}
  })();
  const script = oro.npcs.find((n) => n.id === id)?.talk;
  if (!script) throw new Error(`Falta ${id}`);
  await script(api);
  return lines.join(" ");
}

for (const [first, second] of [
  ["kaos", "hda"],
  ["hda", "kaos"],
] as const) {
  test(`La lista sobrevive a la recarga tras firmar ${first}`, async () => {
    const state = newGame();
    state.flags.timeline = 2;
    state.map = "oro";
    const clue = await talk(state, "jastro", "Pasar lista");
    expect(clue).toMatch(/kaos.*mansión/i);
    expect(clue).toMatch(/hda.*este del puente/i);
    await talk(state, first);
    await talk(state, first);
    expect(state.flags[`firma-${first}`]).toBe(1);
    expect(state.flags[`firma-${second}`]).toBeUndefined();
    const loaded = parseSave(serialize(state));
    if (!loaded) throw new Error("No se pudo recargar la lista");
    expect((await talk(loaded, "jastro")).toLowerCase()).toContain(second);
    expect(loaded.flags.relay).toBeUndefined();
    loaded.flags["oro-boss"] = 1;
    expect(await talk(loaded, second)).toContain("Jastro");
    expect(loaded.flags[`firma-${second}`]).toBe(1);
    expect(loaded.flags.relay).toBeUndefined();
    await talk(loaded, "jastro");
    expect(loaded.flags.relay).toBe(1);
    expect(await talk(loaded, "jastro")).toContain("a salvo");
  });
}

test("Aplazar la lista mantiene los diálogos y permite aceptarla después", async () => {
  const state = newGame();
  state.flags.timeline = 2;
  await talk(state, "jastro", "Otro día");
  expect(await talk(state, "kaos")).toContain("Don_Verde");
  expect(await talk(state, "hda")).toContain("logs");
  expect(state.flags["lista-jastro"]).toBeUndefined();
  expect(state.flags["firma-kaos"]).toBeUndefined();
  expect(state.flags["firma-hda"]).toBeUndefined();
  expect(state.flags.relay).toBeUndefined();
  await talk(state, "jastro", "Pasar lista");
  expect(state.flags["lista-jastro"]).toBe(1);
});
