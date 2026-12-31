import { expect, test } from "bun:test";
import { FUTURO } from "../art/src/tiles/futuro";
import { mapDef } from "../src/data/maps";
import { futuro, futuroLook } from "../src/data/maps/futuro";
import { buildTiles } from "../scripts/art/tiles";
import { isRecord } from "../src/engine/guards";

type TileInfo = { index: number; solid: boolean; frames?: number[]; fps?: number };

const built = buildTiles();
const rawJson: unknown = JSON.parse(built.files["public/assets/tiles/futuro.tiles.json"] ?? "{}");

function parseTile(value: unknown): TileInfo | undefined {
  if (!isRecord(value)) return undefined;
  const index = value["index"];
  const solid = value["solid"];
  if (typeof index !== "number" || typeof solid !== "boolean") return undefined;
  const tile: TileInfo = { index, solid };
  const frames = value["frames"];
  if (Array.isArray(frames) && frames.every((item) => typeof item === "number")) {
    tile.frames = frames;
  }
  const fps = value["fps"];
  if (typeof fps === "number") tile.fps = fps;
  return tile;
}

const futuroJson: Record<string, TileInfo | undefined> = {};
if (isRecord(rawJson) && isRecord(rawJson["tiles"])) {
  for (const [name, value] of Object.entries(rawJson["tiles"])) {
    futuroJson[name] = parseTile(value);
  }
}
const futuroSheet =
  built.sprites.find((sprite) => sprite.id === "futuro") ??
  (() => {
    throw new Error("Falta la hoja de futuro en memoria");
  })();

function info(name: string): TileInfo {
  const tile = futuroJson[name];
  if (!tile) throw new Error(`Falta la baldosa ${name}`);
  return tile;
}

function linear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * linear((n >> 16) & 0xff) + 0.7152 * linear((n >> 8) & 0xff) + 0.0722 * linear(n & 0xff)
  );
}

const LUM = FUTURO.palette.map(luminance);

function pixels(name: string, frame = 0): Uint8Array {
  const tile = info(name);
  const count = tile.frames?.length ?? 1;
  const index = tile.frames ? (tile.frames[frame % count] ?? tile.index) : tile.index;
  const cel = futuroSheet.frames[index]?.cels.tiles;
  if (!cel) throw new Error(`Falta el cuadro ${index} de ${name}`);
  return cel.px;
}

/** Máscara de luz en gris: lo que se ve sin depender del color. */
function lightMask(name: string, frame = 0): number[] {
  return Array.from(pixels(name, frame), (value) => ((LUM[value] ?? 0) > 0.35 ? 1 : 0));
}

function hamming(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let out = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out++;
  return out;
}

function ink(name: string, frame = 0): number {
  return lightMask(name, frame).reduce((sum, value) => sum + value, 0);
}

function litPixels(name: string, frame = 0): number[] {
  return Array.from(lightMask(name, frame));
}

const FAMILIES = ["rack", "screen", "terminal", "light"] as const;
const STATES = ["off", "bot", "archive", "human"] as const;

test("V25: los cuatro motivos se distinguen en forma y en gris dentro de cada familia", () => {
  for (const family of FAMILIES) {
    const names = STATES.map((state) => `${family}-${state}`);
    for (const name of names) expect(info(name)).toBeDefined();
    const masks = names.map((name) => litPixels(name));
    for (let a = 0; a < masks.length; a++) {
      for (let b = a + 1; b < masks.length; b++) {
        expect(hamming(masks[a] ?? [], masks[b] ?? [])).toBeGreaterThanOrEqual(10);
      }
    }
    const inks = names.map((name) => ink(name));
    expect(inks[0]).toBeLessThan(inks[3] ?? 0);
    expect(inks[3]).toBeLessThan(inks[2] ?? 0);
    expect(inks[2]).toBeLessThan(inks[1] ?? 0);
  }
});

