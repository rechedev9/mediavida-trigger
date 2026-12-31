import { expect, test } from "bun:test";
import { decide, timeline } from "../src/data/timeline";
import { flag, newGame, setFlag } from "../src/game/state";

const routes = [
  ["Cerrar el hilo", "closed", 1],
  ["Dejarlo abierto", "open", 2],
  ["Guardar una copia", "copy", 3],
  ["Investigar con Mystee", "trace", 4],
] as const;

for (const mystee of [true, false]) {
  for (const [label, route, value] of routes) {
    if (!mystee && route === "trace") continue;
    test(`${route} keeps save value ${value} (Mystee: ${mystee})`, async () => {
      const state = newGame();
      if (mystee) setFlag(state, "mystee");
      await decide({
        state,
        flag: (name) => flag(state, name),
        setFlag: (name, n) => setFlag(state, name, n),
        choose: async ({ choices }) => {
          if (choices.includes("Confirmar")) return choices.indexOf("Confirmar");
          expect(choices.includes("Investigar con Mystee")).toBe(mystee);
          expect(choices).toContain(label);
          return choices.indexOf(label);
        },
        say: async () => {},
        flash: async () => {},
        sfx: () => {},
      });
      expect(state.flags.timeline).toBe(value);
      expect(timeline(state)).toBe(route);
    });
  }
}

test("missing and unknown save values have no route", () => {
  const state = newGame();
  expect(timeline(state)).toBeUndefined();
  for (const value of [0, -1, 5, 1.5]) {
    setFlag(state, "timeline", value);
    expect(timeline(state)).toBeUndefined();
  }
});
