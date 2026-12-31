import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { getData, getImage } from "../engine/assets";
import { drawText } from "../engine/gfx";
import { isRecord, num } from "../engine/guards";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { drawArchive } from "./archive-art";
import { drawLanGuests } from "./lan-guests";
import { drawLanLight } from "./lan-light";
import { drawLanPulse } from "./lan-pulse";
import { drawMafia } from "./mafia-art";
import { drawPlaza } from "./plaza-art";
import { drawNucleo } from "./nucleo-art";
import { drawRuins } from "./ruins";
import type { GameState } from "./state";

const MONITORS = {
  closed: "desk-pc-off",
  open: "desk-pc-live",
  copy: "desk-pc-copy",
  trace: "desk-pc-trace",
} as const;

const YEARS: Record<string, string> = {
  plaza: "2026",
  lan: "2005",
  oro: "2011",
  futuro: "2036",
};

// La hoja ya está en memoria cuando FieldScene empieza a dibujar. La LAN anterior
// a la decisión conserva la animación original; las variantes son estáticas.
function lanFrame(tile: unknown, time: number) {
  if (!isRecord(tile)) return -1;
  const index = num(tile.index, -1);
  if (!Array.isArray(tile.frames) || !tile.frames.length) return index;
  return num(tile.frames[Math.floor(time * num(tile.fps, 4)) % tile.frames.length], index);
}

type FinIsland = {
  x: number;
  y: number;
  w: number;
  h: number;
  phase: number;
  lit: boolean;
};

type FinStyle = {
  body: string;
  rim: string;
  shade: string;
  light?: string;
  alpha: number;
};

type FinRect = { x: number; y: number; w: number; h: number };

// Siluetas lejanas en una capa de 320 px que se repite. Solo usan tonos apagados
// de la paleta de fin para que no parezcan plataformas pisables ni portales.
const FIN_FAR: readonly FinIsland[] = [
  { x: 12, y: 15, w: 12, h: 3, phase: 0, lit: false },
  { x: 64, y: 5, w: 16, h: 3, phase: 0, lit: false },
  { x: 112, y: 18, w: 10, h: 3, phase: 0, lit: false },
  { x: 156, y: 8, w: 14, h: 3, phase: 0, lit: false },
  { x: 204, y: 16, w: 12, h: 3, phase: 0, lit: false },
  { x: 246, y: 6, w: 16, h: 3, phase: 0, lit: false },
  { x: 28, y: 219, w: 16, h: 3, phase: 0, lit: false },
  { x: 210, y: 220, w: 12, h: 3, phase: 0, lit: false },
  { x: 8, y: 78, w: 10, h: 3, phase: 0, lit: false },
  { x: 258, y: 160, w: 12, h: 3, phase: 0, lit: false },
];

const FIN_MID: readonly FinIsland[] = [
  { x: 34, y: 12, w: 26, h: 5, phase: 0.3, lit: true },
  { x: 96, y: 3, w: 18, h: 4, phase: 1.7, lit: false },
  { x: 140, y: 14, w: 32, h: 6, phase: 3.1, lit: true },
  { x: 198, y: 7, w: 22, h: 5, phase: 4.2, lit: false },
  { x: 244, y: 15, w: 28, h: 5, phase: 5, lit: true },
  { x: 76, y: 218, w: 30, h: 5, phase: 2.2, lit: true },
  { x: 260, y: 217, w: 22, h: 5, phase: 0.8, lit: false },
  { x: 6, y: 54, w: 18, h: 5, phase: 1.1, lit: true },
  { x: 12, y: 122, w: 22, h: 6, phase: 2.8, lit: false },
  { x: 4, y: 178, w: 16, h: 5, phase: 4.5, lit: true },
  { x: 252, y: 70, w: 18, h: 5, phase: 0.9, lit: false },
  { x: 258, y: 140, w: 20, h: 6, phase: 3.6, lit: true },
  { x: 250, y: 192, w: 16, h: 4, phase: 5.2, lit: false },
];

const FIN_FAR_STYLE: FinStyle = {
  body: "#181030",
  rim: "#302050",
  shade: "#12102a",
  alpha: 0.7,
};

const FIN_MID_STYLE: FinStyle = {
  body: "#302050",
  rim: "#484068",
  shade: "#181030",
  light: "#706890",
  alpha: 0.85,
};

function finWrap(value: number, min: number, span: number): number {
  return min + ((((value - min) % span) + span) % span);
}

