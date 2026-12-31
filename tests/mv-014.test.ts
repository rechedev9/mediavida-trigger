import { expect, test } from "bun:test";
import { oro } from "../src/data/maps/oro";
import { FieldScene } from "../src/game/field";
import { newGame } from "../src/game/state";

function visit(route: "trace" | "copy") {
  const state = newGame();
  state.flags.timeline = route === "trace" ? 4 : 3;
  const lines: string[] = [];
  const sounds: string[] = [];
  const answers: string[] = [];
  const scene = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(who: string | null, text: string) {
      lines.push(`${who}: ${text}`);
    }
    override sfx(id: string) {
      sounds.push(id);
    }
    override async choose({ choices }: { choices: string[] }) {
      expect(state.flags.record).toBeUndefined();
      expect(choices.at(-1)).toBe("Volver");
      const answer = answers.shift();
      if (!answer || !choices.includes(answer)) throw new Error("Elección inesperada");
      return choices.indexOf(answer);
    }
  })();
  async function talk(...choices: string[]) {
    answers.push(...choices);
    const hda = oro.npcs.find((npc) => npc.id === "hda");
    if (!hda?.talk) throw new Error("Falta hda");
    await hda.talk(scene);
    expect(answers).toHaveLength(0);
  }
  return { state, lines, sounds, talk };
}

test("Mystee da pistas y permite cancelar, volver y reintentar sin duplicar el registro", async () => {
  const { state, lines, sounds, talk } = visit("trace");
  await talk("PC 06", "Volver");
  expect(lines.at(-1)).toMatch(/^mystee: .*siguiente/);
  expect(state.flags.record).toBeUndefined();
  expect(sounds).toHaveLength(0);
  state.flags["oro-boss"] = 1;
  await talk("PC 08", "PC 07");
  expect(lines).toContainEqual(expect.stringMatching(/^mystee: .*entre el 06 y el 08/));
  expect(state.flags.record).toBe(1);
  await talk();
  expect(sounds).toEqual(["save"]);
});

test("Copia obtiene el registro del disquete sin selector ni Banhammer", async () => {
  const { state, lines, sounds, talk } = visit("copy");
  await talk();
  expect(lines[0]).toContain("disquete");
  expect(state.flags.record).toBe(1);
  expect(sounds).toEqual(["save"]);
});
