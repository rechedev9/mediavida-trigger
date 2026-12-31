import { wasPressed } from "../engine/input";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { game, reducedMotion } from "./game";

export function crossesEra(from: string, to: string): boolean {
  return from === "fin" || to === "fin" || (from === "plaza" && to === "lan");
}

/** The two halves meet at the same phosphor dot even when the camera is clamped. */
export class PortalCrossing {
  private closed = 0;
  private skipped = false;

  play(arriving: boolean): Promise<void> {
    if (this.skipped || reducedMotion()) return Promise.resolve();
    return new Promise((resolve) => {
      void game.timers.tween(0.3, (k) => {
        // Timers finish on the game clock; a skipped tween must never touch the next scene.
        if (this.skipped) return;
        this.skipped = reducedMotion() || wasPressed("confirm") || wasPressed("cancel");
        this.closed = arriving ? 1 - k : k;
        if (this.skipped || k === 1) resolve();
      });
    });
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    if (this.skipped || reducedMotion() || this.closed === 0) return;
    const collapse = Math.min(1, this.closed / 0.6);
    const pinch = Math.max(0, (this.closed - 0.6) / 0.4);
    const drift = Math.max(0, (pinch - 0.5) * 2);
    const cx = Math.round(x + (SCREEN_W / 2 - x) * drift);
    const cy = Math.round(y + (SCREEN_H / 2 - y) * drift);
    // Keep a full sprite in view until the last part of the collapse, even near an exit.
    const margin = Math.round(18 * Math.min(1, (1 - collapse) * 5));
    const top = Math.max(0, Math.min(cy - margin, Math.round(cy * collapse)));
    const bottom = Math.min(
      SCREEN_H,
      Math.max(cy + margin, SCREEN_H - Math.round((SCREEN_H - cy) * collapse)),
    );
    ctx.save();
    ctx.fillStyle = "#081018";
    ctx.fillRect(0, 0, SCREEN_W, top);
    ctx.fillRect(0, bottom, SCREEN_W, SCREEN_H - bottom);
    if (top < bottom) {
      // Faint scanlines intensify as the aperture closes.
      ctx.globalAlpha = collapse * 0.26;
      for (let row = top; row < bottom; row += 2) ctx.fillRect(0, row, SCREEN_W, 1);
      ctx.globalAlpha = 1;
    }
    const width = Math.max(0, 1 - pinch * 2);
    const left = cx - Math.round(cx * width);
    const right = cx + Math.round((SCREEN_W - cx) * width);
    for (const edge of top === bottom ? [cy] : [top - 1, bottom]) {
      ctx.fillStyle = "#104040";
      ctx.fillRect(left - 2, edge - 2, right - left + 5, 5);
      ctx.fillStyle = "#289878";
      ctx.fillRect(left - 1, edge - 1, right - left + 3, 3);
      ctx.fillStyle = "#88f8b8";
      ctx.fillRect(left, edge, right - left + 1, 1);
    }
    if (top === bottom) {
      ctx.fillStyle = "#58d898";
      ctx.fillRect(cx, cy - 4, 1, 9);
      ctx.fillStyle = "#e0f8e8";
      ctx.fillRect(cx - 1, cy - 1, 3, 3);
      ctx.fillRect(cx - 5, cy, 11, 1);
    }
    ctx.restore();
  }
}
