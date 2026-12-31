import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { TILE } from "../src/engine/tilemap";
import { drawLanLight } from "../src/game/lan-light";
import { newGame, type GameState } from "../src/game/state";

type Rect = { x: number; y: number; w: number; h: number; color: string; alpha: number };

const SHADOW = "#100818";
const AMBER = "#f88820";
const GREEN = "#58e8a8";
const WHITE = "#f0f0f8";
const LAN_PALETTE = new Set([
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
]);

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value && "globalAlpha" in value;
}

function recorder(alpha = 1, style = "#000000") {
  const rects: Rect[] = [];
  const pen = { fillStyle: style, globalAlpha: alpha };
  const ctx = {
    get fillStyle() {
      return pen.fillStyle;
    },
    set fillStyle(value: string) {
      pen.fillStyle = value;
    },
    get globalAlpha() {
      return pen.globalAlpha;
    },
    set globalAlpha(value: number) {
      pen.globalAlpha = value;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, color: pen.fillStyle, alpha: pen.globalAlpha });
    },
  };
  if (!isContext(ctx)) throw new Error("Lienzo de prueba inválido");
  return { ctx, rects, pen };
}

function lanState(flags: Record<string, number>): GameState {
  const state = newGame();
  state.flags = { ...flags };
  return state;
}

function render(flags: Record<string, number>, cx = 7 * TILE, cy = 6 * TILE, t = 0) {
  const state = lanState(flags);
  const map = campaignMap(mapDef("lan"), state);
  const { ctx, rects, pen } = recorder();
  drawLanLight(ctx, map, state, cx, cy, t);
  return { map, state, rects, pen };
}

/** Comprueba que cada píxel iluminado cae en la superficie de una mesa P o en suelo transitable. */
function assertOnlyDeskAndFloor(rects: Rect[], map: MapDef, cx: number, cy: number) {
  const covered = new Set<string>();
  for (const r of rects) {
    expect(Number.isInteger(r.x)).toBe(true);
    expect(Number.isInteger(r.y)).toBe(true);
    expect(Number.isInteger(r.w)).toBe(true);
    expect(Number.isInteger(r.h)).toBe(true);
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
    expect(r.alpha).toBeGreaterThan(0);
    expect(r.alpha).toBeLessThanOrEqual(0.35);
    expect(LAN_PALETTE.has(r.color)).toBe(true);
    for (let wy = r.y + cy; wy < r.y + cy + r.h; wy++) {
      for (let wx = r.x + cx; wx < r.x + cx + r.w; wx++) {
        const tx = Math.floor(wx / TILE);
        const ty = Math.floor(wy / TILE);
        const ly = wy - ty * TILE;
        const ch = map.ground[ty]?.[tx];
        if (ch === "P") {
          // Filas 0-7: pantalla y bisel con el LED; el reflejo empieza en la mesa.
          expect(ly).toBeGreaterThanOrEqual(8);
          covered.add(`P:${tx},${ty}`);
        } else {
          // Solo suelo llano o suelo-pc (f, V08); nunca el pasillo naranja ni muebles.
          expect(ch === "." || ch === "f").toBe(true);
          covered.add(`F:${tx},${ty}`);
        }
      }
    }
  }
  return covered;
}

function hasColor(rects: Rect[], color: string) {
  return rects.some((r) => r.color === color);
}

/** Celdas con invitados, enemigos, cofres o guardado: no deben recibir reflejo. */
function occupiedCells(map: MapDef) {
  const cells = new Set<string>();
  for (const n of map.npcs) cells.add(`${n.x},${n.y}`);
  for (const s of map.spawns) cells.add(`${s.x},${s.y}`);
  for (const c of map.chests) cells.add(`${c.x},${c.y}`);
  for (const s of map.saves) cells.add(`${s.x},${s.y}`);
  return cells;
}

/** Primera celda de suelo (.) o suelo-pc (f) bajo una mesa, igual que el dibujo. */
function floorUnder(map: MapDef, x: number, y: number) {
  for (let dy = 1; dy <= 3; dy++) {
    const ch = map.ground[y + dy]?.[x];
    if (ch === "." || ch === "f") return `${x},${y + dy}`;
  }
  return null;
}

function glowEnergy(rects: Rect[]) {
  return rects.filter((r) => r.color !== SHADOW).reduce((sum, r) => sum + r.w * r.h * r.alpha, 0);
}

