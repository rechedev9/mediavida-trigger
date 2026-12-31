import { expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import {
  contactShadowRects,
  drawLanContactShadow,
  footContact,
  lanActorLight,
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
