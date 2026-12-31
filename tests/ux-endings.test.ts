import { describe, expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { PARTY } from "../src/data/party";
import {
  AGREEMENT_ECHOES,
  endingReactions,
  epilogue,
  LIE_ECHOES,
  OFFER_REFUSED_FLAG,
  REFUSAL_ECHO,
  REPAIR_ECHO,
  terminal,
} from "../src/data/timeline";
import { isRecord, num, str } from "../src/engine/guards";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import * as tiles from "../src/engine/tilemap";
import { creditLayout, creditLines, creditScroll } from "../src/game/ending";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import type { ScriptApi } from "../src/game/script-api";
import {
  joinParty,
  newGame,
  parseSave,
  serialize,
  setFlag,
  type GameState,
} from "../src/game/state";
import {
  LIE_ADMITTED,
  LIE_DECLINED,
  LIE_DENIED,
  LIE_FLAG,
  LIE_TOLD,
} from "../src/game/tactics/lie";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

async function withSearch<T>(search: string | undefined, fn: () => Promise<T> | T): Promise<T> {
  if (search === undefined) Reflect.deleteProperty(globalThis, "location");
  else Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    return await fn();
  } finally {
    if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
    else Reflect.deleteProperty(globalThis, "location");
  }
}

function stateWith(flags: Record<string, number> = {}): GameState {
  const state = newGame();
  for (const [name, value] of Object.entries(flags)) setFlag(state, name, value);
  return state;
}

function fullParty(flags: Record<string, number>): GameState {
  const state = stateWith(flags);
  for (const member of PARTY) joinParty(state, member.id);
  return state;
}

function loadGlyphs(raw: unknown): Map<string, number> {
  if (!isRecord(raw) || !Array.isArray(raw.widths)) throw new Error("Fuente inválida");
  const widths = raw.widths.map((width: unknown) => num(width, 8));
  return new Map(
    Array.from(str(raw.chars)).map((char, index) => [char, widths[index] ?? 8] as const),
  );
}

const fontRaw: unknown = await Bun.file(
  new URL("../public/assets/ui/font.json", import.meta.url),
).json();
const glyphs = loadGlyphs(fontRaw);

function textWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const glyph = glyphs.get(char);
    if (glyph === undefined) throw new Error(`Glifo ausente: ${char}`);
    width += glyph;
  }
  return width;
}

function wrapLines(text: string, maxWidth: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next) > maxWidth) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  return out;
}

type TerminalApi = Parameters<typeof terminal>[0];

function terminalHarness(state: GameState, picks: number[]) {
  const lines: string[] = [];
  const endings: string[] = [];
  const queue = [...picks];
  const api: TerminalApi = {
    state,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    say: async (_who, text) => {
      lines.push(text);
    },
    flash: async () => {},
    choose: async (options) => {
      if (!queue.length) throw new Error(`Elección inesperada: ${options.choices.join(" | ")}`);
      return queue.shift() ?? 0;
    },
    ending: async () => {
      endings.push(epilogue(state)[0] ?? "");
    },
  };
  return { api, lines, endings, queue };
}

function scriptApi(state: GameState, said: string[]): ScriptApi {
  return {
    state,
    say: async (_who, text) => {
      said.push(text);
    },
    choose: async () => {
      throw new Error("Elección inesperada");
    },
    wait: async () => {},
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {},
    shake: () => {},
    music: () => {},
    sfx: () => {},
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: async () => {},
    give: async () => {},
    battle: async () => true,
    warp: async () => {},
    npcWalk: async () => {},
    npcFace: () => {},
    npcShow: () => {},
    npcPlace: () => {},
    playerWalk: async () => {},
    playerFace: () => {},
    healParty: () => {},
    shop: async () => {},
    saveMenu: async () => {},
    ending: async () => {},
  };
}

