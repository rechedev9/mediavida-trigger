import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { LAN_OPTIONAL_PC } from "../src/data/maps/lan";
import { measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import * as tiles from "../src/engine/tilemap";
import { SceneStack } from "../src/engine/scene";
import { FieldScene } from "../src/game/field";
import {
  BANNER_TALK_ALPHA,
  ENCOUNTER_RADIUS,
  ENCOUNTER_RADIUS_COLOR,
  GUIDE_CONTROLS,
  ROUTE_COLOR,
  RETREAT_NOTICE_TEXT,
  bannerAlpha,
  encounterRingPoints,
  guideLines,
  guidePanelRect,
  guidePlan,
  noticeRect,
} from "../src/game/field-guide";
import { game } from "../src/game/game";
import { newGame, type GameState } from "../src/game/state";

type Dir = "up" | "down" | "left" | "right";
type TextCall = { text: string; x: number; y: number; color: string; alpha: number };
type RectCall = { x: number; y: number; w: number; h: number; color: string; alpha: number };

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
const originalStack = game.stack;

afterEach(() => {
  game.stack = originalStack;
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
});

function setSearch(search: string): void {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
}

async function withSearch(search: string, fn: () => Promise<void> | void): Promise<void> {
  setSearch(search);
  try {
    await fn();
  } finally {
    if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
    else Reflect.deleteProperty(globalThis, "location");
  }
}

function isContext(value: unknown): value is CanvasRenderingContext2D {
  return (
    typeof value === "object" &&
    value !== null &&
    "fillRect" in value &&
    "fillText" in value &&
    "createLinearGradient" in value
  );
}

function recorder() {
  const rects: RectCall[] = [];
  const texts: TextCall[] = [];
  let fillStyle = "#000000";
  let globalAlpha = 1;
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(value: number) {
      globalAlpha = value;
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, color: fillStyle, alpha: globalAlpha });
    },
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: fillStyle, alpha: globalAlpha });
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
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, rects, texts };
}

function demoFlags(): Record<string, number> {
  return { intro: 1, stiles: 1, tute: 1, portal1: 1, "lan-intro": 1 };
}

function lanDemoState(): GameState {
  const state = newGame();
  state.map = "lan";
  state.x = 15;
  state.y = 5;
  state.dir = "up";
  state.flags = demoFlags();
  return state;
}

async function loadField(
  state: GameState,
  at: { map: string; x: number; y: number; dir: Dir },
  overrides: Partial<Pick<FieldScene, "say" | "choose" | "sfx">> = {},
) {
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: at.map,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  });
  const field = new (class extends FieldScene {
    override get state() {
      return state;
    }
  })();
  Object.assign(field, overrides);
  try {
    await field["load"](at);
  } finally {
    load.mockRestore();
  }
  return field;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 24; i++) await Promise.resolve();
}

function overlap(a: RectCall, b: RectCall): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe("retirarse del Troll", () => {
  test("no reabre solo el diálogo al seguir dentro del radio, muestra aviso y Z lo reabre", async () => {
    setSearch("?tactics=1");
    const state = lanDemoState();
    const choices: string[][] = [];
    const sounds: string[] = [];
    const field = await loadField(
      state,
      { map: "lan", x: 15, y: 5, dir: "up" },
      {
        say: async () => {},
        choose: async ({ choices: labels }) => {
          choices.push([...labels]);
          return labels.length - 1; // Retirarse
        },
        sfx: (id) => {
          sounds.push(id);
        },
      },
    );
    field["npcs"] = []; // aislar el encuentro de viandantes errantes
    const player = field["player"];
    player.x = 15 * tiles.TILE + tiles.TILE / 2;
    player.y = 4 * tiles.TILE + tiles.TILE; // a 16 px del Gran Troll
    field["checkSpawns"]();
    await flush();
    expect(choices).toHaveLength(1);
    expect(choices[0]?.at(-1)).toBe("Retirarse");
    expect(field["busy"]).toBe(0);
    expect(field["dismissed"].has("boss")).toBe(true);
    expect(field["notice"]).toBeGreaterThan(0);
    expect(sounds).toContain("cancel");

    // El aviso de retirada es visible al volver al mapa.
    const waitStack = new SceneStack();
    waitStack.reset(field);
    game.stack = waitStack;
    const shot = recorder();
    field.draw(shot.ctx);
    expect(shot.texts.map((t) => t.text).join(" ")).toContain("Te apartas del Troll");
    expect(RETREAT_NOTICE_TEXT).toContain("pulsa Z");

    // Permanecer quieto dentro del radio más de 2,5 s ya no reabre el diálogo.
    for (let i = 0; i < 200; i++) field.update(1 / 36);
    await flush();
    expect(choices).toHaveLength(1);
    expect(field["dismissed"].has("boss")).toBe(true);

    // Pulsar Z de nuevo (interactuar) sí vuelve a abrir el encuentro.
    field["interact"]();
    field["checkSpawns"]();
    await flush();
    expect(choices).toHaveLength(2);
    expect(field["dismissed"].has("boss")).toBe(true);

    // Salir del radio vuelve a armarlo para el siguiente acercamiento.
    player.y = 5 * tiles.TILE + tiles.TILE; // 32 px del jefe
    field["checkSpawns"]();
    expect(field["dismissed"].has("boss")).toBe(false);
    player.y = 4 * tiles.TILE + tiles.TILE;
    field["checkSpawns"]();
    await flush();
    expect(choices).toHaveLength(3);
  });
});

