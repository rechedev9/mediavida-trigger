import { expect, spyOn, test } from "bun:test";
import { LAN } from "../art/src/tiles/lan";
import { TILE_KEY } from "../art/src/tiles/key";
import type { TileDef } from "../art/src/types";
import { buildTiles } from "../scripts/art/tiles";
import { validateSprite } from "../scripts/art/sprite";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import * as assets from "../src/engine/assets";
import { isRecord, num } from "../src/engine/guards";
import { TILE } from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { drawLanPulse } from "../src/game/lan-pulse";
import { newGame } from "../src/game/state";
import { drawTimeline } from "../src/game/timeline-art";

const STATES = ["off", "live", "copy", "trace", "linked"] as const;
type StateName = (typeof STATES)[number];
const TILE_NAMES: Record<StateName, string> = {
  off: "desk-pc-off",
  live: "desk-pc-live",
  copy: "desk-pc-copy",
  trace: "desk-pc-trace",
  linked: "desk-pc-linked",
};

function tileDef(name: string): TileDef {
  for (const def of LAN.tiles) {
    if (!("kind" in def) && def.name === name) return def;
  }
  throw new Error(`Falta la baldosa ${name}`);
}

function gridOf(name: string): readonly string[] {
  const grid = tileDef(name).grid;
  if (!grid) throw new Error(`La baldosa ${name} no tiene grilla`);
  return grid;
}

function hexLuma(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Color inválido ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((part) => parseInt(part ?? "0", 16));
  return Math.round(0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0));
}

function lumaOfChar(ch: string): number {
  const index = TILE_KEY[ch];
  if (index === undefined) throw new Error(`Carácter desconocido ${ch}`);
  const hex = LAN.palette[index];
  if (!hex) throw new Error(`Sin color para ${ch}`);
  return hexLuma(hex);
}

// El cristal de las variantes de V09 son 6 filas bajo el bisel; el icono ocupa
// las 8 columnas interiores (x locales 4..11) con un píxel de margen a cada lado.
function iconRows(name: string): string[] {
  const grid = gridOf(name);
  return grid.slice(1, 7).map((row) => row.slice(4, 12));
}

function glassRows(name: string): string[] {
  const grid = gridOf(name);
  return grid.slice(1, 7).map((row) => row.slice(3, 13));
}

function hamming(a: readonly string[], b: readonly string[]): number {
  let diff = 0;
  for (let y = 0; y < a.length; y++) {
    for (let x = 0; x < (a[y]?.length ?? 0); x++) {
      if (a[y]?.[x] !== b[y]?.[x]) diff++;
    }
  }
  return diff;
}

