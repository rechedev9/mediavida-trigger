import { expect, spyOn, test } from "bun:test";
import fin from "../public/assets/tiles/fin.tiles.json";
import futuro from "../public/assets/tiles/futuro.tiles.json";
import lan from "../public/assets/tiles/lan.tiles.json";
import oro from "../public/assets/tiles/oro.tiles.json";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import * as assets from "../src/engine/assets";
import { TILE } from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { newGame } from "../src/game/state";
import { drawTimeline } from "../src/game/timeline-art";

function cell(map: MapDef, x: number, y: number) {
  const entry = map.legend[map.ground[y]?.[x] ?? ""];
  if (!entry) throw new Error(`${map.id}: celda desconocida en ${x},${y}`);
  return entry;
}

function isContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillText" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "src" in value;
}

function canvas() {
  const images: number[][] = [];
  const boxes: number[][] = [];
  const labels = new Set<string>();
  const ctx = {
    drawImage(_image: unknown, ...args: number[]) {
      images.push(args);
    },
    fillRect(...args: number[]) {
      boxes.push(args);
    },
    fillText(label: string) {
      labels.add(label);
    },
  };
  if (!isContext(ctx)) throw new Error("Lienzo de prueba inválido");
  return { ctx, images, boxes, labels };
}

test("MV-037: una sola LAN cambia de monitor al decidir y reparar, sin duplicar mobiliario", () => {
  const scene = new FieldScene();
  Object.defineProperty(scene, "state", { value: newGame() });
  scene["map"] = campaignMap(mapDef("lan"), scene.state);
  scene["parseMap"]();
  const cells = scene["cells"];
  const image = { src: "tiles/lan.png" };
  if (!isImage(image)) throw new Error("Imagen de prueba inválida");
  const getImage = spyOn(assets, "getImage").mockReturnValue(image);
  const getData = spyOn(assets, "getData").mockReturnValue(lan);
  try {
    for (const [route, repaired, name] of [
      [0, 0, "desk-pc"],
      [1, 0, "desk-pc-off"],
      [2, 0, "desk-pc-live"],
      [3, 0, "desk-pc-copy"],
      [3, 1, "desk-pc-linked"],
      [4, 0, "desk-pc-trace"],
      [4, 1, "desk-pc-linked"],
      [0, 0, "desk-pc"],
    ] as const) {
      scene.setFlag("timeline", route);
      scene.setFlag("repaired", repaired);
      const { ctx, images, boxes } = canvas();
      drawTimeline(ctx, scene["map"], scene.state, 7 * TILE, 6 * TILE, 0);
      const at = (x: number, y: number) =>
        images
          .filter((args) => args[4] === (x - 7) * TILE && args[5] === (y - 6) * TILE)
          .map(([sx = 0, sy = 0]) => (sy * lan.columns + sx) / TILE);
      expect(at(10, 12)).toEqual([lan.tiles[name].index]);
      expect(cells[12]?.[10]?.draw).not.toContain("desk-pc");
      expect(cells[13]?.[10]?.draw).not.toContain("chair");
      expect(cells[12]?.[10]?.solid).toBe(true);
      expect(cells[13]?.[10]?.solid).toBe(false);
      expect(at(10, 13)).toEqual([lan.tiles[route ? "chair-last" : "chair"].index]);
      expect(scene["cells"]).toBe(cells);
      expect(boxes).toHaveLength(0);
    }
  } finally {
    getData.mockRestore();
    getImage.mockRestore();
  }
});

test("MV-037: la valla de 2011 distingue las cuatro rutas desde la entrada", () => {
  for (const [route, props] of [
    [1, ["stall-closed", "stall-closed"]],
    [2, ["signup-desk"]],
    [3, ["disk-reader"]],
    [4, ["disk-reader", "signup-desk"]],
  ] as const) {
    const state = newGame();
    state.flags.timeline = route;
    const base = mapDef("oro");
    const map = campaignMap(base, state);
    const visible = [];
    for (let x = 7; x <= 22; x++) {
      const tile = cell(map, x, 15).tile;
      if (tile === cell(base, x, 15).tile) continue;
      expect(cell(base, x, 15).tile).toBe("fence");
      visible.push(tile);
    }
    expect(visible).toEqual([...props]);
    const { ctx, boxes } = canvas();
    drawTimeline(ctx, map, state, 7 * TILE, 8 * TILE, 0);
    expect(boxes).toHaveLength(0);
  }
});

test("MV-037: los racks conservan la señal de cada ruta y se reinician al comenzar otra partida", () => {
  for (const [timeline, relay, repaired, tile] of [
    [1, 0, 0, "rack-off"],
    [2, 0, 0, "rack-bot"],
    [2, 1, 0, "rack-human"],
    [3, 0, 0, "rack-bot"],
    [4, 0, 1, "rack-human"],
    [0, 0, 0, "rack"],
  ] as const) {
    const state = newGame();
    state.flags = { timeline, relay, repaired };
    const map = campaignMap(mapDef("futuro"), state);
    expect(cell(map, 10, 4).tile).toBe(tile);
    expect(cell(map, 2, 12).tile).toBe("broken");
    const { ctx, boxes } = canvas();
    drawTimeline(ctx, map, state, 0, 0, 0);
    expect(boxes).toHaveLength(0);
  }
});

test("MV-037: cuatro años sobre los pads y el único candado viene de la hoja", () => {
  for (const unlocked of [0, 1]) {
    const state = newGame();
    state.flags["oro-boss"] = unlocked;
    const map = campaignMap(mapDef("fin"), state);
    const { ctx, labels, boxes } = canvas();
    drawTimeline(ctx, map, state, 0, 0, 0);
    expect([...labels]).toEqual(["2026", "2005", "2011", "2036"]);
    expect(boxes).toHaveLength(4);
    for (const w of map.warps) {
      expect(cell(map, w.x, w.y).tile).toBe(w.requires && !unlocked ? "pad-locked" : "pad-ready");
      expect(boxes.some(([, y = 0, , h = 0]) => y + h === w.y * TILE)).toBe(true);
    }
  }
});

function collisions(map: MapDef, tiles: Record<string, { solid: boolean }>) {
  return map.ground.map((row) =>
    Array.from(row, (c) => {
      const entry = map.legend[c];
      const tile = entry && tiles[entry.tile];
      if (!entry || !tile) throw new Error(`Falta ${c} en ${map.id}`);
      return [entry.solid || tile.solid, entry.above];
    }),
  );
}

test("MV-037: las variantes conservan colisiones y mapas base", () => {
  for (const [id, { tiles }] of Object.entries({ lan, oro, futuro, fin })) {
    const base = mapDef(id);
    const original = structuredClone({ ground: base.ground, legend: base.legend });
    const expected = collisions(base, tiles);
    for (const timeline of [1, 2, 3, 4, 0]) {
      const state = newGame();
      state.flags.timeline = timeline;
      expect(collisions(campaignMap(base, state), tiles)).toEqual(expected);
    }
    expect({ ground: base.ground, legend: base.legend }).toEqual(original);
  }
});
