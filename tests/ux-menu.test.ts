import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";
import * as input from "../src/engine/input";
import { wrapText } from "../src/engine/gfx";
import { isRecord, num, str } from "../src/engine/guards";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { SceneStack } from "../src/engine/scene";
import { xpToNext } from "../src/game/combat";
import { game, setState } from "../src/game/game";
import { EXIT_DIALOG_RECT, MenuScene, STATUS_RECT } from "../src/game/menu";
import {
  keyLegend,
  MAIN_LABELS,
  MAIN_RESUME_INDEX,
  MAIN_TITLE_INDEX,
  optionHelp,
  optionRows,
  partyInfoLines,
  progressSummary,
  titleExitBody,
  type MenuMode,
} from "../src/game/menu-info";
import { joinParty, loadGame, newGame, saveGame, type GameState } from "../src/game/state";
import { demoState } from "../src/game/tactics/demo";

type Rect = { x: number; y: number; w: number; h: number };
type TextCall = { text: string; x: number; y: number; color: string };
type RectCall = Rect & { fill: string };

type Recorder = {
  ctx: CanvasRenderingContext2D;
  texts: TextCall[];
  rects: RectCall[];
};

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "createLinearGradient" in value && "fillRect" in value;
}

function makeRecorder(): Recorder {
  let fillStyle: unknown = "#000000";
  const texts: TextCall[] = [];
  const rects: RectCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(fillStyle) });
    },
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, texts, rects };
}

const fontRaw: unknown = await Bun.file(
  new URL("../public/assets/ui/font.json", import.meta.url),
).json();
if (!isRecord(fontRaw) || !Array.isArray(fontRaw.widths)) throw new Error("Fuente inválida");
const FONT_CHARS = Array.from(str(fontRaw.chars));
const FONT_GLYPHS = new Set(FONT_CHARS);
const WIDTHS = new Map<string, number>();
fontRaw.widths.forEach((width, i) => {
  const char = FONT_CHARS[i];
  if (char !== undefined) WIDTHS.set(char, num(width, 6));
});

function textWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const glyph = WIDTHS.get(char);
    if (glyph === undefined) throw new Error(`glifo ausente: ${JSON.stringify(char)}`);
    width += glyph;
  }
  return width;
}

function wrapWithGlyphs(text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next) > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

function visibleTexts(rec: Recorder): string[] {
  return rec.texts.filter((call) => call.color !== "#181010").map((call) => call.text);
}

function assertGlyphsAndBounds(rec: Recorder): void {
  for (const call of rec.texts) {
    for (const char of call.text) expect(FONT_GLYPHS.has(char)).toBe(true);
    expect(call.x).toBeGreaterThanOrEqual(0);
    expect(call.y).toBeGreaterThanOrEqual(1);
    expect(call.x + textWidth(call.text)).toBeLessThanOrEqual(SCREEN_W);
    expect(call.y + 11).toBeLessThanOrEqual(SCREEN_H);
  }
}

function memberOf(state: GameState, id = "novato") {
  const member = state.members[id];
  if (!member) throw new Error(`Falta ${id}`);
  return member;
}

const originalState = game.state;
const originalStack = game.stack;
const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

let pressedKey: string | null = null;
let repeatedKey: string | null = null;
const pressedSpy = spyOn(input, "wasPressed").mockImplementation((key) => key === pressedKey);
const repeatedSpy = spyOn(input, "wasRepeated").mockImplementation((key) => key === repeatedKey);
const titleSpy = spyOn(game.hooks, "title").mockImplementation(() => {});

function setLocation(search: string): void {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
}

function installStorage(store: Map<string, string>): void {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  });
}

function tap(scene: MenuScene, key: string): void {
  const nav = key === "up" || key === "down" || key === "left" || key === "right";
  pressedKey = nav ? null : key;
  repeatedKey = nav ? key : null;
  scene.update(0.016);
  pressedKey = null;
  repeatedKey = null;
}