function finHash(seed: number): number {
  let h = (seed + 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// El fondo solo se pinta donde el mapa es vacío o fuera de sus límites. La
// plataforma, los portales y cualquier actor quedan siempre por encima.
function finVoidRects(map: MapDef, cx: number, cy: number): FinRect[] {
  const rows = map.ground;
  if (!rows.length) return [];
  let width = 0;
  for (const row of rows) width = Math.max(width, row.length);
  const mapW = width * TILE;
  const mapH = rows.length * TILE;
  const rects: FinRect[] = [];
  const top = -cy;
  const bottom = mapH - cy;
  const left = -cx;
  const right = mapW - cx;
  if (top > 0) rects.push({ x: 0, y: 0, w: SCREEN_W, h: Math.min(top, SCREEN_H) });
  if (bottom < SCREEN_H) {
    const y = Math.max(0, bottom);
    rects.push({ x: 0, y, w: SCREEN_W, h: SCREEN_H - y });
  }
  if (left > 0) rects.push({ x: 0, y: 0, w: Math.min(left, SCREEN_W), h: SCREEN_H });
  if (right < SCREEN_W) {
    const x = Math.max(0, right);
    rects.push({ x, y: 0, w: SCREEN_W - x, h: SCREEN_H });
  }
  for (
    let y = Math.max(0, Math.floor(cy / TILE));
    y < rows.length && y * TILE < cy + SCREEN_H;
    y++
  ) {
    const row = rows[y] ?? "";
    for (
      let x = Math.max(0, Math.floor(cx / TILE));
      x < row.length && x * TILE < cx + SCREEN_W;
      x++
    ) {
      if (row[x] !== "v") continue;
      rects.push({ x: x * TILE - cx, y: y * TILE - cy, w: TILE, h: TILE });
    }
  }
  return rects;
}

function drawFinIsland(
  ctx: CanvasRenderingContext2D,
  island: FinIsland,
  x: number,
  y: number,
  style: FinStyle,
) {
  ctx.globalAlpha = style.alpha;
  ctx.fillStyle = style.rim;
  ctx.fillRect(x + 1, y, island.w - 2, 1);
  ctx.fillStyle = style.body;
  ctx.fillRect(x, y + 1, island.w, Math.max(1, island.h - 3));
  ctx.fillStyle = style.shade;
  if (island.h >= 4) {
    ctx.fillRect(x + 2, y + island.h - 2, island.w - 4, 1);
    if (island.w >= 16) ctx.fillRect(x + 4, y + island.h - 1, island.w - 8, 1);
    else ctx.fillRect(x + 3, y + island.h - 1, island.w - 6, 1);
  } else {
    ctx.fillRect(x + 1, y + island.h - 1, island.w - 2, 1);
  }
  if (island.w >= 18) {
    ctx.fillStyle = style.rim;
    ctx.fillRect(x + Math.floor(island.w * 0.28), y - 1, 1, 1);
  }
  if (style.light && island.lit) {
    ctx.fillStyle = style.light;
    ctx.globalAlpha = Math.min(0.8, style.alpha);
    ctx.fillRect(x + island.w - 5, y + 2, 1, 1);
    if (island.w >= 24) ctx.fillRect(x + Math.floor(island.w * 0.5), y + 2, 1, 1);
  }
}

function drawFinIslands(
  ctx: CanvasRenderingContext2D,
  islands: readonly FinIsland[],
  style: FinStyle,
  time: number,
  cx: number,
  parallax: number,
  drift: number,
  bob: boolean,
) {
  for (const island of islands) {
    const x = Math.round(finWrap(island.x - cx * parallax - time * drift, -48, 320));
    const wave = bob ? Math.round(Math.sin(time * 0.6 + island.phase)) : 0;
    drawFinIsland(ctx, island, x, island.y + wave, style);
  }
}

function drawFinBackdrop(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (
    typeof ctx.save !== "function" ||
    typeof ctx.restore !== "function" ||
    typeof ctx.beginPath !== "function" ||
    typeof ctx.rect !== "function" ||
    typeof ctx.clip !== "function"
  )
    return;
  const rects = finVoidRects(map, cx, cy);
  if (!rects.length) return;
  const still = s.settings?.reducedMotion ?? false;
  const time = still ? 0 : t;
  ctx.save();
  ctx.beginPath();
  for (const r of rects) ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  // Cielo profundo en bandas planas, coherente con el pixel art.
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#080810";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  ctx.fillStyle = "#181030";
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, 64, SCREEN_W, 96);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 84, SCREEN_W, 56);
  ctx.fillStyle = "#302050";
  ctx.globalAlpha = 0.3;
  ctx.fillRect(0, 102, SCREEN_W, 20);
  ctx.fillStyle = "#3878b8";
  ctx.globalAlpha = 0.08;
  ctx.fillRect(0, 132, SCREEN_W, 64);
  // Estrellas fijas y motas lentas: deterministas y sin azar en tiempo real.
  for (let i = 0; i < 72; i++) {
    const x = Math.floor(finHash(i * 4 + 1) * SCREEN_W);
    const y = Math.floor(finHash(i * 4 + 2) * SCREEN_H);
    const kind = finHash(i * 4 + 3);
    ctx.fillStyle = kind < 0.55 ? "#302050" : kind < 0.83 ? "#484068" : "#706890";
    ctx.globalAlpha = 0.35 + finHash(i * 4 + 4) * 0.4;
    ctx.fillRect(x, y, 1, 1);
  }
  drawFinIslands(ctx, FIN_FAR, FIN_FAR_STYLE, time, cx, 0.12, 0.8, false);
  drawFinIslands(ctx, FIN_MID, FIN_MID_STYLE, time, cx, 0.26, 1.6, !still);
  for (let i = 0; i < 24; i++) {
    const a = finHash(i * 6 + 101);
    const b = finHash(i * 6 + 102);
    const c = finHash(i * 6 + 103);
    const d = finHash(i * 6 + 104);
    const e = finHash(i * 6 + 105);
    const speed = 1.4 + c * 2.2;
    const rise = (d - 0.5) * 1.4;
    const x = Math.round(finWrap(a * 320 - cx * (0.18 + e * 0.2) - time * speed, -8, 280));
    const y = Math.round(finWrap(b * 224 - time * rise, -4, 232));
    ctx.fillStyle = e < 0.45 ? "#484068" : "#706890";
    ctx.globalAlpha = 0.3 + d * 0.35;
    ctx.fillRect(x, y, 1, c > 0.82 ? 2 : 1);
  }
  ctx.restore();
}

