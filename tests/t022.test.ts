import { expect, test } from "bun:test";
import type { LegendEntry, MapDef, SpawnDef } from "../src/data/map-types";
import { MAPS } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import type { Stats } from "../src/data/types";
import { makeBoard } from "../src/game/tactics/board";
import { createDevices } from "../src/game/tactics/devices";
import { placeUnits } from "../src/game/tactics/formation";
import { createMatch } from "../src/game/tactics/match";
import { safeBoard } from "../src/game/tactics/safety";
import { joinParty, newGame, type GameState } from "../src/game/state";
import type { Board, Cell, Device, Match, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function unit(key: string, x: number, y: number, side: "party" | "enemy" = "party", hp = 10): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 1,
    hp,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function match(grid: Board, units: Unit[], devices: Device[] = []): Match {
  return {
    board: grid,
    units,
    devices,
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
  };
}

function boardOf(
  width: number,
  height: number,
  terrain: (p: Cell) => "floor" | "wall" | "table" | "stage",
  left = 0,
  top = 0,
): Board {
  return { left, top, width, height, terrain };
}

function splitWallBoard(opening: boolean): Board {
  return boardOf(10, 5, (p) => (p.x === 4 && !(opening && p.y === 2) ? "wall" : "floor"));
}

function partyState(count: number, flags: Record<string, number> = {}): GameState {
  const state = newGame();
  if (count >= 2) joinParty(state, "stiles");
  if (count >= 3) joinParty(state, "tute07011988");
  state.flags = { ...flags };
  return state;
}

type Prepared = {
  match: Match;
  placed: boolean;
  safe: boolean;
};

function prepare(map: MapDef, spawn: SpawnDef, state: GameState, hero: Cell): Prepared {
  const grid = makeBoard(map, spawn);
  const m = createMatch(state, spawn.encounter, grid);
  m.flags = { ...state.flags };
  m.devices = createDevices(m.board, map.id);
  const placed = placeUnits(m, hero, spawn);
  return { match: m, placed, safe: safeBoard(m) };
}

test("safeBoard acepta un tablero conectado y no muta el encuentro", () => {
  const m = match(
    boardOf(5, 5, () => "floor", 3, 2),
    [unit("a", 3, 2), unit("b", 7, 6, "enemy")],
  );
  const before = structuredClone(m.units);
  expect(safeBoard(m)).toBe(true);
  expect(m.units).toEqual(before);
});

test("safeBoard rechaza actores encerrados por muros, mesas, objetos o el borde", () => {
  const splitWall = boardOf(7, 5, (p) => (p.x === 3 ? "wall" : "floor"));
  expect(safeBoard(match(splitWall, [unit("a", 1, 2), unit("b", 5, 2, "enemy")]))).toBe(false);

  const splitTable = boardOf(7, 5, (p) => (p.x === 3 ? "table" : "floor"));
  expect(safeBoard(match(splitTable, [unit("a", 1, 2), unit("b", 5, 2, "enemy")]))).toBe(false);

  const openTableRow = boardOf(7, 5, (p) =>
    p.x === 3 ? (p.y === 2 ? "stage" : "table") : "floor",
  );
  expect(safeBoard(match(openTableRow, [unit("a", 1, 2), unit("b", 5, 2, "enemy")]))).toBe(true);

  const topDevice: Device = { id: "d0", kind: "table", x: 1, y: 0, on: true };
  const middleDevice: Device = { id: "d1", kind: "table", x: 1, y: 1, on: true };
  const bottomDevice: Device = { id: "d2", kind: "table", x: 1, y: 2, on: true };
  const fullDevices = [topDevice, middleDevice, bottomDevice];
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", 0, 0), unit("b", 2, 2, "enemy")],
        fullDevices,
      ),
    ),
  ).toBe(false);
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", 0, 0), unit("b", 2, 2, "enemy")],
        [topDevice, bottomDevice],
      ),
    ),
  ).toBe(true);

  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", -1, 0), unit("b", 2, 2)],
      ),
    ),
  ).toBe(false);
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", 1, 1), unit("b", 1, 1, "enemy")],
      ),
    ),
  ).toBe(false);
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", 1, 1)],
        fullDevices,
      ),
    ),
  ).toBe(false);
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [],
      ),
    ),
  ).toBe(false);
  expect(
    safeBoard(
      match(
        boardOf(3, 3, () => "floor"),
        [unit("a", 1, 1)],
      ),
    ),
  ).toBe(true);
});