afterEach(() => {
  pressedKey = null;
  repeatedKey = null;
  titleSpy.mockClear();
  titleSpy.mockImplementation(() => {});
  setState(originalState);
  game.stack = originalStack;
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

afterAll(() => {
  pressedSpy.mockRestore();
  repeatedSpy.mockRestore();
  titleSpy.mockRestore();
});

describe("UX menú: textos y ayudas", () => {
  test("filas principales conservan los índices piloto y renombran Cerrar a Reanudar", () => {
    expect(MAIN_LABELS.slice(0, 5)).toEqual([
      "Objetos",
      "Técnicas",
      "Estado",
      "Formación",
      "Opciones",
    ]);
    expect(MAIN_LABELS[MAIN_RESUME_INDEX]).toBe("Reanudar");
    expect(MAIN_LABELS[MAIN_TITLE_INDEX]).toBe("Título");
    expect(MAIN_LABELS).not.toContain("Cerrar");
  });

  test("cada opción tiene ayuda propia, ATB explícito y cabe en la ventana", () => {
    const settings = newGame().settings;
    const rows = optionRows(settings);
    expect(rows[0]?.label).toBe("Combate ATB");
    expect(rows[0]?.value).toBe("Espera");
    expect(optionRows({ ...settings, battleMode: "active" })[0]?.value).toBe("Activo");
    const helps = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const help = optionHelp(i, settings);
      helps.add(help);
      const lines = wrapWithGlyphs(help, 144);
      expect(lines.length).toBeLessThanOrEqual(3);
      for (const line of lines) expect(textWidth(line)).toBeLessThanOrEqual(144);
      if (i !== 0) expect(help).not.toContain("tiempo se");
    }
    expect(helps.size).toBe(5);
    expect(optionHelp(0, settings)).toContain("ATB");
    expect(optionHelp(0, { ...settings, battleMode: "active" })).toContain("ATB");
    expect(optionHelp(1, settings)).toContain("Ventana");
    expect(optionHelp(2, settings)).toContain("Música");
    expect(optionHelp(3, settings)).toContain("Efectos");
    expect(optionHelp(4, settings)).toContain("Movimiento");
    expect(optionHelp(4, { ...settings, reducedMotion: true })).not.toBe(
      optionHelp(4, { ...settings, reducedMotion: false }),
    );
  });

  test("leyendas de teclas, ayuda de salida y pie de progreso caben con glifos reales", () => {
    const modes: MenuMode[] = [
      "main",
      "items",
      "who",
      "techs",
      "status",
      "order",
      "options",
      "titleConfirm",
    ];
    for (const mode of modes) {
      const lines = keyLegend(mode);
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        expect(textWidth(line)).toBeLessThanOrEqual(76);
        for (const char of line) expect(FONT_GLYPHS.has(char)).toBe(true);
      }
    }
    expect(keyLegend("main").join(" ")).toContain("Flechas");
    expect(keyLegend("main").join(" ")).toContain("X: volver");

    const state = newGame();
    joinParty(state, "stiles");
    for (const line of partyInfoLines(state, false)) {
      expect(textWidth(line)).toBeLessThanOrEqual(144);
      for (const char of line) expect(FONT_GLYPHS.has(char)).toBe(true);
    }
    expect(partyInfoLines(state, true).join(" ")).toContain("Demo: LAN");
    const progress = progressSummary(state);
    expect(progress).toBe(`Próximo nivel: ${xpToNext(1)} XP`);

    for (const body of [
      titleExitBody({ demo: true, hasSave: true }),
      titleExitBody({ demo: false, hasSave: true }),
      titleExitBody({ demo: false, hasSave: false }),
    ]) {
      const lines = wrapWithGlyphs(body, EXIT_DIALOG_RECT.w - 16);
      expect(lines.length).toBeLessThanOrEqual(4);
      for (const line of lines) expect(textWidth(line)).toBeLessThanOrEqual(144);
      expect(body).toContain("chinchetas");
    }
    expect(titleExitBody({ demo: true, hasSave: true })).toContain("ranura demo");
    expect(titleExitBody({ demo: false, hasSave: true })).toContain("guardado");
  });
});

