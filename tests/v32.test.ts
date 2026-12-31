import { afterEach, expect, test } from "bun:test";
import { BOLT } from "../art/src/fx/bolt";
import { FLAME } from "../art/src/fx/flame";
import { HEAL } from "../art/src/fx/heal";
import { ICE } from "../art/src/fx/ice";
import type { FxDef } from "../art/src/types";
import { BattleScene } from "../src/game/battle";
import { game, setState } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const FX: readonly FxDef[] = [BOLT, FLAME, ICE, HEAL];
const original = game.state;
afterEach(() => setState(original));

type Pixel = { x: number; y: number; ch: string };

function pixels(frame: readonly string[]): Pixel[] {
  const out: Pixel[] = [];
  for (let y = 0; y < frame.length; y++) {
    const row = frame[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch && ch !== ".") out.push({ x, y, ch });
    }
  }
  return out;
}

function bounds(px: readonly Pixel[]) {
  let minX = 31;
  let maxX = 0;
  let minY = 31;
  let maxY = 0;
  for (const p of px) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function centroidY(px: readonly Pixel[]): number {
  let sum = 0;
  for (const p of px) sum += p.y;
  return sum / Math.max(1, px.length);
}

function peakFrame(fx: FxDef): readonly string[] {
  let best = -1;
  let bestFrame: readonly string[] = [];
  for (const frame of fx.frames) {
    const n = pixels(frame).length;
    if (n > best) {
      best = n;
      bestFrame = frame;
    }
  }
  return bestFrame;
}

function components(frame: readonly string[]): number {
  const seen = Array.from({ length: 32 }, () => Array.from({ length: 32 }, () => false));
  let count = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (frame[y]?.[x] === "." || frame[y]?.[x] === undefined) continue;
      const startRow = seen[y];
      if (!startRow || startRow[x]) continue;
      count++;
      const stack: [number, number][] = [[x, y]];
      startRow[x] = true;
      while (stack.length > 0) {
        const next = stack.pop();
        if (!next) continue;
        const [cx, cy] = next;
        const directions: readonly (readonly [number, number])[] = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const direction of directions) {
          const nx = cx + (direction[0] ?? 0);
          const ny = cy + (direction[1] ?? 0);
          if (nx < 0 || nx >= 32 || ny < 0 || ny >= 32) continue;
          if (frame[ny]?.[nx] === "." || frame[ny]?.[nx] === undefined) continue;
          const row = seen[ny];
          if (!row || row[nx]) continue;
          row[nx] = true;
          stack.push([nx, ny]);
        }
      }
    }
  }
  return count;
}

function fillRatio(frame: readonly string[]): number {
  const px = pixels(frame);
  const box = bounds(px);
  return px.length / (box.width * box.height);
}

function luma(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * ((n >> 16) & 0xff) + 0.7152 * ((n >> 8) & 0xff) + 0.0722 * (n & 0xff);
}

test("V32: los cuatro efectos caben sin recortes, usan su paleta y mantienen el ancla", () => {
  for (const fx of FX) {
    expect(fx.frames).toHaveLength(fx.ms.length);
    for (const frame of fx.frames) {
      expect(frame).toHaveLength(32);
      for (const row of frame) expect(row).toHaveLength(32);
      const px = pixels(frame);
      expect(px.length).toBeGreaterThan(0);
      for (const p of px) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(31);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(31);
        const index = Number.parseInt(p.ch, 16);
        expect(Number.isInteger(index)).toBe(true);
        expect(fx.palette[index]).toBeDefined();
      }
      const box = bounds(px);
      expect(box.maxY).toBe(29);
      expect(Math.abs(box.minX + box.maxX - 31)).toBeLessThanOrEqual(2);
      const cx = px.reduce((sum, p) => sum + p.x, 0) / px.length;
      expect(Math.abs(cx - 15.5)).toBeLessThanOrEqual(0.75);
    }
    const used = new Set(pixels(fx.frames.flat()).map((p) => p.ch));
    expect(used.size).toBeGreaterThanOrEqual(4);
    const lumas = [...used].map((ch) => luma(fx.palette[Number.parseInt(ch, 16)] ?? "#000000"));
    expect(Math.max(...lumas) - Math.min(...lumas)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...lumas)).toBeGreaterThanOrEqual(200);
  }
});

test("V32: cada efecto tiene un cuadro de máximo impacto claro y un tamaño aparente comparable", () => {
  const expectedPeak = new Map([
    ["bolt", 1],
    ["flame", 3],
    ["ice", 3],
    ["heal", 3],
  ]);
  for (const fx of FX) {
    const counts = fx.frames.map((frame) => pixels(frame).length);
    const max = Math.max(...counts);
    expect(counts.filter((n) => n === max)).toHaveLength(1);
    const peak = counts.indexOf(max);
    expect(peak).toBe(expectedPeak.get(fx.id) ?? -1);
    const second = counts.toSorted((a, b) => b - a)[1] ?? 0;
    expect(max / second).toBeGreaterThanOrEqual(1.25);
    const box = bounds(pixels(fx.frames[peak] ?? []));
    expect(box.width).toBeGreaterThanOrEqual(16);
    expect(box.width).toBeLessThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(22);
    expect(box.height).toBeLessThanOrEqual(29);
    expect(max).toBeGreaterThanOrEqual(120);
    expect(max).toBeLessThanOrEqual(280);
  }
});

