import { expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { game } from "../src/game/game";
import { GameOverScene } from "../src/game/gameover";
import * as saves from "../src/game/state";

function battle() {
  return new BattleScene({
    encounter: { enemies: ["gran-troll"], boss: true },
    backdrop: () => {},
  });
}

function drawTexts(scene: BattleScene): string[] {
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
  // @ts-expect-error -- El lienzo de prueba no necesita fuentes ni hojas cargadas.
  scene.draw(ctx);
  return texts;
}

test("MV-042: la derrota se rotula durante la espera de 1,2 s y termina en lose", async () => {
  const timers = game.timers;
  game.timers = new Timers();
  const finish = spyOn(game.stack, "finish").mockImplementation(() => {});
  try {
    const scene = battle();
    for (const f of scene["party"]) f.hp = 0;
    expect(drawTexts(scene)).not.toContain("Derrota");

    scene["phase"] = "run";
    scene["checkEnd"]();
    expect(drawTexts(scene)).toContain("Derrota");

    game.timers.update(1.19);
    await Promise.resolve();
    expect(finish).not.toHaveBeenCalled();
    expect(drawTexts(scene)).toContain("Derrota");

    game.timers.update(0.02);
    await Promise.resolve();
    await Promise.resolve();
    expect(finish).toHaveBeenCalledWith(scene, "lose");
  } finally {
    finish.mockRestore();
    game.timers.clear();
    game.timers = timers;
  }
});

test("MV-042: con guardado válido, la pantalla posterior conserva Continuar", () => {
  const load = spyOn(saves, "loadGame").mockReturnValue(saves.newGame());
  const press = spyOn(input, "wasPressed");
  const cont = spyOn(game.hooks, "continueGame").mockImplementation(() => {});
  try {
    const over = new GameOverScene();
    over.onEnter();
    expect(over["menu"].items[0]?.enabled).toBe(true);
    press.mockImplementation((key) => key === "confirm");
    over.update(1.5);
    expect(cont).toHaveBeenCalledTimes(1);
  } finally {
    load.mockRestore();
    press.mockRestore();
    cont.mockRestore();
  }
});