const BASE_ENDINGS: readonly { id: string; flags: Record<string, number>; expected: string[] }[] = [
  {
    id: "original",
    flags: {},
    expected: [
      "",
      "Lagvos ha caído. El foro vuelve a cargar.",
      "Los hilos se bumpean solos otra vez.",
    ],
  },
  {
    id: "cerrar el hilo",
    flags: { timeline: 1 },
    expected: [
      "El último usuario",
      "Un solo usuario conectado.",
      "Abres un hilo. Esta vez lo dejas abierto.",
    ],
  },
  {
    id: "abierto sin firmas",
    flags: { timeline: 2 },
    expected: [
      "Después del ruido",
      "Se han borrado millones de respuestas.",
      "Queda una: ¿jugamos mañana?",
    ],
  },
  {
    id: "abierto con firmas",
    flags: { timeline: 2, relay: 1 },
    expected: ["La quedada", "Jastro vuelve a pasar lista.", "Por fin responden personas."],
  },
  {
    id: "abierto eterno",
    flags: { timeline: 2, eternal: 1 },
    expected: [
      "Lagvos eterno",
      "Tu firma sigue en cada hilo.",
      "Nadie recuerda quién la escribió.",
    ],
  },
  {
    id: "copia sin respuesta",
    flags: { timeline: 3 },
    expected: [
      "La última copia",
      "Guardas el disquete en un cajón.",
      "A veces se oye girar el lector.",
    ],
  },
  {
    id: "copia respondida",
    flags: { timeline: 3, repaired: 1, answered: 1 },
    expected: ["Renacimiento", "2036. Hay una respuesta nueva.", "Esta vez ha tardado un minuto."],
  },
  {
    id: "investigación sin respuesta",
    flags: { timeline: 4 },
    expected: [
      "La silla vacía",
      "Mystee espera hasta el amanecer.",
      "Nadie ocupa el último sitio.",
    ],
  },
  {
    id: "investigación respondida",
    flags: { timeline: 4, repaired: 1, answered: 1 },
    expected: [
      "Una silla más",
      "2005. Lagvos llega tarde a la LAN.",
      "Mystee le presta un cable de red.",
    ],
  },
];

const ALL_ECHO_FLAGS = {
  "agreement:lan:boss": 1,
  "agreement:mafia:boss": 1,
  "agreement:cueva:boss": 1,
  "agreement:lan:s3": 1,
  [LIE_FLAG]: LIE_ADMITTED,
  [OFFER_REFUSED_FLAG]: 1,
  repaired: 1,
};

