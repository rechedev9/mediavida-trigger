import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { measureText } from "../src/engine/gfx";
import { initInput, updateInput } from "../src/engine/input";
import type { Scene } from "../src/engine/scene";
import { choose, say, selectorLayout } from "../src/game/dialogue";
import { game } from "../src/game/game";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { newGame, type GameState } from "../src/game/state";
import { bargain } from "../src/game/tactics/bargain";
import {
  confrontLie,
  LIE_ADMITTED,
  LIE_DECLINED,
  LIE_FLAG,
  LIE_TOLD,
  tellLie,
} from "../src/game/tactics/lie";
import { logic } from "../src/game/tactics/logic";
import { parley } from "../src/game/tactics/parley";
import { citeProof } from "../src/game/tactics/proof";
import { trial } from "../src/game/tactics/trial";
import { witness } from "../src/game/tactics/witness";

type Handler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;
const listeners = new Map<string, Handler>();

function key(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

function press(scene: Scene, code: string, dt = 0): void {
  key("keydown", code);
  updateInput(0);
  scene.update(dt);
  key("keyup", code);
  updateInput(0);
}

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

type ChoiceOptions = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number;
  cancel?: "last" | "ignore" | number;
  guard?: boolean;
};

function finishDialogue(scene: Scene): void {
  for (let i = 0; i < 20; i++) {
    scene.update(10);
    const page = Reflect.get(scene, "page");
    const pages = Reflect.get(scene, "pages");
    if (typeof page !== "number" || !Array.isArray(pages) || page >= pages.length - 1) return;
    press(scene, "KeyZ");
  }
}

function openDialogue(o: ChoiceOptions, ready = true) {
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  let settled = false;
  const picked = choose(o);
  void picked.then(() => {
    settled = true;
  });
  const scene = game.stack.top;
  if (!scene) throw new Error("No se abrió el diálogo");
  if (ready) finishDialogue(scene);
  return { scene, picked, settled: () => settled };
}

function menuOf(scene: Scene): { index: number; items: { label: string }[] } {
  const menu = Reflect.get(scene, "menu");
  if (typeof menu !== "object" || menu === null) throw new Error("Sin menú en el diálogo");
  const index = Reflect.get(menu, "index");
  const items = Reflect.get(menu, "items");
  if (typeof index !== "number" || !Array.isArray(items)) throw new Error("Menú inválido");
  const labels = items.map((item: unknown) => {
    if (typeof item !== "object" || item === null) throw new Error("Opción inválida");
    const label = Reflect.get(item, "label");
    if (typeof label !== "string") throw new Error("Etiqueta inválida");
    return { label };
  });
  return { index, items: labels };
}

type TextCall = { text: string; x: number; y: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value && "createLinearGradient" in value;
}

function makeCtx(): { ctx: CanvasRenderingContext2D; texts: TextCall[] } {
  let fillStyle: unknown = "#000000";
  const texts: TextCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    strokeStyle: "",
    lineWidth: 1,
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect() {},
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y });
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto inválido");
  return { ctx, texts };
}

function drawScene(scene: Scene): TextCall[] {
  const rec = makeCtx();
  scene.draw(rec.ctx);
  return rec.texts;
}

const done = async () => {};
const noop = () => {};

function scriptApi(
  state: GameState,
  lines: { who: string | null; text: string }[],
  useRealChoice = true,
): ScriptApi {
  return {
    state,
    say: async (who, text) => {
      lines.push({ who, text });
    },
    choose: async (o) => (useRealChoice ? choose(o) : 0),
    wait: done,
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: done,
    give: done,
    battle: async (_e: Encounter) => true,
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: noop,
    shop: done,
    saveMenu: done,
    ending: done,
  };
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
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  Reflect.deleteProperty(globalThis, "window");
});

