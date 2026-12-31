import { afterEach, describe, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { campaignMap, epilogue, terminal, timeline } from "../src/data/timeline";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { flag, newGame, parseSave, serialize, setFlag, type GameState } from "../src/game/state";
import { tacticalCampaign } from "../src/game/tactics/campaign";
import { tacticalEnabled } from "../src/game/tactics/mode";
import { SAVE_AFTER_GRAN_TROLL, SAVE_IN_NUCLEO } from "./fixtures/temporal";

type Prompt = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number | undefined;
};

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation(): void {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

async function withSearch<T>(search: string | undefined, fn: () => Promise<T> | T): Promise<T> {
  if (search === undefined) Reflect.deleteProperty(globalThis, "location");
  else Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    return await fn();
  } finally {
    restoreLocation();
  }
}

afterEach(restoreLocation);

function stateWith(flags: Record<string, number> = {}): GameState {
  const state = newGame();
  for (const [name, value] of Object.entries(flags)) setFlag(state, name, value);
  return state;
}

function snapshot(state: GameState): GameState {
  return structuredClone(state);
}

function terminalRun(state: GameState, picks: number[]) {
  const lines: { who: string | null; text: string }[] = [];
  const prompts: Prompt[] = [];
  const endings: string[] = [];
  const queue = [...picks];
  let battles = 0;

  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      lines.push({ who, text });
    },
    choose: async (o) => {
      prompts.push({
        who: o.who,
        text: o.text,
        choices: [...o.choices],
        preselect: o.preselect,
      });
      if (!queue.length) throw new Error(`Elección inesperada: ${o.choices.join(" | ")}`);
      const pick = queue.shift() ?? 0;
      return pick < 0 ? o.choices.length - 1 : pick;
    },
    wait: async () => {},
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {},
    shake: () => {},
    music: () => {},
    sfx: () => {},
    flag: (name) => flag(state, name),
    setFlag: (name, value) => setFlag(state, name, value),
    join: async () => {},
    give: async () => {},
    battle: async (_e: Encounter) => {
      battles++;
      return false;
    },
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
    ending: async () => {
      endings.push(epilogue(state)[0] ?? "");
    },
  };

  return {
    api,
    lines,
    prompts,
    endings,
    picksLeft: queue,
    get battles() {
      return battles;
    },
  };
}

