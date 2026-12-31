import { expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { game } from "../src/game/game";
import { GameOverScene } from "../src/game/gameover";
import * as saves from "../src/game/state";

type FillCall = { x: number; y: number; w: number; h: number; fill: string; alpha: number };
type TextCall = { text: string; x: number; y: number; alpha: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillText" in value && "fillRect" in value;
}

function makeRecorder() {
  const fills: FillCall[] = [];
  const texts: TextCall[] = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha });
    },
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, alpha: this.globalAlpha });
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
  return { ctx, fills, texts };
}

function frame(scene: BattleScene | GameOverScene) {
  const rec = makeRecorder();
  scene.draw(rec.ctx);
  return rec;
}

function setupBattle(reducedMotion: boolean) {
  const state = saves.newGame();
  state.settings.reducedMotion = reducedMotion;
  game.state = state;
  game.timers = new Timers();
  const scene = new BattleScene({
    encounter: { enemies: ["gran-troll"], boss: true },
    backdrop: () => {},
  });
  scene["phase"] = "run";
  const hero = scene["party"][0];
  const enemy = scene["foes"][0];
  if (!hero || !enemy) throw new Error("Faltan combatientes");
  hero.hp = 1;
  hero.atb = 0;
  enemy.atb = 0.99;
  enemy.stats = { ...enemy.stats, fuerza: 999, magia: 999, precision: 999, velocidad: 24 };
  return { scene, hero, enemy };
}

