import { expect, test } from "bun:test";
import type { Sheet } from "../src/engine/assets";
import { lan } from "../src/data/maps/lan";
import {
  contactShadowRects,
  drawActorRim,
  drawLanContactShadow,
  footContact,
  lanActorLight,
  lanReflectionCacheInfo,
  rimPixels,
} from "../src/game/lan-reflection";
import { newGame } from "../src/game/state";

const TILE = 16;
const heroAt = (tx: number, ty: number) => ({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE });

test("V46: el reflejo del CRT aparece cerca, baja al alejarse y desaparece apagado", () => {
  const state = newGame();
  state.settings.reducedMotion = false;
  const near = lanActorLight(lan, state, heroAt(2, 8), 0);
  const beside = lanActorLight(lan, state, heroAt(1, 8), 0);
  const far = lanActorLight(lan, state, heroAt(12, 8), 0);
  expect(near).toBeDefined();
  expect(beside).toBeDefined();
  expect(far).toBeUndefined();
  expect(near?.alpha ?? 0).toBeGreaterThan(beside?.alpha ?? 0);
  expect(near?.dy ?? 0).toBeLessThan(-0.5);
  // Fuente apagada (ruta cerrada): sin luz ni borde teñido.
  state.flags.timeline = 1;
  expect(lanActorLight(lan, state, heroAt(2, 8), 0)).toBeUndefined();
  // Otros mapas no reciben el reflejo.
  expect(lanActorLight({ ...lan, id: "plaza" }, newGame(), heroAt(2, 8), 0)).toBeUndefined();
});

test("V46: varios CRT juntos no suman brillo y la tinta queda en BGR555", () => {
  const state = newGame();
  state.flags.timeline = 4;
  state.flags.repaired = 1;
  const light = lanActorLight(lan, state, heroAt(3, 8), 0);
  expect(light).toBeDefined();
  if (!light) return;
  expect(light.alpha).toBeLessThanOrEqual(0.35 + 1e-9);
  expect(light.color).toMatch(/^#[0-9a-f]{6}$/);
  for (let i = 1; i < 7; i += 2) {
    expect(parseInt(light.color.slice(i, i + 2), 16) % 8).toBe(0);
  }
});

test("V46: el parpadeo original se congela en movimiento reducido", () => {
  const state = newGame();
  const pose = heroAt(2, 8);
  state.settings.reducedMotion = false;
  expect(lanActorLight(lan, state, pose, 0)).not.toEqual(lanActorLight(lan, state, pose, 1));
  state.settings.reducedMotion = true;
  expect(lanActorLight(lan, state, pose, 0)).toEqual(lanActorLight(lan, state, pose, 1));
});

test("V46: el borde iluminado solo pisa píxeles opacos del lado que mira al CRT", () => {
  const mask = new Uint8Array(5 * 5).fill(1);
  const up = rimPixels(mask, 5, 5, 0, -1);
  expect(up).toHaveLength(5);
  expect(up.every((p) => p.y === 0 && p.weight === 1)).toBe(true);
  const upLeft = rimPixels(mask, 5, 5, -Math.SQRT1_2, -Math.SQRT1_2);
  expect(upLeft.length).toBeGreaterThan(0);
  for (const p of upLeft) {
    expect(mask[p.y * 5 + p.x]).toBe(1);
    expect(p.x === 0 || p.y === 0).toBe(true);
  }
  expect(rimPixels(new Uint8Array(25), 5, 5, -1, 0)).toEqual([]);
});

test("V46: la sombra se ancla al pie apoyado y se refleja al girar", () => {
  const w = 8;
  const h = 6;
  const mask = (pixels: [number, number][]) => {
    const m = new Uint8Array(w * h);
    for (const [x, y] of pixels) m[y * w + x] = 1;
    return m;
  };
  const leftFoot = mask([
    [1, 5],
    [2, 5],
    [5, 4],
  ]);
  const rightFoot = mask([
    [5, 5],
    [6, 5],
    [2, 4],
  ]);
  const a = footContact(leftFoot, w, h);
  const b = footContact(rightFoot, w, h);
  expect(a).toEqual({ left: 1, right: 2, bottom: 5, center: 2, width: 2 });
  expect(b).toEqual({ left: 5, right: 6, bottom: 5, center: 6, width: 2 });
  const mirrored = footContact(leftFoot, w, h, true);
  expect(mirrored?.left).toBe(5);
  expect(mirrored?.right).toBe(6);
  const ra = contactShadowRects(leftFoot, w, h, { x: 40, y: 100, flip: false });
  const rb = contactShadowRects(rightFoot, w, h, { x: 40, y: 100, flip: false });
  expect(ra[0]?.x ?? 0).toBeLessThan(rb[0]?.x ?? 0);
  expect(ra[2]?.y).toBe(100);
  // Mismo pie, sprite volteado: la sombra queda en el mismo sitio.
  const raFlip = contactShadowRects(leftFoot, w, h, { x: 40, y: 100, flip: true });
  const rbFlip = contactShadowRects(rightFoot, w, h, { x: 40, y: 100, flip: true });
  expect(raFlip.map((r) => r.x)).toEqual(rb.map((r) => r.x));
  expect(rbFlip.map((r) => r.x)).toEqual(ra.map((r) => r.x));
  expect(contactShadowRects(new Uint8Array(w * h), w, h, { x: 0, y: 0 })).toEqual([]);
});

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function isSheet(value: object): value is Sheet {
  return "image" in value && "frames" in value && "tags" in value && "durations" in value;
}

function makeMockSheet(mask: ArrayLike<number>, w: number, h: number): Sheet {
  const rawImage: object = { width: w, height: h };
  if (!isImage(rawImage)) throw new Error("imagen de prueba inválida");
  const raw: object = {
    image: rawImage,
    frames: [{ x: 0, y: 0, w, h }],
    durations: [0.1],
    tags: new Map(),
    w,
    h,
  };
  if (!isSheet(raw)) throw new Error("hoja de prueba inválida");
  return raw;
}

function withMockDocument(mask: ArrayLike<number>): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return {
        imageSmoothingEnabled: true,
        drawImage() {},
        getImageData(_x: number, _y: number, w: number, h: number) {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < w * h; i++) data[i * 4 + 3] = mask[i] ? 255 : 0;
          return { data };
        },
      };
    },
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    writable: true,
    value: { createElement: () => canvas },
  });
  return () => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  };
}

