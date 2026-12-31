import { afterAll, beforeAll, expect, test } from "bun:test";
import { decide, terminal, timeline, visitLanMod } from "../src/data/timeline";
import { initInput, updateInput } from "../src/engine/input";
import type { Scene } from "../src/engine/scene";
import { choose } from "../src/game/dialogue";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { addItem } from "../src/game/inventory";
import { flag, newGame, setFlag, type GameState } from "../src/game/state";

type Handler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;
type ChoiceOptions = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
};

const listeners = new Map<string, Handler>();

function key(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

function openDialogue(o: ChoiceOptions) {
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  const picked = choose(o);
  const scene = game.stack.top;
  if (!scene) throw new Error("dialogue did not open");
  scene.update(10);
  return { scene, picked };
}

function tap(scene: Scene, code: string): void {
  key("keydown", code);
  updateInput(0);
  scene.update(0);
  key("keyup", code);
  updateInput(0);
}

function tapStack(code: string): void {
  const scene = game.stack.top;
  if (!scene) throw new Error("No hay escena en la pila");
  tap(scene, code);
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function fieldApi(state: GameState, prompts: ChoiceOptions[], lines: string[] = []) {
  return new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say(_who: string | null, text: string) {
      lines.push(text);
    }
    override async flash() {}
    override sfx() {}
    override choose(o: ChoiceOptions) {
      prompts.push(o);
      return super.choose(o);
    }
  })();
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  initInput(() => {});
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

test("preseleccionar Volver no invierte opciones; cancelar y las elecciones ordinarias siguen igual", async () => {
  const preselected = openDialogue({
    who: null,
    text: "¿Seguro?",
    choices: ["Confirmar", "Volver"],
    preselect: 1,
  });
  tap(preselected.scene, "KeyZ");
  expect(await preselected.picked).toBe(1);

  const deliberate = openDialogue({
    who: null,
    text: "¿Seguro?",
    choices: ["Confirmar", "Volver"],
    preselect: 1,
  });
  tap(deliberate.scene, "ArrowUp");
  tap(deliberate.scene, "KeyZ");
  expect(await deliberate.picked).toBe(0);

  const cancelled = openDialogue({
    who: null,
    text: "¿Seguro?",
    choices: ["Confirmar", "Volver"],
    preselect: 1,
  });
  tap(cancelled.scene, "KeyX");
  expect(await cancelled.picked).toBe(1);

  const ordinary = openDialogue({
    who: null,
    text: "Elige una opción",
    choices: ["Primera", "Segunda"],
  });
  tap(ordinary.scene, "KeyZ");
  expect(await ordinary.picked).toBe(0);
});

test("confirmar la ruta repetidamente sin mover el cursor no la fija; mover y confirmar sí", async () => {
  const state = newGame();
  const prompts: ChoiceOptions[] = [];
  const lines: string[] = [];
  const run = decide(fieldApi(state, prompts, lines));
  await flush();
  expect(prompts).toHaveLength(1);

  for (let cycle = 0; cycle < 2; cycle++) {
    tapStack("KeyZ");
    tapStack("KeyZ");
    await flush();
    const confirmation = prompts.at(-1);
    expect(confirmation?.choices).toEqual(["Confirmar", "Volver"]);
    expect(confirmation?.preselect).toBe(1);
    expect(confirmation?.text).toContain("¡Atención!");
    expect(confirmation?.text).toMatch(/permanente/);
    expect(confirmation?.text).toMatch(/irreversible/);

    tapStack("KeyZ");
    tapStack("KeyZ");
    await flush();
    expect(state.flags.timeline).toBeUndefined();
    expect(timeline(state)).toBeUndefined();
    expect(prompts.at(-1)?.choices?.[0]).toBe("Cerrar el hilo");
  }

  tapStack("KeyZ");
  tapStack("KeyZ");
  await flush();
  expect(prompts.at(-1)?.choices).toEqual(["Confirmar", "Volver"]);
  tapStack("KeyZ");
  tapStack("ArrowUp");
  tapStack("KeyZ");
  await run;
  expect(state.flags.timeline).toBe(1);
  expect(timeline(state)).toBe("closed");
});

test("cancelar la confirmación conserva la partida y vuelve a la elección de ruta", async () => {
  const state = newGame();
  const prompts: ChoiceOptions[] = [];
  const run = decide(fieldApi(state, prompts));
  await flush();

  tapStack("KeyZ");
  tapStack("KeyZ");
  await flush();
  expect(prompts.at(-1)?.choices).toEqual(["Confirmar", "Volver"]);

  tapStack("KeyZ");
  tapStack("KeyX");
  await flush();
  expect(state.flags.timeline).toBeUndefined();
  expect(prompts.at(-1)?.choices?.[0]).toBe("Cerrar el hilo");

  tapStack("KeyZ");
  tapStack("KeyX");
  await run;
  expect(timeline(state)).toBeUndefined();
  expect(state.flags["timeline-pending"]).toBe(1);
});

test("las confirmaciones irreversibles de la terminal preseleccionan la salida segura y avisan con símbolo", async () => {
  const open = newGame();
  setFlag(open, "timeline", 2);
  const openPrompts: ChoiceOptions[] = [];
  let openEndings = 0;
  await terminal({
    state: open,
    flag: (name) => flag(open, name),
    setFlag: (name, value) => setFlag(open, name, value),
    say: async () => {},
    flash: async () => {},
    choose: async (o) => {
      openPrompts.push(o);
      return 0;
    },
    ending: async () => {
      openEndings++;
    },
  });
  expect(openEndings).toBe(0);
  expect(openPrompts[1]?.choices).toEqual(["Rechazar", "Ceder mi cuenta", "Desconectar"]);
  expect(openPrompts[1]?.preselect).toBe(0);
  expect(openPrompts[1]?.text).toContain("¡Atención!");
  expect(openPrompts[1]?.text).toContain("irreversible");

  const trace = newGame();
  setFlag(trace, "timeline", 4);
  setFlag(trace, "repaired");
  const tracePrompts: ChoiceOptions[] = [];
  let traceEndings = 0;
  await terminal({
    state: trace,
    flag: (name) => flag(trace, name),
    setFlag: (name, value) => setFlag(trace, name, value),
    say: async () => {},
    flash: async () => {},
    choose: async (o) => {
      tracePrompts.push(o);
      return 1;
    },
    ending: async () => {
      traceEndings++;
    },
  });
  expect(traceEndings).toBe(0);
  expect(trace.flags.answered).toBeUndefined();
  expect(tracePrompts).toHaveLength(1);
  expect(tracePrompts[0]?.choices).toEqual(["Yo me apunto", "Desconectar"]);
  expect(tracePrompts[0]?.preselect).toBe(1);
  expect(tracePrompts[0]?.text).toContain("¡Atención!");
});

test("instalar la pieza preselecciona Esperar y conserva la pieza", async () => {
  const state = newGame();
  setFlag(state, "timeline", 3);
  setFlag(state, "record");
  addItem(state, "maquina-bump");
  const prompts: ChoiceOptions[] = [];
  const api = new (class extends FieldScene {
    override get state() {
      return state;
    }
    override async say() {}
    override async flash() {}
    override sfx() {}
    override async choose(o: ChoiceOptions) {
      prompts.push(o);
      return 1;
    }
  })();
  await visitLanMod(api);
  expect(prompts).toHaveLength(1);
  expect(prompts[0]?.choices).toEqual(["Instalar la pieza", "Esperar"]);
  expect(prompts[0]?.preselect).toBe(1);
  expect(prompts[0]?.text).toContain("¡Atención!");
  expect(state.flags.repaired).toBeUndefined();
  expect(state.items["maquina-bump"]).toBe(1);
});
