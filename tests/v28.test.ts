import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import { TILE } from "../src/engine/tilemap";
import { newGame } from "../src/game/state";
import { drawTimeline } from "../src/game/timeline-art";

type Paint = {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alpha: number;
  clipped: boolean;
};

type Rect = { x: number; y: number; w: number; h: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return (
    "fillRect" in value &&
    "fillText" in value &&
    "rect" in value &&
    "clip" in value &&
    "save" in value &&
    "restore" in value &&
    "beginPath" in value
  );
}

function recorder() {
  const paints: Paint[] = [];
  const clips: Rect[] = [];
  const labels: string[] = [];
  let pending: Rect[] = [];
  let clipped = false;
  const ctx = {
    fillStyle: "#000000",
    globalAlpha: 1,
    font: "",
    textBaseline: "",
    save() {},
    restore() {
      clipped = false;
    },
    beginPath() {
      pending = [];
    },
    rect(x: number, y: number, w: number, h: number) {
      pending.push({ x, y, w, h });
    },
    clip() {
      clips.push(...pending);
      clipped = true;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      paints.push({
        x,
        y,
        w,
        h,
        color: ctx.fillStyle,
        alpha: ctx.globalAlpha,
        clipped,
      });
    },
    fillText(text: string) {
      labels.push(text);
    },
  };
  if (!isContext(ctx)) throw new Error("Lienzo de prueba inválido");
  return { ctx, paints, clips, labels };
}

function srgbChannel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * srgbChannel((n >> 16) & 0xff) +
    0.7152 * srgbChannel((n >> 8) & 0xff) +
    0.0722 * srgbChannel(n & 0xff)
  );
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// El recorte solo puede pisar celdas de vacío o quedar fuera de los límites del mapa.
function onlyVoid(map: MapDef, cx: number, cy: number, rect: Rect): boolean {
  const x0 = Math.max(0, rect.x);
  const y0 = Math.max(0, rect.y);
  const x1 = Math.min(SCREEN_W, rect.x + rect.w);
  const y1 = Math.min(SCREEN_H, rect.y + rect.h);
  if (x1 <= x0 || y1 <= y0) return true;
  const rows = map.ground;
  let width = 0;
  for (const row of rows) width = Math.max(width, row.length);
  const mapX0 = -cx;
  const mapY0 = -cy;
  const mapX1 = width * TILE - cx;
  const mapY1 = rows.length * TILE - cy;
  const mx0 = Math.max(x0, mapX0);
  const my0 = Math.max(y0, mapY0);
  const mx1 = Math.min(x1, mapX1);
  const my1 = Math.min(y1, mapY1);
  if (mx1 <= mx0 || my1 <= my0) return true;
  for (let y = Math.floor((my0 + cy) / TILE); y < Math.ceil((my1 + cy) / TILE); y++) {
    for (let x = Math.floor((mx0 + cx) / TILE); x < Math.ceil((mx1 + cx) / TILE); x++) {
      if (rows[y]?.[x] !== "v") return false;
    }
  }
  return true;
}

function finState(reducedMotion: boolean) {
  const state = newGame();
  state.settings.reducedMotion = reducedMotion;
  state.flags["oro-boss"] = 1;
  return { state, map: campaignMap(mapDef("fin"), state) };
}

function render(time: number, reducedMotion: boolean, cx = 0, cy = -8) {
  const { state, map } = finState(reducedMotion);
  const rec = recorder();
  drawTimeline(rec.ctx, map, state, cx, cy, time);
  return rec;
}

test("V28: la capa lejana de fin solo pinta vacío y deja delante plataforma, portales y años", () => {
  const { state, map } = finState(false);
  const rec = recorder();
  const cx = 0;
  const cy = -8;
  drawTimeline(rec.ctx, map, state, cx, cy, 0);

  expect(rec.labels).toEqual(["2026", "2005", "2011", "2036"]);
  expect(rec.clips.length).toBeGreaterThan(0);
  for (const clip of rec.clips) {
    expect(clip.w).toBeGreaterThan(0);
    expect(clip.h).toBeGreaterThan(0);
    expect(onlyVoid(map, cx, cy, clip)).toBe(true);
    for (const warp of map.warps) {
      const tile = { x: warp.x * TILE - cx, y: warp.y * TILE - cy, w: TILE, h: TILE };
      expect(overlaps(clip, tile)).toBe(false);
    }
    for (const npc of map.npcs) {
      const tile = { x: npc.x * TILE - cx, y: npc.y * TILE - cy, w: TILE, h: TILE };
      expect(overlaps(clip, tile)).toBe(false);
    }
  }
  // Hay fondo sobre la banda superior y la inferior, fuera del mapa.
  expect(rec.clips.some((r) => r.y + r.h <= 24)).toBe(true);
  expect(rec.clips.some((r) => r.y >= 216)).toBe(true);

  const backdrop = rec.paints.filter((p) => p.clipped);
  const labels = rec.paints.filter((p) => !p.clipped);
  expect(backdrop.length).toBeGreaterThan(100);
  expect(labels).toHaveLength(4);
  for (const box of labels) {
    expect(box.w).toBe(28);
    expect(box.h).toBe(12);
  }
  // Siluetas y motas apagadas: ningún color compite con los años ni con la plataforma.
  for (const paint of backdrop) expect(luminance(paint.color)).toBeLessThan(0.2);
});

test("V28: el fondo de fin se inmoviliza con reducedMotion y se anima sin él", () => {
  const stillA = render(0.5, true).paints;
  const stillB = render(4.5, true).paints;
  expect(stillB).toEqual(stillA);
  const stillOtherCamera = render(0.5, true, 32, -8).paints;
  const stillOtherCameraB = render(7, true, 32, -8).paints;
  expect(stillOtherCameraB).toEqual(stillOtherCamera);

  const motionA = render(0.5, false).paints;
  const motionB = render(6, false).paints;
  expect(motionB).not.toEqual(motionA);
});

test("V28: con la cámara centrada el fondo sigue visible arriba y abajo sin tocar el suelo", () => {
  const { state, map } = finState(false);
  const rec = recorder();
  const cx = 24;
  const cy = -8;
  drawTimeline(rec.ctx, map, state, cx, cy, 2);
  const backdrop = rec.paints.filter((p) => p.clipped);
  expect(backdrop.some((p) => p.y < 24)).toBe(true);
  expect(backdrop.some((p) => p.y >= 216)).toBe(true);
  for (const clip of rec.clips) expect(onlyVoid(map, cx, cy, clip)).toBe(true);
});
