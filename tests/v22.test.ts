import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildTiles } from "../scripts/art/tiles";
import { mapDef } from "../src/data/maps";
import type { LegendEntry, MapDef, NpcDef } from "../src/data/map-types";
import {
  ORO_OPEN_CROWD,
  ORO_ROUTE_CARTELS,
  ORO_ROUTE_LEGEND,
  placeOroRoute,
} from "../src/data/maps/oro";
import { solid } from "../src/data/maps/legend";
import type { ScriptApi } from "../src/game/script-api";
import { flag, newGame, setFlag } from "../src/game/state";

type Route = "closed" | "open";

interface TileInfo {
  index: number;
  solid: boolean;
  over?: boolean;
  frames?: number[];
}

interface TileSheet {
  columns: number;
  tiles: Record<string, TileInfo>;
}

const ROOT = join(import.meta.dir, "..");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function tileSheet(text: string): TileSheet {
  const raw: unknown = JSON.parse(text);
  if (!isRecord(raw) || !isRecord(raw.tiles)) throw new Error("Hoja de tiles inválida");
  const tiles: Record<string, TileInfo> = {};
  for (const [name, entry] of Object.entries(raw.tiles)) {
    if (
      !isRecord(entry) ||
      typeof entry.index !== "number" ||
      typeof entry.solid !== "boolean" ||
      (entry.over !== undefined && typeof entry.over !== "boolean") ||
      (entry.frames !== undefined &&
        (!Array.isArray(entry.frames) || entry.frames.some((f) => typeof f !== "number")))
    )
      throw new Error(`Tile inválido: ${name}`);
    tiles[name] = {
      index: entry.index,
      solid: entry.solid,
      over: entry.over === true,
      ...(entry.frames === undefined
        ? {}
        : { frames: entry.frames.filter((f) => typeof f === "number") }),
    };
  }
  const columns = typeof raw.columns === "number" ? raw.columns : 16;
  return { columns, tiles };
}

const built = buildTiles();
const memorySheet = tileSheet(
  built.files["public/assets/tiles/oro.tiles.json"] ??
    (() => {
      throw new Error("buildTiles no generó oro");
    })(),
);
const publishedSheet = tileSheet(
  readFileSync(join(ROOT, "public/assets/tiles/oro.tiles.json"), "utf8"),
);

const base = mapDef("oro");

// Composición equivalente a la que hará campaignMap (timeline.ts) tras integrar V22.
function compose(route: Route): MapDef {
  const legend: Record<string, LegendEntry> = {
    ...base.legend,
    C: solid("stall-closed"),
    A: solid("signup-desk"),
    L: solid("disk-reader"),
    ...ORO_ROUTE_LEGEND,
  };
  const ground = placeOroRoute(base.ground, route);
  const stalls: readonly (readonly [number, string])[] =
    route === "closed"
      ? [
          [9, "C"],
          [20, "C"],
        ]
      : [[9, "A"]];
  for (const [x, symbol] of stalls) {
    const row = ground[15];
    if (row && base.ground[15]?.[x] === "F")
      ground[15] = row.slice(0, x) + symbol + row.slice(x + 1);
  }
  let npcs: NpcDef[] = [...base.npcs];
  if (route === "closed") npcs = npcs.filter((n) => !n.wander && n.id !== "jastro");
  else npcs = [...npcs, ...ORO_OPEN_CROWD];
  npcs = [...npcs, ...ORO_ROUTE_CARTELS];
  let spawns = base.spawns;
  if (route === "closed") spawns = spawns.filter((n) => n.id === "s1" || n.id === "s2");
  else
    spawns = [
      ...spawns,
      {
        id: "flood",
        x: 12,
        y: 16,
        show: "spambot",
        encounter: { enemies: ["spambot", "spambot", "clon"] },
      },
    ];
  return { ...base, legend, ground, npcs, spawns };
}

function tileAt(map: MapDef, x: number, y: number): string | undefined {
  const c = map.ground[y]?.[x];
  return c ? map.legend[c]?.tile : undefined;
}

function aboveAt(map: MapDef, x: number, y: number): string | undefined {
  const c = map.ground[y]?.[x];
  return c ? map.legend[c]?.above : undefined;
}

function aboveMatrix(map: MapDef): (string | undefined)[][] {
  return map.ground.map((line) => Array.from(line, (c) => map.legend[c]?.above));
}