test("V13: solo la LAN recibe luz; el lápiz se restaura y los mapas base no cambian", () => {
  const before = structuredClone({ ground: mapDef("lan").ground, legend: mapDef("lan").legend });
  for (const id of ["oro", "fin", "futuro"]) {
    const state = newGame();
    const { ctx, rects, pen } = recorder(0.7, "#123456");
    drawLanLight(ctx, mapDef(id), state, 0, 0, 0);
    expect(rects).toHaveLength(0);
    expect(pen.globalAlpha).toBe(0.7);
    expect(pen.fillStyle).toBe("#123456");
  }
  const state = lanState({});
  const map = campaignMap(mapDef("lan"), state);
  const { ctx, rects, pen } = recorder(0.6, "#123456");
  drawLanLight(ctx, map, state, 7 * TILE, 6 * TILE, 0);
  expect(rects.length).toBeGreaterThan(0);
  expect(pen.globalAlpha).toBe(0.6);
  expect(pen.fillStyle).toBe("#123456");
  expect({ ground: mapDef("lan").ground, legend: mapDef("lan").legend }).toEqual(before);
});

test("V13: cada fila P refleja en mesa y suelo f/. sin pisar invitados, enemigos ni pasillo", () => {
  for (const flags of [
    {},
    { timeline: 1 },
    { timeline: 2 },
    { timeline: 3 },
    { timeline: 3, repaired: 1 },
    { timeline: 4 },
    { timeline: 4, repaired: 1 },
  ]) {
    const { map, rects } = render(flags);
    const covered = assertOnlyDeskAndFloor(rects, map, 7 * TILE, 6 * TILE);
    const blocked = occupiedCells(map);
    const pCells = map.ground
      .join("")
      .split("")
      .filter((c) => c === "P").length;
    const coveredDesks = [...covered].filter((c) => c.startsWith("P:"));
    const coveredFloor = [...covered].filter((c) => c.startsWith("F:"));
    expect(pCells).toBe(36);
    expect(coveredDesks).toHaveLength(pCells);
    for (const key of coveredFloor) {
      const cell = key.slice(2);
      // Ni invitados/enemigos/cofres/guardado ni celdas de pasillo (carpet).
      expect(blocked.has(cell)).toBe(false);
      const [fx = 0, fy = 0] = cell.split(",").map(Number);
      const ch = map.ground[fy]?.[fx];
      expect(ch === "." || ch === "f").toBe(true);
    }
    // Cada mesa P tiene su celda de suelo bajo la silla, salvo que esté ocupada.
    let expectedFloors = 0;
    const floorRows = new Set<number>();
    for (let y = 0; y < map.ground.length; y++) {
      const row = map.ground[y] ?? "";
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== "P") continue;
        const fy = floorUnder(map, x, y);
        expect(fy).not.toBeNull();
        if (!fy) continue;
        expect(covered.has(`F:${fy}`)).toBe(!blocked.has(fy));
        if (!blocked.has(fy)) {
          expectedFloors++;
          floorRows.add(Number(fy.split(",")[1] ?? 0));
        }
      }
    }
    expect(coveredFloor).toHaveLength(expectedFloors);
    expect(expectedFloors).toBeGreaterThanOrEqual(34);
    // Las tres filas de mesas (6, 9 y 12) tienen reflejo en sus suelos 8, 11 y 15.
    expect([...floorRows].toSorted((a, b) => a - b)).toEqual([8, 11, 15]);
    expect(covered.has("F:2,8")).toBe(true);
    expect(covered.has("F:2,11")).toBe(true);
    expect(covered.has("F:2,15")).toBe(true);
    // Invitado (lan-4 en 5,15) y enemigo (s3 en 22,11) no reciben píxeles.
    expect(covered.has("F:5,15")).toBe(false);
    expect(covered.has("F:22,11")).toBe(false);
    // La silla variable de la última fila sigue siendo H y no recibe ningún píxel.
    expect(map.ground[13]?.[10]).toBe("H");
    expect(covered.has("P:10,13")).toBe(false);
    expect(covered.has("F:10,13")).toBe(false);
  }
});

