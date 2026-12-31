import { expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import { mafia } from "../src/data/maps/mafia";
import { FieldScene } from "../src/game/field";
import { type GameState, newGame } from "../src/game/state";

const CLUE = "mystee: Yo estaba en el PC 06. El 07, justo al lado, estaba desenchufado.";

function scene(state: GameState, ...answers: string[]) {
  const lines: string[] = [];
  const api = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(who: string | null, text: string) {
      lines.push(`${who}: ${text}`);
    }
    override async flash() {}
    override sfx() {}
    override async choose({ choices }: { choices: string[] }) {
      const answer = answers.shift();
      if (!answer) throw new Error(`Elección inesperada: ${choices.join(", ")}`);
      expect(choices).toContain(answer);
      return choices.indexOf(answer);
    }
  })();
  return { api, lines, rest: () => expect(answers).toHaveLength(0) };
}

function lanTalk(id: string) {
  const script = lan.npcs.find((npc) => npc.id === id)?.talk;
  if (!script) throw new Error(`Falta el diálogo de ${id}`);
  return script;
}

async function granTroll(state: GameState, ...answers: string[]) {
  const after = lan.spawns.find((spawn) => spawn.id === "boss")?.after;
  if (!after) throw new Error("Falta la escena del Gran Troll");
  const run = scene(state, ...answers);
  await after(run.api);
  run.rest();
  return run.lines;
}

test("Mystee da la pista justo tras elegir Investigar y se puede volver a consultar", async () => {
  const state = newGame();
  state.flags.mystee = 1;
  const lines = await granTroll(state, "Investigar con Mystee", "Confirmar");
  expect(state.flags.timeline).toBe(4);
  expect(state.flags["pista-mystee"]).toBe(1);
  expect(lines.filter((line) => line === CLUE)).toHaveLength(1);
  expect(lines.indexOf(CLUE)).toBeGreaterThan(
    lines.findIndex((line) => line.includes("La puerta de abajo ya está abierta")),
  );

  const again = scene(state);
  await lanTalk("viejo-mod")(again.api);
  again.rest();
  expect(again.lines).toContain(CLUE);

  const twice = scene(state);
  await lanTalk("viejo-mod")(twice.api);
  twice.rest();
  expect(twice.lines).toContain(CLUE);
});

test("Elegir más tarde también entrega la pista al confirmar la investigación", async () => {
  const state = newGame();
  state.flags.mystee = 1;
  const deferred = await granTroll(state, "Decidir después");
  expect(state.flags.timeline).toBeUndefined();
  expect(state.flags["pista-mystee"]).toBeUndefined();
  expect(deferred).not.toContain(CLUE);

  const talk = scene(state, "Investigar con Mystee", "Confirmar");
  await lanTalk("viejo-mod")(talk.api);
  talk.rest();
  expect(state.flags.timeline).toBe(4);
  expect(state.flags["pista-mystee"]).toBe(1);
  expect(talk.lines).toContain(CLUE);
});

async function banhammer(state: GameState) {
  const after = mafia.spawns.find((spawn) => spawn.id === "boss")?.after;
  if (!after) throw new Error("Falta la escena del Banhammer");
  const run = scene(state);
  await after(run.api);
  return run.lines;
}

test("Tras Banhammer se recuerda volver a la LAN según si ya se habló con hda", async () => {
  for (const route of [3, 4]) {
    const pending = newGame();
    pending.flags.timeline = route;
    const withoutHda = await banhammer(pending);
    expect(withoutHda).toContainEqual(
      expect.stringMatching(/^cryoned: Aún no habéis hablado con hda.*LAN/),
    );

    const done = newGame();
    done.flags.timeline = route;
    done.flags.record = 1;
    const withHda = await banhammer(done);
    expect(withHda).toContainEqual(
      expect.stringMatching(/^cryoned: Ya habéis hablado con hda.*Viejo Mod de la LAN/),
    );
    expect(withHda).not.toEqual(withoutHda);
  }

  const closed = newGame();
  closed.flags.timeline = 1;
  expect((await banhammer(closed)).join("\n")).not.toContain("hda");
});