test("safeBoard detecta un placeUnits correcto pero separado por un muro", () => {
  const closed = match(splitWallBoard(false), [
    unit("novato", 0, 0),
    unit("stiles", 0, 0),
    unit("e0", 0, 0, "enemy"),
  ]);
  expect(placeUnits(closed, { x: 9, y: 2 }, { x: 2, y: 2 })).toBe(true);
  expect(safeBoard(closed)).toBe(false);

  const open = match(splitWallBoard(true), [
    unit("novato", 0, 0),
    unit("stiles", 0, 0),
    unit("e0", 0, 0, "enemy"),
  ]);
  expect(placeUnits(open, { x: 9, y: 2 }, { x: 2, y: 2 })).toBe(true);
  expect(safeBoard(open)).toBe(true);
});

test("un mapa sin espacio devuelve salida segura sin tocar objetos ni progreso", () => {
  const state = partyState(3, { timeline: 2, repaired: 1 });
  const items = structuredClone(state.items);
  const flags = structuredClone(state.flags);
  const map: MapDef = {
    id: "sin-espacio",
    name: "Sin espacio",
    tileset: "lan",
    music: "lan",
    legend: {
      ".": { tile: "floor", solid: false } satisfies LegendEntry,
      "#": { tile: "wall", solid: true } satisfies LegendEntry,
    },
    ground: ["###", "#.#", "###"],
    npcs: [],
    warps: [],
    spawns: [],
    chests: [],
    saves: [],
    triggers: [],
  };
  const spawn: SpawnDef = {
    id: "s1",
    x: 1,
    y: 1,
    show: "spambot",
    encounter: { enemies: ["spambot", "spambot", "spambot"] },
  };
  const prepared = prepare(map, spawn, state, { x: 1, y: 1 });
  expect(prepared.placed).toBe(false);
  expect(prepared.safe).toBe(false);
  expect(state.items).toEqual(items);
  expect(state.flags).toEqual(flags);
});

const ROUTE_FLAGS: readonly Record<string, number>[] = [
  {},
  { timeline: 1 },
  { timeline: 2 },
  { timeline: 2, relay: 1 },
  { timeline: 3 },
  { timeline: 3, repaired: 1 },
  { timeline: 4 },
  { timeline: 4, repaired: 1 },
];

test("todos los spawns reales colocan y conectan; solo futuro/s5 cae a ATB", () => {
  const fallbacks = new Set<string>();
  const problems: string[] = [];
  for (const base of Object.values(MAPS)) {
    for (const flags of ROUTE_FLAGS) {
      const map = campaignMap(base, partyState(1, flags));
      const states = [partyState(1, flags), partyState(2, flags), partyState(3, flags)];
      for (const spawn of map.spawns) {
        for (let count = 1; count <= 3; count++) {
          const state = states[count - 1];
          if (!state) continue;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const hero = { x: spawn.x + dx, y: spawn.y + dy };
              state.x = hero.x;
              state.y = hero.y;
              const prepared = prepare(map, spawn, state, hero);
              if (!prepared.placed && prepared.safe) {
                problems.push(`${base.id}/${spawn.id} sin colocar pero seguro`);
              }
              if (prepared.placed && !prepared.safe) {
                problems.push(`${base.id}/${spawn.id} colocado pero atrapado`);
              }
              if (!prepared.placed || !prepared.safe) {
                fallbacks.add(`${base.id}/${spawn.id} party=${count} hero=${hero.x},${hero.y}`);
              }
            }
          }
        }
      }
    }
  }
  // Única configuración sin posiciones válidas: futuro/s5 con 3 aliados y héroe en (2,18).
  expect(problems).toEqual([]);
  expect([...fallbacks]).toEqual(["futuro/s5 party=3 hero=2,18"]);
});

test("mansión, cueva y esquinas de la LAN nunca caen a ATB", () => {
  const ids = ["mafia", "cueva", "lan"];
  const seen = new Set<string>();
  const failures: string[] = [];
  const states = [partyState(1), partyState(2), partyState(3)];
  for (const id of ids) {
    const map = MAPS[id];
    if (!map) throw new Error(`Falta el mapa ${id}`);
    for (const spawn of map.spawns) {
      seen.add(`${id}/${spawn.id}`);
      for (let count = 1; count <= 3; count++) {
        const state = states[count - 1];
        if (!state) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const hero = { x: spawn.x + dx, y: spawn.y + dy };
            const prepared = prepare(map, spawn, state, hero);
            if (!prepared.placed || !prepared.safe) {
              failures.push(`${id}/${spawn.id} party=${count} hero=${hero.x},${hero.y}`);
            }
          }
        }
      }
    }
  }
  expect(failures).toEqual([]);
  expect(seen.has("mafia/s1")).toBe(true);
  expect(seen.has("cueva/s1")).toBe(true);
  for (const id of ["s1", "s4", "s5"]) expect(seen.has(`lan/${id}`)).toBe(true);
});
