import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import * as gfx from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import * as tiles from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import * as sprites from "../src/game/sprites";
import { newGame, setFlag } from "../src/game/state";
import * as timelineArt from "../src/game/timeline-art";

// V4: al entrar en el Núcleo, Lagvos se ve entero aunque esté activo el rótulo del mapa.
// Escena: Núcleo, llegada desde cueva en (10, 12) mirando arriba.

function isContext(value: object): value is CanvasRenderingContext2D {
  return "globalAlpha" in value && "fillRect" in value;
}

const boss = { x: 10 * 16 + 8, y: 5 * 16 + 16, w: 96, h: 96 };

type Win = { x: number; y: number; w: number; h: number };
type Txt = { text: string; x: number; y: number };

function overlaps(a: Win, b: Win): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

for (const timeline of [1, 2, 3, 4]) {
  test(`Núcleo ruta ${timeline}: la cabeza del jefe y el cartel no se pisan`, async () => {
    const previous = game.state;
    const load = spyOn(tiles, "loadTileset").mockResolvedValue({
      id: mapDef("nucleo").tileset,
      image: null,
      size: tiles.TILE,
      columns: 16,
      tiles: new Map(),
    });
    const windows: Win[] = [];
    const texts: Txt[] = [];
    const win = spyOn(gfx, "drawWindow").mockImplementation((_ctx, r) => {
      windows.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    });
    const txt = spyOn(gfx, "drawText").mockImplementation((_ctx, text, o) => {
      texts.push({ text, x: o.x, y: o.y });
    });
    try {
      game.state = newGame();
      setFlag(game.state, "timeline", timeline);
      if (timeline === 4) setFlag(game.state, "repaired", 1);
      const scene = new FieldScene();
      await scene["load"]({ map: "nucleo", x: 10, y: 12, dir: "up" });
      const cam = scene["cam"];
      const bx = boss.x - boss.w / 2 - cam.x;
      const by = boss.y - boss.h - cam.y;
      expect(bx).toBeGreaterThanOrEqual(0);
      expect(by).toBeGreaterThanOrEqual(0);
      expect(bx + boss.w).toBeLessThanOrEqual(SCREEN_W);
      expect(by + boss.h).toBeLessThanOrEqual(SCREEN_H);

      // Aislar el cartel del terreno para registrar solo lo que pinta el HUD.
      scene["drawWorld"] = () => {};
      const ctx: object = { globalAlpha: 1, fillStyle: "", fillRect() {} };
      if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");

      scene["banner"] = 2.5;
      scene.draw(ctx);
      expect(windows).toHaveLength(1);
      expect(texts.map((t) => t.text).join(" ")).toBe("El Núcleo de Lagvos");
      const banner = windows[0];
      if (!banner) throw new Error("No se dibujó el cartel");
      expect(overlaps(banner, { x: bx, y: by, w: boss.w, h: boss.h })).toBe(false);
      expect(banner.x).toBeGreaterThanOrEqual(0);
      expect(banner.x + banner.w).toBeLessThanOrEqual(SCREEN_W);
      expect(banner.y).toBeGreaterThanOrEqual(0);
      expect(banner.y + banner.h).toBeLessThanOrEqual(SCREEN_H);

      // Sin rótulo la cámara sigue encuadrando la cabeza completa.
      windows.length = 0;
      scene["banner"] = 0;
      scene.draw(ctx);
      expect(windows).toHaveLength(0);

      // Cerca de la terminal (izquierda), el cartel se coloca al lado contrario del jefe.
      const player = scene["player"];
      player.x = 3 * 16 + 8;
      player.y = 12 * 16 + 16;
      scene["updateCamera"]();
      const bx2 = boss.x - boss.w / 2 - scene["cam"].x;
      const by2 = boss.y - boss.h - scene["cam"].y;
      expect(by2).toBeGreaterThanOrEqual(0);
      windows.length = 0;
      texts.length = 0;
      scene["banner"] = 2.5;
      scene.draw(ctx);
      const banner2 = windows[0];
      if (!banner2) throw new Error("No se dibujó el cartel junto a la terminal");
      expect(overlaps(banner2, { x: bx2, y: by2, w: boss.w, h: boss.h })).toBe(false);
    } finally {
      win.mockRestore();
      txt.mockRestore();
      load.mockRestore();
      game.state = previous;
    }
  });
}