type Fill = { x: number; y: number; w: number; h: number; color: string; alpha: number };

function recordingContext(): { ctx: CanvasRenderingContext2D; fills: Fill[] } {
  const fills: Fill[] = [];
  let path: { x: number; y: number; w: number; h: number }[] = [];
  let fillStyle: string = "#000000";
  let globalAlpha = 0.8;
  const raw: object = {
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
    beginPath() {
      path = [];
    },
    rect(x: number, y: number, w: number, h: number) {
      path.push({ x, y, w, h });
    },
    fill() {
      for (const r of path) fills.push({ ...r, color: fillStyle, alpha: globalAlpha });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ x, y, w, h, color: fillStyle, alpha: globalAlpha });
    },
    fillText() {},
    drawImage() {},
  };
  if (!isContext(raw)) throw new Error("contexto de prueba inválido");
  return { ctx: raw, fills };
}

const RIM_TEST_ROWS = ["..####..", ".######.", "########", "########", "########", ".##..##."];
const RIM_TEST_MASK = new Uint8Array(RIM_TEST_ROWS.join("").length);
for (let y = 0; y < RIM_TEST_ROWS.length; y++) {
  for (let x = 0; x < 8; x++) {
    if (RIM_TEST_ROWS[y]?.[x] === "#") RIM_TEST_MASK[y * 8 + x] = 1;
  }
}

test("V46: la caché de bordes es finita por dirección y conserva cada píxel", () => {
  const restore = withMockDocument(RIM_TEST_MASK);
  try {
    const sheet = makeMockSheet(RIM_TEST_MASK, 8, 6);
    const { ctx, fills } = recordingContext();
    const directions: [number, number][] = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
      [0.7, -0.7],
      [-0.7, -0.7],
      [0.72, 0.69],
      [-0.5, 0.86],
      [0.99, 0.12],
      [0.1, -0.99],
      [-0.1, 0.1],
    ];
    for (const [dx, dy] of directions) {
      for (const flip of [false, true]) {
        fills.length = 0;
        drawActorRim(ctx, sheet, 0, {
          x: 32,
          y: 40,
          flip,
          alpha: 0.8,
          light: { dx, dy, color: "#58e8a8", alpha: 0.5 },
        });
        expect(ctx.fillStyle).toBe("#000000");
        expect(ctx.globalAlpha).toBe(0.8);
        const expected = new Map<string, number>();
        for (const p of rimPixels(RIM_TEST_MASK, 8, 6, flip ? -dx : dx, dy)) {
          const left = Math.round(32 - 8 / 2);
          const px = left + (flip ? 8 - 1 - p.x : p.x);
          expected.set(`${px},${Math.round(40 - 6) + p.y}`, Math.min(1, 0.5 * 0.8 * p.weight));
        }
        const painted = new Map<string, number>();
        for (const f of fills) {
          expect(f.color).toBe("#58e8a8");
          for (let yy = f.y; yy < f.y + f.h; yy++) {
            for (let xx = f.x; xx < f.x + f.w; xx++) {
              const key = `${xx},${yy}`;
              expect(painted.has(key)).toBe(false);
              painted.set(key, f.alpha);
            }
          }
        }
        expect(painted.size).toBe(expected.size);
        for (const [key, alpha] of expected) {
          expect(painted.has(key)).toBe(true);
          expect(painted.get(key) ?? -1).toBeCloseTo(alpha, 12);
        }
      }
    }
    const before = lanReflectionCacheInfo();
    for (let i = 0; i < 120; i++) {
      const dx = Math.sin(i * 1.7);
      const dy = Math.cos(i * 2.3);
      drawActorRim(ctx, sheet, 0, {
        x: 32,
        y: 40,
        light: { dx, dy, color: "#58e8a8", alpha: 0.4 },
      });
    }
    const after = lanReflectionCacheInfo();
    expect(after.frames - before.frames).toBe(0);
    expect(after.rims - before.rims).toBe(0);
  } finally {
    restore();
  }
});

