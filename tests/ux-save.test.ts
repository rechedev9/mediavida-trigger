import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { Timers } from "../src/engine/tween";
import { DemoResumeScene } from "../src/game/demo-resume";
import { game } from "../src/game/game";
import { GameOverScene } from "../src/game/gameover";
import { NamingScene } from "../src/game/naming";
import { StartScene } from "../src/game/start";
import * as saves from "../src/game/state";
import { TitleScene } from "../src/game/title";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

function restoreProperty(key: "location" | "localStorage", descriptor?: PropertyDescriptor) {
  if (descriptor) Object.defineProperty(globalThis, key, descriptor);
  else Reflect.deleteProperty(globalThis, key);
}

afterEach(() => {
  restoreProperty("location", originalLocation);
  restoreProperty("localStorage", originalStorage);
});

function installStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  return store;
}

function withSearch<T>(search: string, fn: () => T): T {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    return fn();
  } finally {
    restoreProperty("location", originalLocation);
  }
}

type Recorder = {
  ctx: CanvasRenderingContext2D;
  texts: string[];
};

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillText" in value && "fillRect" in value;
}

function drawScene(scene: { draw(ctx: CanvasRenderingContext2D): void }): Recorder {
  const texts: string[] = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {},
    strokeRect() {},
    fillText(text: string) {
      texts.push(text);
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    ellipse() {},
    fill() {},
    closePath() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  scene.draw(ctx);
  return { ctx, texts };
}

type KeyedScene = { update(dt: number): void };

function keySpies(scene: KeyedScene) {
  const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
  const pressed = spyOn(input, "wasPressed").mockReturnValue(false);
  const send = (key: input.Button): void => {
    repeat.mockImplementation((b) => b === key);
    pressed.mockImplementation((b) => b === key);
    scene.update(0.016);
    repeat.mockReturnValue(false);
    pressed.mockReturnValue(false);
  };
  const stop = (): void => {
    repeat.mockRestore();
    pressed.mockRestore();
  };
  return { send, stop };
}

describe("guardado demo", () => {
  test("separa normal y demo, conserva el normal y guarda el backup anterior al sobrescribir", () => {
    const store = installStorage();
    const normal = saves.newGame();
    normal.karma = 50;
    normal.map = "plaza";
    const demoA = saves.newGame();
    demoA.karma = 111;
    demoA.playtime = 60;
    demoA.map = "lan";
    demoA.x = 15;
    demoA.y = 5;
    const demoB = saves.newGame();
    demoB.karma = 222;
    demoB.playtime = 120;
    demoB.map = "lan";
    demoB.x = 15;
    demoB.y = 5;

    withSearch("", () => expect(saves.saveGame(normal)).toBe(true));
    const normalText = store.get("mediavida-trigger.save.v1");

    withSearch("?demo=lan", () => {
      expect(saves.saveGame(demoA)).toBe(true);
      expect(saves.saveGame(demoB)).toBe(true);
      expect(saves.loadGame()).toEqual(demoB);
      expect(saves.loadBackup()).toEqual(demoA);
      expect(saves.loadSaveRecord()?.savedAt).not.toBeNull();
      expect(saves.loadSaveRecord()?.backup?.karma).toBe(111);

      const raw = JSON.parse(store.get("mediavida-trigger.save.v1.demo") ?? "{}");
      raw.state = { members: {}, order: [] };
      store.set("mediavida-trigger.save.v1.demo", JSON.stringify(raw));
      expect(saves.loadGame()).toEqual(demoA);
    });

    expect(store.get("mediavida-trigger.save.v1")).toBe(normalText);
    expect(store.size).toBe(2);
    withSearch("", () => expect(saves.loadGame()).toEqual(normal));

    const normal2 = saves.newGame();
    normal2.karma = 75;
    withSearch("", () => {
      expect(saves.saveGame(normal2)).toBe(true);
      expect(saves.loadGame()).toEqual(normal2);
      expect(saves.loadBackup()).toEqual(normal);
    });
  });

  test("al recargar la demo permite continuar o empezar de nuevo con aviso antes de sobrescribir", () => {
    const saved = saves.newGame();
    saved.karma = 987;
    saved.playtime = 60;
    saved.map = "lan";
    saved.x = 15;
    saved.y = 5;

    let continued: unknown = null;
    let fresh = 0;
    const resume = new DemoResumeScene(
      saved,
      Date.UTC(2026, 11, 31, 12, 0),
      (state) => {
        continued = state;
      },
      () => {
        fresh++;
      },
    );
    const menuTexts = drawScene(resume).texts;
    expect(menuTexts).toContain("Continuar demo");
    expect(menuTexts).toContain("Empezar de nuevo");
    expect(menuTexts.some((t) => t.includes("Ranura: demo"))).toBe(true);
    expect(menuTexts.some((t) => t.includes("Tiempo: 1:00"))).toBe(true);
    expect(menuTexts.some((t) => t.includes("Punto: lan (15, 5)"))).toBe(true);

    const keys = keySpies(resume);
    try {
      keys.send("confirm");
    } finally {
      keys.stop();
    }
    expect(continued).toEqual(saved);
    expect(fresh).toBe(0);

    let overwritten = 0;
    const restart = new DemoResumeScene(
      saved,
      null,
      () => {},
      () => {
        overwritten++;
      },
    );
    const restartKeys = keySpies(restart);
    try {
      restartKeys.send("down");
      restartKeys.send("confirm");
      expect(restart["mode"]).toBe("confirm");
      expect(overwritten).toBe(0);
      const warning = drawScene(restart).texts;
      expect(warning.some((t) => t.includes("Se sobrescribirá"))).toBe(true);
      expect(warning).toContain("Volver");

      restartKeys.send("cancel");
      expect(restart["mode"]).toBe("menu");
      restartKeys.send("down");
      restartKeys.send("confirm");
      restartKeys.send("up");
      restartKeys.send("confirm");
      expect(overwritten).toBe(1);
    } finally {
      restartKeys.stop();
    }
  });
});

describe("portada, derrota y nick", () => {
  test("la portada no parpadea y el título explica que no hay partida", async () => {
    const start = new StartScene(() => {});
    const t0 = drawScene(start).texts;
    start.update();
    const t1 = drawScene(start).texts;
    expect(t0).toContain("Pulsa una tecla o haz clic");
    expect(t1).toContain("Pulsa una tecla o haz clic");

    const load = spyOn(saves, "loadGame").mockReturnValue(null);
    const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
    const press = spyOn(input, "wasPressed").mockReturnValue(false);
    const previousTimers = game.timers;
    game.timers = new Timers();
    try {
      const calls: { load: boolean }[] = [];
      const title = new TitleScene((o) => calls.push(o));
      title.update(0.9);
      expect(drawScene(title).texts).toContain("Sin partida guardada");
      expect(title["menu"].index).toBe(0);
      expect(title["menu"].items[1]?.enabled).toBe(false);

      repeat.mockImplementation((key) => key === "down");
      title.update(0);
      expect(title["menu"].index).toBe(0);
      repeat.mockReturnValue(false);

      press.mockImplementation((key) => key === "confirm");
      title.update(0);
      game.timers.update(1);
      await Promise.resolve();
      await Promise.resolve();
      expect(calls).toEqual([{ load: false }]);

      calls.length = 0;
      press.mockReturnValue(false);
      load.mockReturnValue(saves.newGame());
      const withSave = new TitleScene((o) => calls.push(o));
      expect(withSave["menu"].items[1]?.enabled).toBe(true);
      expect(withSave["menu"].index).toBe(1);
      withSave.update(0.9);
      press.mockImplementation((key) => key === "confirm");
      withSave.update(0);
      game.timers.update(1);
      await Promise.resolve();
      await Promise.resolve();
      expect(calls).toEqual([{ load: true }]);
    } finally {
      load.mockRestore();
      repeat.mockRestore();
      press.mockRestore();
      game.timers = previousTimers;
    }
  });

  test("en demo la derrota distingue cargar, reintentar y título", () => {
    const previousState = game.state;
    const previousHooks = { ...game.hooks };
    const previousTimers = game.timers;
    const previousFade = { ...game.fade };
    const saved = saves.newGame();
    saved.map = "lan";
    saved.x = 15;
    saved.y = 5;
    saved.playtime = 60;
    const load = spyOn(saves, "loadGame");
    const press = spyOn(input, "wasPressed").mockReturnValue(false);
    const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
    try {
      const state = saves.newGame();
      state.settings.reducedMotion = true;
      game.state = state;
      game.timers = new Timers();
      game.fade = { ...game.fade };

      withSearch("?demo=lan", () => {
        let continued = 0;
        let retried = 0;
        let toTitle = 0;
        game.hooks = {
          ...previousHooks,
          continueGame: () => {
            continued++;
          },
          retryDemo: () => {
            retried++;
          },
          title: () => {
            toTitle++;
          },
        };

        load.mockReturnValue(saved);
        const over = new GameOverScene();
        over.onEnter();
        expect(over["menu"].items.map((it) => it.label)).toEqual([
          "Cargar último guardado",
          "Reintentar",
          "Título",
        ]);
        expect(over["menu"].items[0]?.enabled).toBe(true);
        expect(over["menu"].index).toBe(0);
        over.update(1.5);
        expect(drawScene(over).texts.some((t) => t.includes("Guardado: lan (15, 5)"))).toBe(true);
        press.mockImplementation((key) => key === "confirm");
        over.update(0);
        expect(continued).toBe(1);
        expect(retried).toBe(0);

        load.mockReturnValue(null);
        const overNoSave = new GameOverScene();
        overNoSave.onEnter();
        expect(overNoSave["menu"].items[0]?.enabled).toBe(false);
        expect(overNoSave["menu"].index).toBe(1);
        press.mockReturnValue(false);
        overNoSave.update(1.5);
        const texts = drawScene(overNoSave).texts;
        expect(texts).toContain("Sin partida guardada");
        expect(texts).toContain("Reintentar");

        repeat.mockImplementation((key) => key === "up");
        overNoSave.update(0);
        expect(overNoSave["menu"].index).toBe(1);
        repeat.mockReturnValue(false);
        press.mockImplementation((key) => key === "confirm");
        overNoSave.update(0);
        expect(retried).toBe(1);
        expect(toTitle).toBe(0);
      });
    } finally {
      load.mockRestore();
      press.mockRestore();
      repeat.mockRestore();
      game.state = previousState;
      game.hooks = previousHooks;
      game.timers = previousTimers;
      game.fade = previousFade;
    }
  });

  test("el nick distingue rango y caracteres y usa Jugar en vez de Fin", async () => {
    const previousTimers = game.timers;
    game.timers = new Timers();
    const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
    const press = spyOn(input, "wasPressed").mockReturnValue(false);
    try {
      const names: string[] = [];
      const scene = new NamingScene((name) => names.push(name));
      const texts = drawScene(scene).texts;
      expect(texts).toContain("Jugar");
      expect(texts).not.toContain("Fin");
      expect(texts).toContain("Rango: Inocente");
      expect(texts).toContain("Caracteres: 6/12");
      expect(texts).toContain("Esc borra. Enter en Jugar para empezar.");

      press.mockImplementation((key) => key === "confirm");
      scene.update(0);
      game.timers.update(1);
      await Promise.resolve();
      await Promise.resolve();
      expect(names).toEqual(["Novato"]);
    } finally {
      repeat.mockRestore();
      press.mockRestore();
      game.timers = previousTimers;
    }
  });
});