type Rect = { x: number; y: number; w: number; h: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function recorder() {
  const paints: Rect[] = [];
  const ctx = {
    fillStyle: "#000000",
    fillRect(x: number, y: number, w: number, h: number) {
      paints.push({ x, y, w, h, color: ctx.fillStyle });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, paints };
}

function isImage(value: object): value is HTMLImageElement {
  return "src" in value;
}

function isTimelineContext(value: object): value is CanvasRenderingContext2D {
  return "drawImage" in value && "fillRect" in value && "fillText" in value;
}

function canvas() {
  const images: number[][] = [];
  const ctx = {
    drawImage(_image: unknown, ...args: number[]) {
      images.push(args);
    },
    fillRect() {},
    fillText() {},
  };
  if (!isTimelineContext(ctx)) throw new Error("Lienzo de prueba inválido");
  return { ctx, images };
}

test("V09: cinco monitores 16x16 con el mismo bisel, base y LED ámbar solo al apagado", () => {
  const allowed = new Set([".", ...Object.keys(TILE_KEY)]);
  for (const name of Object.values(TILE_NAMES)) {
    const grid = gridOf(name);
    expect(grid).toHaveLength(16);
    for (const row of grid) {
      expect(row).toHaveLength(16);
      for (const ch of row) expect(allowed.has(ch)).toBe(true);
    }
    const glass = glassRows(name);
    expect(glass).toHaveLength(6);
    for (const row of glass) {
      expect(row).toHaveLength(10);
      expect(row[0]).toBe("o");
      expect(row[9]).toBe("o");
    }
  }
  const base = (tileDef("desk-pc").frames ?? [])[0] ?? [];
  for (const name of Object.values(TILE_NAMES)) {
    const grid = gridOf(name);
    expect(grid[0]).toBe(base[0]);
    for (let y = 8; y < 16; y++) expect(grid[y]).toBe(base[y]);
    expect(grid[7]?.slice(0, 12)).toBe(base[7]?.slice(0, 12));
    expect(grid[7]?.slice(13)).toBe(base[7]?.slice(13));
  }
  for (const state of STATES) {
    const led = gridOf(TILE_NAMES[state])[7]?.[12];
    expect(led).toBe(state === "off" ? "x" : "g");
  }
  expect(LAN.palette[TILE_KEY.x ?? 0]).toBe("#f88820");
  expect(LAN.palette[TILE_KEY.g ?? 0]).toBe("#58e8a8");
});

test("V09: los cinco iconos se distinguen por forma en color y en escala de grises", () => {
  const silhouettes = STATES.map((state) =>
    iconRows(TILE_NAMES[state]).map((row) => row.replaceAll("o", ".")),
  );
  const gray = STATES.map((state) =>
    iconRows(TILE_NAMES[state]).map((row) =>
      Array.from(row, (ch) => String(Math.round(lumaOfChar(ch) / 8))).join(","),
    ),
  );
  const colors = STATES.map((state) => iconRows(TILE_NAMES[state]).join("|"));
  expect(new Set(silhouettes.map((rows) => rows.join("|"))).size).toBe(STATES.length);
  expect(new Set(gray.map((rows) => rows.join("|"))).size).toBe(STATES.length);
  expect(new Set(colors).size).toBe(STATES.length);

  for (let i = 0; i < STATES.length; i++) {
    for (let j = i + 1; j < STATES.length; j++) {
      const a = silhouettes[i] ?? [];
      const b = silhouettes[j] ?? [];
      expect(hamming(a, b)).toBeGreaterThanOrEqual(4);
      const ga = gray[i] ?? [];
      const gb = gray[j] ?? [];
      expect(ga).not.toEqual(gb);
    }
  }
  // Cada pantalla tiene contraste suficiente contra el fondo oscuro del cristal.
  const background = lumaOfChar("o");
  for (const state of STATES) {
    const inner = iconRows(TILE_NAMES[state]).join("");
    const maxDiff = Math.max(...Array.from(inner, (ch) => Math.abs(lumaOfChar(ch) - background)));
    expect(maxDiff).toBeGreaterThanOrEqual(70);
  }
});

test("V09: la escena cambia de monitor al decidir y al volver sin recrear celdas", () => {
  const compiled = buildTiles();
  const sprite = compiled.sprites.find((item) => item.id === "lan");
  if (!sprite) throw new Error("No se compiló el tileset de la LAN");
  validateSprite(sprite);
  const raw = compiled.files["public/assets/tiles/lan.tiles.json"];
  if (!raw) throw new Error("Falta lan.tiles.json en memoria");
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed) || !isRecord(parsed["tiles"])) {
    throw new Error("lan.tiles.json en memoria inválido");
  }
  const tiles = parsed["tiles"];
  const columns = num(parsed["columns"], 16);
  const indexOf = (name: string): number => {
    const entry = tiles[name];
    if (!isRecord(entry)) throw new Error(`Falta ${name} en lan.tiles.json en memoria`);
    return num(entry["index"], -1);
  };
  const scene = new FieldScene();
  Object.defineProperty(scene, "state", { value: newGame() });
  scene["map"] = campaignMap(mapDef("lan"), scene.state);
  scene["parseMap"]();
  const cells = scene["cells"];
  const image = { src: "tiles/lan.png" };
  if (!isImage(image)) throw new Error("Imagen de prueba inválida");
  const getImage = spyOn(assets, "getImage").mockReturnValue(image);
  const getData = spyOn(assets, "getData").mockReturnValue(parsed);
  try {
    const sequence = [
      [0, 0, "desk-pc"],
      [1, 0, "desk-pc-off"],
      [2, 0, "desk-pc-live"],
      [3, 0, "desk-pc-copy"],
      [4, 0, "desk-pc-trace"],
      [3, 1, "desk-pc-linked"],
      [4, 1, "desk-pc-linked"],
      [0, 0, "desk-pc"],
      [1, 0, "desk-pc-off"],
    ] as const;
    let previousIndex = -1;
    let previousName = "";
    for (const [route, repaired, name] of sequence) {
      scene.setFlag("timeline", route);
      scene.setFlag("repaired", repaired);
      const { ctx, images } = canvas();
      drawTimeline(ctx, scene["map"], scene.state, 7 * TILE, 6 * TILE, 0);
      const pc = images
        .filter((args) => args[4] === (10 - 7) * TILE && args[5] === (12 - 6) * TILE)
        .map(([sx = 0, sy = 0]) => (sy * columns + sx) / TILE);
      expect(pc).toEqual([indexOf(name)]);
      if (name !== previousName) expect(pc[0]).not.toBe(previousIndex);
      previousIndex = pc[0] ?? -1;
      previousName = name;
      expect(scene["cells"]).toBe(cells);
    }
  } finally {
    getImage.mockRestore();
    getData.mockRestore();
  }
});