test("V32: en gris las siluetas de impacto se distinguen incluso en grupo", () => {
  const byId = new Map(FX.map((fx) => [fx.id, fx]));
  const peak = (id: string): readonly string[] => {
    const fx = byId.get(id);
    if (!fx) throw new Error(`Falta el efecto ${id}`);
    return peakFrame(fx);
  };
  // Rayo: tronco vertical unido al estallido; llama: masa continua más llena; hielo: fragmentos separados; curación: cruces y anillo.
  expect(components(peak("bolt"))).toBe(1);
  expect(components(peak("flame"))).toBe(1);
  expect(components(peak("ice"))).toBeGreaterThanOrEqual(4);
  expect(components(peak("heal"))).toBeGreaterThanOrEqual(5);
  expect(components(peak("heal"))).toBeLessThanOrEqual(20);

  expect(fillRatio(peak("bolt"))).toBeLessThan(0.45);
  expect(fillRatio(peak("flame"))).toBeGreaterThan(0.55);

  for (const [i, a] of FX.entries()) {
    for (const b of FX.slice(i + 1)) {
      const ma = peak(a.id);
      const mb = peak(b.id);
      let inter = 0;
      let union = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const pa = ma[y]?.[x] !== "." && ma[y]?.[x] !== undefined;
          const pb = mb[y]?.[x] !== "." && mb[y]?.[x] !== undefined;
          if (pa && pb) inter++;
          if (pa || pb) union++;
        }
      }
      expect(inter / union).toBeLessThan(0.65);
    }
  }
});

test("V32: las partículas finales caen hacia la base sin salir del cuadro", () => {
  for (const fx of FX) {
    const prev = fx.frames[fx.frames.length - 2];
    const last = fx.frames[fx.frames.length - 1];
    if (!prev || !last) throw new Error(`Faltan fotogramas en ${fx.id}`);
    expect(centroidY(pixels(last)) - centroidY(pixels(prev))).toBeGreaterThan(1);
  }
});

type Op = { kind: "rect" | "text"; value: string };

function recordingContext(ops: Op[]): CanvasRenderingContext2D {
  const state = { fillStyle: "" };
  const ctx = {
    globalAlpha: 1,
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value: string) {
      state.fillStyle = value;
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {
      ops.push({ kind: "rect", value: state.fillStyle });
    },
    strokeRect() {},
    fillText(text: string) {
      ops.push({ kind: "text", value: text });
    },
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    ellipse() {},
    fill() {},
    closePath() {},
  };
  // @ts-expect-error -- El lienzo de prueba no necesita fuentes ni hojas cargadas.
  return ctx;
}

function arena(enemies: string[]): BattleScene {
  const state = newGame();
  joinParty(state, "don_verde");
  joinParty(state, "tute07011988");
  setState(state);
  const battle = new BattleScene({ encounter: { enemies }, backdrop: () => {} });
  for (const f of battle["fighters"]) {
    if (f.side === "enemy") f.alpha = 1;
    f.x = f.homeX;
    f.y = f.homeY;
  }
  return battle;
}

test("V32: un objetivo y cuatro objetivos anclan el efecto y dibujan las cifras encima", () => {
  for (const n of [1, 4]) {
    const battle = arena(Array.from({ length: n }, () => "troll"));
    const foes = [...battle["foes"]];
    expect(foes).toHaveLength(n);
    const texts = ["987", "986", "985", "984"].slice(0, n);
    for (const [i, foe] of foes.entries()) {
      battle["spawnFx"]({ id: "bolt", target: foe });
      battle["pop"]({ target: foe, text: texts[i] ?? "", color: "#f8f8f8" });
    }
    expect(battle["effects"]).toHaveLength(n);
    for (const [i, effect] of battle["effects"].entries()) {
      const foe = foes[i];
      if (!foe) throw new Error("Falta el objetivo");
      expect(effect.x).toBe(foe.homeX);
      expect(effect.y).toBe(foe.homeY - foe.size[1] / 2);
    }
    const ops: Op[] = [];
    battle.draw(recordingContext(ops));
    const effectOps = ops.flatMap((op, i) =>
      op.kind === "rect" && op.value === "#f8f060" ? [i] : [],
    );
    expect(effectOps).toHaveLength(n);
    const lastEffect = effectOps.at(-1) ?? -1;
    for (const text of texts) {
      const at = ops.findIndex((op) => op.kind === "text" && op.value === text);
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeGreaterThan(lastEffect);
    }
  }
});