test("V25: cada motivo tiene un ritmo propio y los apagados no se animan", () => {
  for (const family of FAMILIES) {
    const off = info(`${family}-off`);
    expect(off.frames).toBeUndefined();
    expect(pixels(`${family}-off`, 0)).toEqual(pixels(`${family}-off`, 0));

    const bot = info(`${family}-bot`);
    const archive = info(`${family}-archive`);
    const human = info(`${family}-human`);
    expect(bot.frames?.length).toBe(4);
    expect(bot.fps).toBe(8);
    expect(archive.frames?.length).toBe(2);
    expect(archive.fps).toBe(1);
    expect(human.frames?.length).toBe(6);
    expect(human.fps).toBe(2);

    const adjacent = (name: string) => {
      const tile = info(name);
      const count = tile.frames?.length ?? 1;
      return Array.from({ length: count }, (_, i) =>
        hamming(pixels(name, i), pixels(name, (i + 1) % count)),
      );
    };
    expect(adjacent(`${family}-bot`).every((diff) => diff >= 30)).toBe(true);
    expect(adjacent(`${family}-archive`).every((diff) => diff >= 1 && diff <= 4)).toBe(true);
    const humanDiff = adjacent(`${family}-human`);
    expect(new Set(humanDiff).size).toBeGreaterThan(1);
    expect(Math.max(...humanDiff)).toBeGreaterThanOrEqual(6);
  }
});

test("V25: la terminal utilizable del Núcleo sigue siendo la terminal original y no un rack", () => {
  expect(mapDef("nucleo").legend.K?.tile).toBe("terminal");
  const terminal = pixels("terminal", 0);
  const rack = pixels("rack", 0);
  expect(hamming(litPixels("terminal"), litPixels("rack"))).toBeGreaterThan(45);
  expect(terminal.length).toBe(256);
  expect(rack.length).toBe(256);
});

type CondRoute = "closed" | "open" | "copy" | "trace";

const CONDITIONS: readonly {
  name: string;
  route: CondRoute;
  flags: Record<string, number>;
}[] = [
  { name: "closed", route: "closed", flags: {} },
  { name: "open", route: "open", flags: {} },
  { name: "open-relay", route: "open", flags: { relay: 1 } },
  { name: "copy", route: "copy", flags: {} },
  { name: "copy-repair", route: "copy", flags: { repaired: 1 } },
  { name: "trace", route: "trace", flags: {} },
  { name: "trace-repair", route: "trace", flags: { repaired: 1 } },
];

function tileAt(look: ReturnType<typeof futuroLook>, x: number, y: number): string {
  const symbol = look.ground[y]?.[x];
  if (!symbol) throw new Error(`Celda vacía en ${x},${y}`);
  const entry = look.legend[symbol];
  if (!entry) throw new Error(`Símbolo sin leyenda en ${x},${y}: ${symbol}`);
  return entry.tile;
}

function collisions(
  ground: readonly string[],
  legend: Record<string, { tile: string; solid: boolean }>,
): number[][] {
  return ground.map((row) =>
    Array.from(row, (symbol) => {
      const entry = legend[symbol];
      if (!entry) throw new Error(`Símbolo sin leyenda: ${symbol}`);
      const tile = info(entry.tile);
      return Number(entry.solid || tile.solid);
    }),
  );
}

function visibleTiles(look: ReturnType<typeof futuroLook>, fromY: number, toY: number): string[] {
  const names = new Set<string>();
  for (let y = fromY; y <= toY; y++) {
    for (let x = 0; x < 30; x++) names.add(tileAt(look, x, y));
  }
  return [...names];
}

test("V25: cada ruta conserva colisiones, mobiliario base y la compatibilidad de MV-037", () => {
  const original = structuredClone({ ground: futuro.ground, legend: futuro.legend });
  const base = collisions(futuro.ground, futuro.legend);
  for (const condition of CONDITIONS) {
    const look = futuroLook(condition.route, condition.flags);
    expect(look.ground).toHaveLength(futuro.ground.length);
    for (const row of look.ground) expect(row).toHaveLength(30);
    expect(collisions(look.ground, look.legend)).toEqual(base);
    expect(tileAt(look, 2, 12)).toBe("broken");
    for (const symbol of look.ground.join("")) expect(look.legend[symbol]).toBeDefined();
    for (const entry of Object.values(look.legend)) expect(info(entry.tile)).toBeDefined();
  }
  expect({ ground: futuro.ground, legend: futuro.legend }).toEqual(original);
});

test("V25: la sala de servidores y la entrada distinguen las seis variantes sin rótulo", () => {
  // Cámara norte (sala de servidores): filas 0-13; cámara de entrada: filas 6-19.
  for (const [fromY, toY] of [
    [0, 13],
    [6, 19],
  ] as const) {
    const signatures = CONDITIONS.map((condition) => {
      const look = futuroLook(condition.route, condition.flags);
      return visibleTiles(look, fromY, toY).join("|");
    });
    expect(new Set(signatures).size).toBe(CONDITIONS.length);
  }
});

