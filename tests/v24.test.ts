import { expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";
import { drawMafia } from "../src/game/mafia-art";
import { newGame, parseSave, serialize, type GameState } from "../src/game/state";

type Draw = { color: string; x: number; y: number; w: number; h: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function frame(draw: (ctx: CanvasRenderingContext2D) => void): Draw[] {
  const calls: Draw[] = [];
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ color: this.fillStyle, x, y, w, h });
    },
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  draw(ctx);
  return calls;
}

const map = mapDef("mafia");
const mapW = Math.max(...map.ground.map((row) => row.length)) * TILE;
const mapH = map.ground.length * TILE;
// Cámara real al aparecer en la puerta: tx 9, ty 13 → (152, 224), limitada al mapa.
const DOOR = {
  cx: Math.min(mapW - SCREEN_W, Math.max(0, Math.round(9.5 * TILE - SCREEN_W / 2))),
  cy: Math.min(mapH - SCREEN_H, Math.max(0, Math.round(14 * TILE - 16 - SCREEN_H / 2))),
};

function shot(state: GameState, t: number, cam = DOOR) {
  return frame((ctx) => drawMafia(ctx, map, state, cam.cx, cam.cy, t));
}

function count(calls: Draw[], color: string) {
  return calls.filter((c) => c.color === color).length;
}

test("V24: solo la Mansión de Mafia dibuja motivos", () => {
  const state = newGame();
  const other = frame((ctx) => drawMafia(ctx, mapDef("oro"), state, 0, 0, 0));
  expect(other).toHaveLength(0);
  expect(shot(state, 0)).not.toHaveLength(0);
});

test("V24: antes del Banhammer hay mesas de partida y velas encendidas", () => {
  const state = newGame();
  const calls = shot(state, 0);
  const candles = map.ground.reduce(
    (n, row) => n + Array.from(row).filter((c) => c === "c").length,
    0,
  );
  expect(candles).toBe(6);
  expect(map.ground[10]?.[2]).toBe("t");
  expect(count(calls, "#802028")).toBe(4); // cuatro manteles
  expect(count(calls, "#f8c060")).toBe(12); // halo de las seis velas del mapa
  expect(count(calls, "#a098c0")).toBe(0);
  expect(count(calls, "#305888")).toBe(0);
  for (const c of calls) {
    expect(Number.isInteger(c.x) && Number.isInteger(c.y)).toBe(true);
    expect(c.w).toBeGreaterThan(0);
    expect(c.h).toBeGreaterThan(0);
    const wx = c.x + DOOR.cx;
    const wy = c.y + DOOR.cy;
    expect(wx).toBeGreaterThanOrEqual(0);
    expect(wy).toBeGreaterThanOrEqual(0);
    expect(wx + c.w).toBeLessThanOrEqual(20 * TILE);
    expect(wy + c.h).toBeLessThanOrEqual(16 * TILE);
  }
});

test("V24: tras vencer al Banhammer la vitrina con la pieza se ve desde la puerta", () => {
  const boss = map.spawns.find((spawn) => spawn.id === "boss");
  expect(boss?.flag).toBe("oro-boss");
  const state = newGame();
  state.flags["oro-boss"] = 1;
  const calls = shot(state, 0);
  // Una sola vitrina (cristal azul) en la mesa más cercana a la puerta.
  expect(count(calls, "#305888")).toBe(2);
  expect(count(calls, "#3a3048")).toBe(3); // otras tres mesas recogidas
  // La mesa inferior izquierda (2,10) ocupa pantalla x 8..40, y 128..160.
  expect(DOOR).toEqual({ cx: 24, cy: 32 });
  const tableX = 2 * TILE - DOOR.cx;
  const tableY = 10 * TILE - DOOR.cy;
  expect([tableX, tableY]).toEqual([8, 128]);
  const glass = calls.filter((c) => c.color === "#305888");
  for (const c of glass) {
    expect(c.x).toBeGreaterThanOrEqual(tableX);
    expect(c.x + c.w).toBeLessThanOrEqual(tableX + 2 * TILE);
    expect(c.y).toBeGreaterThanOrEqual(tableY);
    expect(c.y + c.h).toBeLessThanOrEqual(tableY + 2 * TILE);
  }
  // La pieza dorada (fila central con hueco oscuro) está dentro de la vitrina.
  const piece = calls.filter(
    (c) =>
      c.color === "#201810" &&
      c.x >= tableX + 10 &&
      c.x <= tableX + 22 &&
      c.y >= tableY &&
      c.y <= tableY + 14,
  );
  expect(piece.length).toBeGreaterThan(0);
  // Velas apagadas: humo y sin destellos cálidos de llama.
  expect(count(calls, "#a098c0")).toBeGreaterThan(0);
  expect(count(calls, "#f8c060")).toBe(0);
});

test("V24: el estado guardado conserva el después y no vuelve a dibujar el antes", () => {
  const state = newGame();
  state.flags["oro-boss"] = 1;
  const loaded = parseSave(serialize(state));
  if (!loaded) throw new Error("No se pudo recargar la partida");
  expect(loaded.flags["oro-boss"]).toBe(1);
  expect(shot(loaded, 0.4)).toEqual(shot(state, 0.4));
  expect(count(shot(loaded, 0.4), "#305888")).toBe(2);

  const fresh = newGame();
  expect(count(shot(fresh, 0.4), "#305888")).toBe(0);
  expect(count(shot(fresh, 0.4), "#802028")).toBe(4);
});

test("V24: con movimiento reducido el dibujo es estático y con movimiento anima", () => {
  for (const cleared of [false, true]) {
    const state = newGame();
    if (cleared) state.flags["oro-boss"] = 1;
    state.settings.reducedMotion = true;
    const a = shot(state, 0);
    const b = shot(state, 1.1);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    if (cleared) {
      expect(count(a, "#305888")).toBe(2);
      expect(count(a, "#a098c0")).toBeGreaterThan(0);
    }

    state.settings.reducedMotion = false;
    const m0 = shot(state, 0);
    const m1 = shot(state, 1.1);
    expect(m1).not.toEqual(m0);
  }
});

test("V24: fuera de pantalla no se dibuja nada", () => {
  for (const cleared of [false, true]) {
    const state = newGame();
    if (cleared) state.flags["oro-boss"] = 1;
    expect(shot(state, 0, { cx: 1000, cy: 1000 })).toHaveLength(0);
    expect(shot(state, 0, { cx: -1000, cy: -1000 })).toHaveLength(0);
  }
});