test("V09: lan-pulse no pisa los iconos y respeta apagado y copia", () => {
  const map = campaignMap(mapDef("lan"), newGame());
  const states = [
    { route: 1, repaired: 0, icon: "desk-pc-off", writes: false },
    { route: 2, repaired: 0, icon: "desk-pc-live", writes: true },
    { route: 3, repaired: 0, icon: "desk-pc-copy", writes: false },
    { route: 4, repaired: 0, icon: "desk-pc-trace", writes: true },
    { route: 4, repaired: 1, icon: "desk-pc-linked", writes: true },
    { route: 3, repaired: 1, icon: "desk-pc-linked", writes: true },
  ];
  const cells: { tx: number; ty: number; left: number; top: number }[] = [];
  for (let ty = 0; ty < map.ground.length; ty++) {
    for (let tx = 0; tx < (map.ground[ty]?.length ?? 0); tx++) {
      if (map.ground[ty]?.[tx] !== "P") continue;
      cells.push({ tx, ty, left: tx * TILE, top: ty * TILE });
    }
  }
  for (const item of states) {
    const state = newGame();
    state.flags.timeline = item.route;
    state.flags.repaired = item.repaired;
    const icon = glassRows(item.icon);
    let wrote = false;
    for (const t of [0, 0.37, 1.3, 2.75, 5.2]) {
      const { ctx, paints } = recorder();
      drawLanPulse(ctx, map, state, 0, 0, t);
      expect(paints.length).toBeGreaterThan(0);
      for (const paint of paints) {
        expect(paint.w).toBe(1);
        expect(paint.h).toBe(1);
        const cell = cells.find(
          (c) =>
            paint.x >= c.left &&
            paint.x < c.left + TILE &&
            paint.y >= c.top &&
            paint.y < c.top + TILE,
        );
        if (!cell) throw new Error(`Píxel fuera de un monitor en ${paint.x},${paint.y}`);
        const lx = paint.x - cell.left;
        const ly = paint.y - cell.top;
        if (ly >= 1 && ly <= 6 && lx >= 3 && lx <= 12) {
          expect(item.writes).toBe(true);
          wrote = true;
          expect(icon[ly - 1]?.[lx - 3]).toBe("o");
        }
      }
    }
    expect(wrote).toBe(item.writes);
  }
});
