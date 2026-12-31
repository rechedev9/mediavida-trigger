import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { initInput, updateInput } from "../src/engine/input";
import { LINE_H } from "../src/engine/gfx";
import { game, setState } from "../src/game/game";
import { MenuScene, TARGET_CONTEXT_RECT, TARGET_PICKER_RECT } from "../src/game/menu";
import { joinParty, newGame, type GameState } from "../src/game/state";

type Handler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;
type Rect = { x: number; y: number; w: number; h: number };
type TextCall = { text: string; x: number; y: number };

const listeners = new Map<string, Handler>();
const originalState = game.state;

function press(code: string): void {
  listeners.get("keydown")?.({ code, repeat: false, preventDefault() {} });
  updateInput(0.016);
}

function release(code: string): void {
  listeners.get("keyup")?.({ code, repeat: false, preventDefault() {} });
  updateInput(0.016);
}

function tap(scene: MenuScene, code: string): void {
  press(code);
  scene.update(0.016);
  release(code);
}

function isCanvasContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "createLinearGradient" in value;
}

function mockCtx(log: TextCall[]): CanvasRenderingContext2D {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    fillRect() {},
    strokeRect() {},
    createLinearGradient() {
      return gradient;
    },
    fillText(text: string, x: number, y: number) {
      log.push({ text, x, y });
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage() {},
  };
  if (!isCanvasContext(ctx)) throw new Error("Contexto de prueba inválido");
  return ctx;
}

function member(state: GameState, id: string) {
  const m = state.members[id];
  if (!m) throw new Error(`Falta ${id}`);
  return m;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function inside(r: Rect, outer: Rect): boolean {
  return (
    r.x >= outer.x &&
    r.y >= outer.y &&
    r.x + r.w <= outer.x + outer.w &&
    r.y + r.h <= outer.y + outer.h
  );
}

function textsIn(log: TextCall[], rect: Rect): string[] {
  return log.filter((c) => inside({ ...c, w: 0, h: 0 }, rect)).map((c) => c.text);
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  initInput(() => {});
});

afterAll(() => {
  setState(originalState);
  Reflect.deleteProperty(globalThis, "window");
});

describe("MV-035 contexto del selector en el menu", () => {
  test("el contexto y el selector caben sin taparse ni tapar los controles", () => {
    const screen: Rect = { x: 0, y: 0, w: 256, h: 224 };
    for (const rect of [TARGET_CONTEXT_RECT, TARGET_PICKER_RECT]) {
      expect(inside(rect, screen)).toBe(true);
    }
    expect(overlaps(TARGET_CONTEXT_RECT, TARGET_PICKER_RECT)).toBe(false);
    expect(TARGET_CONTEXT_RECT.x).toBeGreaterThanOrEqual(92);
    expect(TARGET_PICKER_RECT.x).toBeGreaterThanOrEqual(92);
    expect(TARGET_PICKER_RECT.y + 6 + 6 * LINE_H + LINE_H).toBeLessThanOrEqual(
      TARGET_PICKER_RECT.y + TARGET_PICKER_RECT.h,
    );
  });

  test("al elegir destinatario de un objeto se ve el objeto y cancelar conserva la seleccion", () => {
    const state: GameState = newGame();
    joinParty(state, "stiles");
    state.items = { cafe: 2, cerveza: 1 };
    member(state, "novato").mp = 0;
    setState(state);
    const scene = new MenuScene();
    game.stack.reset(scene);

    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("items");
    tap(scene, "ArrowDown");
    expect(scene["list"].index).toBe(1);
    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("who");
    expect(scene["whoFor"]).toBe("item");

    const log: TextCall[] = [];
    scene.draw(mockCtx(log));
    const context = textsIn(log, TARGET_CONTEXT_RECT);
    const picker = textsIn(log, TARGET_PICKER_RECT);
    expect(context).toContain("Usar objeto");
    expect(context).toContain("Cerveza Quedada");
    expect(context).toContain("Recupera 20 PM.");
    expect(context).toContain("Tienes x1");
    expect(picker).toContain("Novato");
    expect(picker).toContain("STILES");

    tap(scene, "KeyX");
    expect(scene["mode"]).toBe("items");
    expect(scene["list"].index).toBe(1);
    expect(state.items.cerveza).toBe(1);
    expect(member(state, "novato").mp).toBe(0);

    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("who");
    tap(scene, "KeyZ");
    expect(state.items.cerveza).toBeUndefined();
    expect(member(state, "novato").mp).toBeGreaterThan(0);
  });

  test("al elegir destinatario de una tecnica se ve la tecnica y cancelar no gasta PM", () => {
    const state: GameState = newGame();
    joinParty(state, "don_verde");
    const don = member(state, "don_verde");
    don.level = 6;
    don.mp = 12;
    member(state, "novato").hp = 0;
    setState(state);
    const scene = new MenuScene();
    game.stack.reset(scene);

    tap(scene, "ArrowDown");
    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("who");
    expect(scene["whoFor"]).toBe("techs");
    tap(scene, "ArrowDown");
    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("techs");
    tap(scene, "ArrowDown");
    tap(scene, "ArrowDown");
    expect(scene["list"].index).toBe(2);
    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("who");
    expect(scene["whoFor"]).toBe("tech-use");

    const log: TextCall[] = [];
    scene.draw(mockCtx(log));
    const context = textsIn(log, TARGET_CONTEXT_RECT);
    const picker = textsIn(log, TARGET_PICKER_RECT);
    expect(context).toContain("Usar técnica");
    expect(context).toContain("Desbaneo");
    expect(context).toContain("Revive a un aliado.");
    expect(context.some((line) => line.includes("PM 8"))).toBe(true);
    expect(picker).toContain("Novato");
    expect(picker).toContain("Don_Verde");

    tap(scene, "KeyX");
    expect(scene["mode"]).toBe("techs");
    expect(scene["list"].index).toBe(2);
    expect(don.mp).toBe(12);
    expect(member(state, "novato").hp).toBe(0);

    tap(scene, "KeyZ");
    expect(scene["mode"]).toBe("who");
    expect(scene["whoFor"]).toBe("tech-use");
    tap(scene, "KeyZ");
    expect(don.mp).toBe(4);
    expect(member(state, "novato").hp).toBeGreaterThan(0);
  });
});