describe("cancelar no decide por el jugador", () => {
  test("Esc/X ignora opciones peligrosas sin salida segura y conserva la cancelación segura", async () => {
    const dangerous = openDialogue({
      who: null,
      text: "¿Qué haces?",
      choices: ["Dejarlo estar y luchar", "Mantener la versión"],
      cancel: "ignore",
    });
    press(dangerous.scene, "KeyX");
    await flush();
    expect(dangerous.settled()).toBe(false);
    press(dangerous.scene, "KeyZ");
    expect(await dangerous.picked).toBe(0);

    const defaultDanger = openDialogue({
      who: null,
      text: "¿Qué haces?",
      choices: ["Peligrosa", "Otra peligrosa"],
    });
    press(defaultDanger.scene, "Escape");
    await flush();
    expect(defaultDanger.settled()).toBe(false);
    press(defaultDanger.scene, "ArrowDown");
    press(defaultDanger.scene, "KeyZ");
    expect(await defaultDanger.picked).toBe(1);

    const safe = openDialogue({
      who: null,
      text: "¿Seguro?",
      choices: ["Confirmar", "Volver"],
      preselect: 1,
    });
    press(safe.scene, "KeyX");
    expect(await safe.picked).toBe(1);
  });

  test("Jastro no registra la mentira mantenida al pulsar Esc", async () => {
    const state = newGame();
    state.flags[LIE_FLAG] = LIE_TOLD;
    const api = scriptApi(state, []);
    const run = confrontLie(api);
    await flush();
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió la confrontación");
    finishDialogue(scene);
    press(scene, "KeyX");
    await flush();
    expect(state.flags[LIE_FLAG]).toBe(LIE_TOLD);
    press(scene, "KeyZ");
    await run;
    expect(state.flags[LIE_FLAG]).toBe(LIE_ADMITTED);
  });

  test("contar la verdad en la LAN tampoco se decide con Esc", async () => {
    const state = newGame();
    const api = scriptApi(state, []);
    const run = tellLie(api);
    await flush();
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió la pregunta de zh3rox");
    finishDialogue(scene);
    press(scene, "KeyX");
    await flush();
    expect(state.flags[LIE_FLAG]).toBeUndefined();
    press(scene, "KeyZ");
    await run;
    expect(state.flags[LIE_FLAG]).toBe(LIE_DECLINED);
  });

  test("juicio, prueba, lógica y pacto no se aceptan ni inician combate con Esc", async () => {
    const trialState = newGame();
    trialState.flags["vote-proof"] = 1;
    const trialRun = trial(scriptApi(trialState, []));
    await flush();
    const trialScene = game.stack.top;
    if (!trialScene) throw new Error("Falta selector del juicio");
    finishDialogue(trialScene);
    press(trialScene, "KeyX");
    await flush();
    expect(menuOf(trialScene).index).toBe(1);
    press(trialScene, "ArrowUp");
    press(trialScene, "KeyZ");
    expect(await trialRun).toBe(true);

    const proofState = newGame();
    proofState.flags["lan-proof"] = 1;
    const proofRun = citeProof(scriptApi(proofState, []));
    await flush();
    const proofScene = game.stack.top;
    if (!proofScene) throw new Error("Falta selector de la prueba");
    finishDialogue(proofScene);
    press(proofScene, "KeyX");
    await flush();
    expect(menuOf(proofScene).index).toBe(2);
    press(proofScene, "ArrowUp");
    press(proofScene, "ArrowUp");
    press(proofScene, "KeyZ");
    expect(await proofRun).toBe(true);

    const logicState = newGame();
    logicState.flags.record = 1;
    const logicRun = logic(scriptApi(logicState, []));
    await flush();
    const logicScene = game.stack.top;
    if (!logicScene) throw new Error("Falta selector de lógica");
    finishDialogue(logicScene);
    press(logicScene, "KeyX");
    await flush();
    expect(menuOf(logicScene).items.at(-1)?.label).toBe("Luchar");
    press(logicScene, "KeyZ");
    expect(await logicRun).toBe(true);

    const bargainState = newGame();
    const bargainRun = bargain(scriptApi(bargainState, []));
    await flush();
    const bargainScene = game.stack.top;
    if (!bargainScene) throw new Error("Falta selector del pacto");
    finishDialogue(bargainScene);
    press(bargainScene, "KeyX");
    await flush();
    expect(bargainState.flags["s3-bargain"]).toBeUndefined();
    press(bargainScene, "ArrowUp");
    press(bargainScene, "ArrowUp");
    press(bargainScene, "KeyZ");
    expect(await bargainRun).toBe(true);
    expect(bargainState.flags["s3-bargain"]).toBe(2);
  });
});

