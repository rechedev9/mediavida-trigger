import { playMusic } from "../audio/audio";
import { drawText } from "../engine/gfx";
import type { Scene } from "../engine/scene";
import { SCREEN_W } from "../engine/screen";
import { fadeTo, game, reducedMotion } from "./game";
import { formatPlaytime, savePointLabel } from "./save-info";
import { isDemoMode, loadGame, type GameState } from "./state";
import { ListMenu } from "./ui";

const REVEAL_SECONDS = 1.2;
const MENU_SECONDS = 1.5;
const FADE_SECONDS = 0.6;
const NORMAL_MENU_RECT = { x: 84, y: 128, w: 88, h: 40 } as const;
const DEMO_MENU_RECT = { x: 36, y: 124, w: 184, h: 52 } as const;

export class GameOverScene implements Scene {
  constructor(private checkpoint?: GameState) {}
  readonly transparent = false;
  private t = 0;
  private demo = false;
  private saved: GameState | null = null;
  private menu = new ListMenu([{ label: "Continuar" }, { label: "Título" }], { rows: 2 });
  private leaving = false;

  onEnter(): void {
    this.t = 0;
    this.leaving = false;
    playMusic("gameover");
    if (reducedMotion()) game.fade.alpha = 0;
    else void fadeTo({ alpha: 0, seconds: FADE_SECONDS });
    this.demo = isDemoMode();
    const saved = loadGame();
    this.saved = saved;
    const hasSave = saved !== null;
    if (this.demo) {
      this.menu = new ListMenu(
        [
          { label: "Cargar último guardado", enabled: hasSave },
          { label: "Reintentar" },
          { label: "Título" },
        ],
        { rows: 3 },
      );
      this.menu.index = hasSave ? 0 : 1;
    } else {
      this.menu = new ListMenu([{ label: "Continuar", enabled: hasSave }, { label: "Título" }], {
        rows: 2,
      });
      this.menu.index = hasSave ? 0 : 1;
    }
  }

  update(dt: number): void {
    this.t += dt;
    if (this.t < MENU_SECONDS || this.leaving) return;
    const before = this.menu.index;
    const r = this.menu.update(dt);
    if (this.menu.items[this.menu.index]?.enabled === false) {
      this.menu.index = before;
      return;
    }
    if (r !== "confirm") return;
    this.leaving = true;
    if (this.demo) {
      if (this.menu.index === 0) game.hooks.continueGame();
      else if (this.menu.index === 1) game.hooks.retryDemo(this.checkpoint);
      else game.hooks.title();
      return;
    }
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
    if (this.demo) {
      const info = this.saved
        ? `Guardado: ${savePointLabel(this.saved)} · ${formatPlaytime(this.saved.playtime)}`
        : "Sin partida guardada";
      drawText(ctx, info, { x: SCREEN_W / 2, y: 109, align: "center", color: "#a8a0b8" });
    }
    ctx.globalAlpha = 1;
    if (this.t >= MENU_SECONDS) {
      this.menu.draw(ctx, this.demo ? DEMO_MENU_RECT : NORMAL_MENU_RECT);
    }
  }
}
