import { playMusic } from "../audio/audio";
import { drawText } from "../engine/gfx";
import type { Scene } from "../engine/scene";
import { SCREEN_W } from "../engine/screen";
import { fadeTo, game, reducedMotion } from "./game";
import { loadGame } from "./state";
import { ListMenu } from "./ui";

const REVEAL_SECONDS = 1.2;
const MENU_SECONDS = 1.5;
const FADE_SECONDS = 0.6;

export class GameOverScene implements Scene {
  readonly transparent = false;
  private t = 0;
  private menu = new ListMenu([{ label: "Continuar" }, { label: "Título" }], { rows: 2 });
  private leaving = false;

  onEnter(): void {
    this.t = 0;
    this.leaving = false;
    playMusic("gameover");
    if (reducedMotion()) game.fade.alpha = 0;
    else void fadeTo({ alpha: 0, seconds: FADE_SECONDS });
    const hasSave = loadGame() !== null;
    this.menu.items[0] = { label: "Continuar", enabled: hasSave };
    this.menu.index = hasSave ? 0 : 1;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.t < MENU_SECONDS || this.leaving) return;
    const r = this.menu.update(dt);
    if (r !== "confirm") return;
    this.leaving = true;
    if (this.menu.index === 0) game.hooks.continueGame();
    else game.hooks.title();
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 256, 224);
    const a = reducedMotion() ? 1 : Math.min(1, this.t / REVEAL_SECONDS);
    ctx.globalAlpha = a;
    drawText(ctx, "HAS SIDO BANEADO", {
      x: SCREEN_W / 2,
      y: 76,
      align: "center",
      color: "#f86040",
    });
    drawText(ctx, "Tu cuenta no ha podido con el hilo.", {
      x: SCREEN_W / 2,
      y: 96,
      align: "center",
      color: "#a8a0b8",
    });
    ctx.globalAlpha = 1;
    if (this.t >= MENU_SECONDS) this.menu.draw(ctx, { x: 84, y: 128, w: 88, h: 40 });
  }
}
