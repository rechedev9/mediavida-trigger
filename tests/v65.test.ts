import { expect, test } from "bun:test";
import { nucleo } from "../src/data/maps/nucleo";
import { AGREEMENT_ECHOES, decide, epilogue, timeline } from "../src/data/timeline";
import { choose } from "../src/game/dialogue";
import { creditLayout, creditLines, creditScroll } from "../src/game/ending";
import { game } from "../src/game/game";
import { drawNucleo } from "../src/game/nucleo-art";
import { newGame, serialize } from "../src/game/state";
import { threadAlly } from "../src/game/thread-art";

function isCanvas(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function pixels() {
  const image = new Map<number, string>();
  const ctx = {
    fillStyle: "",
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText() {},
    fillRect(x: number, y: number, w: number, h: number) {
      if (![x, y, w, h].every(Number.isInteger)) throw new Error("Subpíxel");
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) image.set((y + j) * 320 + x + i, this.fillStyle);
    },
  };
  if (!isCanvas(ctx)) throw new Error("Contexto");
  return { ctx, at: (x: number, y: number) => image.get(y * 320 + x) };
}

test("V65: cambiar la prosa conserva los cuatro CRT del Núcleo; Volver no decide", async () => {
  const state = newGame();
  state.flags.mystee = 1;
  const warnings: string[] = [];
  let choice = 0;
  await decide({
    state,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    say: async () => {},
    flash: async () => {},
    sfx: () => {},
    choose: async (o) => {
      expect(timeline(state)).toBeUndefined();
      const route = o.threadRoute;
      if (o.who) {
        expect(route).toBeUndefined();
        return choice++;
      }
      if (!route) throw new Error(o.text);
      warnings.push(route);
      expect(o.preselect).toBe(1);
      const core = pixels(),
        scene = pixels();
      drawNucleo(core.ctx, nucleo, route, 0, 0);
      const result = choose({ ...o, text: "¿Seguimos adelante?", choices: ["Sí", "Atrás"] });
      const dialogue = game.stack.top;
      if (!dialogue) throw new Error("Falta diálogo");
      try {
        dialogue.draw(scene.ctx);
      } finally {
        game.stack.finish(dialogue, 1);
      }
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 9; i++)
          expect(scene.at(33 + i * 3, 73 + j * 3)).toBe(core.at(75 + i * 2, 8 + j * 2));
      return result;
    },
  });
  expect(warnings).toEqual(["closed", "open", "copy", "trace"]);
  expect(state.flags).toEqual({ mystee: 1, "timeline-pending": 1 });
});

test("V65: solo aparecen aliados con eco de acuerdo activo en la campaña táctica", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  const state = newGame();
  try {
    const location = { search: "?tactics=all" };
    Object.defineProperty(globalThis, "location", { configurable: true, value: location });
    for (const [i, { flag }] of AGREEMENT_ECHOES.entries()) {
      state.flags = { timeline: 2, [flag]: 0 };
      expect(threadAlly(state)).toBeUndefined();
      state.flags[flag] = 1;
      expect(threadAlly(state)).toBe(["gran-troll", "banhammer", "ia-suprema", "troll"][i]);
      location.search = "";
      expect(threadAlly(state)).toBeUndefined();
      location.search = "?tactics=all";
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  }
});

const endings: [string, Record<string, number>][] = [
  ["El último usuario", { timeline: 1 }],
  ["Después del ruido", { timeline: 2 }],
  ["Lagvos eterno", { timeline: 2, eternal: 1 }],
  ["La quedada", { timeline: 2, relay: 1 }],
  ["La última copia", { timeline: 3 }],
  ["Renacimiento", { timeline: 3, repaired: 1, answered: 1 }],
  ["La silla vacía", { timeline: 4 }],
  ["Una silla más", { timeline: 4, repaired: 1, answered: 1 }],
];
for (const [title, flags] of endings)
  test(`V65: ${title}`, () => {
    const state = newGame();
    state.flags = { ...flags };
    const before = serialize(state);
    const lines = creditLines(state);
    expect(lines[1]?.text).toBe(title);
    expect(lines.slice(1, 4).map((line) => line.text)).toEqual(epilogue(state));
    expect(creditLayout(lines, creditScroll(lines)).at(-1)).toMatchObject({ text: "FIN", y: 96 });
    expect(serialize(state)).toBe(before);
  });