test("V25: motivos persistentes por ruta, con y sin misión opcional", () => {
  const RACK_X = [2, 3, 6, 7, 10, 11, 20, 21, 24, 25];
  const closed = futuroLook("closed", {});
  for (const y of [3, 4]) {
    expect(RACK_X.map((x) => tileAt(closed, x, y))).toEqual(Array(RACK_X.length).fill("rack-off"));
  }
  expect([1, 3, 5, 7, 13, 15, 27].map((x) => tileAt(closed, x, 1))).toEqual(
    Array(7).fill("screen-off"),
  );
  expect([13, 14, 15, 16].map((x) => tileAt(closed, x, 7))).toEqual(Array(4).fill("terminal-off"));
  expect([tileAt(closed, 12, 18), tileAt(closed, 17, 18)]).toEqual(["light-off", "light-off"]);

  const open = futuroLook("open", {});
  expect(tileAt(open, 10, 4)).toBe("rack-bot");
  expect(tileAt(open, 7, 3)).toBe("rack-bot");
  expect(tileAt(open, 1, 1)).toBe("screen-bot");
  expect(tileAt(open, 13, 7)).toBe("terminal-bot");
  expect([tileAt(open, 12, 18), tileAt(open, 17, 18)]).toEqual(["light-bot", "light-bot"]);

  const relay = futuroLook("open", { relay: 1 });
  expect(tileAt(relay, 10, 4)).toBe("rack-human");
  expect(tileAt(relay, 7, 3)).toBe("rack-bot");
  expect(tileAt(relay, 1, 1)).toBe("screen-bot");
  expect([13, 14, 15, 16].map((x) => tileAt(relay, x, 7))).toEqual([
    "terminal-human",
    "terminal-human",
    "terminal-bot",
    "terminal-bot",
  ]);
  expect([tileAt(relay, 12, 18), tileAt(relay, 17, 18)]).toEqual(["light-bot", "light-human"]);

  const copy = futuroLook("copy", {});
  expect(tileAt(copy, 10, 4)).toBe("rack-bot");
  expect(tileAt(copy, 7, 3)).toBe("rack-archive");
  expect(tileAt(copy, 21, 3)).toBe("rack-archive");
  expect(tileAt(copy, 1, 1)).toBe("screen-archive");
  expect(tileAt(copy, 13, 7)).toBe("terminal-archive");
  expect([tileAt(copy, 12, 18), tileAt(copy, 17, 18)]).toEqual(["light-archive", "light-archive"]);

  const repairedCopy = futuroLook("copy", { repaired: 1 });
  expect(tileAt(repairedCopy, 10, 4)).toBe("rack-human");
  expect(tileAt(repairedCopy, 7, 3)).toBe("rack-archive");
  expect(tileAt(repairedCopy, 1, 1)).toBe("screen-archive");
  expect([13, 14, 15, 16].map((x) => tileAt(repairedCopy, x, 7))).toEqual([
    "terminal-archive",
    "terminal-archive",
    "terminal-human",
    "terminal-human",
  ]);
  expect([tileAt(repairedCopy, 12, 18), tileAt(repairedCopy, 17, 18)]).toEqual([
    "light-archive",
    "light-human",
  ]);

  const trace = futuroLook("trace", {});
  expect(tileAt(trace, 10, 4)).toBe("rack-bot");
  expect(tileAt(trace, 7, 3)).toBe("rack-bot");
  expect(tileAt(trace, 1, 1)).toBe("screen-2");
  expect([13, 14, 15, 16].map((x) => tileAt(trace, x, 7))).toEqual(Array(4).fill("terminal"));
  expect([tileAt(trace, 12, 18), tileAt(trace, 17, 18)]).toEqual(["metal", "metal"]);
  const traceTiles = new Set(
    trace.ground
      .join("")
      .split("")
      .map((c) => trace.legend[c]?.tile),
  );
  expect([...traceTiles].some((name) => name?.endsWith("-human"))).toBe(false);

  const repairedTrace = futuroLook("trace", { repaired: 1 });
  expect(tileAt(repairedTrace, 10, 4)).toBe("rack-human");
  expect(tileAt(repairedTrace, 7, 3)).toBe("rack-human");
  expect(tileAt(repairedTrace, 1, 1)).toBe("screen-human");
  expect([13, 14, 15, 16].map((x) => tileAt(repairedTrace, x, 7))).toEqual(
    Array(4).fill("terminal-human"),
  );
  expect([tileAt(repairedTrace, 12, 18), tileAt(repairedTrace, 17, 18)]).toEqual([
    "light-human",
    "light-human",
  ]);

  expect(futuroLook(undefined, {})).toEqual({
    ground: futuro.ground,
    legend: futuro.legend,
  });
});
