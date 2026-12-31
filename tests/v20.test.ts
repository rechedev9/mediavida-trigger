import { expect, test } from "bun:test";
import { CLON } from "../art/src/enemies/clon";
import { CUENTA_RARA } from "../art/src/enemies/cuenta-rara";
import type { EnemyDef, Grid } from "../art/src/types";
import { buildEnemies } from "../scripts/art/enemies";

const W = 24;
const H = 32;
const HEX = "0123456789abcdef";
const FRAMES = ["idle-0", "idle-1", "attack-0", "attack-1", "hurt"] as const;

type Rgb = [number, number, number];
type Frame = { label: string; grid: Grid };

function allFrames(def: EnemyDef): Frame[] {
  return [
    { label: "idle-0", grid: def.idle[0] },
    { label: "idle-1", grid: def.idle[1] },
    { label: "attack-0", grid: def.attack[0] },
    { label: "attack-1", grid: def.attack[1] },
    { label: "hurt", grid: def.hurt },
  ];
}

function paletteRgb(def: EnemyDef): Rgb[] {
  expect(def.palette.length).toBeLessThanOrEqual(16);
  return def.palette.map((hex): Rgb => {
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    for (const channel of [r, g, b]) expect(channel % 8).toBe(0);
    return [r, g, b];
  });
}

function rowAt(grid: Grid, y: number): string {
  const row = grid[y];
  if (row === undefined) throw new Error(`falta la fila ${y}`);
  return row;
}

function charAt(grid: Grid, x: number, y: number): string {
  const ch = rowAt(grid, y)[x];
  if (ch === undefined) throw new Error(`falta la columna ${x} de la fila ${y}`);
  return ch;
}

function rgbAt(pal: Rgb[], def: EnemyDef, grid: Grid, x: number, y: number): Rgb | null {
  const ch = charAt(grid, x, y);
  if (ch === ".") return null;
  const index = HEX.indexOf(ch);
  if (index < 1) throw new Error(`${def.id}: carácter inválido "${ch}" en (${x},${y})`);
  const color = pal[index];
  if (color === undefined) throw new Error(`${def.id}: falta el color ${index}`);
  return color;
}

function key(x: number, y: number): number {
  return y * W + x;
}

function maskOf(pal: Rgb[], def: EnemyDef, grid: Grid): Set<number> {
  const mask = new Set<number>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (rgbAt(pal, def, grid, x, y) !== null) mask.add(key(x, y));
    }
  }
  return mask;
}

function grayOf(pal: Rgb[], def: EnemyDef, grid: Grid): Map<number, number> {
  const gray = new Map<number, number>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const rgb = rgbAt(pal, def, grid, x, y);
      if (rgb === null) continue;
      const [r, g, b] = rgb;
      gray.set(key(x, y), 0.2126 * r + 0.7152 * g + 0.0722 * b);
    }
  }
  return gray;
}

function componentSizes(mask: Set<number>): number[] {
  const seen = new Set<number>();
  const sizes: number[] = [];
  for (const start of mask) {
    if (seen.has(start)) continue;
    const stack = [start];
    seen.add(start);
    let size = 0;
    while (stack.length > 0) {
      const point = stack.pop();
      if (point === undefined) continue;
      size++;
      const x = point % W;
      const y = Math.floor(point / W);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const next = key(nx, ny);
        if (!mask.has(next) || seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    sizes.push(size);
  }
  return sizes.toSorted((a, b) => b - a);
}

function iou(a: Set<number>, b: Set<number>): number {
  let common = 0;
  for (const point of a) if (b.has(point)) common++;
  return common / (a.size + b.size - common);
}

function meanGray(gray: Map<number, number>): number {
  let total = 0;
  for (const value of gray.values()) total += value;
  return total / gray.size;
}

// Battle formation slots copied from src/game/battle.ts so the check matches the 1x screen.
const FORMATIONS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [60, 108],
    [100, 140],
  ],
  [
    [52, 100],
    [104, 116],
    [60, 152],
  ],
];

function placed(mask: Set<number>, cx: number, cy: number): Set<string> {
  const left = cx - W / 2;
  const top = cy - H;
  const out = new Set<string>();
  for (const point of mask) {
    const x = point % W;
    const y = Math.floor(point / W);
    out.add(`${left + x},${top + y}`);
  }
  return out;
}

test("V20: los dos sprites son 24x32, paletas BGR555 válidas y se construyen en memoria", () => {
  for (const def of [CLON, CUENTA_RARA]) {
    const pal = paletteRgb(def);
    for (const frame of allFrames(def)) {
      expect(frame.grid.length).toBe(H);
      for (const row of frame.grid) expect(row.length).toBe(W);
      const mask = maskOf(pal, def, frame.grid);
      expect(mask.size).toBeGreaterThan(200);
    }
  }
  const sprites = buildEnemies().sprites;
  for (const id of ["clon", "cuenta-rara"]) {
    const sprite = sprites.find((s) => s.id === id);
    expect(sprite?.width).toBe(W);
    expect(sprite?.height).toBe(H);
    expect(sprite?.frames.length).toBe(5);
  }
});

test("V20: Clon conserva estela pegada de un solo componente y no invade al vecino", () => {
  const pal = paletteRgb(CLON);
  const raraPal = paletteRgb(CUENTA_RARA);
  for (const frame of allFrames(CLON)) {
    const mask = maskOf(pal, CLON, frame.grid);
    expect(componentSizes(mask).length).toBe(1);
    for (const point of mask) {
      const x = point % W;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(W);
    }
  }
  const pairs: readonly (readonly [Grid, Grid])[] = [
    [CLON.idle[0], CUENTA_RARA.idle[0]],
    [CLON.attack[1], CUENTA_RARA.attack[1]],
  ];
  for (const [clonGrid, raraGrid] of pairs) {
    const clonMask = maskOf(pal, CLON, clonGrid);
    const raraMask = maskOf(raraPal, CUENTA_RARA, raraGrid);
    for (const layout of FORMATIONS) {
      const first = layout[0];
      const second = layout[1];
      if (first === undefined || second === undefined) continue;
      for (const [a, aMask, b, bMask] of [
        [first, clonMask, second, raraMask],
        [first, raraMask, second, clonMask],
      ] as const) {
        const left = placed(aMask, a[0], a[1]);
        const right = placed(bMask, b[0], b[1]);
        for (const pixel of left) expect(right.has(pixel)).toBe(false);
      }
    }
  }
});

test("V20: Clon y Cuenta Rara se distinguen por silueta y gris en reposo, ataque y herido", () => {
  const palClon = paletteRgb(CLON);
  const palRara = paletteRgb(CUENTA_RARA);
  for (let i = 0; i < FRAMES.length; i++) {
    const clonFrame = allFrames(CLON)[i];
    const raraFrame = allFrames(CUENTA_RARA)[i];
    if (clonFrame === undefined || raraFrame === undefined) throw new Error("faltan fotogramas");
    const clonMask = maskOf(palClon, CLON, clonFrame.grid);
    const raraMask = maskOf(palRara, CUENTA_RARA, raraFrame.grid);
    expect(iou(clonMask, raraMask)).toBeLessThan(0.6);
    const clonGray = grayOf(palClon, CLON, clonFrame.grid);
    const raraGray = grayOf(palRara, CUENTA_RARA, raraFrame.grid);
    expect(Math.abs(meanGray(clonGray) - meanGray(raraGray))).toBeGreaterThan(30);
  }
});
