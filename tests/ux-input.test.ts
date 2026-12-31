import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import {
  initInput,
  isHeld,
  setTextCapture,
  updateInput,
  wasAnyPressed,
  wasPressed,
  wasRepeated,
} from "../src/engine/input";

type Listener = (e: TestEvent) => void;

type TestEvent = {
  code: string;
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: unknown;
  getModifierState: (key: string) => boolean;
  preventDefault: () => void;
};

type MockPad = {
  connected: boolean;
  axes: number[];
  buttons: Array<{ pressed: boolean }>;
};

const listeners = new Map<string, Listener[]>();
let pads: Array<MockPad | null> = [];
let firstInputs = 0;
const doc: { activeElement: unknown } = { activeElement: null };

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

function restoreProperty(
  name: "window" | "navigator" | "document",
  descriptor?: PropertyDescriptor,
) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else Reflect.deleteProperty(globalThis, name);
}

function emit(type: string, event: TestEvent): void {
  for (const fn of listeners.get(type) ?? []) fn(event);
}

function makeEvent(overrides: Partial<TestEvent> = {}): {
  event: TestEvent;
  prevented: () => boolean;
} {
  let prevented = false;
  const event: TestEvent = {
    code: "",
    key: "",
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    getModifierState: () => false,
    preventDefault: () => {
      prevented = true;
    },
    ...overrides,
  };
  return { event, prevented: () => prevented };
}

function press(code: string, overrides: Partial<TestEvent> = {}): boolean {
  const { event, prevented } = makeEvent({ code, ...overrides });
  emit("keydown", event);
  return prevented();
}

function release(code: string): void {
  const { event } = makeEvent({ code });
  emit("keyup", event);
}

function altGraph(key: string): boolean {
  return key === "AltGraph";
}

function makePad(o: { ax?: number; ay?: number; buttons?: number[] } = {}): MockPad {
  const buttons = Array.from({ length: 16 }, (_, i) => ({
    pressed: o.buttons?.includes(i) ?? false,
  }));
  return { connected: true, axes: [o.ax ?? 0, o.ay ?? 0, 0, 0], buttons };
}

function resetInput(): void {
  setTextCapture(null);
  doc.activeElement = null;
  pads = [];
  emit("blur", makeEvent().event);
  updateInput(1 / 60);
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: Listener) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      focus: () => {},
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { getGamepads: (): Array<MockPad | null> => pads },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: doc,
  });
  initInput(() => {
    firstInputs++;
  });
});

afterEach(() => {
  firstInputs = 0;
  resetInput();
});

afterAll(() => {
  restoreProperty("window", originalWindow);
  restoreProperty("navigator", originalNavigator);
  restoreProperty("document", originalDocument);
});

describe("mando desconectado con eje activo", () => {
  test("no deja repeticiones fantasma al desaparecer el mando", () => {
    pads = [makePad({ ay: -1 })];
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);
    expect(wasPressed("up")).toBe(true);
    for (let i = 0; i < 30; i++) updateInput(1 / 60);

    pads = [];
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(false);
    expect(wasRepeated("up")).toBe(false);

    let ghosts = 0;
    for (let i = 0; i < 180; i++) {
      updateInput(1 / 60);
      if (wasRepeated("up")) ghosts++;
    }
    expect(ghosts).toBe(0);
  });

  test("un hueco null o un mando marcado como desconectado también se limpian", () => {
    pads = [makePad({ ax: 1 })];
    updateInput(1 / 60);
    expect(isHeld("right")).toBe(true);
    pads = [null];
    updateInput(1 / 60);
    expect(isHeld("right")).toBe(false);

    const off = makePad({ buttons: [13] });
    off.connected = false;
    pads = [off];
    updateInput(1 / 60);
    expect(isHeld("down")).toBe(false);

    let ghosts = 0;
    for (let i = 0; i < 120; i++) {
      updateInput(1 / 60);
      if (wasRepeated("down") || wasRepeated("right")) ghosts++;
    }
    expect(ghosts).toBe(0);
  });
});

