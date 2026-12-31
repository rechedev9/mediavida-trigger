import { describe, expect, test } from "bun:test";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TITLE_FOOTER_Y, TITLE_MENU_RECT, titleMenuAlpha } from "../src/game/title";

// Título: reloj centrado en (128, 98), radio exterior del arco 66 + 9 = 75.
// El skyline tapa el arco a partir de la fila 172; la última fila visible es 171.
const CLOCK = { cy: 98, ring: 66, ringWidth: 9 } as const;
const LAST_VISIBLE_ARC_ROW = 171;
const ROW_H = 12;
const CURSOR = { dx: -17, dy: -3, w: 16, h: 16 } as const;
const LABEL = { dx: 20, dy: 6, w: 71 } as const; // "Nueva partida", la opción más ancha

describe("V07: reloj y menú separados en el título", () => {
  test("el menú empieza bajo el arco visible del reloj", () => {
    expect(CLOCK.cy + CLOCK.ring + CLOCK.ringWidth).toBe(173);
    expect(TITLE_MENU_RECT.y - 1).toBe(LAST_VISIBLE_ARC_ROW);
    expect(TITLE_MENU_RECT.y).toBeGreaterThan(LAST_VISIBLE_ARC_ROW);
  });

  test("marco, opciones, cursor y pie caben sin pisarse en las dos filas", () => {
    const r = TITLE_MENU_RECT;
    const menuBottom = r.y + r.h;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(SCREEN_W);
    expect(menuBottom).toBeLessThanOrEqual(TITLE_FOOTER_Y);
    expect(TITLE_FOOTER_Y + ROW_H).toBeLessThanOrEqual(SCREEN_H);
    for (const row of [0, 1]) {
      const labelX = r.x + LABEL.dx;
      const labelY = r.y + LABEL.dy + row * ROW_H;
      const cursorX = labelX + CURSOR.dx;
      const cursorY = labelY + CURSOR.dy;
      expect(cursorX).toBeGreaterThanOrEqual(r.x);
      expect(cursorY).toBeGreaterThanOrEqual(r.y);
      expect(cursorX + CURSOR.w).toBeLessThanOrEqual(labelX);
      expect(labelX + LABEL.w).toBeLessThanOrEqual(r.x + r.w);
      expect(labelY + ROW_H).toBeLessThanOrEqual(menuBottom);
      expect(cursorY + CURSOR.h).toBeLessThanOrEqual(menuBottom);
      expect(labelY + ROW_H).toBeLessThanOrEqual(TITLE_FOOTER_Y);
      expect(cursorY + CURSOR.h).toBeLessThanOrEqual(TITLE_FOOTER_Y);
    }
  });

  test("el menú se revela durante el fundido y queda listo a los 0,8 s", () => {
    expect(titleMenuAlpha(0)).toBe(0);
    expect(titleMenuAlpha(0.5)).toBe(0);
    let previous = 0;
    for (const t of [0.55, 0.6, 0.65, 0.7, 0.75]) {
      const alpha = titleMenuAlpha(t);
      expect(alpha).toBeGreaterThan(previous);
      expect(alpha).toBeLessThan(1);
      previous = alpha;
    }
    expect(titleMenuAlpha(0.8)).toBe(1);
    expect(titleMenuAlpha(3)).toBe(1);
  });
});
