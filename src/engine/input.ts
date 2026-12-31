export type Button = "up" | "down" | "left" | "right" | "confirm" | "cancel" | "menu" | "run";

const KEYMAP: Record<string, Button> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
  KeyZ: "confirm",
  Enter: "confirm",
  Space: "confirm",
  KeyX: "cancel",
  Escape: "cancel",
  Backspace: "cancel",
  KeyC: "menu",
  Tab: "menu",
  ShiftLeft: "run",
  ShiftRight: "run",
};

const ALL: readonly Button[] = ["up", "down", "left", "right", "confirm", "cancel", "menu", "run"];
const REPEAT_DELAY = 0.3;
const REPEAT_RATE = 0.08;
const CONTROL_TAGS = new Set(["BUTTON", "INPUT", "TEXTAREA", "SELECT", "OPTION", "SUMMARY", "A"]);
const CONTROL_SELECTOR =
  "button, input, textarea, select, option, summary, a[href], [contenteditable='true'], [role='button'], [role='textbox'], [role='combobox']";

const keysDown = new Set<string>();
const padHeldBySlot = new Map<number, Set<Button>>();
const held = new Set<Button>();
const pressedNow = new Set<Button>();
const pressedFrame = new Set<Button>();
const repeatTimer = new Map<Button, number>();
const repeatFrame = new Set<Button>();
let anyListener: (() => void) | null = null;
let anyNow = false;
let anyFrame = false;
let textHandler: ((key: string) => void) | null = null;
let suppressPadUntilNeutral = false;

/** While set, printable keys and Backspace go to `handler` instead of mapping to buttons. */
export function setTextCapture(handler: ((key: string) => void) | null): void {
  textHandler = handler;
}

function isAltGraph(e: KeyboardEvent): boolean {
  // Synthetic events in tests may not implement getModifierState.
  return typeof e.getModifierState === "function" && e.getModifierState("AltGraph");
}

function isBrowserShortcut(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey || e.altKey) && !isAltGraph(e);
}

function isHtmlControl(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  if (typeof Element !== "undefined" && target instanceof Element) {
    if (typeof HTMLElement !== "undefined" && target instanceof HTMLElement) {
      if (target.isContentEditable) return true;
    }
    return target.closest(CONTROL_SELECTOR) !== null;
  }
  // Lightweight event targets in tests and embeds only expose tagName.
  if (!("tagName" in target)) return false;
  const { tagName } = target;
  if (typeof tagName !== "string") return false;
  return CONTROL_TAGS.has(tagName.toUpperCase());
}

function isKeyboardFromHtmlControl(e: KeyboardEvent): boolean {
  if (isHtmlControl(e.target)) return true;
  return typeof document !== "undefined" && isHtmlControl(document.activeElement);
}

function textKey(e: KeyboardEvent): string | null {
  if (typeof e.key !== "string") return null;
  if (e.key === "Backspace") return e.key;
  if (e.key.length !== 1) return null;
  // AltGr reports Ctrl+Alt on Windows, and it types "@" on Spanish keyboards.
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  return plain || isAltGraph(e) ? e.key : null;
}

function syncHeld(): void {
  const keyboard = new Set<Button>();
  for (const code of keysDown) {
    const b = KEYMAP[code];
    if (b) keyboard.add(b);
  }
  const pad = new Set<Button>();
  for (const slot of padHeldBySlot.values()) {
    for (const b of slot) pad.add(b);
  }
  for (const b of ALL) {
    const now = keyboard.has(b) || pad.has(b);
    const was = held.has(b);
    if (now && !was) {
      held.add(b);
      pressedNow.add(b);
      anyNow = true;
    } else if (!now && was) {
      held.delete(b);
      repeatTimer.delete(b);
    }
  }
}

function padIsActive(pad: Gamepad | null | undefined): pad is Gamepad {
  if (!pad) return false;
  const connected: unknown = pad.connected;
  return connected !== false;
}

function readPadState(pad: Gamepad): Record<Button, boolean> {
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  const btn = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
  return {
    up: ay < -0.5 || btn(12),
    down: ay > 0.5 || btn(13),
    left: ax < -0.5 || btn(14),
    right: ax > 0.5 || btn(15),
    confirm: btn(0),
    cancel: btn(1),
    menu: btn(3) || btn(9),
    run: btn(2),
  };
}