describe("orientación de la demo y la Plaza", () => {
  test("la demo de la LAN muestra controles, objetivo y PC opcional sin tapar el HUD", () => {
    const state = lanDemoState();
    const plan = guidePlan(state, mapDef("lan"), true);
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.objective.text).toContain("Gran Troll");
    expect(plan.optional?.text).toContain("PC opcional");
    expect(plan.optionalPc).toEqual({
      tileX: LAN_OPTIONAL_PC.tileX,
      tileY: LAN_OPTIONAL_PC.tileY,
      standX: LAN_OPTIONAL_PC.standX,
      standY: LAN_OPTIONAL_PC.standY,
    });
    const lines = guideLines(plan);
    const texts = lines.map((line) => line.text);
    expect(texts).toContain(GUIDE_CONTROLS);
    expect(texts.join(" ")).toContain("Flechas/WASD");
    expect(texts.join(" ")).toContain("Z: hablar");
    expect(texts.join(" ")).toContain("C: menú");
    const rect = guidePanelRect(lines.length);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThan(32); // debajo del cartel de zona (y 8..32)
    expect(rect.x + rect.w).toBeLessThanOrEqual(SCREEN_W);
    expect(rect.y + rect.h).toBeLessThanOrEqual(SCREEN_H - 26); // encima del aviso de interacción (y 198)
    expect(rect.y + rect.h).toBeLessThan(SCREEN_H - 26);
    const banner = { x: 0, y: 8, w: SCREEN_W, h: 24 };
    const prompt = { x: 0, y: SCREEN_H - 26, w: SCREEN_W, h: 20 };
    const panel: RectCall = { ...rect, color: "", alpha: 1 };
    expect(overlap(panel, { ...banner, color: "", alpha: 1 })).toBe(false);
    expect(overlap(panel, { ...prompt, color: "", alpha: 1 })).toBe(false);
    for (const line of lines) expect(measureText(line.text)).toBeLessThanOrEqual(rect.w - 12);
    expect(noticeRect().y).toBeGreaterThanOrEqual(32);
    expect(noticeRect().y + noticeRect().h).toBeLessThanOrEqual(rect.y);
  });

  test("la Plaza señala a Tute y después la vitrina; sin introducción o con el portal abierto no molesta", () => {
    const plaza = mapDef("plaza");
    const fresh = newGame();
    expect(guidePlan(fresh, plaza, false)).toBeNull();
    const intro = newGame();
    intro.flags.stiles = 1;
    const toTute = guidePlan(intro, plaza, false);
    expect(toTute?.objective.text).toContain("tute07011988");
    expect(toTute?.target).toMatchObject({ kind: "npc", tileX: 7, tileY: 7 });
    expect(toTute?.optional).toBeNull();
    intro.flags.tute = 1;
    const toVitrina = guidePlan(intro, plaza, false);
    expect(toVitrina?.objective.text).toMatch(/vitrina.*Sede|Sede.*vitrina/i);
    expect(toVitrina?.target).toMatchObject({ kind: "place", tileX: 14, tileY: 4 });
    intro.flags.portal1 = 1;
    expect(guidePlan(intro, plaza, false)).toBeNull();

    const lan = lanDemoState();
    const withoutPc = guidePlan(lan, mapDef("lan"), false);
    expect(withoutPc?.optional).toBeNull();
    expect(withoutPc?.optionalPc).toBeNull();
    lan.flags["lan-proof"] = 1;
    const withProof = guidePlan(lan, mapDef("lan"), true);
    expect(withProof?.objective.text).toContain("Prueba lista");
    expect(withProof?.optional).toBeNull();
    expect(withProof?.optionalPc).toBeNull();
  });

  test("en pantalla se dibujan pistas, etiqueta del PC y radios enemigos dentro de 256x224", async () => {
    await withSearch("?tactics=1", async () => {
      const state = lanDemoState();
      const field = await loadField(state, { map: "lan", x: 15, y: 5, dir: "up" });
      field["npcs"] = field["npcs"].map((n) => ({
        ...n,
        def: { ...n.def, wander: false },
      }));
      const stack = new SceneStack();
      stack.reset(field);
      game.stack = stack;
      const { ctx, rects, texts } = recorder();
      field.draw(ctx);
      const allText = texts.map((t) => t.text).join(" ");
      expect(allText).toContain("Objetivo: habla con el Gran Troll.");
      expect(allText).toContain("PC opcional: registro (fondo izq.)");
      expect(allText).toContain(GUIDE_CONTROLS);

      // Radios de encuentro perceptibles alrededor del jefe y de los spambots visibles.
      const rings = rects.filter((r) => r.color === ENCOUNTER_RADIUS_COLOR);
      expect(rings.length).toBeGreaterThan(20);
      for (const ring of rings) {
        expect(ring.w).toBe(1);
        expect(ring.h).toBe(1);
        expect(ring.x).toBeGreaterThanOrEqual(0);
        expect(ring.y).toBeGreaterThanOrEqual(0);
        expect(ring.x).toBeLessThan(SCREEN_W);
        expect(ring.y).toBeLessThan(SCREEN_H);
      }
      const camX = Math.round(field["cam"].x);
      const camY = Math.round(field["cam"].y);
      const bossCx = 15 * tiles.TILE + tiles.TILE / 2 - camX;
      const bossCy = 3 * tiles.TILE + tiles.TILE - camY;
      expect(bossCy - ENCOUNTER_RADIUS).toBeGreaterThanOrEqual(0);
      const bossRing = rings.filter((r) => {
        const d = Math.hypot(r.x + 0.5 - bossCx, r.y + 0.5 - bossCy);
        return d >= ENCOUNTER_RADIUS - 1 && d <= ENCOUNTER_RADIUS + 1;
      });
      expect(bossRing.length).toBeGreaterThan(8);
      expect(ringPointsAreDeterministic()).toBe(true);

      // La ruta guiada se pinta con su color propio y puntos de 2x2 px.
      const routeDots = rects.filter((r) => r.color === ROUTE_COLOR && r.w === 2 && r.h === 2);
      expect(routeDots.length).toBeGreaterThan(0);
      for (const dot of routeDots) {
        expect(dot.w).toBe(2);
        expect(dot.h).toBe(2);
        expect(dot.x).toBeGreaterThanOrEqual(0);
        expect(dot.y).toBeGreaterThanOrEqual(0);
        expect(dot.x).toBeLessThan(SCREEN_W);
        expect(dot.y).toBeLessThan(SCREEN_H);
      }

      // Cerca del PC, la etiqueta «PC opcional» aparece sobre el monitor.
      const player = field["player"];
      player.x = 2 * tiles.TILE + tiles.TILE / 2;
      player.y = 13 * tiles.TILE + tiles.TILE;
      field["updateCamera"]();
      const near = recorder();
      field.draw(near.ctx);
      expect(near.texts.some((t) => t.text === "PC opcional")).toBe(true);
    });
  });

  test("el cartel de zona se atenúa mientras hay un diálogo abierto encima", async () => {
    const state = newGame();
    state.flags = { intro: 1, stiles: 1 };
    state.map = "plaza";
    state.x = 15;
    state.y = 16;
    const field = await loadField(state, { map: "plaza", x: 15, y: 16, dir: "up" });
    field["banner"] = 2.5;
    const stack = new SceneStack();
    stack.reset(field);
    game.stack = stack;
    const normal = recorder();
    field.draw(normal.ctx);
    const normalBanner = normal.rects.find((r) => r.y === 8 && r.h === 24 && r.w > 10);
    expect(normalBanner).toBeDefined();
    expect(normalBanner?.alpha).toBe(1);
    expect(bannerAlpha(2.5, false)).toBe(1);

    stack.push({ transparent: true, update() {}, draw() {} });
    const dimmed = recorder();
    field.draw(dimmed.ctx);
    const dimBanner = dimmed.rects.find((r) => r.y === 8 && r.h === 24 && r.w > 10);
    expect(dimBanner).toBeDefined();
    expect(dimBanner?.alpha).toBeCloseTo(BANNER_TALK_ALPHA, 8);
    expect(dimBanner?.alpha).toBeGreaterThan(0);
    expect(bannerAlpha(2.5, true)).toBeCloseTo(BANNER_TALK_ALPHA, 8);
    // Las pistas de exploración se retiran durante el diálogo.
    expect(dimmed.texts.map((t) => t.text)).not.toContain(GUIDE_CONTROLS);
  });
});