function solidMatrix(map: MapDef, sheet: TileSheet): boolean[][] {
  const rows = map.ground.map((line) =>
    Array.from(line, (c) => {
      const entry = map.legend[c];
      const tile = entry ? sheet.tiles[entry.tile] : undefined;
      if (!entry || !tile) throw new Error(`Falta ${c} en ${map.id}`);
      return entry.solid || tile.solid;
    }),
  );
  map.ground.forEach((line, y) =>
    Array.from(line).forEach((c, x) => {
      const above = map.legend[c]?.above;
      const aboveRow = rows[y - 1];
      if (above && aboveRow) aboveRow[x] = true;
    }),
  );
  return rows;
}

function reachable(map: MapDef, solids: boolean[][]): Set<string> {
  const occupied = [...map.npcs, ...map.chests, ...map.spawns];
  const blocked = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const seen = new Set<string>();
  const queue = [{ x: 14, y: 19 }];
  for (const p of queue) {
    const key = `${p.x},${p.y}`;
    if (seen.has(key)) continue;
    const c = map.ground[p.y]?.[p.x];
    const entry = c ? map.legend[c] : undefined;
    if (!entry || solids[p.y]?.[p.x] !== false) continue;
    if (blocked.has(key)) continue;
    const warp = map.warps.some(
      (w) => p.x >= w.x && p.x < w.x + (w.w ?? 1) && p.y >= w.y && p.y < w.y + (w.h ?? 1),
    );
    if (warp) continue;
    seen.add(key);
    queue.push(
      { x: p.x + 1, y: p.y },
      { x: p.x - 1, y: p.y },
      { x: p.x, y: p.y - 1 },
      { x: p.x, y: p.y + 1 },
    );
  }
  return seen;
}

function near(seen: Set<string>, x: number, y: number): boolean {
  return [`${x},${y}`, `${x},${y + 1}`, `${x},${y - 1}`, `${x + 1},${y}`, `${x - 1},${y}`].some(
    (key) => seen.has(key),
  );
}

function unexpected(): never {
  throw new Error("Acción inesperada en el guion de V22");
}

function scriptApi(state: ReturnType<typeof newGame>, lines: string[]): ScriptApi {
  return {
    choose: unexpected,
    wait: unexpected,
    fadeOut: unexpected,
    fadeIn: unexpected,
    flash: unexpected,
    shake: unexpected,
    music: unexpected,
    sfx: unexpected,
    give: unexpected,
    battle: unexpected,
    warp: unexpected,
    npcWalk: unexpected,
    npcFace: unexpected,
    npcShow: unexpected,
    npcPlace: unexpected,
    playerWalk: unexpected,
    playerFace: unexpected,
    healParty: unexpected,
    shop: unexpected,
    saveMenu: unexpected,
    ending: unexpected,
    join: unexpected,
    state,
    flag: (name: string) => flag(state, name),
    setFlag: (name: string) => setFlag(state, name),
    say: async (_who, text) => {
      lines.push(text);
    },
  };
}

test("V22: las seis piezas nuevas de 2011 se construyen en memoria sin tocar la hoja publicada", () => {
  const expected: Record<string, boolean> = {
    "table-empty": true,
    "full-table": true,
    "empty-awning": false,
    "open-awning": false,
    "cancelled-sign": false,
    "queue-sign": false,
  };
  for (const [name, isSolid] of Object.entries(expected)) {
    const tile = memorySheet.tiles[name];
    expect(tile).toBeDefined();
    expect(tile?.solid).toBe(isSolid);
    expect(tile?.frames).toBeUndefined();
    expect(tile?.over).toBe(false);
  }
  const indexes = new Set(Object.values(memorySheet.tiles).map((t) => t.index));
  expect(indexes.size).toBe(Object.keys(memorySheet.tiles).length);
  for (const [name, published] of Object.entries(publishedSheet.tiles)) {
    const rebuilt = memorySheet.tiles[name];
    expect(rebuilt?.index).toBe(published.index);
    expect(rebuilt?.solid).toBe(published.solid);
    expect(rebuilt?.frames).toEqual(published.frames);
  }
});

