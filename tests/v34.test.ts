import { expect, spyOn, test } from "bun:test";
import { buildFacesGroup } from "../scripts/build-art";
import { buildTrollFace, TROLL_FACE_ID } from "../scripts/art/troll-face";
import { validateSprite } from "../scripts/art/sprite";
import { GRAN_TROLL } from "../art/src/enemies/gran-troll";
import * as assets from "../src/engine/assets";
import { LINE_H, measureText } from "../src/engine/gfx";
import { SCREEN_H, SCREEN_W } from "../src/engine/screen";
import * as tiles from "../src/engine/tilemap";
import { mapDef } from "../src/data/maps";
import { speaker } from "../src/data/speakers";
import { say } from "../src/game/dialogue";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { drawLanPulse, drawLanStomp } from "../src/game/lan-pulse";
import type { ScriptApi } from "../src/game/script-api";
import { newGame } from "../src/game/state";
import * as timelineArt from "../src/game/timeline-art";

function unexpected(): never {
  throw new Error("Acción inesperada durante la presentación");
}

test("V34: el grupo faces añade un busto original 32x32 de Gran Troll sin quitar los retratos existentes", () => {
  const faces = buildFacesGroup();
  const ids = faces.sprites.map((s) => s.id);
  expect(ids).toContain("novato");
  expect(ids).toContain("mystee");
  expect(ids).toContain(TROLL_FACE_ID);
  expect(new Set(ids).size).toBe(ids.length);

  const troll = faces.sprites.find((s) => s.id === TROLL_FACE_ID);
  expect(troll).toBeDefined();
  if (!troll) return;
  expect(troll.group).toBe("faces");
  expect(troll.width).toBe(32);
  expect(troll.height).toBe(32);
  expect(troll.output).toBe("png");
  expect(troll.palette).toEqual(GRAN_TROLL.palette);
  expect(troll.palette.length).toBeLessThanOrEqual(16);
  validateSprite(troll);

  const cel = troll.frames[0]?.cels[troll.layers[0] ?? ""];
  expect(cel).toBeDefined();
  const used = new Set(cel ? [...cel.px].filter((v) => v !== 0) : []);
  expect(used.size).toBeGreaterThan(6);
  expect(JSON.stringify(troll)).toEqual(JSON.stringify(buildTrollFace()));
});

test("V34: Gran Troll usa el busto en el diálogo y la presentación conserva pisotón y cabecera", async () => {
  expect(speaker("gran-troll")).toEqual({
    name: "Gran Troll",
    face: TROLL_FACE_ID,
    color: "#ff9060",
  });
  expect(mapDef("lan").ground).toHaveLength(20);
  const lan = mapDef("lan");
  const boss = lan.spawns.find((spawn) => spawn.show === "gran-troll");
  if (!boss?.before) throw new Error("Falta la presentación del Gran Troll");
  expect(boss.encounter).toEqual({ enemies: ["gran-troll"], boss: true });
  expect(lan.legend[lan.ground[boss.y]?.[boss.x] ?? ""]?.tile).toBe("stage");

  const events: (string | null)[] = [];
  const texts: string[] = [];
  const api: ScriptApi = {
    state: newGame(),
    choose: unexpected,
    fadeOut: unexpected,
    fadeIn: unexpected,
    flash: unexpected,
    music: unexpected,
    sfx: unexpected,
    flag: unexpected,
    setFlag: unexpected,
    join: unexpected,
    give: unexpected,
    battle: unexpected,
    warp: unexpected,
    npcWalk: unexpected,
    npcFace: unexpected,
    npcShow: unexpected,
    npcPlace: unexpected,
    playerWalk: unexpected,
    playerFace: unexpected,
    healParty: unexpected,
    shop: unexpected,
    saveMenu: unexpected,
    ending: unexpected,
    shake() {
      events.push("shake");
    },
    async wait() {
      events.push("wait");
    },
    async say(who, text) {
      events.push(who);
      texts.push(text);
      if (who === null) expect(text).toContain("CRT");
      expect(text).not.toContain("Gran Troll:");
      await Bun.sleep(0);
      events.push("cerrado");
    },
  };
  await boss.before(api);
  expect(events).toEqual([
    "shake",
    "wait",
    null,
    "cerrado",
    "gran-troll",
    "cerrado",
    "tute07011988",
    "cerrado",
    "gran-troll",
    "cerrado",
  ]);
  expect(texts[0]).toMatch(/CRT.*(parpade|hilo)/);
});