test("Núcleo: todas las fases del bob mantienen margen y drawScenery sigue activo", async () => {
  const previous = game.state;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: mapDef("nucleo").tileset,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  });
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  const shadow = spyOn(sprites, "drawShadow").mockImplementation(() => {});
  const actor = spyOn(sprites, "drawActor").mockImplementation((_ctx, o) => {
    if (o.sheet === "enemies/lagvos") bossYs.push(o.y);
  });
  const timeline = spyOn(timelineArt, "drawTimeline").mockImplementation(() => {});
  const scenery = spyOn(timelineArt, "drawScenery").mockImplementation(() => {});
  const bossYs: number[] = [];
  const ctx: object = { globalAlpha: 1, fillStyle: "", fillRect() {} };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  try {
    game.state = newGame();
    setFlag(game.state, "timeline", 2);
    const scene = new FieldScene();
    await scene["load"]({ map: "nucleo", x: 10, y: 12, dir: "up" });
    expect(Math.round(Math.sin(10) * 1.5)).toBe(-1);
    const tops = new Set<number>();
    const phases = Array.from({ length: 85 }, (_, i) => (i / 84) * 2.2);
    phases.push((Math.PI / 2 + 4 * Math.PI - 10) / 3);
    for (const phase of phases) {
      game.time = phase;
      bossYs.length = 0;
      scene["drawWorld"](ctx);
      expect(bossYs).toHaveLength(1);
      const top = (bossYs[0] ?? 0) - boss.h;
      expect(top).toBeGreaterThanOrEqual(2);
      expect(top).toBeLessThanOrEqual(4);
      tops.add(top);
    }
    expect([...tops].toSorted((a, b) => a - b)).toEqual([2, 3, 4]);
    expect(timeline).toHaveBeenCalled();
    expect(scenery).toHaveBeenCalled();
  } finally {
    load.mockRestore();
    tile.mockRestore();
    shadow.mockRestore();
    actor.mockRestore();
    timeline.mockRestore();
    scenery.mockRestore();
    game.state = previous;
  }
});

test("Núcleo: la cámara baja de forma continua al cruzar la salida", async () => {
  const previous = game.state;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: mapDef("nucleo").tileset,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  });
  try {
    game.state = newGame();
    setFlag(game.state, "timeline", 2);
    const scene = new FieldScene();
    await scene["load"]({ map: "nucleo", x: 10, y: 12, dir: "up" });
    const player = scene["player"];
    expect(scene["cam"].y).toBe(-2);
    let prev = scene["cam"].y;
    let maxStep = 0;
    let atExit = 0;
    for (let i = 0; i <= 128; i++) {
      player.y = 208 + i * 0.25;
      scene["updateCamera"]();
      const y = scene["cam"].y;
      maxStep = Math.max(maxStep, Math.abs(y - prev));
      prev = y;
      if (i === 64) atExit = y;
    }
    expect(atExit).toBe(0);
    expect(prev).toBe(16);
    expect(maxStep).toBeLessThanOrEqual(0.25);
  } finally {
    load.mockRestore();
    game.state = previous;
  }
});

test("Mafia: la cámara y el bob conservan su comportamiento original", async () => {
  const previous = game.state;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: mapDef("mafia").tileset,
    image: null,
    size: tiles.TILE,
    columns: 16,
    tiles: new Map(),
  });
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  const shadow = spyOn(sprites, "drawShadow").mockImplementation(() => {});
  const actor = spyOn(sprites, "drawActor").mockImplementation((_ctx, o) => {
    if (o.sheet === "enemies/banhammer") hammerYs.push(o.y);
  });
  const timeline = spyOn(timelineArt, "drawTimeline").mockImplementation(() => {});
  const scenery = spyOn(timelineArt, "drawScenery").mockImplementation(() => {});
  const hammerYs: number[] = [];
  const ctx: object = { globalAlpha: 1, fillStyle: "", fillRect() {} };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  try {
    game.state = newGame();
    const scene = new FieldScene();
    await scene["load"]({ map: "mafia", x: 9, y: 13, dir: "up" });
    expect(scene["cam"].x).toBe(24);
    expect(scene["cam"].y).toBe(32);
    const player = scene["player"];
    player.x = 10 * 16 + 8;
    player.y = 4 * 16 + 16;
    scene["updateCamera"]();
    expect(scene["cam"].y).toBe(0);
    game.time = 0;
    scene["drawWorld"](ctx);
    expect(hammerYs).toEqual([63]);
    expect(timeline).toHaveBeenCalled();
    expect(scenery).toHaveBeenCalled();
  } finally {
    load.mockRestore();
    tile.mockRestore();
    shadow.mockRestore();
    actor.mockRestore();
    timeline.mockRestore();
    scenery.mockRestore();
    game.state = previous;
  }
});