describe("parley sin prueba y alternativa testigo", () => {
  test("avisa del registro en el PC antes de luchar y ofrece Buscar el registro", async () => {
    const state = newGame();
    const lines: { who: string | null; text: string }[] = [];
    const run = parley(scriptApi(state, lines));
    await flush();
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió la parley");
    finishDialogue(scene);
    const menu = menuOf(scene);
    expect(menu.items.map((item) => item.label)).toEqual([
      "Luchar ahora",
      "Buscar el registro",
      "Retirarse",
    ]);
    expect(menu.index).toBe(2);
    const hint = lines.map((line) => line.text).join(" ");
    expect(hint).toContain("registro");
    expect(hint).toContain("PC");
    expect(hint).toContain("Tute");
    expect(hint).toContain("Mystee");
    expect(state.flags["lan-proof"]).toBeUndefined();

    press(scene, "ArrowUp");
    press(scene, "KeyZ");
    expect(await run).toBe("leave");
    const guidance = lines.map((line) => line.text).join(" ");
    expect(guidance).toContain("Examínalo");
    expect(state.flags["lan-proof"]).toBeUndefined();
  });

  test("Retirarse sigue siendo cancelación segura y con prueba se conservan las etiquetas", async () => {
    const noProof = newGame();
    const leaveRun = parley(scriptApi(noProof, []));
    await flush();
    const leaveScene = game.stack.top;
    if (!leaveScene) throw new Error("Falta parley sin prueba");
    finishDialogue(leaveScene);
    press(leaveScene, "KeyX");
    expect(await leaveRun).toBe("leave");

    const withProof = newGame();
    withProof.flags["lan-proof"] = 1;
    const lines: { who: string | null; text: string }[] = [];
    const proofRun = parley(scriptApi(withProof, lines));
    await flush();
    const proofScene = game.stack.top;
    if (!proofScene) throw new Error("Falta parley con prueba");
    finishDialogue(proofScene);
    expect(menuOf(proofScene).items.map((item) => item.label)).toEqual([
      "Luchar ahora",
      "Presentar la prueba",
      "Retirarse",
    ]);
    press(proofScene, "ArrowUp");
    press(proofScene, "ArrowUp");
    press(proofScene, "ArrowUp");
    press(proofScene, "KeyZ");
    expect(await proofRun).toBe("leave");
  });

  test("el testigo explica que sin su réplica la prueba se presenta personalmente", async () => {
    const state = newGame();
    state.flags["lan-proof"] = 1;
    state.flags.tute = 1;
    const lines: { who: string | null; text: string }[] = [];
    const run = witness(scriptApi(state, lines));
    await flush();
    const scene = game.stack.top;
    if (!scene) throw new Error("Falta selector de testimonio");
    finishDialogue(scene);
    const menu = menuOf(scene);
    expect(menu.items.map((item) => item.label)).toEqual([
      "Que Tute presente el registro",
      "Resolverlo sin su réplica",
    ]);
    expect(menu.index).toBe(1);
    const prompt = Reflect.get(scene, "pages");
    expect(JSON.stringify(prompt)).toContain("personalmente");
    press(scene, "KeyX");
    expect(await run).toBe(false);
    expect(state.flags["lan-boss"]).toBeUndefined();
  });
});

