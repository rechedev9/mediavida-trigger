import { expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import { drawLanDirection, shadeLanRunner } from "../src/game/lan-direction";
import { drawLanLight } from "../src/game/lan-light";
import { newGame } from "../src/game/state";

function record() {
  const marks: { x: number; y: number; w: number; h: number; color: string; alpha: number }[] = [];
  const pen = {
    globalAlpha: 0.8,
    fillStyle: "#123456",
    fillRect(x: number, y: number, w: number, h: number) {
      marks.push({ x, y, w, h, color: this.fillStyle, alpha: this.globalAlpha });
    },
  };
  return { marks, ctx: pen };
}

test("V44: el tinte cubre solo la alfombra y el escalón central", () => {
  const { ctx, marks } = record();
  shadeLanRunner(ctx, 7, 9);
  for (const [y, row] of lan.ground.entries()) {
    for (let x = 0; x < row.length; x++) {
      const covered = marks.some(
        (m) =>
          x * 16 - 7 >= m.x &&
          x * 16 - 7 < m.x + m.w &&
          y * 16 - 9 >= m.y &&
          y * 16 - 9 < m.y + m.h,
      );
      expect(covered).toBe(row[x] === "," || row[x] === "u");
    }
  }
  expect(ctx.globalAlpha).toBe(0.8);
  expect(ctx.fillStyle).toBe("#123456");
});

test("V44: lámpara táctica, cerrojo, cámara y tintas BGR555", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  const state = newGame();
  function draw(search: string, cx = 0) {
    Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
    const { ctx, marks } = record();
    drawLanDirection(ctx, state, cx, 96);
    expect(ctx.globalAlpha).toBe(0.8);
    expect(ctx.fillStyle).toBe("#123456");
    for (const m of marks) {
      expect([m.x, m.y, m.w, m.h].every(Number.isInteger)).toBe(true);
      expect(parseInt(m.color.slice(1), 16) & 0x070707).toBe(0);
    }
    return marks;
  }
  try {
    const lamp = { x: 35, y: 90, color: "#f88820" };
    expect(draw("")).not.toContainEqual(expect.objectContaining(lamp));
    expect(draw("?tactics=1")).toContainEqual(expect.objectContaining(lamp));
    expect(draw("?tactics=all", 7)).toContainEqual(expect.objectContaining({ ...lamp, x: 28 }));
    state.flags["lan-proof"] = 1;
    const locked = draw("?tactics=1");
    expect(locked).not.toContainEqual(expect.objectContaining(lamp));
    expect(locked).toContainEqual(expect.objectContaining({ x: 235, y: 218, w: 10 }));
    state.flags["lan-boss"] = 1;
    expect(draw("?tactics=1")).toContainEqual(expect.objectContaining({ x: 239, y: 209, h: 15 }));
  } finally {
    if (original) Object.defineProperty(globalThis, "location", original);
    else Reflect.deleteProperty(globalThis, "location");
  }
});

test("V44: el reflejo del CRT queda fijo en movimiento reducido", () => {
  const state = newGame();
  function frame(t: number) {
    const { ctx, marks } = record();
    drawLanLight(ctx, lan, state, 0, 96, t);
    return marks;
  }
  state.settings.reducedMotion = false;
  expect(frame(0)).not.toEqual(frame(1));
  state.settings.reducedMotion = true;
  expect(frame(0)).toEqual(frame(1));
});