describe("UX finales: acuerdos, mentira, rechazo y reparación", () => {
  test("cada acuerdo real deja su línea memorable y los acuerdos inventados no", async () => {
    await withSearch("?tactics=all", () => {
      const base = epilogue(stateWith({ timeline: 4 }));
      expect(base).toEqual([
        "La silla vacía",
        "Mystee espera hasta el amanecer.",
        "Nadie ocupa el último sitio.",
      ]);

      for (const echo of AGREEMENT_ECHOES) {
        const state = stateWith({ timeline: 4, [echo.flag]: 1 });
        const ep = epilogue(state);
        expect(ep[0]).toBe("La silla vacía");
        expect(ep[1]).toBe("Mystee espera hasta el amanecer.");
        expect(ep.at(-1)).toBe("Nadie ocupa el último sitio.");
        expect(ep.filter((line) => line === echo.text)).toHaveLength(1);
        expect(endingReactions(state)).toEqual([echo.text]);
      }

      const all = epilogue(stateWith({ timeline: 4, ...ALL_ECHO_FLAGS }));
      expect(all.slice(0, -1)).toEqual([
        "La silla vacía",
        "Mystee espera hasta el amanecer.",
        ...AGREEMENT_ECHOES.map((echo) => echo.text),
        LIE_ECHOES[LIE_ADMITTED],
        REPAIR_ECHO,
      ]);
      expect(all.at(-1)).toBe("Nadie ocupa el último sitio.");

      for (const fake of ["agreement:oro:boss", "agreement:futuro:s9", "agreement:lan:boss:otro"]) {
        const state = stateWith({ timeline: 4, [fake]: 1 });
        expect(epilogue(state)).toEqual(base);
      }
      const zero = stateWith({ timeline: 4, "agreement:lan:boss": 0 });
      expect(epilogue(zero)).toEqual(base);
    });
  });

  test("la mentira anterior distingue admisión y negación; no mentir no añade reacción", async () => {
    await withSearch("?tactics=all", () => {
      const admitted = epilogue(stateWith({ timeline: 2, relay: 1, [LIE_FLAG]: LIE_ADMITTED }));
      const denied = epilogue(stateWith({ timeline: 2, relay: 1, [LIE_FLAG]: LIE_DENIED }));
      expect(admitted).toContain(LIE_ECHOES[LIE_ADMITTED]);
      expect(admitted).not.toContain(LIE_ECHOES[LIE_DENIED]);
      expect(denied).toContain(LIE_ECHOES[LIE_DENIED]);
      expect(denied).not.toContain(LIE_ECHOES[LIE_ADMITTED]);
      expect(admitted[0]).toBe("La quedada");
      expect(denied[0]).toBe("La quedada");
      expect(admitted.at(-1)).toBe("Por fin responden personas.");
      expect(denied.at(-1)).toBe("Por fin responden personas.");

      for (const lie of [LIE_TOLD, LIE_DECLINED, 0]) {
        const state = stateWith({ timeline: 2, relay: 1, [LIE_FLAG]: lie });
        expect(epilogue(state)).toEqual([
          "La quedada",
          "Jastro vuelve a pasar lista.",
          "Por fin responden personas.",
        ]);
      }
    });
  });

  test("el rechazo explícito de la oferta de Lagvos se recuerda solo en campaña táctica y no revive a Lagvos", async () => {
    await withSearch("?tactics=all", async () => {
      for (const picks of [[-1], [0, -1]]) {
        const state = stateWith({ timeline: 2, relay: 1 });
        state.map = "nucleo";
        const before = structuredClone(state);
        const run = terminalHarness(state, picks);
        await terminal(run.api);
        expect(run.queue).toHaveLength(0);
        expect(state).toEqual(before);
        expect(run.endings).toEqual([]);
      }

      const state = stateWith({ timeline: 2, relay: 1 });
      state.map = "nucleo";
      const run = terminalHarness(state, [0, 0]);
      await terminal(run.api);
      expect(run.queue).toHaveLength(0);
      expect(run.endings).toEqual([]);
      expect(run.lines).toContain("Si vuelvo a escribir, será con mis palabras.");
      expect(state.flags[OFFER_REFUSED_FLAG]).toBe(1);
      expect(state.flags.eternal).toBeUndefined();
      expect(state.flags.lagvos).toBeUndefined();
      expect(state.flags.answered).toBeUndefined();

      const ep = epilogue(state);
      expect(ep[0]).toBe("La quedada");
      expect(ep).toContain(REFUSAL_ECHO);
      expect(ep.at(-1)).toBe("Por fin responden personas.");
      const saved = parseSave(serialize(state));
      if (!saved) throw new Error("Guardado ilegible");
      expect(saved.flags[OFFER_REFUSED_FLAG]).toBe(1);
      expect(epilogue(saved)).toEqual(ep);

      saved.flags.eternal = 1;
      expect(epilogue(saved)[0]).toBe("Lagvos eterno");
      expect(epilogue(saved)).not.toContain(REFUSAL_ECHO);
    });

    await withSearch("", async () => {
      const state = stateWith({ timeline: 2, relay: 1 });
      state.map = "nucleo";
      const before = structuredClone(state);
      const run = terminalHarness(state, [0, 0]);
      await terminal(run.api);
      expect(run.queue).toHaveLength(0);
      expect(run.endings).toEqual([]);
      expect(state).toEqual(before);
      expect(epilogue(state)).toEqual([
        "La quedada",
        "Jastro vuelve a pasar lista.",
        "Por fin responden personas.",
      ]);
    });
  });

  test("reparar la LAN se reconoce en la campaña táctica sin cambiar el cierre ni el ATB", async () => {
    await withSearch("?tactics=all", () => {
      const copy = stateWith({ timeline: 3, repaired: 1 });
      const ep = epilogue(copy);
      expect(ep[0]).toBe("La última copia");
      expect(ep).toContain(REPAIR_ECHO);
      expect(ep.at(-1)).toBe("A veces se oye girar el lector.");

      const peace = epilogue(stateWith({ timeline: 4, repaired: 1, answered: 1 }));
      expect(peace[0]).toBe("Una silla más");
      expect(peace).toContain(REPAIR_ECHO);
      expect(peace.at(-1)).toBe("Mystee le presta un cable de red.");
    });

    await withSearch("", () => {
      expect(epilogue(stateWith({ timeline: 3, repaired: 1 }))).toEqual([
        "La última copia",
        "Guardas el disquete en un cajón.",
        "A veces se oye girar el lector.",
      ]);
      expect(epilogue(stateWith({ timeline: 4, repaired: 1, answered: 1 }))).toEqual([
        "Una silla más",
        "2005. Lagvos llega tarde a la LAN.",
        "Mystee le presta un cable de red.",
      ]);
    });
  });

  test("la escena final del Núcleo añade las reacciones solo en campaña táctica", async () => {
    const after = mapDef("nucleo").spawns.find((spawn) => spawn.id === "boss")?.after;
    if (!after) throw new Error("Falta nucleo/boss.after");
    const flags = {
      timeline: 3,
      repaired: 1,
      [LIE_FLAG]: LIE_DENIED,
      "agreement:cueva:boss": 1,
    };
    await withSearch("?tactics=all", async () => {
      const state = stateWith(flags);
      const said: string[] = [];
      await after(scriptApi(state, said));
      const ally = AGREEMENT_ECHOES.find((echo) => echo.flag === "agreement:cueva:boss");
      if (!ally) throw new Error("Falta el eco de la IA Suprema");
      expect(said).toContain(LIE_ECHOES[LIE_DENIED]);
      expect(said).toContain(ally.text);
      expect(said).toContain(REPAIR_ECHO);
      expect(said.at(-1)).toBe(REPAIR_ECHO);
    });
    await withSearch("", async () => {
      const state = stateWith(flags);
      const said: string[] = [];
      await after(scriptApi(state, said));
      expect(said).not.toContain(LIE_ECHOES[LIE_DENIED]);
      expect(said).not.toContain(AGREEMENT_ECHOES[0]?.text);
      expect(said).not.toContain(REPAIR_ECHO);
    });
  });

  test("títulos, orden y cierres previos se conservan; el ATB no cambia aunque tenga marcas nuevas", async () => {
    for (const base of BASE_ENDINGS) {
      await withSearch("?tactics=all", () => {
        if (!base.flags.repaired) expect(epilogue(stateWith(base.flags))).toEqual(base.expected);

        const state = stateWith({ ...base.flags, ...ALL_ECHO_FLAGS });
        const ep = epilogue(state);
        expect(ep[0]).toBe(base.expected[0]);
        expect(ep[1]).toBe(base.expected[1]);
        expect(ep.at(-1)).toBe(base.expected.at(-1));
        let cursor = -1;
        for (const line of base.expected) {
          const index = ep.indexOf(line, cursor + 1);
          expect(index).toBeGreaterThan(cursor);
          cursor = index;
        }
      });
      for (const search of ["", "?tactics=1"]) {
        await withSearch(search, () => {
          for (const flags of [base.flags, { ...base.flags, ...ALL_ECHO_FLAGS }]) {
            expect(epilogue(stateWith(flags))).toEqual(base.expected);
          }
        });
      }
    }
  });

  test("los textos nuevos caben en 256x224, en créditos y en el cuadro de diálogo", async () => {
    const reactionLines = [
      ...AGREEMENT_ECHOES.map((echo) => echo.text),
      LIE_ECHOES[LIE_ADMITTED],
      LIE_ECHOES[LIE_DENIED],
      REFUSAL_ECHO,
      REPAIR_ECHO,
    ];
    for (const line of reactionLines) {
      expect(textWidth(line)).toBeLessThanOrEqual(240);
      const wrapped = wrapLines(line, 220);
      expect(wrapped.length).toBeLessThanOrEqual(2);
      for (const part of wrapped) expect(textWidth(part)).toBeLessThanOrEqual(220);
    }

    await withSearch("?tactics=all", () => {
      const cases: GameState[] = [];
      for (const base of BASE_ENDINGS) {
        cases.push(fullParty({ ...base.flags, ...ALL_ECHO_FLAGS }));
      }
      for (const state of cases) {
        const lines = creditLines(state);
        expect(lines[0]?.text).toBe("MEDIAVIDA TRIGGER");
        expect(lines.at(-1)?.text).toBe("FIN");
        const end = creditScroll(lines);
        for (const scroll of [0, end / 2, end]) {
          for (const line of creditLayout(lines, scroll)) {
            expect(textWidth(line.text)).toBeLessThanOrEqual(SCREEN_W);
            if (line.fade > 0) {
              expect(line.y).toBeGreaterThanOrEqual(0);
              expect(line.y).toBeLessThanOrEqual(SCREEN_H);
            }
          }
        }
        expect(end / 14).toBeLessThanOrEqual(120);
        const fin = creditLayout(lines, end).at(-1);
        expect(fin?.text).toBe("FIN");
        expect(fin?.fade).toBe(1);
        expect(fin?.y).toBeGreaterThan(0);
        expect(fin?.y).toBeLessThan(184);
      }
    });
  });

  test("recargar tras vencer a Lagvos no lo revive ni convierte el disquete en contradicción", async () => {
    const previous = game.state;
    const load = spyOn(tiles, "loadTileset").mockResolvedValue({
      id: mapDef("nucleo").tileset,
      image: null,
      size: tiles.TILE,
      columns: 16,
      tiles: new Map(),
    });
    try {
      await withSearch("?tactics=all", async () => {
        const state = stateWith({
          timeline: 3,
          repaired: 1,
          answered: 1,
          lagvos: 1,
          "nucleo-intro": 1,
          "nucleo-repaired": 1,
          "agreement:mafia:boss": 1,
        });
        const saved = parseSave(serialize(state));
        if (!saved) throw new Error("Guardado ilegible");
        expect(saved.flags.lagvos).toBe(1);
        expect(epilogue(saved)).toEqual(epilogue(state));
        expect(epilogue(saved)[0]).toBe("Renacimiento");
        expect(epilogue(saved).join(" ")).not.toMatch(/Lagvos (vuelve|regresa|resucita|sigue)/i);

        game.state = saved;
        const scene = new FieldScene();
        await scene["load"]({ map: "nucleo", x: 10, y: 6, dir: "up" });
        const boss = mapDef("nucleo").spawns.find((spawn) => spawn.id === "boss");
        if (!boss) throw new Error("Falta nucleo/boss");
        expect(boss.flag).toBe("lagvos");
        expect(scene["spawnVisible"](boss)).toBe(false);
        let battles = 0;
        scene["battle"] = async () => {
          battles++;
          return false;
        };
        scene["checkSpawns"]();
        await Promise.resolve();
        expect(battles).toBe(0);
      });
    } finally {
      load.mockRestore();
      game.state = previous;
    }
  });
});