describe("UX menú: dibujo", () => {
  test("la demo se identifica, indica dónde guardar y muestra objetivo y progreso", () => {
    setLocation("?demo=lan");
    const state = demoState();
    if (!state) throw new Error("La demo debería estar activa");
    setState(state);
    const scene = new MenuScene();
    const rec = makeRecorder();
    scene.draw(rec.ctx);
    assertGlyphsAndBounds(rec);
    const texts = visibleTexts(rec);
    expect(texts).toContain("Demo: LAN");
    expect(texts).toContain("Demo: LAN · Ranura demo");
    expect(texts).toContain("Guardar: en las chinchetas.");
    expect(texts).toContain(`Próximo nivel: ${xpToNext(4)} XP`);
    expect(texts.join(" ")).toContain("Busca al troll del escenario.");
    expect(texts).toContain("Flechas: elegir");
    expect(texts).toContain("Z: OK X: volver");
    expect(texts).toContain("Reanudar");
    expect(texts).not.toContain("Cerrar");
  });

  test("fuera de la demo muestra zona, ranura normal y orientación inicial", () => {
    setLocation("");
    setState(newGame());
    const scene = new MenuScene();
    const rec = makeRecorder();
    scene.draw(rec.ctx);
    assertGlyphsAndBounds(rec);
    const texts = visibleTexts(rec);
    expect(texts).toContain("Zona: Plaza");
    expect(texts).not.toContain("Demo: LAN");
    expect(texts).toContain("Guardar: en las chinchetas.");
    expect(texts).toContain("Ranura: normal");
    expect(texts.join(" ")).toContain("Explora y habla con la gente.");
    expect(STATUS_RECT.y + STATUS_RECT.h).toBeLessThanOrEqual(SCREEN_H);
  });

  test("Opciones dibuja ayuda distinta por fila y ATB al día", () => {
    const state = newGame();
    expect(state.settings.battleMode === "wait").toBe(true);
    setState(state);
    const helps: string[] = [];
    for (let i = 0; i < 5; i++) {
      const scene = new MenuScene();
      scene["mode"] = "options";
      scene["option"] = i;
      const rec = makeRecorder();
      scene.draw(rec.ctx);
      assertGlyphsAndBounds(rec);
      const texts = visibleTexts(rec);
      expect(texts).toContain("Combate ATB");
      expect(texts).toContain("Espera");
      const firstLine = wrapText(optionHelp(i, state.settings), 144)[0] ?? "";
      expect(texts).toContain(firstLine);
      helps.push(firstLine);
    }
    expect(new Set(helps).size).toBe(5);

    const scene = new MenuScene();
    scene["mode"] = "options";
    scene["option"] = 0;
    tap(scene, "right");
    expect(state.settings.battleMode === "active").toBe(true);
    const rec = makeRecorder();
    scene.draw(rec.ctx);
    const texts = visibleTexts(rec);
    expect(texts).toContain("Activo");
    expect(texts.some((line) => line.includes("ATB Activo"))).toBe(true);
    tap(scene, "left");
    expect(state.settings.battleMode === "wait").toBe(true);
  });

  test("Estado muestra XP numérica y barra de progreso", () => {
    const state = newGame();
    const novato = memberOf(state);
    novato.level = 2;
    novato.xp = 5;
    setState(state);
    const scene = new MenuScene();
    scene["mode"] = "status";
    scene["who"] = 0;
    const rec = makeRecorder();
    scene.draw(rec.ctx);
    assertGlyphsAndBounds(rec);
    const texts = visibleTexts(rec);
    expect(texts).toContain("XP");
    expect(texts).toContain(`5/${xpToNext(2)}`);
    expect(texts).toContain("Flechas: elegir");
    expect(texts).toContain("Z/X: volver");
    const bars = rec.rects.filter(
      (r) => r.fill === "#f8c060" && r.w > 0 && r.w <= 140 && r.y >= 200,
    );
    expect(bars.length).toBeGreaterThan(0);
  });
});