function setPadSlot(index: number, next: readonly Button[]): void {
  const prev = padHeldBySlot.get(index);
  if (!prev && next.length === 0) return;
  const nextSet = new Set(next);
  for (const b of nextSet) {
    if (!prev?.has(b)) anyNow = true;
  }
  if (nextSet.size === 0) padHeldBySlot.delete(index);
  else padHeldBySlot.set(index, nextSet);
  syncHeld();
}

function clearPadSlots(): void {
  if (padHeldBySlot.size === 0) return;
  padHeldBySlot.clear();
  syncHeld();
}

export function initInput(onFirstInput: () => void): void {
  anyListener = onFirstInput;
  window.addEventListener("keydown", (e) => {
    if (isKeyboardFromHtmlControl(e)) return;
    // Shift+Tab must reach the browser so focus can leave the canvas.
    if (e.shiftKey && e.code === "Tab") return;
    if (isBrowserShortcut(e)) return;
    const b = KEYMAP[e.code];
    anyListener?.();
    if (!e.repeat) anyNow = true;
    const text = textHandler ? textKey(e) : null;
    if (text) {
      e.preventDefault();
      // A confirm key still held from the previous screen must not type a letter.
      if (!e.repeat || text === "Backspace") textHandler?.(text);
      return;
    }
    if (!b) return;
    e.preventDefault();
    if (!keysDown.has(e.code)) {
      keysDown.add(e.code);
      syncHeld();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (keysDown.delete(e.code)) syncHeld();
  });
  window.addEventListener("blur", () => {
    keysDown.clear();
    padHeldBySlot.clear();
    for (const b of ALL) {
      held.delete(b);
      repeatTimer.delete(b);
    }
    pressedNow.clear();
    pressedFrame.clear();
    repeatFrame.clear();
    anyNow = false;
    anyFrame = false;
    suppressPadUntilNeutral = true;
  });
  // Inside an embed (itch.io) a click is what gives the page keyboard focus.
  window.addEventListener("pointerdown", (e) => {
    if (isHtmlControl(e.target)) return;
    window.focus();
    anyListener?.();
    anyNow = true;
  });
}

function pollGamepad(): void {
  const raw =
    typeof navigator !== "undefined" && typeof navigator.getGamepads === "function"
      ? navigator.getGamepads()
      : [];
  const pads = raw ?? [];
  if (suppressPadUntilNeutral) {
    let anyActive = false;
    for (const pad of pads) {
      if (!padIsActive(pad)) continue;
      const state = readPadState(pad);
      if (ALL.some((b) => state[b])) {
        anyActive = true;
        break;
      }
    }
    if (anyActive) {
      clearPadSlots();
      return;
    }
    suppressPadUntilNeutral = false;
  }
  const indices = new Set<number>(padHeldBySlot.keys());
  const count = Math.max(pads.length, 4);
  for (let i = 0; i < count; i++) indices.add(i);
  for (const i of indices) {
    const pad = pads[i] ?? null;
    if (!padIsActive(pad)) {
      setPadSlot(i, []);
      continue;
    }
    const state = readPadState(pad);
    const next: Button[] = [];
    for (const b of ALL) if (state[b]) next.push(b);
    setPadSlot(i, next);
    if (next.length > 0) anyListener?.();
  }
}
/** Call once per frame before updating scenes. */
export function updateInput(dt: number): void {
  pollGamepad();
  pressedFrame.clear();
  repeatFrame.clear();
  for (const b of pressedNow) pressedFrame.add(b);
  pressedNow.clear();
  anyFrame = anyNow;
  anyNow = false;
  for (const b of ALL) {
    // A tap released before this frame still moves menu cursors once.
    if (!held.has(b)) {
      repeatTimer.delete(b);
      if (pressedFrame.has(b)) repeatFrame.add(b);
      continue;
    }
    if (pressedFrame.has(b)) {
      repeatTimer.set(b, REPEAT_DELAY);
      repeatFrame.add(b);
      continue;
    }
    const t = (repeatTimer.get(b) ?? REPEAT_DELAY) - dt;
    if (t <= 0) {
      repeatFrame.add(b);
      repeatTimer.set(b, REPEAT_RATE);
    } else {
      repeatTimer.set(b, t);
    }
  }
}

export function isHeld(b: Button): boolean {
  return held.has(b);
}

export function wasPressed(b: Button): boolean {
  return pressedFrame.has(b);
}

/** Pressed this frame or auto-repeating while held; for menu cursors. */
export function wasRepeated(b: Button): boolean {
  return repeatFrame.has(b);
}

/** Any key, pad button or click this frame; for "press to start" screens. */
export function wasAnyPressed(): boolean {
  return anyFrame;
}