test("V22: la llegada a 2011 distingue mesa vacía y ausencia de mesa llena, cola y cartel", () => {
  const closed = compose("closed");
  const openMap = compose("open");

  expect(tileAt(closed, 7, 18)).toBe("tree");
  expect(aboveAt(closed, 7, 18)).toBe("tree-top");
  expect(tileAt(closed, 7, 17)).toBe("path");
  expect(tileAt(closed, 8, 7)).toBe("table-empty");
  expect(tileAt(closed, 21, 7)).toBe("table-empty");
  expect(tileAt(closed, 11, 18)).toBe("cancelled-sign");
  expect(tileAt(closed, 18, 18)).toBe("cancelled-sign");
  expect(ORO_ROUTE_CARTELS.every((n) => n.sprite === null && !n.wander)).toBe(true);
  expect(closed.npcs.some((n) => n.id.startsWith("oro-open-"))).toBe(false);
  expect(closed.npcs.filter((n) => n.id.startsWith("oro-cartel-"))).toHaveLength(2);

  expect(tileAt(openMap, 7, 18)).toBe("tree");
  expect(aboveAt(openMap, 7, 18)).toBe("tree-top");
  expect(tileAt(openMap, 8, 7)).toBe("full-table");
  expect(tileAt(openMap, 21, 7)).toBe("full-table");
  expect(tileAt(openMap, 11, 18)).toBe("queue-sign");
  expect(tileAt(openMap, 18, 18)).toBe("queue-sign");
  expect(openMap.npcs.filter((n) => n.id.startsWith("oro-open-"))).toHaveLength(
    ORO_OPEN_CROWD.length,
  );
  expect(openMap.npcs.filter((n) => n.id.startsWith("oro-cartel-"))).toHaveLength(2);

  // Las mesas sustituyen setos sólidos sin capa superior; los árboles quedan intactos.
  expect(tileAt(base, 7, 18)).toBe("tree");
  expect(tileAt(base, 8, 7)).toBe("hedge");
  expect(tileAt(base, 11, 18)).toBe("grass");
  expect(tileAt(base, 18, 18)).toBe("grass");
  // El mapa base no se muta al componer las variantes.
  expect(tileAt(base, 7, 18)).toBe("tree");
  expect(tileAt(base, 8, 7)).toBe("hedge");
  expect(ORO_OPEN_CROWD.some((n) => base.npcs.some((b) => b.id === n.id))).toBe(false);
  expect(ORO_ROUTE_CARTELS.some((n) => base.npcs.some((b) => b.id === n.id))).toBe(false);
});

test("V22: las variantes conservan todas las colisiones, el puente común y el acceso a reclutas", () => {
  const baseSolids = solidMatrix(base, publishedSheet);
  const baseAbove = aboveMatrix(base);
  for (const route of ["closed", "open"] as const) {
    const map = compose(route);
    const solids = solidMatrix(map, memorySheet);
    expect(solids).toEqual(baseSolids);
    expect(aboveMatrix(map)).toEqual(baseAbove);
    // El puente y el punto de llegada son idénticos y transitables en ambas rutas.
    for (const y of [12, 13]) {
      for (const x of [14, 15]) {
        expect(tileAt(map, x, y)).toBe("path");
        expect(solids[y]?.[x]).toBe(false);
      }
    }
    expect(tileAt(map, 14, 19)).toBe("path");
    expect(solids[19]?.[14]).toBe(false);
    expect(solids[19]?.[15]).toBe(false);

    const seen = reachable(map, solids);
    expect(seen.has("14,19")).toBe(true);
    // Reclutas, hda, jastro (abierto), salida a la mansión y regreso al Fin.
    expect(near(seen, 5, 10)).toBe(true);
    expect(near(seen, 24, 10)).toBe(true);
    expect(near(seen, 20, 14)).toBe(true);
    expect(map.npcs.some((n) => n.id === "jastro")).toBe(route === "open");
    if (route === "open") expect(near(seen, 11, 8)).toBe(true);
    expect(near(seen, 14, 3) || near(seen, 15, 3)).toBe(true);
    expect(seen.has("14,20") || seen.has("15,20")).toBe(true);
  }
});

async function texts(route: 1 | 2, npc: NpcDef): Promise<string> {
  if (!npc.talk) throw new Error(`Sin guion: ${npc.id}`);
  const state = newGame();
  state.flags.timeline = route;
  const lines: string[] = [];
  await npc.talk(scriptApi(state, lines));
  return lines.join(" ");
}

test("V22: carteles y cola solo hablan de lo que muestra cada ruta", async () => {
  const cartel = ORO_ROUTE_CARTELS[0];
  if (!cartel) throw new Error("Falta cartel");
  expect(await texts(1, cartel)).toContain("SUSPENDIDA");
  expect(await texts(2, cartel)).toContain("83");
  const crowd = ORO_OPEN_CROWD[0];
  if (!crowd) throw new Error("Falta asistente");
  expect((await texts(2, crowd)).toLowerCase()).toContain("cola");
  // Jastro cerrado se filtra en la composición; los asistentes no existen allí.
  const closed = compose("closed");
  expect(closed.npcs.some((n) => n.id === "jastro")).toBe(false);
  expect(closed.npcs.some((n) => n.wander)).toBe(false);
});