test("V13: la iluminación reacciona a la ruta y a la reparación con tonos de la paleta", () => {
  const idle = render({}).rects;
  expect(hasColor(idle, GREEN)).toBe(true);
  expect(hasColor(idle, WHITE)).toBe(true);
  expect(hasColor(idle, AMBER)).toBe(false);

  const closed = render({ timeline: 1 }).rects;
  expect(hasColor(closed, AMBER)).toBe(true);
  expect(hasColor(closed, GREEN)).toBe(false);
  expect(hasColor(closed, WHITE)).toBe(false);

  const open = render({ timeline: 2 }).rects;
  expect(hasColor(open, GREEN)).toBe(true);
  expect(hasColor(open, WHITE)).toBe(true);
  expect(hasColor(open, AMBER)).toBe(false);
  expect(glowEnergy(open)).toBeGreaterThan(glowEnergy(closed) * 3);

  const copy = render({ timeline: 3 }).rects;
  expect(hasColor(copy, AMBER)).toBe(true);
  expect(hasColor(copy, WHITE)).toBe(true);
  expect(hasColor(copy, GREEN)).toBe(false);

  const copyFixed = render({ timeline: 3, repaired: 1 }).rects;
  expect(hasColor(copyFixed, GREEN)).toBe(true);
  expect(hasColor(copyFixed, WHITE)).toBe(true);
  expect(hasColor(copyFixed, AMBER)).toBe(false);
  expect(copyFixed).not.toEqual(copy);

  const trace = render({ timeline: 4 }).rects;
  expect(hasColor(trace, WHITE)).toBe(true);
  expect(hasColor(trace, GREEN)).toBe(false);
  expect(hasColor(trace, AMBER)).toBe(false);

  const traceFixed = render({ timeline: 4, repaired: 1 }).rects;
  expect(hasColor(traceFixed, GREEN)).toBe(true);
  expect(hasColor(traceFixed, WHITE)).toBe(true);
  expect(hasColor(traceFixed, AMBER)).toBe(false);
  expect(traceFixed).not.toEqual(trace);

  // Reparar no cambia las rutas que no enlazan el monitor especial.
  expect(render({ timeline: 1, repaired: 1 }).rects).toEqual(closed);
  expect(render({ timeline: 2, repaired: 1 }).rects).toEqual(open);
});

test("V13: cámara estable, sin parpadeo en rutas y con animación acotada antes de decidir", () => {
  const dx = 5 * TILE;
  const dy = -3 * TILE;
  const base = render({ timeline: 4, repaired: 1 }, 7 * TILE, 6 * TILE, 0.5);
  const moved = render({ timeline: 4, repaired: 1 }, 7 * TILE + dx, 6 * TILE + dy, 0.5);
  expect(moved.rects).toHaveLength(base.rects.length);
  moved.rects.forEach((rect, i) => {
    const origin = base.rects[i];
    expect(origin).toBeDefined();
    if (!origin) return;
    expect({ ...rect, x: rect.x + dx, y: rect.y + dy }).toEqual(origin);
  });

  // Las variantes reparadas son estáticas: el mismo estado produce los mismos píxeles.
  for (const t of [0, 1 / 3, 0.9]) {
    expect(render({ timeline: 3, repaired: 1 }, 0, 0, t).rects).toEqual(
      render({ timeline: 3, repaired: 1 }, 0, 0, 0).rects,
    );
  }

  // El monitor original anima a 3 fps: el brillo varía solo unas centésimas por fotograma.
  const frames = [0, 1, 2, 3].map((i) => render({}, 0, 0, i / 3).rects);
  const energies = frames.map(glowEnergy);
  expect(Math.max(...energies) - Math.min(...energies)).toBeLessThan(36);
  expect(Math.max(...energies) / Math.min(...energies)).toBeLessThan(1.1);
  const maxAlpha = Math.max(
    ...frames
      .flat()
      .filter((r) => r.color !== SHADOW)
      .map((r) => r.alpha),
  );
  expect(maxAlpha).toBeLessThanOrEqual(0.21);
  // Un tiempo negativo no rompe el fotograma.
  expect(render({}, 0, 0, -1 / 3).rects).toEqual(render({}, 0, 0, 1).rects);
});

test("V13: un mapa mínimo con P sin suelo debajo no falla ni pinta fuera de la mesa", () => {
  const state = lanState({});
  const map: MapDef = { ...mapDef("lan"), ground: ["P"] };
  const { ctx, rects, pen } = recorder();
  drawLanLight(ctx, map, state, 0, 0, 0);
  expect(rects.length).toBe(4);
  const covered = assertOnlyDeskAndFloor(rects, map, 0, 0);
  expect([...covered]).toEqual(["P:0,0"]);
  expect(pen.globalAlpha).toBe(1);
  expect(pen.fillStyle).toBe("#000000");
});
