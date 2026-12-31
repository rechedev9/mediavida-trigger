import { describe, expect, test } from "bun:test";
import { currentWindowTheme, LINE_H, measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { drawHistory, HISTORY_LIMIT, record } from "../src/game/tactics/history";
import type { Match } from "../src/game/tactics/types";

type TextCall = { text: string; x: number; y: number; color: string };
type RectCall = { x: number; y: number; w: number; h: number };

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units: [],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
    ...overrides,
  };
}

function isCanvasContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "createLinearGradient" in value;
}

function makeCanvas(): {
  ctx: CanvasRenderingContext2D;
  texts: TextCall[];
  rects: RectCall[];
} {
  const gradient = { addColorStop() {} };
  const texts: TextCall[] = [];
  const rects: RectCall[] = [];
  const pen = { fillStyle: "", globalAlpha: 1 };
  const ctx = {
    get fillStyle() {
      return pen.fillStyle;
    },
    set fillStyle(value: string) {
      pen.fillStyle = value;
    },
    get globalAlpha() {
      return pen.globalAlpha;
    },
    set globalAlpha(value: number) {
      pen.globalAlpha = value;
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h });
    },
    strokeRect() {},
    createLinearGradient() {
      return gradient;
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: pen.fillStyle });
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage() {},
  };
  if (!isCanvasContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, texts, rects };
}

const ENTRY_LEFT = 12;
const ENTRY_RIGHT = 244;
const ENTRY_TOP = 10;
const ENTRY_BOTTOM = 212;
const SHADOW_COLOR = "#181010";

/** Sin fuente cargada, drawText dibuja tres sombras y el texto principal. */
function primaryCalls(texts: TextCall[]): TextCall[] {
  return texts.filter((call) => call.color !== SHADOW_COLOR);
}

function expectInsideOverlay(texts: TextCall[]): void {
  for (const call of texts) {
    const top = call.y - 1;
    // Las sombras se desplazan un píxel a la derecha y abajo, aún dentro del marco.
    expect(call.x).toBeGreaterThanOrEqual(ENTRY_LEFT);
    expect(call.x + measureText(call.text)).toBeLessThanOrEqual(ENTRY_RIGHT + 1);
    expect(top).toBeGreaterThanOrEqual(ENTRY_TOP);
    expect(top + LINE_H).toBeLessThanOrEqual(ENTRY_BOTTOM);
  }
  for (const call of primaryCalls(texts)) {
    const top = call.y - 1;
    expect(call.x).toBeGreaterThanOrEqual(ENTRY_LEFT);
    expect(call.x + measureText(call.text)).toBeLessThanOrEqual(ENTRY_RIGHT);
    expect(top).toBeGreaterThanOrEqual(ENTRY_TOP);
    expect(top + LINE_H).toBeLessThanOrEqual(ENTRY_BOTTOM);
  }
}