function ringPointsAreDeterministic(): boolean {
  const a = encounterRingPoints(128, 64);
  const b = encounterRingPoints(128, 64);
  return a.length > 0 && JSON.stringify(a) === JSON.stringify(b);
}

describe("ruta segura al PC opcional", () => {
  test("la ruta desde la demo llega a (2,13), es contigua y rodea todos los radios activos sin usar azar", async () => {
    await withSearch("?tactics=1", async () => {
      const state = lanDemoState();
      const field = await loadField(state, { map: "lan", x: 15, y: 5, dir: "up" });
      field["npcs"] = field["npcs"].map((n) => ({
        ...n,
        def: { ...n.def, wander: false },
      }));
      const plan = field["guide"]();
      expect(plan?.optionalPc).not.toBeNull();
      if (!plan) return;
      const random = spyOn(Math, "random").mockImplementation(() => {
        throw new Error("La ruta guiada no debe consumir azar");
      });
      let path: { x: number; y: number }[] = [];
      try {
        field["routeKey"] = "";
        path = field["guideRoute"](plan);
      } finally {
        random.mockRestore();
      }
      expect(path.length).toBeGreaterThan(0);
      expect(path.at(-1)).toEqual({
        x: LAN_OPTIONAL_PC.standX,
        y: LAN_OPTIONAL_PC.standY,
      });
      let previous = { x: 15, y: 5 };
      for (const p of path) {
        expect(Math.abs(p.x - previous.x) + Math.abs(p.y - previous.y)).toBe(1);
        const cell = field["cells"][p.y]?.[p.x];
        expect(cell?.solid).toBe(false);
        const px = (p.x + 0.5) * tiles.TILE;
        const py = (p.y + 1) * tiles.TILE;
        for (const spawn of field["map"].spawns) {
          if (!field["spawnVisible"](spawn)) continue;
          const sx = spawn.x * tiles.TILE + tiles.TILE / 2;
          const sy = spawn.y * tiles.TILE + tiles.TILE;
          expect(Math.hypot(px - sx, py - sy)).toBeGreaterThan(ENCOUNTER_RADIUS);
        }
        previous = p;
      }
      // El PC opcional está justo encima de la casilla de examen.
      expect(LAN_OPTIONAL_PC.tileX).toBe(LAN_OPTIONAL_PC.standX);
      expect(LAN_OPTIONAL_PC.tileY + 1).toBe(LAN_OPTIONAL_PC.standY);
      expect(mapDef("lan").npcs.some((n) => n.id === LAN_OPTIONAL_PC.id)).toBe(true);
      // Al obtener la prueba la ruta y el marco desaparecen.
      state.flags["lan-proof"] = 1;
      const afterProof = field["guide"]();
      expect(afterProof?.optionalPc).toBeNull();
      if (afterProof) expect(field["guideRoute"](afterProof)).toEqual([]);
    });
  });
});
