import { expect, test } from "bun:test";
import { fitScreen, SCREEN_H, SCREEN_W } from "../src/engine/screen";

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;

// Escala CSS entera anterior: floor(min(ancho/256, alto/224)).
const oldCssScale = (w: number, h: number): number =>
  Math.max(1, Math.floor(Math.min(w / SCREEN_W, h / SCREEN_H)));

test("V39: 390 px, 1366x768 y 1920x1080 usan escala entera en píxeles físicos", () => {
  const cases: [number, number, number, number][] = [
    [390, 844, 1, 1],
    [390, 844, 2, 3],
    [390, 844, 3, 4],
    [1366, 768, 1, 3],
    [1366, 768, 1.25, 4],
    [1366, 768, 1.5, 5],
    [1366, 768, 2, 6],
    [1920, 1080, 1, 4],
    [1920, 1080, 1.25, 6],
    [1920, 1080, 1.5, 7],
    [1920, 1080, 2, 9],
    [1093, 614, 1.25, 3],
    [911, 512, 1.5, 3],
    [1536, 864, 1.25, 4],
    [1280, 720, 1.5, 4],
  ];
  for (const [width, height, dpr, expected] of cases) {
    const fit = fitScreen(width, height, dpr);
    expect(fit.scale).toBe(expected);
    expect(Number.isInteger(fit.scale)).toBe(true);
    expect(fit.scale).toBeGreaterThanOrEqual(1);
    expect(near(fit.cssWidth * dpr, SCREEN_W * fit.scale)).toBe(true);
    expect(near(fit.cssHeight * dpr, SCREEN_H * fit.scale)).toBe(true);
    expect(near(fit.cssWidth / fit.cssHeight, SCREEN_W / SCREEN_H)).toBe(true);
    expect(Number.isInteger(fit.left)).toBe(true);
    expect(Number.isInteger(fit.top)).toBe(true);
    expect(fit.left).toBeGreaterThanOrEqual(0);
    expect(fit.top).toBeGreaterThanOrEqual(0);
    expect(fit.left + SCREEN_W * fit.scale).toBeLessThanOrEqual(Math.round(width * dpr));
    expect(fit.top + SCREEN_H * fit.scale).toBeLessThanOrEqual(Math.round(height * dpr));
  }
});

test("V39: la escala física corrige las densidades fraccionarias de la escala CSS", () => {
  const fractional: [number, number, number, number][] = [
    [1366, 768, 1.25, 3],
    [1366, 768, 1.5, 3],
    [1093, 614, 1.25, 2],
    [1536, 864, 1.25, 3],
    [1280, 720, 1.5, 3],
  ];
  for (const [w, h, dpr, oldScale] of fractional) {
    expect(oldCssScale(w, h)).toBe(oldScale);
    expect(Number.isInteger(oldScale * dpr)).toBe(false);
    const fit = fitScreen(w, h, dpr);
    expect(Number.isInteger(fit.scale)).toBe(true);
    expect(fit.scale).toBe(Math.floor(Math.min((w * dpr) / SCREEN_W, (h * dpr) / SCREEN_H)));
    expect(fit.scale).toBeGreaterThan(0);
  }
  // En DPR 1 se conserva la escala CSS actual.
  for (const [w, h] of [
    [390, 844],
    [1366, 768],
    [1920, 1080],
  ] as const) {
    expect(fitScreen(w, h, 1).scale).toBe(oldCssScale(w, h));
  }
});

test("V39: el lienzo queda dentro del viewport con origen en píxel físico entero", () => {
  const viewports: [number, number][] = [
    [390, 844],
    [320, 568],
    [768, 1024],
    [911, 512],
    [1093, 614],
    [1280, 720],
    [1366, 768],
    [1536, 864],
    [1920, 1080],
    [2560, 1440],
  ];
  for (const [w, h] of viewports) {
    for (const dpr of [1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5]) {
      const fit = fitScreen(w, h, dpr);
      const viewW = Math.round(w * dpr);
      const viewH = Math.round(h * dpr);
      expect(fit.scale).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(fit.scale)).toBe(true);
      expect(Number.isInteger(fit.left)).toBe(true);
      expect(Number.isInteger(fit.top)).toBe(true);
      expect(fit.cssWidth).toBeLessThanOrEqual(w + 1e-9);
      expect(fit.cssHeight).toBeLessThanOrEqual(h + 1e-9);
      expect(fit.left * 2 + SCREEN_W * fit.scale).toBeLessThanOrEqual(viewW + 1);
      expect(fit.top * 2 + SCREEN_H * fit.scale).toBeLessThanOrEqual(viewH + 1);
    }
  }
});

test("V39: una densidad inválida se trata como 1", () => {
  const base = fitScreen(1366, 768, 1);
  for (const dpr of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
    expect(fitScreen(1366, 768, dpr)).toEqual(base);
  }
});
