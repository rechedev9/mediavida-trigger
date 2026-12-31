import { expect, test } from "bun:test";
import { SCREEN_W } from "../src/engine/screen";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { BOSS_INTRO_SECONDS, drawBossIntro } from "../src/game/boss-intro";
import { game } from "../src/game/game";
import * as saves from "../src/game/state";

type DrawCall = { x: number; y: number; w: number; h: number; fill: string; alpha: number };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value;
}

function render(id: string, x: number, y: number, elapsed: number, reduced: boolean) {
  const draws: DrawCall[] = [];
  const mock = {
    globalAlpha: 1,
    fillStyle: "",
    fillRect(px: number, py: number, w: number, h: number) {
      draws.push({ x: px, y: py, w, h, fill: mock.fillStyle, alpha: mock.globalAlpha });
    },
  };
  if (!isContext(mock)) throw new Error("Contexto de prueba inválido");
  const drawn = drawBossIntro(mock, id, x, y, elapsed, reduced);
  return { drawn, draws, alpha: mock.globalAlpha };
}

const signature = (draws: DrawCall[]): string => JSON.stringify(draws);

test("V36: la señal solo actúa sobre IA Suprema y Lagvos dentro de su ventana", () => {
  for (const id of ["gran-troll", "banhammer", "spambot", ""]) {
    const result = render(id, 78, 140, 0.2, false);
    expect(result.drawn).toBe(false);
    expect(result.draws).toEqual([]);
  }
  for (const id of ["ia-suprema", "lagvos"]) {
    for (const reduced of [false, true]) {
      expect(render(id, 78, 140, -1, reduced).drawn).toBe(true);
      expect(render(id, 78, 140, 0, reduced).drawn).toBe(true);
      expect(render(id, 78, 140, BOSS_INTRO_SECONDS, reduced).draws).toEqual([]);
      expect(render(id, 78, 140, BOSS_INTRO_SECONDS, reduced).drawn).toBe(false);
      expect(render(id, 78, 140, 2, reduced).drawn).toBe(false);
      expect(render(id, 78, 140, Number.NaN, reduced).drawn).toBe(false);
    }
  }
});

test("V36: los jefes reales de battle.ts usan pies en (78,140) y miden 80 y 96 px", () => {
  const previousState = game.state;
  const previousTimers = game.timers;
  try {
    game.state = saves.newGame();
    game.timers = new Timers();
    const cases: { id: string; size: [number, number] }[] = [
      { id: "ia-suprema", size: [80, 80] },
      { id: "lagvos", size: [96, 96] },
    ];
    for (const c of cases) {
      const scene = new BattleScene({
        encounter: { enemies: [c.id], boss: true },
        backdrop: () => {},
      });
      const boss = scene["foes"][0];
      expect(boss).toBeDefined();
      if (!boss) continue;
      expect(boss.id).toBe(c.id);
      expect([boss.homeX, boss.homeY]).toEqual([78, 140]);
      expect([boss.x, boss.y]).toEqual([-2, 140]);
      expect(boss.size).toEqual(c.size);
    }
  } finally {
    game.timers.clear();
    game.timers = previousTimers;
    game.state = previousState;
  }
});

test("V36: en las coordenadas reales (78,140) todo cabe sobre el panel de estado", () => {
  for (const id of ["ia-suprema", "lagvos"]) {
    for (const reduced of [false, true]) {
      for (const t of [0, 0.05, 0.15, 0.3, 0.6, 0.9, 1.04, 1.15]) {
        const { draws } = render(id, 78, 140, t, reduced);
        expect(draws.length).toBeGreaterThan(8);
        for (const d of draws) {
          expect(d.x).toBeGreaterThanOrEqual(0);
          expect(d.y).toBeGreaterThanOrEqual(0);
          expect(d.x + d.w).toBeLessThanOrEqual(SCREEN_W);
          expect(d.y + d.h).toBeLessThanOrEqual(164);
          expect(d.w).toBeGreaterThan(0);
          expect(d.h).toBeGreaterThan(0);
          expect(d.alpha).toBeGreaterThan(0);
          expect(d.alpha).toBeLessThanOrEqual(1);
        }
      }
    }
  }
});

test("V36: cada jefe tiene paleta, encuadre y ritmo propios; reducido conserva la señal", () => {
  const iaColors = new Set<string>();
  const lagColors = new Set<string>();
  for (const id of ["ia-suprema", "lagvos"]) {
    const colors = id === "ia-suprema" ? iaColors : lagColors;
    const times = [0.05, 0.2, 0.3, 0.6, 0.9, 1.04];

    const reduced = render(id, 78, 140, 0.4, true);
    expect(reduced.draws.length).toBeGreaterThan(8);
    expect(reduced.draws.every((d) => d.alpha === 1)).toBe(true);
    expect(signature(reduced.draws)).toBe(signature(render(id, 78, 140, 0.05, true).draws));
    expect(signature(reduced.draws)).toBe(signature(render(id, 78, 140, 1.15, true).draws));
    for (const d of reduced.draws) colors.add(d.fill);

    const normalSignatures = new Set<string>();
    for (const t of times) {
      const normal = render(id, 78, 140, t, false);
      expect(normal.draws.length).toBeGreaterThan(8);
      normalSignatures.add(signature(normal.draws));
      for (const d of normal.draws) {
        colors.add(d.fill);
        // Sin destello a pantalla completa: todo son trazos pequeños alrededor del jefe.
        expect(d.w).toBeLessThan(SCREEN_W);
        expect(d.w * d.h).toBeLessThan(SCREEN_W * 164 * 0.1);
      }
    }
    expect(normalSignatures.size).toBeGreaterThanOrEqual(3);
    // La señal mantiene fuerza completa hasta el primer comando posible (1,04 s).
    expect(render(id, 78, 140, 1.04, false).draws[0]?.alpha).toBe(1);
    expect(render(id, 78, 140, 1.15, false).draws[0]?.alpha).toBeLessThan(1);
  }

  expect(iaColors.has("#48d8e8")).toBe(true);
  expect(iaColors.has("#a8f8f8")).toBe(true);
  expect(lagColors.has("#d84898")).toBe(true);
  expect(lagColors.has("#f888c8")).toBe(true);
  expect(lagColors.has("#f8e858")).toBe(true);
  for (const color of iaColors) expect(lagColors.has(color)).toBe(false);

  const iaReduced = new Set(render("ia-suprema", 78, 140, 0.5, true).draws.map((d) => d.fill));
  const lagReduced = new Set(render("lagvos", 78, 140, 0.5, true).draws.map((d) => d.fill));
  expect(iaReduced.has("#48d8e8")).toBe(true);
  expect(lagReduced.has("#d84898")).toBe(true);
  expect(lagReduced.has("#f8e858")).toBe(true);
});

test("V36: las pistas siguen los pies del jefe al trasladar su posición", () => {
  for (const id of ["ia-suprema", "lagvos"]) {
    for (const reduced of [false, true]) {
      const base = render(id, 78, 140, 0.3, reduced);
      const moved = render(id, 90, 132, 0.3, reduced);
      expect(moved.draws.length).toBe(base.draws.length);
      for (const [i, d] of moved.draws.entries()) {
        const b = base.draws[i];
        expect(b).toBeDefined();
        if (!b) continue;
        expect(d.x - b.x).toBe(12);
        expect(d.y - b.y).toBe(-8);
        expect(d.w).toBe(b.w);
        expect(d.h).toBe(b.h);
        expect(d.fill).toBe(b.fill);
        expect(d.alpha).toBe(b.alpha);
      }
    }
  }
});