describe("T69 historial breve de la ronda", () => {
  test("record registra acciones, interrupciones, terreno y cambios de turno en orden", () => {
    const m = makeMatch({ round: 2 });
    record(m, "  Novato ataca a Spambot #1: 12 de daño.  ");
    record(m, "   \n\t ");
    record(m, "Spambot interrumpe a Novato: pierde la acción.");
    record(m, "El charco de aceite quema a Spambot #1: 4 de daño.");
    record(m, "Turno de Novato: Spambot interrumpió su acción.");

    expect(m.log).toEqual([
      "Novato ataca a Spambot #1: 12 de daño.",
      "Spambot interrumpe a Novato: pierde la acción.",
      "El charco de aceite quema a Spambot #1: 4 de daño.",
      "Turno de Novato: Spambot interrumpió su acción.",
    ]);
    expect(m.round).toBe(2);
  });

  test("record limita el historial y descarta las entradas más antiguas", () => {
    const m = makeMatch();
    for (let i = 1; i <= HISTORY_LIMIT + 12; i++) record(m, `Entrada ${i}`);

    expect(m.log).toHaveLength(HISTORY_LIMIT);
    expect(m.log[0]).toBe("Entrada 13");
    expect(m.log.at(-1)).toBe(`Entrada ${HISTORY_LIMIT + 12}`);

    const oversize = makeMatch({
      log: Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => `Vieja ${i}`),
    });
    record(oversize, "Nueva");
    expect(oversize.log).toHaveLength(HISTORY_LIMIT);
    expect(oversize.log.at(-1)).toBe("Nueva");
    expect(oversize.log).not.toContain("Vieja 0");
  });

  test("drawHistory muestra la ronda y un estado vacío legible sin entradas", () => {
    const m = makeMatch({ round: 3 });
    const { ctx, texts, rects } = makeCanvas();
    drawHistory(ctx, m);

    expect(texts.map((call) => call.text)).toContain("Historial");
    expect(texts.map((call) => call.text)).toContain("Ronda 3");
    expect(texts.map((call) => call.text)).toContain("Sin movimientos aún.");
    expectInsideOverlay(texts);

    expect(rects).toContainEqual({ x: 0, y: 0, w: SCREEN_W, h: SCREEN_H });
    expect(rects).toContainEqual({ x: 4, y: 4, w: SCREEN_W - 8, h: SCREEN_H - 8 });
    for (const rect of rects) {
      if (rect.w === SCREEN_W && rect.h === SCREEN_H) continue;
      expect(rect.x).toBeGreaterThanOrEqual(4);
      expect(rect.y).toBeGreaterThanOrEqual(4);
      expect(rect.x + rect.w).toBeLessThanOrEqual(SCREEN_W - 4);
      expect(rect.y + rect.h).toBeLessThanOrEqual(SCREEN_H - 4);
    }
    expect(m.log).toEqual([]);
    expect(m.round).toBe(3);
  });

  test("drawHistory enseña las últimas entradas, marca la más reciente y respeta el límite de filas", () => {
    const m = makeMatch({ round: 2 });
    for (let i = 1; i <= 20; i++) record(m, `Acción ${String(i).padStart(2, "0")}`);
    const { ctx, texts } = makeCanvas();
    drawHistory(ctx, m);

    expectInsideOverlay(texts);
    const shown = texts.map((call) => call.text);
    expect(shown).toContain("Ronda 2");
    expect(shown).not.toContain("Acción 05");
    expect(shown).toContain("Acción 06");
    expect(shown).toContain("Acción 19");
    expect(shown).toContain("Acción 20");

    const main = primaryCalls(texts);
    const older = main.find((call) => call.text === "Acción 19");
    const latest = main.find((call) => call.text === "Acción 20");
    const marker = main.find((call) => call.text === ">");
    if (!older || !latest || !marker) throw new Error("Faltan marcas del historial");

    expect(older.y).toBeLessThan(latest.y);
    expect(marker.x).toBe(ENTRY_LEFT);
    expect(marker.y).toBe(latest.y);
    expect(marker.color).toBe(currentWindowTheme().tint);
    expect(latest.color).toBe(currentWindowTheme().tint);
    expect(older.color).toBe("#f8f8f8");
    expect(main.filter((call) => call.text === ">")).toHaveLength(1);
  });

  test("drawHistory parte líneas largas sin salirse del panel ni perder el final", () => {
    const m = makeMatch({ round: 1 });
    const longWord = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(12);
    const phrase =
      "Novato ataca a Spam #1 con Empuje y lo lanza contra la mesa: 14 de daño, y el charco de aceite prende.";
    record(m, phrase);
    record(m, longWord);
    const { ctx, texts } = makeCanvas();
    drawHistory(ctx, m);

    expectInsideOverlay(texts);
    const main = primaryCalls(texts);
    const chunks = main.filter((call) => /^[A-Z]+$/.test(call.text));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((call) => call.text).join("")).toBe(longWord);
    for (const chunk of chunks) expect(measureText(chunk.text)).toBeLessThanOrEqual(224);

    const visible = main
      .filter(
        (call) => call.text !== "Historial" && !call.text.startsWith("Ronda") && call.text !== ">",
      )
      .map((call) => call.text)
      .join(" ");
    expect(visible).toContain("charco de aceite prende.");
    expect(visible).toContain(phrase);
  });

  test("dibujar el historial no avanza la simulación ni altera el estado de la batalla", () => {
    const m = makeMatch({
      round: 4,
      order: ["p0", "e0"],
      flags: { "fire-shield": 1, turno: 3 },
      devices: [{ id: "crt1", kind: "power", on: true, x: 2, y: 3 }],
      intents: [{ actor: "e0", name: "Zasca", target: "p0", cells: [{ x: 1, y: 1 }], damage: 9 }],
      log: ["Novato ataca a Spambot #1: 12 de daño.", "Spambot contraataca: 5 de daño."],
    });
    const logRef = m.log;
    const orderRef = m.order;
    const before = {
      round: m.round,
      order: [...m.order],
      log: [...m.log],
      flags: { ...m.flags },
      units: m.units.map((unit) => ({ ...unit })),
      devices: m.devices.map((device) => ({ ...device })),
      intents: m.intents.map((intent) => ({ ...intent, cells: [...intent.cells] })),
    };
    const { ctx } = makeCanvas();
    drawHistory(ctx, m);
    drawHistory(ctx, m);

    expect(m.round).toBe(before.round);
    expect(m.order).toBe(orderRef);
    expect(m.order).toEqual(before.order);
    expect(m.log).toBe(logRef);
    expect(m.log).toEqual(before.log);
    expect(m.flags).toEqual(before.flags);
    expect(m.units).toEqual(before.units);
    expect(m.devices).toEqual(before.devices);
    expect(m.intents).toEqual(before.intents);
    expect(ctx.globalAlpha).toBe(1);
  });
});