describe("UX menú: salida segura al título", () => {
  test("Título pide confirmación, conserva el guardado y resuelve el run de campo", async () => {
    setLocation("");
    const store = new Map<string, string>();
    installStorage(store);
    game.stack = new SceneStack();
    const state = newGame();
    setState(state);
    expect(saveGame(state)).toBe(true);
    const key = "mediavida-trigger.save.v1";
    const savedBefore = store.get(key);
    if (savedBefore === undefined) throw new Error("No se guardó la partida");
    expect(loadGame()).not.toBeNull();

    let topAtTitle: unknown = "sin llamar";
    titleSpy.mockImplementation(() => {
      topAtTitle = game.stack.top;
    });
    const scene = new MenuScene();
    const run = game.stack.run(scene);
    let resolved = false;
    void run.then(() => {
      resolved = true;
    });

    for (let i = 0; i < 6; i++) tap(scene, "down");
    expect(scene["main"].index).toBe(MAIN_TITLE_INDEX);
    tap(scene, "confirm");
    expect(scene["mode"]).toBe("titleConfirm");
    expect(scene["exitMenu"].index).toBe(0);
    expect(titleSpy).not.toHaveBeenCalled();
    expect(game.stack.top).toBe(scene);

    const rec = makeRecorder();
    scene.draw(rec.ctx);
    assertGlyphsAndBounds(rec);
    const dialogTexts = visibleTexts(rec).join(" ");
    expect(dialogTexts).toContain("¿Salir al título?");
    expect(dialogTexts).toContain("Seguir jugando");
    expect(dialogTexts).toContain("Salir al título");
    expect(dialogTexts).toContain("guardado");
    expect(dialogTexts).toContain("chinchetas");
    expect(dialogTexts).toContain("Z: sí X:no");

    // Confirmar la opción segura vuelve al menú sin salir.
    tap(scene, "confirm");
    expect(scene["mode"]).toBe("main");
    expect(titleSpy).not.toHaveBeenCalled();

    // Cancelar en la confirmación tampoco sale ni toca el guardado.
    tap(scene, "confirm");
    tap(scene, "cancel");
    expect(scene["mode"]).toBe("main");
    expect(titleSpy).not.toHaveBeenCalled();
    expect(store.get(key)).toBe(savedBefore);

    tap(scene, "confirm");
    tap(scene, "down");
    expect(scene["exitMenu"].index).toBe(1);
    tap(scene, "confirm");
    await Promise.resolve();
    expect(titleSpy).toHaveBeenCalledTimes(1);
    // El menú se cerró antes de mostrar el título para no dejar colgado el await de FieldScene.
    expect(topAtTitle).not.toBe(scene);
    expect(resolved).toBe(true);
    expect(store.get(key)).toBe(savedBefore);
  });

  test("Reanudar cierra el menú sin salir al título", async () => {
    setLocation("");
    game.stack = new SceneStack();
    setState(newGame());
    const scene = new MenuScene();
    const run = game.stack.run(scene);
    let resolved = false;
    void run.then(() => {
      resolved = true;
    });
    for (let i = 0; i < 5; i++) tap(scene, "down");
    expect(scene["main"].index).toBe(MAIN_RESUME_INDEX);
    expect(scene["main"].current?.label).toBe("Reanudar");
    tap(scene, "confirm");
    await Promise.resolve();
    expect(resolved).toBe(true);
    expect(titleSpy).not.toHaveBeenCalled();
    expect(game.stack.top).toBeNull();
  });

  test("la confirmación identifica la demo y su ranura sin borrar nada", () => {
    setLocation("?demo=lan");
    const store = new Map<string, string>();
    installStorage(store);
    const state = demoState();
    if (!state) throw new Error("La demo debería estar activa");
    setState(state);
    store.set("mediavida-trigger.save.v1.demo", "demo-intacta");
    const scene = new MenuScene();
    scene["openExitConfirm"]();
    scene["hasSaveOnExit"] = loadGame() !== null;
    const rec = makeRecorder();
    scene.draw(rec.ctx);
    assertGlyphsAndBounds(rec);
    const dialogTexts = visibleTexts(rec).join(" ");
    expect(dialogTexts).toContain("Demo de la LAN");
    expect(dialogTexts).toContain("ranura demo");
    expect(dialogTexts).toContain("chinchetas");
    expect(store.get("mediavida-trigger.save.v1.demo")).toBe("demo-intacta");
  });
});
