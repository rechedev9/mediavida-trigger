import { expect, test } from "bun:test";
import { measureText, wrapText } from "../src/engine/gfx";
import { currentObjective } from "../src/game/menu";
import { newGame, parseSave, serialize, type GameState } from "../src/game/state";

function objective(flags: GameState["flags"], items: GameState["items"] = {}) {
  const state = { ...newGame(), flags, items };
  const loaded = parseSave(serialize(state));
  if (!loaded) throw new Error("No se pudo recargar la partida");
  const text = currentObjective(loaded);
  expect(text).toBe(currentObjective(state));
  if (text) {
    const lines = wrapText(text, 68);
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const line of lines) expect(measureText(line)).toBeLessThanOrEqual(68);
  }
  return text;
}

test("la partida original y las decisiones aplazadas no adelantan rutas", () => {
  expect(objective({})).toBeNull();
  expect(objective({ stiles: 1 })).toContain("tute");
  expect(objective({ stiles: 1, tute: 1 })).toContain("Sede");
  expect(objective({ "lan-intro": 1 })).toContain("troll");
  const lan = { "lan-boss": 1, "lan-intro": 1 };
  expect(objective(lan)).toBeNull();
  expect(objective({ ...lan, "timeline-pending": 1 })).toContain("Viejo Mod");
  expect(objective({ ...lan, timeline: 1 })).toBe("Sal por la puerta de abajo.");
});

test("la lista muestra solo las firmas pendientes y se retira al entregarla", () => {
  const open = { timeline: 2, "oro-intro": 1 };
  expect(objective(open)).toContain("Jastro");
  const list = { ...open, "lista-jastro": 1 };
  expect(objective(list)).toContain("Kaos y a hda");
  expect(objective({ ...list, "firma-kaos": 1 })).toBe("Pide la firma de hda.");
  expect(objective({ ...list, "firma-hda": 1 })).toBe("Pide la firma de Kaos.");
  const signed = { ...list, "firma-hda": 1, "firma-kaos": 1 };
  expect(objective(signed)).toContain("Jastro");
  expect(objective({ ...signed, relay: 1 })).toContain("Don_Verde");
  expect(objective({ ...signed, timeline: 1 })).toContain("Don_Verde");
  expect(objective({ ...signed, eternal: 1 })).toBeNull();
});

for (const timeline of [3, 4]) {
  test(`ruta ${timeline}: la reparación respeta el orden de los hallazgos`, () => {
    const piece = { "maquina-bump": 1 };
    expect(objective({ timeline }, piece)).toBe("Busca a hda en 2011.");
    const record = { timeline, record: 1 };
    expect(objective(record)).toContain("Banhammer");
    expect(objective(record, piece)).toContain("Viejo Mod");
    const repaired = { ...record, repaired: 1 };
    expect(objective(repaired)).toContain("terminal");
    expect(objective({ ...repaired, answered: 1 })).toBeNull();
    expect(objective({ ...repaired, lagvos: 1 })).toBeNull();
  });
}