describe("teclado y mando separados", () => {
  test("soltar el teclado no suelta el mando ni al revés", () => {
    pads = [makePad({ ay: -1 })];
    press("ArrowUp", { key: "ArrowUp" });
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);

    release("ArrowUp");
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);
    let repeats = 0;
    for (let i = 0; i < 30; i++) {
      updateInput(1 / 60);
      if (wasRepeated("up")) repeats++;
    }
    expect(repeats).toBeGreaterThan(0);

    press("ArrowUp", { key: "ArrowUp" });
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);
    pads = [];
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);
    release("ArrowUp");
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(false);
  });

  test("desconectar el mando no suelta una tecla que sigue pulsada", () => {
    press("KeyA", { key: "a" });
    pads = [makePad({ ax: -1 })];
    updateInput(1 / 60);
    expect(isHeld("left")).toBe(true);
    pads = [];
    updateInput(1 / 60);
    expect(isHeld("left")).toBe(true);
    release("KeyA");
    updateInput(1 / 60);
    expect(isHeld("left")).toBe(false);
  });
});

describe("dos teclas para la misma acción", () => {
  test("mantener una tecla al soltar la otra conserva la acción", () => {
    press("KeyW", { key: "w" });
    updateInput(0);
    expect(wasPressed("up")).toBe(true);

    press("ArrowUp", { key: "ArrowUp" });
    updateInput(1 / 60);
    expect(wasPressed("up")).toBe(false);

    release("KeyW");
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);

    let repeats = 0;
    for (let i = 0; i < 25; i++) {
      updateInput(1 / 60);
      if (wasRepeated("up")) repeats++;
    }
    expect(repeats).toBeGreaterThan(0);

    release("ArrowUp");
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(false);
    let ghosts = 0;
    for (let i = 0; i < 60; i++) {
      updateInput(1 / 60);
      if (wasRepeated("up")) ghosts++;
    }
    expect(ghosts).toBe(0);
  });

  test("dos teclas pulsadas a la vez generan una sola pulsación", () => {
    press("KeyZ", { key: "z" });
    press("Enter", { key: "Enter" });
    updateInput(1 / 60);
    expect(wasPressed("confirm")).toBe(true);
    expect(isHeld("confirm")).toBe(true);
    release("KeyZ");
    updateInput(1 / 60);
    expect(isHeld("confirm")).toBe(true);
    release("Enter");
    updateInput(1 / 60);
    expect(isHeld("confirm")).toBe(false);
  });
});

describe("blur", () => {
  test("suelta teclas y mando aunque sigan activos y no repite", () => {
    press("ArrowRight", { key: "ArrowRight" });
    pads = [makePad({ ay: -1 })];
    updateInput(1 / 60);
    for (let i = 0; i < 30; i++) updateInput(1 / 60);
    expect(isHeld("right")).toBe(true);
    expect(isHeld("up")).toBe(true);

    emit("blur", makeEvent().event);
    expect(isHeld("right")).toBe(false);
    expect(isHeld("up")).toBe(false);
    expect(wasPressed("right")).toBe(false);
    expect(wasAnyPressed()).toBe(false);

    let ghosts = 0;
    for (let i = 0; i < 120; i++) {
      updateInput(1 / 60);
      if (wasRepeated("up") || wasRepeated("right")) ghosts++;
    }
    expect(ghosts).toBe(0);

    pads = [];
    updateInput(1 / 60);
    pads = [makePad({ ay: -1 })];
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(true);
  });

  test("una pulsación pendiente antes del blur no llega al juego", () => {
    press("KeyZ", { key: "z" });
    emit("blur", makeEvent().event);
    updateInput(1 / 60);
    expect(wasPressed("confirm")).toBe(false);
    expect(wasAnyPressed()).toBe(false);
  });
});

describe("atajos del navegador", () => {
  test("Ctrl, Meta y Alt no se interceptan ni disparan acciones", () => {
    const shortcuts: Array<Partial<TestEvent>> = [
      { key: "c", ctrlKey: true },
      { key: "r", ctrlKey: true },
      { key: "w", metaKey: true },
      { key: "ArrowLeft", altKey: true },
      { key: "w", ctrlKey: true, shiftKey: true },
      { key: "z", metaKey: true, shiftKey: true },
    ];
    for (const shortcut of shortcuts) {
      const code =
        shortcut.key === "ArrowLeft" ? "ArrowLeft" : `Key${(shortcut.key ?? "c").toUpperCase()}`;
      const prevented = press(code, { ...shortcut, repeat: false });
      expect(prevented).toBe(false);
      updateInput(1 / 60);
      expect(wasAnyPressed()).toBe(false);
      expect(isHeld("menu")).toBe(false);
      expect(isHeld("cancel")).toBe(false);
      release(code);
    }
    expect(firstInputs).toBe(0);
  });
});

