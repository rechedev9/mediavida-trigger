import type { MapDef } from "../data/map-types";
import { timeline } from "../data/timeline";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { drawServerRoom } from "./server-room";
import type { GameState } from "./state";

type Ctx = CanvasRenderingContext2D;
type Signal = "human" | "bot" | "off" | "idle";

type Palette = {
  warm: string;
  warmHi: string;
  warmLo: string;
  signHuman: string;
  signHumanDim: string;
  signHumanGlow: string;
  signBot: string;
  signBotDim: string;
  signBotGlow: string;
  signOff: string;
  signIdle: string;
  casing: string;
  casingLo: string;
  casingHi: string;
  hull: string;
  hullLo: string;
  hullHi: string;
  cable: string;
  cableHi: string;
  copper: string;
  spark: string;
  sparkLo: string;
  leafLo: string;
  leaf: string;
  leafHi: string;
  dry: string;
  accent: string;
};

type Layout = {
  wallRow: number;
  shelterX: number;
  panelX: number;
  cableRow: number;
  cables: readonly number[];
  leftVines: readonly number[];
  rightVines: readonly number[];
  weeds: readonly number[];
};

const PALETTES: Record<"futuro" | "cueva", Palette> = {
  futuro: {
    warm: "#ffd27a",
    warmHi: "#fff0c0",
    warmLo: "#b86a38",
    signHuman: "#7ef0ff",
    signHumanDim: "#1e4a54",
    signHumanGlow: "#2a7a94",
    signBot: "#ff5c8a",
    signBotDim: "#5c2238",
    signBotGlow: "#7a2444",
    signOff: "#3c4658",
    signIdle: "#8c96a8",
    casing: "#1a2030",
    casingLo: "#0c1018",
    casingHi: "#3a4660",
    hull: "#2b3448",
    hullLo: "#141a28",
    hullHi: "#4a5878",
    cable: "#1a1626",
    cableHi: "#4a4260",
    copper: "#c07a3a",
    spark: "#ffe48a",
    sparkLo: "#8a5a20",
    leafLo: "#1e4e3a",
    leaf: "#2f7a4f",
    leafHi: "#5fb06a",
    dry: "#9a8f4a",
    accent: "#ffd27a",
  },
  cueva: {
    warm: "#ffcf7a",
    warmHi: "#fff0b8",
    warmLo: "#a85a2a",
    signHuman: "#7dffb0",
    signHumanDim: "#1c4e3a",
    signHumanGlow: "#1e7a52",
    signBot: "#ff5c9a",
    signBotDim: "#5e203e",
    signBotGlow: "#7a2450",
    signOff: "#42584e",
    signIdle: "#8aa89a",
    casing: "#182420",
    casingLo: "#0a1210",
    casingHi: "#334a40",
    hull: "#2a3a36",
    hullLo: "#121c1a",
    hullHi: "#48645c",
    cable: "#141c1a",
    cableHi: "#3a4c46",
    copper: "#b06a3a",
    spark: "#ffe48a",
    sparkLo: "#7a5220",
    leafLo: "#1a4a44",
    leaf: "#2c7a62",
    leafHi: "#62c8a0",
    dry: "#8a9a5a",
    accent: "#6fe0d8",
  },
};

const FUTURO_LAYOUT: Layout = {
  wallRow: 19,
  shelterX: 2,
  panelX: 7,
  cableRow: 1,
  cables: [4, 8, 12, 18, 22, 26],
  leftVines: [4, 5, 10, 11, 15],
  rightVines: [3, 8, 9, 13, 14],
  weeds: [1, 6, 11, 12, 13, 17, 22, 26, 28],
};

const CUEVA_LAYOUT: Layout = {
  wallRow: 17,
  shelterX: 2,
  panelX: 7,
  cableRow: 1,
  cables: [4, 8, 11, 18, 22, 26],
  leftVines: [4, 9, 12, 15],
  rightVines: [5, 8, 13, 15],
  weeds: [1, 6, 11, 12, 13, 17, 21, 25, 28],
};

