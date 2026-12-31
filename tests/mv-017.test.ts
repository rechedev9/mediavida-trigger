import { expect, test } from "bun:test";
import { visitLanMod } from "../src/data/timeline";
import { FieldScene } from "../src/game/field";
import { addItem } from "../src/game/inventory";
import { type GameState, parseSave, serialize } from "../src/game/state";
import { SAVE_AFTER_GRAN_TROLL } from "./fixtures/temporal";

const piece = "maquina-bump";

function load(save: string) {
  const state = parseSave(save);
  if (!state) throw new Error("No se pudo cargar la partida de prueba");
  return state;
}

async function visit(state: GameState, answer?: string) {
  const lines: string[] = [];
  const api = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(_who: string | null, text: string) {
      lines.push(text);
    }
    override async flash() {}
    override sfx() {}
    override async choose({ choices }: { choices: string[] }) {
      if (!answer) throw new Error("Instalación inesperada");
      expect(choices).toContain(answer);
      const index = choices.indexOf(answer);
      answer = undefined;
      return index;
    }
  })();
  await visitLanMod(api);
  expect(answer).toBeUndefined();
  return lines.join(" ");
}

for (const timeline of [3, 4]) {
  for (const first of ["registro", "pieza"]) {
    test(`Ruta ${timeline}, primero ${first}: cancelar, recargar e instalar una sola vez`, async () => {
      const state = load(SAVE_AFTER_GRAN_TROLL);
      state.flags.timeline = timeline;
      if (timeline === 4) state.flags.mystee = 1;
      const count = first === "pieza" ? 2 : 1;
      if (first === "registro") state.flags.record = 1;
      else addItem(state, piece, count);
      expect(await visit(state)).toContain(first === "registro" ? "Banhammer" : "hda");
      expect(state.flags.repaired).toBeUndefined();
      if (first === "registro") addItem(state, piece);
      else state.flags.record = 1;

      const before = serialize(state);
      await visit(state, "Esperar");
      expect(serialize(state)).toBe(before);
      const resumed = load(serialize(state));
      await visit(resumed, "Instalar la pieza");
      const repaired = load(serialize(resumed));
      expect(repaired.flags.repaired).toBe(1);
      expect(repaired.items[piece]).toBe(count === 2 ? 1 : undefined);
      const after = serialize(repaired);
      expect(await visit(repaired)).toContain("terminal");
      expect(serialize(repaired)).toBe(after);
    });
  }
}

test("Sin ruta, en cierre y en abierto no se instala la pieza", async () => {
  for (const timeline of [0, 1, 2]) {
    const state = load(SAVE_AFTER_GRAN_TROLL);
    if (timeline) state.flags.timeline = timeline;
    state.flags.record = 1;
    addItem(state, piece);
    const before = serialize(state);
    await visit(state);
    expect(serialize(state)).toBe(before);
  }
});