describe("foco y Tab", () => {
  test("Shift+Tab deja salir del foco sin activar el menú", () => {
    const prevented = press("Tab", { key: "Tab", shiftKey: true });
    expect(prevented).toBe(false);
    updateInput(1 / 60);
    expect(wasPressed("menu")).toBe(false);
    expect(isHeld("menu")).toBe(false);
    release("Tab");

    setTextCapture(() => {});
    expect(press("Tab", { key: "Tab", shiftKey: true })).toBe(false);
    updateInput(1 / 60);
    expect(wasPressed("menu")).toBe(false);
    setTextCapture(null);
  });

  test("Tab sin Shift conserva el menú", () => {
    const prevented = press("Tab", { key: "Tab" });
    expect(prevented).toBe(true);
    updateInput(1 / 60);
    expect(wasPressed("menu")).toBe(true);
    expect(isHeld("menu")).toBe(true);
    release("Tab");
    updateInput(1 / 60);
    expect(isHeld("menu")).toBe(false);
  });

  test("con foco en botón o input fuera del canvas no se interceptan las teclas", () => {
    const button = { tagName: "BUTTON" };
    doc.activeElement = button;
    expect(press("Space", { key: " ", target: button })).toBe(false);
    expect(press("Enter", { key: "Enter", target: button })).toBe(false);
    expect(press("ArrowDown", { key: "ArrowDown", target: button })).toBe(false);
    expect(press("Tab", { key: "Tab", target: button })).toBe(false);
    updateInput(1 / 60);
    expect(wasPressed("confirm")).toBe(false);
    expect(wasPressed("down")).toBe(false);
    expect(wasPressed("menu")).toBe(false);
    expect(wasAnyPressed()).toBe(false);
    expect(firstInputs).toBe(0);

    const input = { tagName: "INPUT" };
    doc.activeElement = input;
    const typed: string[] = [];
    setTextCapture((k) => typed.push(k));
    expect(press("KeyA", { key: "a", target: input })).toBe(false);
    expect(press("ArrowUp", { key: "ArrowUp", target: input })).toBe(false);
    expect(typed).toEqual([]);
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(false);
    setTextCapture(null);

    const pointer = makeEvent({ target: button });
    emit("pointerdown", pointer.event);
    updateInput(1 / 60);
    expect(wasAnyPressed()).toBe(false);
    expect(firstInputs).toBe(0);
  });

  test("con el canvas enfocado las teclas del juego siguen funcionando", () => {
    const canvas = { tagName: "CANVAS" };
    doc.activeElement = canvas;
    expect(press("ArrowUp", { key: "ArrowUp", target: canvas })).toBe(true);
    updateInput(1 / 60);
    expect(wasPressed("up")).toBe(true);
    release("ArrowUp");
    updateInput(1 / 60);
    expect(isHeld("up")).toBe(false);
    expect(firstInputs).toBe(1);
  });
});

describe("escritura del nick", () => {
  test("conserva letras, mayúsculas, AltGr (@) y Retroceso sin disparar botones", () => {
    const typed: string[] = [];
    setTextCapture((k) => typed.push(k));

    expect(press("KeyR", { key: "R" })).toBe(true);
    expect(press("KeyE", { key: "e" })).toBe(true);
    expect(press("KeyA", { key: "A", shiftKey: true })).toBe(true);
    expect(
      press("Digit2", { key: "@", ctrlKey: true, altKey: true, getModifierState: altGraph }),
    ).toBe(true);
    expect(press("Backspace", { key: "Backspace" })).toBe(true);
    expect(press("KeyW", { key: "w" })).toBe(true);

    expect(typed).toEqual(["R", "e", "A", "@", "Backspace", "w"]);

    const prevented = press("KeyC", { key: "c", ctrlKey: true });
    expect(prevented).toBe(false);
    updateInput(1 / 60);
    expect(typed).toEqual(["R", "e", "A", "@", "Backspace", "w"]);
    expect(isHeld("up")).toBe(false);
    expect(isHeld("menu")).toBe(false);
    expect(isHeld("cancel")).toBe(false);
  });
});