test("V40: una derrota real por ataque enemigo rotula, mantiene KO, funde dentro de 1,2 s y termina en lose", async () => {
  const previousState = game.state;
  const previousTimers = game.timers;
  const rng = spyOn(Math, "random").mockReturnValue(0.5);
  const finish = spyOn(game.stack, "finish").mockImplementation(() => {});
  try {
    const { scene, hero } = setupBattle(false);
    for (let i = 0; i < 100 && !scene["defeated"]; i++) {
      game.timers.update(0.05);
      scene.update(0.05);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(scene["defeated"]).toBe(true);
    expect(hero.hp).toBe(0);
    expect(hero.anim).toBe("ko");
    expect(finish).not.toHaveBeenCalled();

    const start = frame(scene);
    expect(start.texts.some((t) => t.text === "Derrota")).toBe(true);
    expect(
      start.fills.some(
        (f) =>
          f.x === 0 &&
          f.y === 0 &&
          f.w === SCREEN_W &&
          f.h === SCREEN_H &&
          f.fill === "#000000" &&
          f.alpha > 0,
      ),
    ).toBe(false);

    game.timers.update(0.9);
    await Promise.resolve();
    const mid = frame(scene);
    const overlay = mid.fills.find(
      (f) =>
        f.x === 0 &&
        f.y === 0 &&
        f.w === SCREEN_W &&
        f.h === SCREEN_H &&
        f.fill === "#000000" &&
        f.alpha > 0,
    );
    expect(overlay).toBeDefined();
    expect(overlay?.alpha).toBeGreaterThan(0.3);
    expect(overlay?.alpha).toBeLessThan(0.5);
    expect(mid.texts.some((t) => t.text === "Derrota" && t.alpha === 1)).toBe(true);

    game.timers.update(0.29);
    await Promise.resolve();
    await Promise.resolve();
    expect(finish).not.toHaveBeenCalled();
    expect(frame(scene).texts.some((t) => t.text === "Derrota")).toBe(true);

    game.timers.update(0.02);
    await Promise.resolve();
    await Promise.resolve();
    expect(finish).toHaveBeenCalledWith(scene, "lose");
  } finally {
    finish.mockRestore();
    rng.mockRestore();
    game.timers.clear();
    game.timers = previousTimers;
    game.state = previousState;
  }
});

test("V40: con movimiento reducido la derrota no anima fundido y conserva el rótulo y el plazo", async () => {
  const previousState = game.state;
  const previousTimers = game.timers;
  const rng = spyOn(Math, "random").mockReturnValue(0.5);
  const finish = spyOn(game.stack, "finish").mockImplementation(() => {});
  try {
    const { scene, hero } = setupBattle(true);
    for (let i = 0; i < 100 && !scene["defeated"]; i++) {
      game.timers.update(0.05);
      scene.update(0.05);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(scene["defeated"]).toBe(true);
    expect(hero.hp).toBe(0);
    expect(hero.anim).toBe("ko");

    game.timers.update(0.9);
    await Promise.resolve();
    const rec = frame(scene);
    expect(rec.texts.some((t) => t.text === "Derrota" && t.alpha === 1)).toBe(true);
    expect(
      rec.fills.some(
        (f) =>
          f.x === 0 &&
          f.y === 0 &&
          f.w === SCREEN_W &&
          f.h === SCREEN_H &&
          f.fill === "#000000" &&
          f.alpha > 0,
      ),
    ).toBe(false);

    game.timers.update(0.29);
    await Promise.resolve();
    await Promise.resolve();
    expect(finish).not.toHaveBeenCalled();
    game.timers.update(0.02);
    await Promise.resolve();
    await Promise.resolve();
    expect(finish).toHaveBeenCalledWith(scene, "lose");
  } finally {
    finish.mockRestore();
    rng.mockRestore();
    game.timers.clear();
    game.timers = previousTimers;
    game.state = previousState;
  }
});

test("V40: Game Over sin guardado desactiva Continuar, elige Título y responde a los 1,5 s", () => {
  const previousState = game.state;
  const previousTimers = game.timers;
  const previousFade = { ...game.fade };
  const load = spyOn(saves, "loadGame").mockReturnValue(null);
  const press = spyOn(input, "wasPressed");
  const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
  const cont = spyOn(game.hooks, "continueGame").mockImplementation(() => {});
  const title = spyOn(game.hooks, "title").mockImplementation(() => {});
  try {
    const state = saves.newGame();
    state.settings.reducedMotion = false;
    game.state = state;
    game.timers = new Timers();
    game.fade = { color: "#000000", alpha: 1 };
    const over = new GameOverScene();
    over.onEnter();
    expect(over["menu"].items[0]?.enabled).toBe(false);
    expect(over["menu"].index).toBe(1);

    game.timers.update(0.3);
    expect(game.fade.alpha).toBeCloseTo(0.5);
    over.update(0.6);
    const half = frame(over);
    expect(half.texts.find((t) => t.text === "HAS SIDO BANEADO")?.alpha).toBeCloseTo(0.5);
    over.update(0.59);
    press.mockImplementation((key) => key === "confirm");
    expect(title).not.toHaveBeenCalled();
    expect(cont).not.toHaveBeenCalled();
    over.update(0.31);
    expect(title).toHaveBeenCalledTimes(1);
    expect(cont).not.toHaveBeenCalled();

    const end = frame(over);
    expect(end.texts.some((t) => t.text === "HAS SIDO BANEADO" && t.alpha === 1)).toBe(true);
    expect(end.texts.some((t) => t.text === "Título")).toBe(true);
  } finally {
    title.mockRestore();
    cont.mockRestore();
    repeat.mockRestore();
    press.mockRestore();
    load.mockRestore();
    game.fade = previousFade;
    game.timers.clear();
    game.timers = previousTimers;
    game.state = previousState;
  }
});

test("V40: Game Over con guardado y movimiento reducido muestra el rótulo al instante y conserva Continuar sin retraso", () => {
  const previousState = game.state;
  const previousTimers = game.timers;
  const previousFade = { ...game.fade };
  const load = spyOn(saves, "loadGame").mockReturnValue(saves.newGame());
  const press = spyOn(input, "wasPressed");
  const repeat = spyOn(input, "wasRepeated").mockReturnValue(false);
  const cont = spyOn(game.hooks, "continueGame").mockImplementation(() => {});
  const title = spyOn(game.hooks, "title").mockImplementation(() => {});
  try {
    const state = saves.newGame();
    state.settings.reducedMotion = true;
    game.state = state;
    game.timers = new Timers();
    game.fade = { color: "#000000", alpha: 1 };
    const over = new GameOverScene();
    over.onEnter();
    expect(game.fade.alpha).toBe(0);
    expect(over["menu"].items[0]?.enabled).toBe(true);
    expect(over["menu"].index).toBe(0);
    expect(frame(over).texts.find((t) => t.text === "HAS SIDO BANEADO")?.alpha).toBe(1);

    press.mockImplementation((key) => key === "confirm");
    over.update(1.49);
    expect(cont).not.toHaveBeenCalled();
    over.update(0.01);
    expect(cont).toHaveBeenCalledTimes(1);
    expect(title).not.toHaveBeenCalled();
    expect(frame(over).texts.some((t) => t.text === "Continuar")).toBe(true);
  } finally {
    title.mockRestore();
    cont.mockRestore();
    repeat.mockRestore();
    press.mockRestore();
    load.mockRestore();
    game.fade = previousFade;
    game.timers.clear();
    game.timers = previousTimers;
    game.state = previousState;
  }
});