describe("lectura, leyenda y navegación del diálogo", () => {
  test("muestra progreso de páginas y leyenda dentro de 256x224", () => {
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    const text =
      "Queda un mensaje en la cola del servidor. Lleva toda la noche intentando salir y nadie lo lee. " +
      "Los CRT parpadean en verde mientras el hilo sigue abierto sobre el escenario.";
    void say(null, text);
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió el texto largo");
    scene.update(0);
    const first = drawScene(scene);
    expect(first.some((call) => call.text === "1/2")).toBe(true);
    expect(first.some((call) => call.text.includes("Z: completar"))).toBe(true);
    for (const call of first) {
      expect(call.x).toBeGreaterThanOrEqual(0);
      expect(call.x + measureText(call.text)).toBeLessThanOrEqual(256);
      expect(call.y).toBeGreaterThanOrEqual(0);
      expect(call.y + 12).toBeLessThanOrEqual(224);
    }
    scene.update(10);
    press(scene, "KeyZ");
    scene.update(10);
    const second = drawScene(scene);
    expect(second.some((call) => call.text === "2/2")).toBe(true);
    expect(second.some((call) => call.text.includes("Z: continuar"))).toBe(true);
  });

  test("la leyenda del selector solo anuncia X cuando la cancelación es segura", () => {
    const blocked = openDialogue({
      who: null,
      text: "¿Qué haces?",
      choices: ["Luchar ahora", "Mantener la versión"],
      cancel: "ignore",
    });
    const blockedTexts = drawScene(blocked.scene).map((call) => call.text);
    expect(blockedTexts.some((text) => text.includes("Z: elegir"))).toBe(true);
    expect(blockedTexts.some((text) => text.includes("X: salir"))).toBe(false);

    const safe = openDialogue({
      who: null,
      text: "¿Qué haces?",
      choices: ["Luchar ahora", "Retirarse"],
      cancel: "last",
    });
    const safeTexts = drawScene(safe.scene).map((call) => call.text);
    expect(safeTexts.some((text) => text.includes("X: salir"))).toBe(true);
    const labels = menuOf(safe.scene).items.map((item) => item.label);
    const layout = selectorLayout(labels);
    expect(layout.x).toBeGreaterThanOrEqual(0);
    expect(layout.x + layout.w).toBeLessThanOrEqual(256);
    expect(layout.y).toBeGreaterThanOrEqual(0);
    expect(layout.y + layout.h).toBeLessThan(140);
  });

  test("las flechas mueven el cursor aunque el texto se esté escribiendo", async () => {
    const d = openDialogue(
      {
        who: null,
        text: "Este texto es lo bastante largo para seguir escribiéndose mientras mueves la flecha.",
        choices: ["Uno", "Dos", "Tres"],
      },
      false,
    );
    d.scene.update(0.05);
    expect(menuOf(d.scene).index).toBe(0);
    press(d.scene, "ArrowDown");
    expect(menuOf(d.scene).index).toBe(1);
    d.scene.update(10);
    press(d.scene, "KeyZ");
    expect(await d.picked).toBe(1);
  });

  test("confirmar para terminar el texto no elige una respuesta peligrosa por accidente", async () => {
    const d = openDialogue(
      {
        who: null,
        text: "¿Qué vais a hacer? Este texto aún se está escribiendo.",
        choices: ["Luchar ahora", "Retirarse"],
      },
      false,
    );
    d.scene.update(0.05);
    press(d.scene, "KeyZ");
    expect(menuOf(d.scene).index).toBe(0);
    press(d.scene, "KeyZ");
    await flush();
    expect(d.settled()).toBe(false);
    d.scene.update(0.35);
    press(d.scene, "KeyZ");
    expect(await d.picked).toBe(0);
  });

  test("mover el cursor tras escribir libera la protección y permite confirmar de intención", async () => {
    const d = openDialogue(
      {
        who: null,
        text: "¿Qué vais a hacer? Este texto aún se está escribiendo.",
        choices: ["Luchar ahora", "Retirarse"],
      },
      false,
    );
    d.scene.update(0.05);
    press(d.scene, "KeyZ");
    press(d.scene, "ArrowDown");
    press(d.scene, "KeyZ");
    expect(await d.picked).toBe(1);
  });
});