test("V46: la primera dirección de cada signo crea como máximo 8 entradas", () => {
  const restore = withMockDocument(RIM_TEST_MASK);
  try {
    const sheet = makeMockSheet(RIM_TEST_MASK, 8, 6);
    const { ctx } = recordingContext();
    const before = lanReflectionCacheInfo();
    for (let i = 0; i < 160; i++) {
      const angle = (i / 160) * Math.PI * 2;
      drawActorRim(ctx, sheet, 0, {
        x: 32,
        y: 40,
        light: { dx: Math.cos(angle), dy: Math.sin(angle), color: "#58e8a8", alpha: 0.4 },
      });
    }
    const after = lanReflectionCacheInfo();
    expect(after.frames - before.frames).toBe(1);
    expect(after.masks - before.masks).toBe(1);
    expect(after.rims - before.rims).toBe(8);
    for (let i = 0; i < 40; i++) {
      const angle = i * 0.37;
      drawActorRim(ctx, sheet, 0, {
        x: 32,
        y: 40,
        light: { dx: Math.cos(angle), dy: Math.sin(angle), color: "#58e8a8", alpha: 0.4 },
      });
    }
    expect(lanReflectionCacheInfo().rims - after.rims).toBe(0);
  } finally {
    restore();
  }
});

test("V46: la sombra cacheada emite los mismos rectángulos anclados y reflejados", () => {
  const footMask = new Uint8Array(8 * 6);
  for (const [x, y] of [
    [1, 5],
    [2, 5],
    [5, 4],
    [5, 5],
    [6, 5],
  ] as const) {
    footMask[y * 8 + x] = 1;
  }
  const restore = withMockDocument(footMask);
  try {
    const sheet = makeMockSheet(footMask, 8, 6);
    const before = lanReflectionCacheInfo();
    for (const flip of [false, true]) {
      for (const [x, y] of [
        [40, 100],
        [41.3, 100.7],
      ] as const) {
        const { ctx, fills } = recordingContext();
        expect(drawLanContactShadow(ctx, { sheet, frame: 0, x, y, flip })).toBe(true);
        const expected = contactShadowRects(footMask, 8, 6, { x, y, flip });
        expect(fills.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h }))).toEqual(expected);
        expect(fills.every((f) => f.color === "rgba(16, 8, 24, 0.3)" && f.alpha === 0.8)).toBe(
          true,
        );
        expect(ctx.fillStyle).toBe("#000000");
        expect(ctx.globalAlpha).toBe(0.8);
      }
    }
    const after = lanReflectionCacheInfo();
    expect(after.frames - before.frames).toBe(1);
    expect(after.masks - before.masks).toBe(1);
    expect(after.feet - before.feet).toBe(1);
    const { ctx } = recordingContext();
    for (let i = 0; i < 30; i++) {
      expect(drawLanContactShadow(ctx, { sheet, frame: 0, x: i, y: i, flip: i % 2 === 0 })).toBe(
        true,
      );
    }
    expect(lanReflectionCacheInfo().feet - after.feet).toBe(0);
  } finally {
    restore();
  }
});

test("V46: sin máscara de imagen la sombra nueva no se dibuja y no toca otros mapas", () => {
  const state = newGame();
  expect(lanActorLight(lan, state, heroAt(2, 15), 0)).toBeDefined();
  expect(footContact(new Uint8Array(16), 4, 4)).toBeNull();
  const rawCtx: object = { fillStyle: "#000000", fillRect() {}, fillText() {}, drawImage() {} };
  if (!isContext(rawCtx)) throw new Error("contexto de prueba inválido");
  const rawImage: object = { width: 4, height: 4 };
  if (!isImage(rawImage)) throw new Error("imagen de prueba inválida");
  expect(
    drawLanContactShadow(rawCtx, {
      sheet: {
        image: rawImage,
        frames: [{ x: 0, y: 0, w: 4, h: 4 }],
        durations: [],
        tags: new Map(),
        w: 4,
        h: 4,
      },
      frame: 0,
      x: 0,
      y: 0,
    }),
  ).toBe(false);
});