/** Decoración ambiental sobre el terreno, separada de las señales de misión. */
export function drawScenery(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (map.id === "plaza") return drawPlaza(ctx, map, cx, cy);
  if (map.id === "oro") return drawArchive(ctx, map, s, cx, cy, t);
  if (map.id === "mafia") return drawMafia(ctx, map, s, cx, cy, t);
  if (map.id === "futuro" || map.id === "cueva") return drawRuins(ctx, map, s, cx, cy, t);
  if (map.id === "lan") {
    drawLanLight(ctx, map, s, cx, cy, t);
    drawLanPulse(ctx, map, s, cx, cy, t);
    drawLanGuests(ctx, map, s, cx, cy, t);
  }
}

/** Mobiliario y señales en coordenadas del mundo, debajo de los personajes. */
export function drawTimeline(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (map.id === "fin") {
    drawFinBackdrop(ctx, map, s, cx, cy, t);
    for (const w of map.warps) {
      const x = w.x * TILE + TILE / 2 - cx;
      const y = w.y * TILE - 12 - cy;
      const locked = w.requires && !s.flags[w.requires];
      ctx.fillStyle = "#080818";
      ctx.fillRect(x - 14, y, 28, 12);
      drawText(ctx, YEARS[w.to] ?? "", {
        x,
        y,
        align: "center",
        color: locked ? "#a098c0" : "#d8b070",
        shadow: null,
      });
    }
    return;
  }
  const route = timeline(s);
  if (map.id === "lan") {
    const image = getImage("tiles/lan");
    const data = getData("tiles/lan.tiles.json");
    if (!image || !isRecord(data) || !isRecord(data.tiles)) return;
    const columns = num(data.columns, 16);
    const linked = s.flags.repaired && (route === "trace" || route === "copy");
    const monitor = linked ? "desk-pc-linked" : route ? MONITORS[route] : "desk-pc";
    const lanTime = s.settings.reducedMotion ? 0 : t;
    const pc = lanFrame(data.tiles[monitor] ?? data.tiles["desk-pc"], lanTime);
    const chair = lanFrame((route && data.tiles["chair-last"]) ?? data.tiles.chair, lanTime);
    for (let y = Math.floor(cy / TILE); y * TILE < cy + SCREEN_H; y++) {
      const row = map.ground[y] ?? "";
      for (let x = Math.floor(cx / TILE); x * TILE < cx + SCREEN_W; x++) {
        const index = row[x] === "P" ? pc : row[x] === "H" ? chair : -1;
        if (index < 0) continue;
        const sx = (index % columns) * TILE;
        const sy = Math.floor(index / columns) * TILE;
        ctx.drawImage(image, sx, sy, TILE, TILE, x * TILE - cx, y * TILE - cy, TILE, TILE);
      }
    }
  }
  if (map.id === "nucleo") {
    drawNucleo(ctx, map, route, cx, cy);
    if (!route || (route !== "open" && !s.flags.repaired)) return;
    const y = 11 * TILE - 8 + (s.settings.reducedMotion || Math.floor(t * 2) % 2 === 0 ? 2 : 0);
    ctx.fillStyle = s.flags.repaired ? "#80f8d0" : "#f88050";
    for (let i = 0; i < 4; i++) ctx.fillRect(3 * TILE + 5 + i - cx, y + i - cy, 7 - i * 2, 1);
  }
}
