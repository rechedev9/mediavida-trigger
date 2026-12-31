import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PARTY } from "../src/data/party";
import { isRecord, num, str } from "../src/engine/guards";
import { initInput, updateInput } from "../src/engine/input";
import { SCREEN_W } from "../src/engine/screen";
import { creditLayout, creditLines, creditScroll, EndingScene } from "../src/game/ending";
import { game, setState } from "../src/game/game";
import { joinParty, newGame, setFlag, type GameState } from "../src/game/state";

type Handler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;

const listeners = new Map<string, Handler>();
const originalState = game.state;
const originalTitle = game.hooks.title;

function loadGlyphs(raw: unknown): Map<string, number> {
  if (!isRecord(raw) || !Array.isArray(raw.widths)) throw new Error("Fuente inválida");
  const rawWidths = raw.widths;
  const widths = rawWidths.map((w: unknown) => num(w, 8));
  return new Map(Array.from(str(raw.chars)).map((c, i) => [c, widths[i] ?? 8] as const));
}

const fontRaw: unknown = await Bun.file(
  new URL("../public/assets/ui/font.json", import.meta.url),
).json();
const glyphs = loadGlyphs(fontRaw);

function textWidth(text: string): number {
  let width = 0;
  for (const c of text) {
    expect(glyphs.has(c)).toBe(true);
    width += glyphs.get(c) ?? 6;
  }
  return width;
}

function recruit(state: GameState, ids: readonly string[]): GameState {
  for (const id of ids) joinParty(state, id);
  return state;
}

function fullParty(): GameState {
  return recruit(
    newGame(),
    PARTY.map((m) => m.id),
  );
}

function partyWithoutMystee(): GameState {
  return recruit(
    newGame(),
    PARTY.map((m) => m.id).filter((id) => id !== "mystee"),
  );
}

function press(code: string): void {
  listeners.get("keydown")?.({ code, repeat: false, preventDefault() {} });
  updateInput(0.016);
}

function release(code: string): void {
  listeners.get("keyup")?.({ code, repeat: false, preventDefault() {} });
  updateInput(0.016);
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
  game.hooks.title = originalTitle;
  Reflect.deleteProperty(globalThis, "window");
});

describe("MV-020 créditos finales", () => {
  test("solo aparecen los personajes reclutados", () => {
    const soloHeroe = newGame();
    setState(soloHeroe);
    expect(
      creditLines(soloHeroe)
        .filter((l) => l.member)
        .map((l) => l.member),
    ).toEqual(["novato"]);
    expect(creditLayout(creditLines(soloHeroe), 0).map((l) => l.text)).toContain(
      "Novato, Inocente",
    );
    expect(creditLayout(creditLines(soloHeroe), 0).map((l) => l.text)).not.toContain(
      "STILES, El Citado",
    );

    const sinMystee = partyWithoutMystee();
    setFlag(sinMystee, "timeline", 3);
    setState(sinMystee);
    const sinMysteeMembers = creditLines(sinMystee).filter((l) => l.member);
    expect(sinMysteeMembers.map((l) => l.member)).not.toContain("mystee");
    expect(sinMysteeMembers.map((l) => l.member)).toEqual(
      PARTY.map((m) => m.id).filter((id) => id !== "mystee"),
    );
    expect(
      creditLayout(creditLines(sinMystee), 0)
        .map((l) => l.text)
        .join("\n"),
    ).not.toContain("Mystee");

    const conMystee = fullParty();
    setFlag(conMystee, "timeline", 4);
    setFlag(conMystee, "mystee");
    setState(conMystee);
    expect(
      creditLines(conMystee)
        .filter((l) => l.member)
        .map((l) => l.member),
    ).toContain("mystee");
    expect(creditLayout(creditLines(conMystee), 0).map((l) => l.text)).toContain(
      "Mystee, Veterano de la LAN",
    );
  });

  test("nombres, títulos y textos caben en el ancho de pantalla", () => {
    const scenarios: GameState[] = [];
    scenarios.push(newGame());
    scenarios.push(partyWithoutMystee());
    for (const timeline of [1, 2, 3, 4]) {
      const state = fullParty();
      setFlag(state, "timeline", timeline);
      setFlag(state, "mystee");
      scenarios.push(state);
    }
    const relay = partyWithoutMystee();
    setFlag(relay, "timeline", 2);
    setFlag(relay, "relay");
    scenarios.push(relay);
    const answered = fullParty();
    setFlag(answered, "timeline", 4);
    setFlag(answered, "answered");
    scenarios.push(answered);
    const eternal = partyWithoutMystee();
    setFlag(eternal, "eternal");
    scenarios.push(eternal);
    const longName = fullParty();
    longName.heroName = "WWWWWWWWWWWW";
    scenarios.push(longName);

    for (const state of scenarios) {
      setState(state);
      const placed = creditLayout(creditLines(state), 0);
      for (const line of placed) {
        expect(textWidth(line.text)).toBeLessThanOrEqual(SCREEN_W);
      }
    }
  });

  const endings: { label: string; build: () => GameState }[] = [
    {
      label: "sin Mystee",
      build: () => {
        const state = partyWithoutMystee();
        setFlag(state, "timeline", 3);
        return state;
      },
    },
    {
      label: "con Mystee",
      build: () => {
        const state = fullParty();
        setFlag(state, "timeline", 4);
        setFlag(state, "mystee");
        setFlag(state, "repaired");
        setFlag(state, "answered");
        return state;
      },
    },
  ];
  for (const { label, build } of endings) {
    test(`FIN queda visible y confirmar vuelve al título (${label})`, () => {
      const state = build();
      setState(state);
      let back = 0;
      game.hooks.title = () => {
        back++;
      };
      try {
        const scene = new EndingScene();
        const lines = creditLines(state);
        const end = creditScroll(lines);
        expect(scene["party"].map((m) => m.id)).toEqual(
          PARTY.filter((m) => state.members[m.id]).map((m) => m.id),
        );
        expect(scene["endScroll"]).toBe(end);

        const finBefore = creditLayout(lines, end - 20).at(-1);
        const fin = creditLayout(lines, end).at(-1);
        expect(finBefore?.text).toBe("FIN");
        expect(fin?.text).toBe("FIN");
        expect(fin?.fade).toBe(1);
        expect(fin?.y).toBeGreaterThan(0);
        expect(fin?.y).toBeLessThan(184);
        expect(fin?.y).toBeLessThan(finBefore?.y ?? 0);

        scene.update(end / 14 - 1);
        press("KeyZ");
        scene.update(0.01);
        expect(back).toBe(0);
        release("KeyZ");

        scene.update(2);
        expect(back).toBe(0);

        press("KeyZ");
        scene.update(0.016);
        expect(back).toBe(1);
        release("KeyZ");
      } finally {
        game.hooks.title = originalTitle;
        setState(originalState);
      }
    });
  }

  test("sin confirmar vuelve al título a los 120 s con y sin Mystee", () => {
    for (const state of [partyWithoutMystee(), fullParty()]) {
      setState(state);
      let back = 0;
      game.hooks.title = () => {
        back++;
      };
      try {
        const scene = new EndingScene();
        scene.update(119);
        expect(back).toBe(0);
        scene.update(2);
        expect(back).toBe(1);
      } finally {
        game.hooks.title = originalTitle;
        setState(originalState);
      }
    }
  });
});
