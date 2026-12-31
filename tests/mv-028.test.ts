import { describe, expect, test } from "bun:test";
import { memberName, PARTY } from "../src/data/party";
import { epilogue, timeline } from "../src/data/timeline";
import { creditLayout, creditLines } from "../src/game/ending";
import { flag, joinParty, newGame, setFlag, type GameState } from "../src/game/state";

type Route = ReturnType<typeof timeline>;
type Resolution = "original" | "combate" | "paz" | "eterno";

type Scenario = {
  id: string;
  route: Route;
  timeline?: number;
  flags: string[];
  party: string[];
  resolution: Resolution;
  expected: readonly [string, ...string[]];
};

const ALL_MEMBERS = PARTY.map((m) => m.id);
const WITHOUT_MYSTEE = ALL_MEMBERS.filter((id) => id !== "mystee");

const SCENARIOS: readonly Scenario[] = [
  {
    id: "original",
    route: undefined,
    flags: [],
    party: ["novato"],
    resolution: "original",
    expected: [
      "",
      "Lagvos ha caído. El foro vuelve a cargar.",
      "Los hilos se bumpean solos otra vez.",
    ],
  },
  {
    id: "cerrar el hilo",
    route: "closed",
    timeline: 1,
    flags: [],
    party: WITHOUT_MYSTEE,
    resolution: "combate",
    expected: [
      "El último usuario",
      "Un solo usuario conectado.",
      "Abres un hilo. Esta vez lo dejas abierto.",
    ],
  },
  {
    id: "abierto sin firmas",
    route: "open",
    timeline: 2,
    flags: [],
    party: WITHOUT_MYSTEE,
    resolution: "combate",
    expected: [
      "Después del ruido",
      "Se han borrado millones de respuestas.",
      "Queda una: ¿jugamos mañana?",
    ],
  },
  {
    id: "abierto con firmas",
    route: "open",
    timeline: 2,
    flags: ["relay"],
    party: WITHOUT_MYSTEE,
    resolution: "combate",
    expected: ["La quedada", "Jastro vuelve a pasar lista.", "Por fin responden personas."],
  },
  {
    id: "abierto eterno",
    route: "open",
    timeline: 2,
    flags: ["eternal"],
    party: WITHOUT_MYSTEE,
    resolution: "eterno",
    expected: [
      "Lagvos eterno",
      "Tu firma sigue en cada hilo.",
      "Nadie recuerda quién la escribió.",
    ],
  },
  {
    id: "copia sin respuesta",
    route: "copy",
    timeline: 3,
    flags: [],
    party: ALL_MEMBERS,
    resolution: "combate",
    expected: [
      "La última copia",
      "Guardas el disquete en un cajón.",
      "A veces se oye girar el lector.",
    ],
  },
  {
    id: "copia respondida",
    route: "copy",
    timeline: 3,
    flags: ["repaired", "answered"],
    party: ALL_MEMBERS,
    resolution: "paz",
    expected: ["Renacimiento", "2036. Hay una respuesta nueva.", "Esta vez ha tardado un minuto."],
  },
  {
    id: "investigación sin respuesta",
    route: "trace",
    timeline: 4,
    flags: [],
    party: ALL_MEMBERS,
    resolution: "combate",
    expected: [
      "La silla vacía",
      "Mystee espera hasta el amanecer.",
      "Nadie ocupa el último sitio.",
    ],
  },
  {
    id: "investigación respondida",
    route: "trace",
    timeline: 4,
    flags: ["repaired", "answered"],
    party: ALL_MEMBERS,
    resolution: "paz",
    expected: [
      "Una silla más",
      "2005. Lagvos llega tarde a la LAN.",
      "Mystee le presta un cable de red.",
    ],
  },
];

function buildState(scenario: Scenario): GameState {
  const state = newGame();
  for (const id of scenario.party) joinParty(state, id);
  if (state.members.mystee) setFlag(state, "mystee");
  if (scenario.timeline !== undefined) setFlag(state, "timeline", scenario.timeline);
  for (const name of scenario.flags) setFlag(state, name);
  return state;
}

function expectedMemberIds(scenario: Scenario): string[] {
  return ALL_MEMBERS.filter((id) => scenario.party.includes(id));
}

function namedScenario(id: string): Scenario {
  const found = SCENARIOS.find((scenario) => scenario.id === id);
  if (!found) throw new Error(`Escenario desconocido: ${id}`);
  return found;
}

