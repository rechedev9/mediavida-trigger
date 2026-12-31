import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import { decide, timeline } from "../src/data/timeline";
import { FieldScene } from "../src/game/field";
import { addItem } from "../src/game/inventory";
import { type GameState, joinParty, parseSave, serialize } from "../src/game/state";
import { SAVE_AFTER_GRAN_TROLL } from "./fixtures/temporal";

const lan = mapDef("lan");
const mafia = mapDef("mafia");
const oro = mapDef("oro");

function load(text: string) {
  const state = parseSave(text);
  if (!state) throw new Error("No se pudo recargar la partida de prueba");
  return state;
}

function runner(state: GameState, answers: string[] = []) {
  const lines: string[] = [];
  const sounds: string[] = [];
  const api = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(who: string | null, text: string) {
      lines.push(`${who ?? ""}: ${text}`);
    }
    override async choose({ choices }: { choices: string[] }) {
      const answer = answers.shift();
      if (!answer) throw new Error(`Elección inesperada: ${choices.join(", ")}`);
      expect(choices).toContain(answer);
      return choices.indexOf(answer);
    }
    override async flash() {}
    override sfx(id: string) {
      sounds.push(id);
    }
    override async join(id: string) {
      joinParty(state, id);
    }
  })();
  return { api, lines, sounds, done: () => expect(answers).toHaveLength(0) };
}

function npcTalk(map: MapDef, id: string, api: FieldScene) {
  const script = map.npcs.find((npc) => npc.id === id)?.talk;
  if (!script) throw new Error(`Falta el diálogo de ${id}`);
  return script(api);
}

function banhammer(api: FieldScene) {
  const after = mafia.spawns.find((spawn) => spawn.id === "boss")?.after;
  if (!after) throw new Error("Falta la escena del Banhammer");
  return after(api);
}

for (const mystee of [false, true]) {
  for (const first of ["registro", "pieza"] as const) {
    test(`Copia ${mystee ? "con" : "sin"} Mystee, primero ${first}: disquete, instalación y recarga`, async () => {
      const state = load(SAVE_AFTER_GRAN_TROLL);
      if (mystee) {
        const recruit = runner(state);
        await npcTalk(lan, "mystee", recruit.api);
        recruit.done();
        expect(state.flags.mystee).toBe(1);
        expect(state.order).toContain("mystee");
      }

      const choice = runner(state, ["Guardar una copia", "Confirmar"]);
      await decide(choice.api);
      choice.done();
      expect(timeline(state)).toBe("copy");
      expect(state.flags.timeline).toBe(3);
      expect(choice.lines.join(" ")).toContain("disquete");

      if (first === "registro") {
        const hda = runner(state);
        await npcTalk(oro, "hda", hda.api);
        hda.done();
        expect(hda.lines[0]).toContain("disquete");
        expect(hda.lines[0]).not.toContain("mystee");
        expect(hda.lines.join(" ")).toContain("Llevad este registro");
        expect(hda.lines.join(" ")).not.toContain("mystee");
        expect(hda.sounds).toEqual(["save"]);
        expect(state.flags.record).toBe(1);

        const repeat = runner(state);
        const before = serialize(state);
        await npcTalk(oro, "hda", repeat.api);
        repeat.done();
        expect(repeat.lines.join(" ")).toContain("Llevad este registro");
        expect(repeat.sounds).toHaveLength(0);
        expect(serialize(state)).toBe(before);

        const boss = runner(state);
        await banhammer(boss.api);
        boss.done();
        expect(boss.lines.join(" ")).toContain("Ya habéis hablado con hda");
        addItem(state, "maquina-bump");
      } else {
        const boss = runner(state);
        await banhammer(boss.api);
        boss.done();
        expect(boss.lines.join(" ")).toContain("Aún no habéis hablado con hda");
        addItem(state, "maquina-bump");

        const hda = runner(state);
        await npcTalk(oro, "hda", hda.api);
        hda.done();
        expect(hda.lines[0]).toContain("disquete");
        expect(hda.lines[0]).not.toContain("mystee");
        expect(hda.lines.join(" ")).toContain("Llevad este registro");
        expect(hda.lines.join(" ")).not.toContain("mystee");
        expect(hda.sounds).toEqual(["save"]);
        expect(state.flags.record).toBe(1);
      }

      expect(state.items["maquina-bump"]).toBe(1);
      expect(state.flags.repaired).toBeUndefined();
      const install = runner(state, ["Instalar la pieza"]);
      await npcTalk(lan, "viejo-mod", install.api);
      install.done();
      expect(state.flags.repaired).toBe(1);
      expect(state.flags.record).toBe(1);
      expect(state.items["maquina-bump"]).toBeUndefined();
      expect(install.sounds).toEqual(["portal"]);
      expect(install.lines.join(" ")).toContain("terminal");

      const saved = load(serialize(state));
      expect(timeline(saved)).toBe("copy");
      expect(saved.flags.timeline).toBe(3);
      expect(saved.flags.record).toBe(1);
      expect(saved.flags.repaired).toBe(1);
      expect(saved.flags.mystee).toBe(mystee ? 1 : undefined);
      expect(saved.order.includes("mystee")).toBe(mystee);
      expect(saved.items["maquina-bump"]).toBeUndefined();

      const afterHda = runner(saved);
      await npcTalk(oro, "hda", afterHda.api);
      afterHda.done();
      expect(afterHda.lines.join(" ")).toContain("Ya llega la señal");
      expect(afterHda.sounds).toHaveLength(0);
      expect(saved.flags.record).toBe(1);

      const afterMod = runner(saved);
      const snapshot = serialize(saved);
      await npcTalk(lan, "viejo-mod", afterMod.api);
      afterMod.done();
      expect(afterMod.lines.join(" ")).toContain("terminal inferior izquierda");
      expect(afterMod.sounds).toHaveLength(0);
      expect(serialize(saved)).toBe(snapshot);
    });
  }
}