type ImageCall = { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number };
type TextCall = { text: string; x: number; y: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value && "createLinearGradient" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function makeRecorder(): {
  ctx: CanvasRenderingContext2D;
  images: ImageCall[];
  texts: TextCall[];
} {
  let fillStyle: unknown = "#000000";
  const images: ImageCall[] = [];
  const texts: TextCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {},
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
    drawImage(
      _image: unknown,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
    ) {
      images.push({ sx, sy, sw, sh, dx, dy });
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto inválido");
  return { ctx, images, texts };
}

test("V34: el busto cabe en el cuadro y el texto largo se pagina sin salirse", () => {
  const { ctx, images, texts } = makeRecorder();
  const image = { width: 32, height: 32 };
  if (!isImage(image)) throw new Error("Imagen inválida");
  const spy = spyOn(assets, "getImage").mockReturnValue(image);
  const previous = game.state;
  try {
    game.state = newGame();
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    const long = "¿Venís a darme la razón? Este hilo es MÍO. Lo abrí yo, lo bumpeo yo.";
    void say("gran-troll", long);
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió el diálogo");
    scene.update(10);
    scene.draw(ctx);
    expect(images).toEqual([{ sx: 0, sy: 0, sw: 32, sh: 32, dx: 12, dy: 164 }]);
    expect(texts.some((t) => t.text === "Gran Troll")).toBe(true);
    const body = texts.filter((t) => t.y > 162 && t.color === "#f8f8f8");
    expect(body.length).toBeGreaterThan(0);
    expect(body.length).toBeLessThanOrEqual(3);
    for (const line of body) {
      expect(line.x).toBe(48);
      expect(line.x + measureText(line.text)).toBeLessThanOrEqual(234);
      expect(line.y + LINE_H).toBeLessThanOrEqual(220);
    }
    expect(texts.some((t) => t.text === "v")).toBe(true);
  } finally {
    spy.mockRestore();
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    game.state = previous;
  }
});

type Paint = { x: number; y: number; w: number; h: number; color: string };

function isPaintContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value;
}

function paintRecorder(): {
  ctx: CanvasRenderingContext2D;
  paints: Paint[];
} {
  const paints: Paint[] = [];
  let fillStyle: unknown = "#000000";
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      paints.push({ x, y, w, h, color: String(fillStyle) });
    },
  };
  if (!isPaintContext(ctx)) throw new Error("Contexto inválido");
  return { ctx, paints };
}

const LAN = mapDef("lan");
const T = tiles.TILE;
const PC07 = { tx: 10, ty: 12 };

function monitors(map: typeof LAN, cx = 0, cy = 0) {
  const out: { tx: number; ty: number; left: number; top: number }[] = [];
  for (let ty = Math.floor(cy / T); ty * T < cy + SCREEN_H; ty++) {
    const row = map.ground[ty] ?? "";
    for (let tx = Math.floor(cx / T); tx * T < cx + SCREEN_W; tx++) {
      if (row[tx] === "P") out.push({ tx, ty, left: tx * T - cx, top: ty * T - cy });
    }
  }
  return out;
}

function inMonitor(paint: Paint, m: { left: number; top: number }): boolean {
  return paint.x >= m.left && paint.x < m.left + T && paint.y >= m.top && paint.y < m.top + T;
}

function monPaints(paints: Paint[], m: { left: number; top: number }): Paint[] {
  return paints
    .filter((p) => inMonitor(p, m))
    .map((p) => ({ ...p, x: p.x - m.left, y: p.y - m.top }))
    .toSorted((a, b) => a.y - b.y || a.x - b.x);
}

test("V34: el pisotón enciende la misma reacción local en todos los CRT visibles salvo el PC 07", () => {
  const state = newGame();
  const before = structuredClone(state);
  const rng = spyOn(Math, "random");
  try {
    for (const t of [0, 0.4, 0.45, 1.2]) {
      const base = paintRecorder();
      drawLanPulse(base.ctx, LAN, state, 0, 0, t);
      const hit = paintRecorder();
      drawLanPulse(hit.ctx, LAN, state, 0, 0, t);
      expect(drawLanStomp(hit.ctx, LAN, state, 0, 0, t, 0.2)).toBe(true);

      for (const paint of hit.paints) {
        expect(paint.w).toBe(1);
        expect(paint.h).toBe(1);
        expect(paint.x).toBeGreaterThanOrEqual(0);
        expect(paint.y).toBeGreaterThanOrEqual(0);
        expect(paint.x).toBeLessThan(SCREEN_W);
        expect(paint.y).toBeLessThan(SCREEN_H);
        expect(monitors(LAN).some((m) => inMonitor(paint, m))).toBe(true);
      }
      for (const m of monitors(LAN)) {
        const pc07 = m.tx === PC07.tx && m.ty === PC07.ty;
        const a = monPaints(base.paints, m);
        const b = monPaints(hit.paints, m);
        if (pc07) {
          expect(b).toEqual(a);
        } else {
          expect(b).not.toEqual(a);
          const led = b.filter((p) => p.x === 12 && p.y === 7).at(-1);
          expect(led).toBeDefined();
          expect(led?.color).toBe(Math.floor(t * 20) % 2 === 0 ? "#f0f0f8" : "#58e8a8");
        }
      }
    }
    expect(rng).not.toHaveBeenCalled();
    expect(state).toEqual(before);
    const none = paintRecorder();
    expect(drawLanStomp(none.ctx, mapDef("plaza"), state, 0, 0, 0, 0.2)).toBe(false);
    expect(drawLanStomp(none.ctx, LAN, state, 0, 0, 0, 0)).toBe(false);
    expect(none.paints).toHaveLength(0);
  } finally {
    rng.mockRestore();
  }
});