function expectCreditsCoherent(state: GameState, scenario: Scenario): void {
  const expected = scenario.expected;
  const [title, ...body] = expected;
  const ep = epilogue(state);
  expect(ep).toEqual([...expected]);

  const credits = creditLines(state);
  expect(credits[0]?.text).toBe("MEDIAVIDA TRIGGER");

  let cursor = 1;
  if (title) {
    expect(credits[cursor]?.text).toBe(title);
    expect(credits[cursor]?.color).toBe("#f8c060");
    cursor++;
  } else {
    expect(credits[cursor]?.text).not.toBe("");
  }

  expect(credits.slice(cursor, cursor + body.length).map((line) => line.text)).toEqual(body);
  cursor += body.length;

  expect(credits[cursor]?.text).toBe("EL GRUPO");
  cursor++;

  const memberIds = expectedMemberIds(scenario);
  const members = PARTY.filter((m) => memberIds.includes(m.id));
  const memberLines = credits.slice(cursor, cursor + memberIds.length);
  expect(memberLines.map((line) => line.member)).toEqual(memberIds);
  expect(memberLines.map((line) => line.text)).toEqual(members.map((m) => m.title));
  cursor += memberIds.length;

  const placed = creditLayout(credits, 0);
  for (const [i, member] of members.entries()) {
    expect(placed[cursor - memberIds.length + i]?.text).toBe(
      `${memberName(member.id)}, ${member.title}`,
    );
  }

  const rest = credits.slice(cursor).map((line) => line.text);
  expect(rest[0]).toBe("");
  expect(rest.at(-1)).toBe("FIN");
  expect(credits.at(-1)?.text).toBe("FIN");
  expect(credits.at(-1)?.color).toBe("#f8f8f8");
}

describe("MV-028 tabla de epílogos", () => {
  for (const scenario of SCENARIOS) {
    test(`${scenario.id}: ruta, grupo y resolución coherentes con los créditos`, () => {
      const state = buildState(scenario);
      expect(timeline(state)).toBe(scenario.route);
      if (scenario.timeline === undefined) expect("timeline" in state.flags).toBe(false);
      else expect(state.flags.timeline).toBe(scenario.timeline);

      expect(Boolean(state.members.mystee)).toBe(flag(state, "mystee") === 1);
      if (scenario.route === "trace") expect(state.members.mystee).toBeDefined();

      if (scenario.resolution === "paz") {
        expect(flag(state, "repaired")).toBe(1);
        expect(flag(state, "answered")).toBe(1);
        expect(["copy", "trace"]).toContain(scenario.route ?? "");
        expect(flag(state, "eternal")).toBe(0);
      } else if (scenario.resolution === "eterno") {
        expect(scenario.route).toBe("open");
        expect(flag(state, "eternal")).toBe(1);
      } else if (scenario.resolution === "combate") {
        expect(flag(state, "eternal")).toBe(0);
        if (scenario.route === "open") expect(flag(state, "eternal")).toBe(0);
        if (scenario.route === "copy" || scenario.route === "trace")
          expect(Boolean(flag(state, "repaired") && flag(state, "answered"))).toBe(false);
      }

      expectCreditsCoherent(state, scenario);
    });
  }

  test("las nueve entradas son distintas: ocho epílogos propuestos y el original", () => {
    expect(SCENARIOS).toHaveLength(9);
    const titles = SCENARIOS.map((scenario) => scenario.expected[0]);
    expect(new Set(titles).size).toBe(9);
    expect(titles.toSorted()).toEqual(
      [
        "",
        "Después del ruido",
        "El último usuario",
        "Lagvos eterno",
        "La quedada",
        "La silla vacía",
        "La última copia",
        "Renacimiento",
        "Una silla más",
      ].toSorted(),
    );
  });

  test("las marcas de otras rutas no contradicen la ruta ni la resolución", () => {
    const residual = ["relay", "eternal", "repaired", "answered"];

    const closedBase = namedScenario("cerrar el hilo");
    const closed = buildState({ ...closedBase, flags: residual });
    expect(epilogue(closed)[0]).toBe("El último usuario");

    const originalBase = namedScenario("original");
    const original = buildState({ ...originalBase, flags: residual });
    expect(epilogue(original)).toEqual([...originalBase.expected]);
    expect(timeline(original)).toBeUndefined();

    const openBase = namedScenario("abierto sin firmas");
    const open = buildState({ ...openBase, flags: ["repaired", "answered"] });
    expect(epilogue(open)[0]).toBe("Después del ruido");

    const relayBase = namedScenario("abierto con firmas");
    const openRelayEternal = buildState({ ...relayBase, flags: ["relay", "eternal"] });
    expect(epilogue(openRelayEternal)[0]).toBe("Lagvos eterno");

    for (const base of [
      namedScenario("copia sin respuesta"),
      namedScenario("investigación sin respuesta"),
    ]) {
      for (const flags of [["repaired"], ["answered"]]) {
        const state = buildState({ ...base, flags });
        expect(epilogue(state)).toEqual([...base.expected]);
        expectCreditsCoherent(state, { ...base, flags });
      }
    }
  });
});
