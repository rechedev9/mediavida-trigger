import { getImage } from "../engine/assets";
import { drawText } from "../engine/gfx";
import type { Scene } from "../engine/scene";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { formatPlaytime, formatSavedAt, savePointLabel } from "./save-info";
import type { GameState } from "./state";
import { ListMenu } from "./ui";

const MENU_RECT = { x: 56, y: 140, w: 144, h: 40 } as const;
const CONFIRM_RECT = { x: 48, y: 140, w: 160, h: 40 } as const;

/**
 * Shown when the demo reloads with a valid saved slot. The player explicitly
 * chooses between continuing that demo and starting over; overwriting asks
 * for a second confirmation and keeps the previous save as a backup.
 */
export class DemoResumeScene implements Scene {
  readonly transparent = false;
  private mode: "menu" | "confirm" = "menu";
  private busy = false;
  private menu: ListMenu;

  constructor(
    private saved: GameState,
    private savedAt: number | null,
    private onContinue: (state: GameState) => void,
    private onNew: () => void,
  ) {
    this.menu = this.mainMenu();
  }

  private mainMenu(): ListMenu {
    return new ListMenu([{ label: "Continuar demo" }, { label: "Empezar de nuevo" }], {
      rows: 2,
    });
  }

  private confirmMenu(): ListMenu {
    const menu = new ListMenu([{ label: "Sí, empezar de nuevo" }, { label: "Volver" }], {
      rows: 2,
    });
    menu.index = 1;
    return menu;
  }

  update(dt: number): void {
    if (this.busy) return;
    const result = this.menu.update(dt);
    if (this.mode === "menu") {
      if (result !== "confirm") return;
      if (this.menu.index === 0) {
        this.busy = true;
        this.onContinue(this.saved);
        return;
      }
      this.mode = "confirm";
      this.menu = this.confirmMenu();
      return;
    }
    if (result === "cancel" || (result === "confirm" && this.menu.index === 1)) {
      this.mode = "menu";
      this.menu = this.mainMenu();
      return;
    }
    if (result === "confirm" && this.menu.index === 0) {
      this.busy = true;
      this.onNew();
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#100820";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const bg = getImage("ui/title");
    if (bg) {
      ctx.globalAlpha = 0.3;
      ctx.drawImage(bg, 0, 0);
      ctx.globalAlpha = 1;
    }
    const cx = SCREEN_W / 2;
    drawText(ctx, "DEMO DEL GRAN TROLL", { x: cx, y: 14, align: "center", color: "#f8c060" });
    drawText(ctx, `Ranura: demo · Tiempo: ${formatPlaytime(this.saved.playtime)}`, {
      x: cx,
      y: 34,
      align: "center",
    });
    const date = formatSavedAt(this.savedAt);
    if (date)
      drawText(ctx, `Guardado: ${date}`, { x: cx, y: 48, align: "center", color: "#a8a0b8" });
    drawText(ctx, `Punto: ${savePointLabel(this.saved)}`, {
      x: cx,
      y: 62,
      align: "center",
      color: "#a8a0b8",
    });
    if (this.mode === "menu") {
      drawText(ctx, "Hay una partida de la demo guardada.", {
        x: cx,
        y: 96,
        align: "center",
        color: "#a8a0b8",
      });
      this.menu.draw(ctx, MENU_RECT);
      drawText(ctx, "El guardado normal no se toca.", {
        x: cx,
        y: 198,
        align: "center",
        color: "#a8a0b8",
      });
      return;
    }
    drawText(ctx, "¿Empezar de nuevo?", { x: cx, y: 88, align: "center", color: "#f86040" });
    drawText(ctx, "Se sobrescribirá solo al guardar otra vez.", {
      x: cx,
      y: 102,
      align: "center",
      color: "#a8a0b8",
    });
    drawText(ctx, `Copia anterior: ${formatPlaytime(this.saved.playtime)}`, {
      x: cx,
      y: 116,
      align: "center",
      color: "#a8a0b8",
    });
    this.menu.draw(ctx, CONFIRM_RECT);
  }
}
