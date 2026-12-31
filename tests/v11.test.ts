import { expect, test } from "bun:test";
import { LAN } from "../art/src/tiles/lan";
import { TILE_KEY } from "../art/src/tiles/key";
import type { TileDef } from "../art/src/types";
import { buildTiles } from "../scripts/art/tiles";
import { validateSprite } from "../scripts/art/sprite";
import { isRecord } from "../src/engine/guards";
import { mapDef } from "../src/data/maps";

const TARGETS = ["poster", "poster-2", "cable", "cable-v", "bar", "bar-top"] as const;
const PALETTE = [
  "#000000",
  "#100818",
  "#7880a0",
  "#586080",
  "#384060",
  "#c89060",
  "#906038",
  "#583820",
  "#d0c8b8",
  "#989080",
  "#605848",
  "#f88820",
  "#a84810",
  "#58e8a8",
  "#208860",
  "#f0f0f8",
] as const;

function tileDef(name: string): TileDef {
  for (const def of LAN.tiles) {
    if (!("kind" in def) && def.name === name) return def;
  }
  throw new Error(`Falta la baldosa ${name}`);
}

function rgb(hex: string): readonly [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ] as const;
}

function distance(a: string, b: string): number {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

const compiled = buildTiles();
const sprite = compiled.sprites.find((s) => s.id === "lan");
if (!sprite) throw new Error("No se compiló la LAN en memoria");
const LAN_SPRITE = sprite;
validateSprite(LAN_SPRITE);
const raw = compiled.files["public/assets/tiles/lan.tiles.json"];
if (!raw) throw new Error("Falta lan.tiles.json en memoria");
const data: unknown = JSON.parse(raw);
if (!isRecord(data) || !isRecord(data["tiles"])) throw new Error("lan.tiles.json inválido");
const tiles = data["tiles"];

function info(name: string): { index: number; solid?: boolean } {
  const entry = tiles[name];
  if (!isRecord(entry) || typeof entry["index"] !== "number") throw new Error(`Falta ${name}`);
  return { index: entry["index"], solid: entry["solid"] === true };
}

function framePx(name: string): Uint8Array {
  const cel = LAN_SPRITE.frames[info(name).index]?.cels["tiles"];
  if (!cel) throw new Error(`Marco vacío para ${name}`);
  return cel.px;
}

function countSlot(px: Uint8Array, slot: number): number {
  let n = 0;
  for (const v of px) if (v === slot) n++;
  return n;
}

const MAP = mapDef("lan");
const W = MAP.ground[0]?.length ?? 0;
const H = MAP.ground.length;

function mapSlot(tx: number, ty: number, lx: number, ly: number): number {
  const entry = MAP.legend[MAP.ground[ty]?.[tx] ?? ""];
  if (!entry) throw new Error(`Celda desconocida en ${tx},${ty}`);
  return framePx(entry.tile)[ly * 16 + lx] ?? 0;
}

function mapCellCounts(tx: number, ty: number): Map<number, number> {
  const counts = new Map<number, number>();
  for (let ly = 0; ly < 16; ly++) {
    for (let lx = 0; lx < 16; lx++) {
      const slot = mapSlot(tx, ty, lx, ly);
      counts.set(slot, (counts.get(slot) ?? 0) + 1);
    }
  }
  return counts;
}

test("V11: la paleta indexada y los sólidos se conservan en los tres motivos", () => {
  expect(LAN.palette).toEqual([...PALETTE]);
  const allowed = new Set(Object.keys(TILE_KEY));
  for (const name of TARGETS) {
    const def = tileDef(name);
    expect(def.grid).toBeDefined();
    const grid = def.grid ?? [];
    expect(grid).toHaveLength(16);
    for (const row of grid) {
      expect(row).toHaveLength(16);
      for (const ch of row) expect(allowed.has(ch)).toBe(true);
    }
    expect(info(name).solid).toBe(
      name === "poster" || name === "poster-2" || name === "bar" || name === "bar-top",
    );
    expect(validateSprite(LAN_SPRITE)).toBeUndefined();
  }
  for (const frame of LAN_SPRITE.frames) {
    for (const v of frame.cels["tiles"]?.px ?? []) expect(v).toBeLessThan(LAN.palette.length);
  }
  expect(LAN_SPRITE.palette).toEqual(LAN.palette);
});

test("V11: carteles de clanes HDA y KOS legibles a 1x en la pared", () => {
  const poster = framePx("poster");
  const poster2 = framePx("poster-2");
  // Letras blancas/mint de 3x5 y banda naranja oscura en la base.
  expect(countSlot(poster, TILE_KEY["w"] ?? 0)).toBeGreaterThanOrEqual(28);
  expect(countSlot(poster, TILE_KEY["x"] ?? 0)).toBeGreaterThanOrEqual(10);
  expect(countSlot(poster2, TILE_KEY["g"] ?? 0)).toBeGreaterThanOrEqual(28);
  expect(countSlot(poster2, TILE_KEY["w"] ?? 0)).toBe(0);
  expect([...poster].join()).not.toBe([...poster2].join());
  // Contraste de las letras sobre el fondo negro y de la banda sobre la pared.
  expect(distance(PALETTE[15] ?? "", PALETTE[1] ?? "")).toBeGreaterThan(200);
  expect(distance(PALETTE[13] ?? "", PALETTE[1] ?? "")).toBeGreaterThan(140);
  expect(distance(PALETTE[11] ?? "", PALETTE[3] ?? "")).toBeGreaterThan(100);
  // Los carteles reales de la escena están en la pared norte (y=1).
  const wallPosters = (MAP.ground[1] ?? "")
    .split("")
    .map((ch, x) => ({ x, entry: MAP.legend[ch] }))
    .filter((cell) => cell.entry?.tile === "poster");
  expect(wallPosters.length).toBeGreaterThanOrEqual(4);
  for (const cell of wallPosters) {
    const counts = mapCellCounts(cell.x, 1);
    expect(counts.get(TILE_KEY["w"] ?? 0) ?? 0).toBeGreaterThanOrEqual(28);
    expect(counts.get(TILE_KEY["x"] ?? 0) ?? 0).toBeGreaterThanOrEqual(10);
  }
});

test("V11: cable de red verde con conector RJ45 continuo y tileable a 1x", () => {
  const cable = framePx("cable");
  expect(countSlot(cable, TILE_KEY["g"] ?? 0)).toBeGreaterThanOrEqual(10);
  expect(countSlot(cable, TILE_KEY["h"] ?? 0)).toBeGreaterThanOrEqual(10);
  expect(
    countSlot(cable, TILE_KEY["p"] ?? 0) + countSlot(cable, TILE_KEY["q"] ?? 0),
  ).toBeGreaterThanOrEqual(6);
  expect(countSlot(cable, TILE_KEY["x"] ?? 0)).toBeGreaterThanOrEqual(2);
  expect(countSlot(cable, TILE_KEY["y"] ?? 0)).toBeGreaterThanOrEqual(2);
  // Contraste del verde y del conector contra el suelo azul grisáceo.
  expect(distance(PALETTE[13] ?? "", PALETTE[3] ?? "")).toBeGreaterThan(100);
  expect(distance(PALETTE[8] ?? "", PALETTE[3] ?? "")).toBeGreaterThan(80);
  // Empalme horizontal entre dos celdas de cable de la fila y=14.
  expect(MAP.ground[14]?.[1]).toBe("-");
  expect(MAP.ground[14]?.[2]).toBe("-");
  expect(mapSlot(1, 14, 15, 10)).toBe(TILE_KEY["g"] ?? 0);
  expect(mapSlot(2, 14, 0, 10)).toBe(TILE_KEY["g"] ?? 0);
  expect(mapSlot(1, 14, 15, 11)).toBe(TILE_KEY["h"] ?? 0);
  expect(mapSlot(2, 14, 0, 11)).toBe(TILE_KEY["h"] ?? 0);
  const counts = mapCellCounts(1, 14);
  expect(counts.get(TILE_KEY["g"] ?? 0) ?? 0).toBeGreaterThanOrEqual(10);
  expect(counts.get(TILE_KEY["p"] ?? 0) ?? 0).toBeGreaterThanOrEqual(2);
  // Variante vertical: mismo motivo y empalme norte-sur.
  const vertical = framePx("cable-v");
  expect(countSlot(vertical, TILE_KEY["g"] ?? 0)).toBeGreaterThanOrEqual(10);
  expect(vertical[0 * 16 + 7]).toBe(TILE_KEY["g"] ?? 0);
  expect(vertical[15 * 16 + 7]).toBe(TILE_KEY["g"] ?? 0);
  expect(vertical[0 * 16 + 8]).toBe(TILE_KEY["h"] ?? 0);
  expect(vertical[15 * 16 + 8]).toBe(TILE_KEY["h"] ?? 0);
});

test("V11: comida de 2005 (bocadillo de chorizo y refresco) visible en la barra a 1x", () => {
  const bar = framePx("bar");
  const barTop = framePx("bar-top");
  for (const px of [bar, barTop]) {
    expect(countSlot(px, TILE_KEY["p"] ?? 0)).toBeGreaterThanOrEqual(2);
    expect(countSlot(px, TILE_KEY["a"] ?? 0)).toBeGreaterThanOrEqual(6);
    expect(
      countSlot(px, TILE_KEY["x"] ?? 0) + countSlot(px, TILE_KEY["y"] ?? 0),
    ).toBeGreaterThanOrEqual(8);
    expect(countSlot(px, TILE_KEY["w"] ?? 0)).toBeGreaterThanOrEqual(1);
    expect(countSlot(px, TILE_KEY["q"] ?? 0)).toBeGreaterThanOrEqual(2);
  }
  // El pan y la lata destacan sobre la madera oscura de la barra.
  expect(distance(PALETTE[5] ?? "", PALETTE[6] ?? "")).toBeGreaterThanOrEqual(64);
  expect(distance(PALETTE[8] ?? "", PALETTE[6] ?? "")).toBeGreaterThanOrEqual(100);
  expect(distance(PALETTE[11] ?? "", PALETTE[6] ?? "")).toBeGreaterThanOrEqual(100);
  expect(distance(PALETTE[15] ?? "", PALETTE[6] ?? "")).toBeGreaterThanOrEqual(100);
  // La barra ocupa celdas reales junto al pasillo y al CRT.
  const bars = (MAP.ground[6] ?? "")
    .split("")
    .map((ch, x) => ({ x, entry: MAP.legend[ch] }))
    .filter((cell) => cell.entry?.tile === "bar");
  expect(bars.length).toBeGreaterThanOrEqual(2);
  for (const cell of bars) {
    const counts = mapCellCounts(cell.x, 6);
    expect(counts.get(TILE_KEY["a"] ?? 0) ?? 0).toBeGreaterThanOrEqual(6);
    expect(counts.get(TILE_KEY["x"] ?? 0) ?? 0).toBeGreaterThanOrEqual(3);
  }
  expect(MAP.ground[9]?.[26]).toBe("K");
  expect(MAP.ground[19]?.slice(14, 16)).toBe("DD");
  for (let y = 8; y <= 18; y++) {
    expect(MAP.ground[y]?.slice(12, 18)).toBe(",,,,,,");
  }
  expect(W).toBe(30);
  expect(H).toBe(20);
});