describe("T82 terminal, rutas y epílogos del Núcleo", () => {
  test("el modo táctico de campaña distingue ?tactics=all de la demo y no altera la terminal", async () => {
    const modes: readonly {
      search: string | undefined;
      campaign: boolean;
      enabled: boolean;
    }[] = [
      { search: undefined, campaign: false, enabled: false },
      { search: "", campaign: false, enabled: false },
      { search: "?tactics=1", campaign: false, enabled: true },
      { search: "?tactics=all", campaign: true, enabled: true },
      { search: "?foo=1&tactics=all", campaign: true, enabled: true },
      { search: "?tactics=ALL", campaign: false, enabled: false },
    ];

    for (const mode of modes) {
      await withSearch(mode.search, async () => {
        expect(tacticalCampaign()).toBe(mode.campaign);
        expect(tacticalEnabled()).toBe(mode.enabled);
        const state = stateWith({ timeline: 2 });
        const run = terminalRun(state, [0, 1]);
        await terminal(run.api);
        expect(run.picksLeft).toEqual([]);
        expect(state.flags.eternal).toBe(1);
        expect(run.endings).toEqual(["Lagvos eterno"]);
        expect(run.battles).toBe(0);
      });
    }
  });

  test("Abierto: cancelar o rechazar conserva la partida; ceder la cuenta abre Lagvos eterno", async () => {
    await withSearch("?tactics=all", async () => {
      for (const picks of [[-1], [0, -1], [0, 0]]) {
        const state = stateWith({ timeline: 2, relay: 1 });
        const before = snapshot(state);
        const run = terminalRun(state, picks);
        await terminal(run.api);
        expect(run.picksLeft).toEqual([]);
        expect(run.endings).toEqual([]);
        expect(run.battles).toBe(0);
        expect(state).toEqual(before);
        expect(epilogue(state)[0]).toBe("La quedada");
      }

      const state = stateWith({ timeline: 2, relay: 1 });
      const run = terminalRun(state, [0, 1]);
      await terminal(run.api);
      expect(run.picksLeft).toEqual([]);
      expect(run.prompts.map((p) => p.choices)).toEqual([
        ["Escuchar", "Desconectar"],
        ["Rechazar", "Ceder mi cuenta", "Desconectar"],
      ]);
      expect(run.prompts[1]?.preselect).toBe(0);
      expect(run.prompts[1]?.text).toContain("irreversible");
      expect(state.flags.eternal).toBe(1);
      expect(state.flags.answered).toBeUndefined();
      expect(run.endings).toEqual(["Lagvos eterno"]);
      expect(run.battles).toBe(0);

      const saved = parseSave(serialize(state));
      expect(saved).not.toBeNull();
      if (!saved) return;
      expect(saved.flags.eternal).toBe(1);
      expect(epilogue(saved)[0]).toBe("Lagvos eterno");
    });
  });

  test("Copia e investigación reparadas: responder en paz no inicia combate y la recarga mantiene el final", async () => {
    const routes = [
      { route: 3, battle: "La última copia", peace: "Renacimiento" },
      { route: 4, battle: "La silla vacía", peace: "Una silla más" },
    ] as const;

    for (const search of ["", "?tactics=all"]) {
      await withSearch(search, async () => {
        for (const { route, battle, peace } of routes) {
          const state = stateWith({ timeline: route, repaired: 1 });
          const before = snapshot(state);
          const disconnected = terminalRun(state, [1]);
          await terminal(disconnected.api);
          expect(disconnected.picksLeft).toEqual([]);
          expect(disconnected.prompts[0]?.choices).toEqual(["Yo me apunto", "Desconectar"]);
          expect(disconnected.prompts[0]?.preselect).toBe(1);
          expect(disconnected.endings).toEqual([]);
          expect(disconnected.battles).toBe(0);
          expect(state).toEqual(before);
          expect(epilogue(state)[0]).toBe(battle);

          const answered = terminalRun(state, [0]);
          await terminal(answered.api);
          expect(answered.picksLeft).toEqual([]);
          expect(answered.prompts[0]?.text).toContain("Responder termina la partida en paz");
          expect(state.flags.answered).toBe(1);
          expect(state.flags.repaired).toBe(1);
          expect(state.flags.eternal).toBeUndefined();
          expect(
            answered.lines.some((line) => line.text.includes("¿Hay alguien para jugar mañana?")),
          ).toBe(true);
          if (route === 4) {
            expect(
              answered.lines.some(
                (line) =>
                  line.who === "mystee" &&
                  line.text === "En la última fila hay sitio. Te guardé la silla.",
              ),
            ).toBe(true);
          } else {
            expect(answered.lines.some((line) => line.who === "mystee")).toBe(false);
          }
          expect(answered.endings).toEqual([peace]);
          expect(answered.battles).toBe(0);

          const saved = parseSave(serialize(state));
          expect(saved).not.toBeNull();
          if (!saved) return;
          expect(timeline(saved)).toBe(route === 3 ? "copy" : "trace");
          expect(saved.flags.repaired).toBe(1);
          expect(saved.flags.answered).toBe(1);
          expect(epilogue(saved)[0]).toBe(peace);
        }
      });
    }
  });

  test("sin reparar, solo lectura o partida antigua: la terminal no inventa finales ni inicia combate", async () => {
    await withSearch("?tactics=all", async () => {
      const closed = stateWith({ timeline: 1, repaired: 1, answered: 1, eternal: 1 });
      const closedBefore = snapshot(closed);
      const closedRun = terminalRun(closed, []);
      await terminal(closedRun.api);
      expect(closedRun.prompts).toEqual([]);
      expect(closedRun.endings).toEqual([]);
      expect(closedRun.battles).toBe(0);
      expect(closed).toEqual(closedBefore);
      expect(closedRun.lines.map((line) => line.text)).toEqual([
        "Solo lectura. Último acceso: 2005.",
      ]);
      expect(epilogue(closed)[0]).toBe("El último usuario");

      for (const { route, battle } of routesWithoutRepair()) {
        const state = stateWith({ timeline: route, answered: 1 });
        const before = snapshot(state);
        const run = terminalRun(state, []);
        await terminal(run.api);
        expect(run.prompts).toEqual([]);
        expect(run.endings).toEqual([]);
        expect(run.battles).toBe(0);
        expect(state).toEqual(before);
        expect(run.lines.map((line) => line.text)).toEqual([
          "Sin señal. Buscad a hda en 2011 y llevad la pieza al Viejo Mod de la LAN.",
        ]);
        expect(epilogue(state)[0]).toBe(battle);
      }

      const legacy = parseSave(SAVE_IN_NUCLEO);
      if (!legacy) throw new Error("Partida antigua del Núcleo ilegible");
      expect(timeline(legacy)).toBeUndefined();
      expect(legacy.map).toBe("nucleo");
      const legacyBefore = snapshot(legacy);
      const legacyRun = terminalRun(legacy, []);
      await terminal(legacyRun.api);
      expect(legacyRun.prompts).toEqual([]);
      expect(legacyRun.endings).toEqual([]);
      expect(legacyRun.battles).toBe(0);
      expect(legacy).toEqual(legacyBefore);
      expect(legacyRun.lines.map((line) => line.text)).toEqual([
        "Solo lectura. Último acceso: 2005.",
      ]);
      expect(epilogue(legacy)[0]).toBe("");
      expect(epilogue(legacy)[1]).toBe("Lagvos ha caído. El foro vuelve a cargar.");
    });
  });

  test("los epílogos dependen de las decisiones guardadas, sin inyectar victorias", () => {
    const cases: readonly { flags: Record<string, number>; expected: string[] }[] = [
      {
        flags: {},
        expected: [
          "",
          "Lagvos ha caído. El foro vuelve a cargar.",
          "Los hilos se bumpean solos otra vez.",
        ],
      },
      {
        flags: { timeline: 1 },
        expected: [
          "El último usuario",
          "Un solo usuario conectado.",
          "Abres un hilo. Esta vez lo dejas abierto.",
        ],
      },
      {
        flags: { timeline: 1, relay: 1, eternal: 1, repaired: 1, answered: 1 },
        expected: [
          "El último usuario",
          "Un solo usuario conectado.",
          "Abres un hilo. Esta vez lo dejas abierto.",
        ],
      },
      {
        flags: { timeline: 2 },
        expected: [
          "Después del ruido",
          "Se han borrado millones de respuestas.",
          "Queda una: ¿jugamos mañana?",
        ],
      },
      {
        flags: { timeline: 2, relay: 1 },
        expected: ["La quedada", "Jastro vuelve a pasar lista.", "Por fin responden personas."],
      },
      {
        flags: { timeline: 2, eternal: 1 },
        expected: [
          "Lagvos eterno",
          "Tu firma sigue en cada hilo.",
          "Nadie recuerda quién la escribió.",
        ],
      },
      {
        flags: { timeline: 2, relay: 1, eternal: 1 },
        expected: [
          "Lagvos eterno",
          "Tu firma sigue en cada hilo.",
          "Nadie recuerda quién la escribió.",
        ],
      },
      {
        flags: { timeline: 2, repaired: 1, answered: 1 },
        expected: [
          "Después del ruido",
          "Se han borrado millones de respuestas.",
          "Queda una: ¿jugamos mañana?",
        ],
      },
      {
        flags: { timeline: 3 },
        expected: [
          "La última copia",
          "Guardas el disquete en un cajón.",
          "A veces se oye girar el lector.",
        ],
      },
      {
        flags: { timeline: 3, repaired: 1, answered: 1 },
        expected: [
          "Renacimiento",
          "2036. Hay una respuesta nueva.",
          "Esta vez ha tardado un minuto.",
        ],
      },
      {
        flags: { timeline: 3, repaired: 1 },
        expected: [
          "La última copia",
          "Guardas el disquete en un cajón.",
          "A veces se oye girar el lector.",
        ],
      },
      {
        flags: { timeline: 3, answered: 1 },
        expected: [
          "La última copia",
          "Guardas el disquete en un cajón.",
          "A veces se oye girar el lector.",
        ],
      },
      {
        flags: { timeline: 4 },
        expected: [
          "La silla vacía",
          "Mystee espera hasta el amanecer.",
          "Nadie ocupa el último sitio.",
        ],
      },
      {
        flags: { timeline: 4, repaired: 1, answered: 1 },
        expected: [
          "Una silla más",
          "2005. Lagvos llega tarde a la LAN.",
          "Mystee le presta un cable de red.",
        ],
      },
      {
        flags: { timeline: 4, repaired: 1 },
        expected: [
          "La silla vacía",
          "Mystee espera hasta el amanecer.",
          "Nadie ocupa el último sitio.",
        ],
      },
      {
        flags: { timeline: 4, answered: 1 },
        expected: [
          "La silla vacía",
          "Mystee espera hasta el amanecer.",
          "Nadie ocupa el último sitio.",
        ],
      },
    ];

    for (const { flags, expected } of cases) {
      const state = stateWith(flags);
      const before = snapshot(state);
      expect(epilogue(state)).toEqual(expected);
      expect(state).toEqual(before);
    }
  });

  test("las rutas actuales y las partidas antiguas conservan sus salidas del Núcleo", () => {
    const baseOro = mapDef("oro");
    const baseFuturo = mapDef("futuro");
    const baseNucleo = mapDef("nucleo");
    const routes = [
      { id: 1, name: "closed", oro: "2011, La plaza vacía", futuro: "2036, Solo lectura" },
      { id: 2, name: "open", oro: "2011, La gran quedada", futuro: "2036, El enjambre" },
      { id: 3, name: "copy", oro: "2011, El archivo", futuro: "2036, La última copia" },
      { id: 4, name: "trace", oro: "2011, La pista de hda", futuro: "2036, La resistencia" },
    ] as const;

    for (const route of routes) {
      const state = stateWith({ timeline: route.id });
      expect(timeline(state)).toBe(route.name);
      const oro = campaignMap(baseOro, state);
      const futuro = campaignMap(baseFuturo, state);
      const nucleo = campaignMap(baseNucleo, state);
      expect(oro.name).toBe(route.oro);
      expect(futuro.name).toBe(route.futuro);
      expect(nucleo.npcs.find((n) => n.id === "terminal")).toEqual(
        baseNucleo.npcs.find((n) => n.id === "terminal"),
      );
      expect(nucleo.spawns.find((s) => s.id === "boss")?.encounter).toEqual({
        enemies: ["lagvos"],
        boss: true,
        music: "final",
      });
      if (route.name === "closed") {
        expect(nucleo.warps.find((w) => w.to === "futuro")).toMatchObject({
          tx: 14,
          ty: 11,
        });
        expect(futuro.warps.find((w) => w.to === "nucleo")).toMatchObject({
          tx: 10,
          ty: 12,
          dir: "up",
        });
      } else {
        expect(nucleo.warps.find((w) => w.to === "cueva")).toBeDefined();
        expect(futuro.warps.find((w) => w.to === "cueva")).toBeDefined();
      }
    }

    expect(baseOro.name).toBe("2011, La Edad de Oro");
    expect(baseFuturo.name).toBe("2036, El Foro Automático");
    expect(baseNucleo.name).toBe("El Núcleo de Lagvos");

    const legacy = parseSave(SAVE_IN_NUCLEO);
    if (!legacy) throw new Error("Partida antigua del Núcleo ilegible");
    expect(timeline(legacy)).toBeUndefined();
    expect(campaignMap(baseNucleo, legacy)).toEqual(baseNucleo);
    expect(campaignMap(baseFuturo, legacy).name).toBe(baseFuturo.name);
    expect(campaignMap(baseOro, legacy).name).toBe(baseOro.name);

    const oldLan = parseSave(SAVE_AFTER_GRAN_TROLL);
    if (!oldLan) throw new Error("Partida antigua de la LAN ilegible");
    expect(timeline(oldLan)).toBeUndefined();
    expect(oldLan.flags["timeline-pending"]).toBeUndefined();
    const lan = campaignMap(mapDef("lan"), oldLan);
    expect(lan.warps.find((w) => w.to === "fin")?.requires).toBe("lan-boss");
  });
});

function routesWithoutRepair(): readonly { route: number; battle: string }[] {
  return [
    { route: 3, battle: "La última copia" },
    { route: 4, battle: "La silla vacía" },
  ];
}