test("V34: con movimiento reducido la reacción es un cuadro fijo y también respeta el PC 07", () => {
  const state = newGame();
  state.settings.reducedMotion = true;
  const base = paintRecorder();
  drawLanPulse(base.ctx, mapDef("lan"), state, 0, 0, 0.4);
  const a = paintRecorder();
  const b = paintRecorder();
  drawLanPulse(a.ctx, LAN, state, 0, 0, 0.4);
  drawLanStomp(a.ctx, LAN, state, 0, 0, 0.4, 0.2);
  drawLanPulse(b.ctx, LAN, state, 0, 0, 2.7);
  drawLanStomp(b.ctx, LAN, state, 0, 0, 2.7, 0.05);
  expect(a.paints).toEqual(b.paints);
  expect(a.paints).not.toEqual(base.paints);
  const pc07 = monitors(LAN).find((m) => m.tx === PC07.tx && m.ty === PC07.ty);
  if (!pc07) throw new Error("Falta el PC 07 visible");
  expect(monPaints(a.paints, pc07)).toEqual(monPaints(base.paints, pc07));
});

test("V34: FieldScene activa la reacción solo durante el pisotón del Gran Troll en LAN sin cambiar tiempos", async () => {
  const previousState = game.state;
  const previousTime = game.time;
  const previousShake = game.shake;
  const load = spyOn(tiles, "loadTileset").mockResolvedValue({
    id: mapDef("lan").tileset,
    image: null,
    size: T,
    columns: 16,
    tiles: new Map(),
  });
  const tile = spyOn(tiles, "drawTile").mockImplementation(() => {});
  const timeline = spyOn(timelineArt, "drawTimeline").mockImplementation(() => {});
  const scenery = spyOn(timelineArt, "drawScenery").mockImplementation(() => {});
  try {
    const state = newGame();
    state.settings.reducedMotion = false;
    game.state = state;
    game.time = 0.4;
    game.shake = 0;
    const scene = new FieldScene();
    await scene["load"]({ map: "lan", x: 1, y: 1, dir: "down" });
    const calm = paintRecorder();
    scene["drawWorld"](calm.ctx, { actors: false });
    expect(scene["lanStompRemaining"]).toBe(0);

    scene.shake(0.2);
    expect(game.shake).toBeCloseTo(0.2);
    expect(scene["lanStompRemaining"]).toBeCloseTo(0.2);
    const hit = paintRecorder();
    scene["drawWorld"](hit.ctx, { actors: false });
    expect(hit.paints.length).toBeGreaterThan(calm.paints.length);
    for (const m of monitors(LAN)) {
      const pc07 = m.tx === PC07.tx && m.ty === PC07.ty;
      const a = monPaints(calm.paints, m);
      const b = monPaints(hit.paints, m);
      if (pc07) expect(b).toEqual(a);
      else expect(b.some((p) => p.x === 12 && p.y === 7 && p.color === "#f0f0f8")).toBe(true);
    }

    scene.update(0.1);
    expect(scene["lanStompRemaining"]).toBeCloseTo(0.1);
    scene.update(0.11);
    expect(scene["lanStompRemaining"]).toBe(0);
    const after = paintRecorder();
    scene["drawWorld"](after.ctx, { actors: false });
    expect(after.paints).toEqual(calm.paints);

    state.settings.reducedMotion = true;
    game.shake = 0;
    scene.shake(0.2);
    expect(game.shake).toBe(0);
    expect(scene["lanStompRemaining"]).toBeCloseTo(0.2);
    const stillA = paintRecorder();
    const stillB = paintRecorder();
    game.time = 0.4;
    scene["drawWorld"](stillA.ctx, { actors: false });
    game.time = 2.7;
    scene["drawWorld"](stillB.ctx, { actors: false });
    expect(stillA.paints).toEqual(stillB.paints);
    expect(stillA.paints).not.toEqual(calm.paints);
  } finally {
    load.mockRestore();
    tile.mockRestore();
    timeline.mockRestore();
    scenery.mockRestore();
    game.state = previousState;
    game.time = previousTime;
    game.shake = previousShake;
  }
});
