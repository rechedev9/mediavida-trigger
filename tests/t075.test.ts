import { afterEach, expect, test } from "bun:test";
import { mafia, VOTE_PROOF_FLAG, VOTE_PROOF_LINE } from "../src/data/maps/mafia";
import type { Script } from "../src/data/map-types";
import type { ScriptApi } from "../src/game/script-api";
import { type GameState, newGame, parseSave, serialize } from "../src/game/state";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

async function withSearch(search: string, fn: () => Promise<void>) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    await fn();
  } finally {
    restoreLocation();
  }
}

afterEach(restoreLocation);

function harness(state: GameState = newGame()) {
  const lines: string[] = [];
  const api: ScriptApi = {
    state,
    say: async (_who, text) => {
      lines.push(text);
    },
    choose: async () => 0,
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
  return { api, state, lines };
}

const clue = mafia.npcs.find((npc) => npc.id === "papeletas-125");
if (!clue) throw new Error("Falta la pista de las papeletas en la mansión");
const examine: Script | undefined = clue.talk;
if (!examine) throw new Error("La pista de las papeletas no se puede examinar");

function blocked(x: number, y: number): boolean {
  const c = Array.from(mafia.ground[y] ?? "")[x];
  const below = Array.from(mafia.ground[y + 1] ?? "")[x];
  return !c || Boolean(mafia.legend[c]?.solid) || Boolean(below && mafia.legend[below]?.above);
}

test("T75 la pista está en un objeto accesible desde la entrada de la mansión", () => {
  const taken = new Set([...mafia.npcs, ...mafia.chests].map((e) => `${e.x},${e.y}`));
  const queue = ["9,13", ...mafia.warps.map((w) => `${w.x},${w.y}`)];
  const seen = new Set<string>();
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const [x, y] = next.split(",").map(Number);
    if (x === undefined || y === undefined) continue;
    if (seen.has(next) || taken.has(next) || blocked(x, y)) continue;
    seen.add(next);
    queue.push(`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`);
  }
  const adjacent = [
    `${clue.x + 1},${clue.y}`,
    `${clue.x - 1},${clue.y}`,
    `${clue.x},${clue.y + 1}`,
    `${clue.x},${clue.y - 1}`,
  ];
  expect(adjacent.some((key) => seen.has(key))).toBe(true);
});

test("T75 sin ?tactics=all no entrega la prueba ni modifica la partida", async () => {
  for (const search of ["", "?tactics=1", "?tactics=ALL", "?tactics=allx"]) {
    const h = harness();
    const before = JSON.stringify(h.state);
    await withSearch(search, () => examine(h.api));
    expect(h.lines).toEqual([]);
    expect(h.state.flags[VOTE_PROOF_FLAG]).toBeUndefined();
    expect(JSON.stringify(h.state)).toBe(before);
  }
});

test("T75 con ?tactics=all la prueba se obtiene una sola vez y sobrevive al guardado", async () => {
  const h = harness();
  await withSearch("?foo=1&tactics=all", () => examine(h.api));

  expect(h.state.flags[VOTE_PROOF_FLAG]).toBe(1);
  expect(h.lines).toEqual([VOTE_PROOF_LINE]);
  expect(VOTE_PROOF_LINE).toContain("125");
  expect(VOTE_PROOF_LINE).toMatch(/impugnar/);
  expect(VOTE_PROOF_LINE).toMatch(/testigo/);

  const flagsAfterFirst = { ...h.state.flags };
  await withSearch("?tactics=all", () => examine(h.api));
  expect(h.state.flags).toEqual(flagsAfterFirst);
  expect(h.state.flags[VOTE_PROOF_FLAG]).toBe(1);
  expect(h.lines).toHaveLength(2);

  const saved = parseSave(serialize(h.state));
  expect(saved?.flags[VOTE_PROOF_FLAG]).toBe(1);
});