const GLYPHS: Record<string, readonly string[]> = {
  H: ["101", "101", "111", "101", "101"],
  O: ["111", "101", "101", "101", "111"],
  L: ["100", "100", "100", "100", "111"],
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  T: ["111", "010", "010", "010", "010"],
  F: ["111", "100", "110", "100", "100"],
  N: ["101", "111", "111", "101", "101"],
  E: ["111", "100", "110", "100", "111"],
};

function rect(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function wordWidth(word: string, scale: number): number {
  return word.length * 4 * scale - scale;
}

function drawWord(
  ctx: Ctx,
  word: string,
  x: number,
  y: number,
  scale: number,
  color: string,
): void {
  let cx = x;
  for (const ch of word) {
    const glyph = GLYPHS[ch];
    if (glyph) {
      for (let r = 0; r < 5; r++) {
        const row = glyph[r];
        if (!row) continue;
        for (let c = 0; c < 3; c++) {
          if (row[c] === "1") rect(ctx, color, cx + c * scale, y + r * scale, scale, scale);
        }
      }
    }
    cx += 4 * scale;
  }
}

function wordFor(signal: Signal, p: Palette) {
  switch (signal) {
    case "human":
      return { word: "HOLA", main: p.signHuman, dim: p.signHumanDim, glow: p.signHumanGlow };
    case "bot":
      return { word: "BOT", main: p.signBot, dim: p.signBotDim, glow: p.signBotGlow };
    case "off":
      return { word: "OFF", main: p.signOff, dim: p.casingLo, glow: p.casingLo };
    default:
      return { word: "NET", main: p.signIdle, dim: p.casingHi, glow: p.casingHi };
  }
}

function rackSignal(map: MapDef): Signal | null {
  let seenOff = false;
  let seenBot = false;
  let seenHuman = false;
  let seenIdle = false;
  for (const row of map.ground) {
    for (const ch of row) {
      const tile = map.legend[ch]?.tile ?? "";
      if (tile === "rack-human") seenHuman = true;
      else if (tile === "rack-bot") seenBot = true;
      else if (tile === "rack-off") seenOff = true;
      else if (tile === "rack") seenIdle = true;
    }
  }
  if (seenHuman) return "human";
  if (seenBot) return "bot";
  if (seenOff) return "off";
  return seenIdle ? "idle" : null;
}

function caveSignal(s: GameState): Signal {
  const route = timeline(s);
  if (!route) return "idle";
  if (route === "closed") return "off";
  if (s.flags["ia-boss"] || s.flags.repaired || (route === "open" && s.flags.relay)) return "human";
  return "bot";
}

function signalFor(map: MapDef, s: GameState): Signal {
  if (map.id === "cueva") return caveSignal(s);
  const rack = rackSignal(map);
  if (rack) return rack;
  const route = timeline(s);
  if (!route) return "idle";
  if (route === "closed") return "off";
  return s.flags.repaired || (route === "open" && s.flags.relay) ? "human" : "bot";
}

function mapWidth(map: MapDef): number {
  let w = 0;
  for (const row of map.ground) w = Math.max(w, row.length);
  return w;
}

function occupied(map: MapDef, x: number, y: number): boolean {
  for (const w of map.warps) {
    if (x >= w.x && x < w.x + (w.w ?? 1) && y >= w.y && y < w.y + (w.h ?? 1)) return true;
  }
  for (const c of map.chests) if (c.x === x && c.y === y) return true;
  for (const sv of map.saves) if (sv.x === x && sv.y === y) return true;
  return false;
}

function canDraw(map: MapDef, x: number, y: number): boolean {
  const ch = map.ground[y]?.[x];
  if (ch === undefined) return false;
  const entry = map.legend[ch];
  return entry?.solid === true && !occupied(map, x, y);
}

function onScreen(sx: number, sy: number, w: number, h: number): boolean {
  return sx + w > 0 && sy + h > 0 && sx < SCREEN_W && sy < SCREEN_H;
}

function sparkAt(
  ctx: Ctx,
  sx: number,
  sy: number,
  p: Palette,
  signal: Signal,
  blink: number,
  cave: boolean,
): void {
  if (signal === "off") return;
  if (blink === 0) rect(ctx, p.spark, sx, sy, 2, 1);
  else rect(ctx, cave ? p.accent : p.sparkLo, sx + 1, sy + 1, 1, 1);
}

function drawShelter(
  ctx: Ctx,
  sx: number,
  sy: number,
  p: Palette,
  signal: Signal,
  blink: number,
  cave: boolean,
): void {
  const lit = signal === "human";
  const st = wordFor(signal, p);
  // Baliza y mástil de antena.
  rect(ctx, p.hullHi, sx + 54, sy, 1, 3);
  const beacon =
    lit || signal === "bot" ? (blink === 0 ? (lit ? p.warmHi : st.main) : st.dim) : p.hullLo;
  rect(ctx, beacon, sx + 53, sy, 3, 1);
  // Tejado.
  rect(ctx, p.hullLo, sx + 3, sy + 2, 58, 4);
  rect(ctx, p.hull, sx + 5, sy + 2, 54, 3);
  rect(ctx, p.hullHi, sx + 7, sy + 2, 24, 1);
  if (signal === "off") {
    rect(ctx, p.casingLo, sx + 11, sy + 2, 5, 3);
    rect(ctx, p.casingLo, sx + 45, sy + 3, 3, 2);
  }
  // Cuerpo.
  rect(ctx, p.hullLo, sx + 4, sy + 6, 56, 10);
  rect(ctx, p.hull, sx + 5, sy + 7, 54, 8);
  rect(ctx, p.hullHi, sx + 5, sy + 7, 54, 1);
  rect(ctx, p.hullLo, sx + 4, sy + 15, 56, 1);
  // Lámpara bajo el alero.
  const lamp = lit ? p.warmHi : signal === "bot" ? st.dim : p.hullLo;
  rect(ctx, lamp, sx + 29, sy + 6, 4, 1);
  // Ventana izquierda.
  rect(ctx, p.casingLo, sx + 8, sy + 8, 12, 6);
  if (lit) {
    rect(ctx, p.warmLo, sx + 9, sy + 9, 4, 4);
    rect(ctx, p.warm, sx + 10, sy + 10, 2, 2);
    rect(ctx, p.warmLo, sx + 14, sy + 9, 5, 4);
    rect(ctx, p.warmHi, sx + 15, sy + 10, 3, 2);
  } else {
    rect(ctx, p.casing, sx + 9, sy + 9, 4, 4);
    rect(ctx, p.casingLo, sx + 10, sy + 10, 2, 2);
    rect(ctx, p.casing, sx + 14, sy + 9, 5, 4);
    rect(ctx, p.casingLo, sx + 16, sy + 10, 2, 2);
  }
  rect(ctx, p.hullLo, sx + 13, sy + 9, 1, 4);
  // Puerta.
  rect(ctx, p.casingLo, sx + 26, sy + 8, 9, 7);
  if (lit) {
    rect(ctx, p.warmLo, sx + 28, sy + 9, 5, 5);
    rect(ctx, p.warm, sx + 29, sy + 10, 3, 3);
    rect(ctx, p.warmHi, sx + 30, sy + 11, 1, 2);
  } else {
    rect(ctx, p.casing, sx + 28, sy + 9, 5, 5);
    if (signal === "off") {
      rect(ctx, p.hullHi, sx + 26, sy + 10, 9, 1);
      rect(ctx, p.hullHi, sx + 26, sy + 13, 9, 1);
    } else if (signal === "bot") {
      rect(ctx, st.main, sx + 31, sy + 9, 1, 1);
    }
  }
  // Letrero del refugio.
  rect(ctx, p.casingLo, sx + 37, sy + 8, 21, 8);
  rect(ctx, p.casing, sx + 38, sy + 9, 19, 6);
  const w1 = wordWidth(st.word, 1);
  const tx = sx + 38 + Math.floor((19 - w1) / 2);
  const wordColor = signal === "bot" ? (blink === 0 ? st.main : st.dim) : st.main;
  drawWord(ctx, st.word, tx, sy + 10, 1, wordColor);
  rect(ctx, p.hullHi, sx + 24, sy + 15, 13, 1);
  // Vegetación y ruina según la presencia humana.
  if (signal === "off") {
    rect(ctx, p.leafLo, sx + 3, sy + 1, 4, 1);
    rect(ctx, p.leaf, sx + 4, sy + 2, 2, 1);
    rect(ctx, p.leafLo, sx + 58, sy + 5, 3, 3);
    rect(ctx, p.dry, sx + 59, sy + 4, 2, 1);
    rect(ctx, p.leafLo, sx + 2, sy + 10, 2, 2);
    rect(ctx, p.dry, sx + 1, sy + 12, 2, 1);
    rect(ctx, p.cable, sx + 20, sy + 4, 1, 5);
    rect(ctx, p.copper, sx + 20, sy + 9, 1, 1);
  } else if (signal === "bot") {
    rect(ctx, p.leafLo, sx + 4, sy + 2, 2, 1);
    rect(ctx, p.leaf, sx + 5, sy + 3, 1, 1);
    rect(ctx, p.leafLo, sx + 58, sy + 6, 2, 2);
  } else if (signal === "human") {
    rect(ctx, p.leaf, sx + 60, sy + 6, 1, 2);
    rect(ctx, p.leafHi, sx + 59, sy + 6, 1, 1);
  }
  if (cave) {
    rect(ctx, p.accent, sx + 47, sy + 5, 1, 1);
    rect(ctx, blink === 0 ? p.accent : p.leafHi, sx + 47, sy + 7, 1, 1);
    rect(ctx, p.leafLo, sx + 6, sy + 13, 2, 1);
    rect(ctx, p.accent, sx + 56, sy + 14, 1, 1);
  }
}

function drawPanel(
  ctx: Ctx,
  sx: number,
  sy: number,
  p: Palette,
  signal: Signal,
  blink: number,
): void {
  const st = wordFor(signal, p);
  // Cable roto colgando de la teja izquierda de la zona.
  rect(ctx, p.cable, sx + 5, sy, 2, 4);
  rect(ctx, p.cable, sx + 6, sy + 4, 2, 4);
  rect(ctx, p.cable, sx + 7, sy + 8, 2, 2);
  rect(ctx, p.cableHi, sx + 5, sy, 1, 2);
  rect(ctx, p.cable, sx + 3, sy, 1, 3);
  rect(ctx, p.cable, sx + 4, sy + 3, 1, 1);
  rect(ctx, p.copper, sx + 7, sy + 10, 1, 2);
  rect(ctx, p.copper, sx + 8, sy + 10, 1, 1);
  if (signal !== "off" && blink === 0) rect(ctx, p.spark, sx + 6, sy + 11, 2, 1);
  else if (signal !== "off") rect(ctx, p.sparkLo, sx + 9, sy + 11, 1, 1);
  // Grieta en el muro.
  rect(ctx, p.casingLo, sx + 2, sy + 5, 1, 2);
  rect(ctx, p.casingLo, sx + 3, sy + 7, 1, 2);
  // Carcasa del panel luminoso.
  rect(ctx, p.casingLo, sx + 18, sy + 1, 44, 14);
  rect(ctx, p.casing, sx + 19, sy + 2, 42, 12);
  rect(ctx, p.casingHi, sx + 21, sy + 2, 12, 1);
  rect(ctx, p.casingHi, sx + 19, sy + 2, 1, 3);
  rect(ctx, p.casingHi, sx + 18, sy + 12, 1, 1);
  rect(ctx, p.casingHi, sx + 61, sy + 12, 1, 1);
  rect(ctx, p.casingLo, sx + 20, sy + 3, 40, 10);
  // Halo luminoso.
  const glowing = signal === "human" ? true : signal === "bot" ? blink === 0 : false;
  if (glowing) {
    rect(ctx, st.glow, sx + 23, sy, 2, 1);
    rect(ctx, st.glow, sx + 32, sy, 2, 1);
    rect(ctx, st.glow, sx + 41, sy, 2, 1);
    rect(ctx, st.glow, sx + 50, sy, 2, 1);
  }
  // Palabra en pixel art.
  const scale = 2;
  const w = wordWidth(st.word, scale);
  const tx = sx + 20 + Math.floor((40 - w) / 2);
  const ty = sy + 3;
  const color = signal === "bot" && blink !== 0 ? st.dim : st.main;
  drawWord(ctx, st.word, tx, ty, scale, color);
  if (signal === "human" && blink === 0) rect(ctx, st.main, tx + w + 2, ty, 2, 10);
}

function drawHangCable(
  ctx: Ctx,
  sx: number,
  sy: number,
  variant: number,
  p: Palette,
  signal: Signal,
  blink: number,
  cave: boolean,
): void {
  const v = variant % 3;
  const bracket = v === 1 ? 8 : v === 2 ? 7 : 6;
  rect(ctx, p.casingHi, sx + bracket, sy, 4, 1);
  if (v === 0) {
    rect(ctx, p.cable, sx + 7, sy + 1, 2, 5);
    rect(ctx, p.cable, sx + 6, sy + 6, 2, 4);
    rect(ctx, p.cable, sx + 5, sy + 10, 2, 2);
    rect(ctx, p.cableHi, sx + 7, sy + 1, 1, 3);
    rect(ctx, p.copper, sx + 5, sy + 12, 1, 2);
    rect(ctx, p.copper, sx + 6, sy + 12, 1, 1);
    sparkAt(ctx, sx + 4, sy + 13, p, signal, blink, cave);
  } else if (v === 1) {
    rect(ctx, p.cable, sx + 9, sy + 1, 2, 4);
    rect(ctx, p.cable, sx + 8, sy + 5, 2, 3);
    rect(ctx, p.cable, sx + 7, sy + 8, 1, 2);
    rect(ctx, p.cableHi, sx + 9, sy + 1, 1, 2);
    rect(ctx, p.cable, sx + 5, sy + 1, 1, 3);
    rect(ctx, p.copper, sx + 7, sy + 10, 1, 2);
    sparkAt(ctx, sx + 6, sy + 12, p, signal, blink, cave);
  } else {
    rect(ctx, p.cable, sx + 8, sy + 1, 2, 3);
    rect(ctx, p.cable, sx + 9, sy + 4, 2, 4);
    rect(ctx, p.cable, sx + 10, sy + 8, 1, 4);
    rect(ctx, p.cableHi, sx + 8, sy + 1, 1, 2);
    rect(ctx, p.cable, sx + 6, sy + 1, 1, 4);
    rect(ctx, p.cable, sx + 5, sy + 5, 2, 1);
    rect(ctx, p.copper, sx + 10, sy + 12, 1, 2);
    sparkAt(ctx, sx + 11, sy + 13, p, signal, blink, cave);
  }
}

function drawWallWeeds(
  ctx: Ctx,
  sx: number,
  sy: number,
  p: Palette,
  seed: number,
  overgrown: boolean,
  cave: boolean,
): void {
  const spots = [2 + ((seed * 3) % 3), 7 + ((seed * 2) % 3), 11 + ((seed * 5) % 3)];
  for (let i = 0; i < spots.length; i++) {
    const lx = spots[i] ?? 7;
    const raw = overgrown ? 8 + ((seed + i * 5) % 5) : 4 + ((seed + i * 3) % 3);
    const len = Math.min(raw, 12);
    rect(ctx, p.leafLo, sx + lx, sy, 1, len);
    const off = i % 2 === 0 ? -1 : 1;
    const leafX = Math.max(1, Math.min(13, lx + off));
    rect(ctx, i === 1 ? p.leafHi : p.leaf, sx + leafX, sy + 2 + i, 2, 1);
    rect(ctx, p.leaf, sx + Math.max(1, Math.min(13, lx - off)), sy + 4 + i, 1, 1);
    rect(ctx, overgrown && i === 2 ? p.dry : p.leafHi, sx + lx, sy + len - 1, 1, 1);
    if (overgrown) rect(ctx, p.dry, sx + Math.max(1, Math.min(14, lx + 1)), sy + 6 + i, 1, 1);
  }
  if (cave) {
    const mx = 5 + (seed % 5);
    rect(ctx, p.accent, sx + mx, sy + 2, 2, 1);
    rect(ctx, p.leafHi, sx + mx, sy + 3, 1, 1);
  }
}

function drawSideVines(
  ctx: Ctx,
  sx: number,
  sy: number,
  p: Palette,
  side: "left" | "right",
  seed: number,
  overgrown: boolean,
  cave: boolean,
): void {
  const edge = side === "left" ? 15 : 0;
  for (let i = 0; i < 3; i++) {
    const y = 2 + ((seed * 3 + i * 5) % 11);
    const len = Math.min(overgrown ? 7 + ((seed + i * 2) % 5) : 4 + ((seed + i) % 3), 14);
    const start = side === "left" ? 16 - len : 0;
    rect(ctx, p.leafLo, sx + start, sy + y, len, 1);
    if (side === "left") {
      rect(ctx, p.leaf, sx + start + 1, sy + y - 1, 2, 1);
      rect(ctx, p.leafHi, sx + edge, sy + y, 1, 1);
      if (overgrown) rect(ctx, p.dry, sx + edge, sy + Math.min(15, y + 1), 1, 1);
      if (cave && i === 1) rect(ctx, p.accent, sx + start + 2, sy + y, 1, 1);
    } else {
      rect(ctx, p.leaf, sx + start + len - 3, sy + y - 1, 2, 1);
      rect(ctx, p.leafHi, sx + edge, sy + y, 1, 1);
      if (overgrown) rect(ctx, p.dry, sx + edge, sy + Math.min(15, y + 1), 1, 1);
      if (cave && i === 1) rect(ctx, p.accent, sx + start + len - 3, sy + y, 1, 1);
    }
  }
}

/** Ruinas, cables, vegetación, letreros y refugio en los márgenes sólidos de futuro y cueva. */
export function drawRuins(
  ctx: Ctx,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
): void {
  if (map.id !== "futuro" && map.id !== "cueva") return;
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  if (!Number.isFinite(ox) || !Number.isFinite(oy)) return;
  const cave = map.id === "cueva";
  const p = PALETTES[map.id];
  const signal = signalFor(map, s);
  const still = s.settings.reducedMotion;
  const clock = Number.isFinite(t) ? Math.max(0, t) : 0;
  const blink = still ? 0 : Math.floor(clock * 2) % 2;
  const layout = cave ? CUEVA_LAYOUT : FUTURO_LAYOUT;
  const overgrown = signal !== "human";
  const width = mapWidth(map);

  const cableY = layout.cableRow * TILE - oy;
  for (let i = 0; i < layout.cables.length; i++) {
    const x = layout.cables[i];
    if (x === undefined || !canDraw(map, x, layout.cableRow)) continue;
    const sx = x * TILE - ox;
    if (!onScreen(sx, cableY, TILE, TILE)) continue;
    drawHangCable(ctx, sx, cableY, i, p, signal, blink, cave);
  }

  for (const side of ["left", "right"] as const) {
    const list = side === "left" ? layout.leftVines : layout.rightVines;
    const x = side === "left" ? 0 : width - 1;
    for (let i = 0; i < list.length; i++) {
      const y = list[i];
      if (y === undefined || !canDraw(map, x, y)) continue;
      const sx = x * TILE - ox;
      const sy = y * TILE - oy;
      if (!onScreen(sx, sy, TILE, TILE)) continue;
      drawSideVines(ctx, sx, sy, p, side, i + (side === "left" ? 1 : 2), overgrown, cave);
    }
  }

  const wallY = layout.wallRow * TILE - oy;
  for (let i = 0; i < layout.weeds.length; i++) {
    const x = layout.weeds[i];
    if (x === undefined || !canDraw(map, x, layout.wallRow)) continue;
    const sx = x * TILE - ox;
    if (!onScreen(sx, wallY, TILE, TILE)) continue;
    drawWallWeeds(ctx, sx, wallY, p, i, overgrown, cave);
  }

  const shelterOk = [0, 1, 2, 3].every((n) => canDraw(map, layout.shelterX + n, layout.wallRow));
  if (shelterOk) {
    const sx = layout.shelterX * TILE - ox;
    if (onScreen(sx, wallY, 64, TILE)) drawShelter(ctx, sx, wallY, p, signal, blink, cave);
  }

  const panelOk = [0, 1, 2, 3].every((n) => canDraw(map, layout.panelX + n, layout.wallRow));
  if (panelOk) {
    const sx = layout.panelX * TILE - ox;
    if (onScreen(sx, wallY, 64, TILE)) drawPanel(ctx, sx, wallY, p, signal, blink);
  }
  if (map.id === "futuro") {
    drawServerRoom(ctx, map, ox, oy, still ? 0 : Math.floor(clock * 4), canDraw);
  }
}
