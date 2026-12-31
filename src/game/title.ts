import { playMusic } from "../audio/audio";
import { getImage, getSheet } from "../engine/assets";
import { drawFrame, drawText, setWindowTheme, tagFrame } from "../engine/gfx";
import type { Scene } from "../engine/scene";
import { SCREEN_W } from "../engine/screen";
import { fadeTo, reducedMotion } from "./game";
import { loadGame } from "./state";
import { ListMenu } from "./ui";

/** The title fade takes this long; the menu reveals during its final stretch. */
const TITLE_FADE_SECONDS = 0.8;
const MENU_REVEAL_START = 0.5;

/**
 * Starts at the first row below the clock's visible arc: the ring (centre y 98,
 * outer radius 75) is covered by the skyline from y 172, and ends before the footer.
 */
export const TITLE_MENU_RECT = { x: 70, y: 172, w: 116, h: 40 } as const;
export const TITLE_FOOTER_Y = 212;

/** Eased opacity of the title menu, coordinated with the fade-in. */
export function titleMenuAlpha(t: number): number {
  const k = Math.max(
    0,
    Math.min(1, (t - MENU_REVEAL_START) / (TITLE_FADE_SECONDS - MENU_REVEAL_START)),
  );
  return 1 - (1 - k) * (1 - k);
}

export class TitleScene implements Scene {
  readonly transparent = false;
  private t = 0;
  private menu: ListMenu;
  private busy = false;
  private hasSave: boolean;

  constructor(private onStart: (o: { load: boolean }) => void) {
    this.hasSave = loadGame() !== null;
    this.menu = new ListMenu(
      [{ label: "Nueva partida" }, { label: "Continuar", enabled: this.hasSave }],
      { rows: 2 },
    );
    if (this.hasSave) this.menu.index = 1;
  }

  onEnter(): void {
    playMusic("title");
    setWindowTheme(0);
    void fadeTo({ alpha: 0, seconds: TITLE_FADE_SECONDS });
  }

  update(dt: number): void {
    this.t += dt;
    if (this.busy || this.t < TITLE_FADE_SECONDS) return;
    const before = this.menu.index;
    const result = this.menu.update(dt);
    // Disabled rows stay visible but the cursor never lands on them.
    if (this.menu.items[this.menu.index]?.enabled === false) {
      this.menu.index = before;
      return;
    }
    if (result !== "confirm") return;
    this.busy = true;
    const load = this.menu.index === 1;
    void fadeTo({ alpha: 1, seconds: 0.6 }).then(() => this.onStart({ load }));
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const bg = getImage("ui/title");
    if (bg) ctx.drawImage(bg, 0, 0);
    else {
      const g = ctx.createLinearGradient(0, 0, 0, 224);
      g.addColorStop(0, "#100820");
      g.addColorStop(1, "#582810");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 224);
    }
    const logo = getSheet("ui/logo");
    const time = reducedMotion() ? 0 : this.t;
    const bob = Math.round(Math.sin(time * 1.5) * 2);
    if (logo) {
      const frame = logo.tags.size > 0 ? tagFrame(logo, [...logo.tags.keys()][0] ?? "", time) : 0;
      drawFrame(ctx, logo, { x: SCREEN_W / 2, y: 102 + bob, frame });
    } else {
      drawText(ctx, "MEDIAVIDA TRIGGER", {
        x: SCREEN_W / 2,
        y: 60 + bob,
        align: "center",
        color: "#f88820",
      });
    }
    const menuAlpha = titleMenuAlpha(this.t);
    if (menuAlpha > 0) {
      ctx.save();
      ctx.globalAlpha *= menuAlpha;
      this.menu.draw(ctx, TITLE_MENU_RECT);
      ctx.restore();
    }
    if (!this.hasSave) {
      ctx.globalAlpha = menuAlpha;
      drawText(ctx, "Sin partida guardada", {
        x: SCREEN_W / 2,
        y: TITLE_MENU_RECT.y - 12,
        align: "center",
        color: "#a8a0b8",
      });
      ctx.globalAlpha = 1;
    }
    drawText(ctx, "1999 - 2026  Juego de fans", {
      x: SCREEN_W / 2,
      y: TITLE_FOOTER_Y,
      align: "center",
      color: "#a8a0b8",
    });
  }
}
