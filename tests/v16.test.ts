import { afterEach, expect, spyOn, test } from "bun:test";
import { CHARACTERS } from "../art/src/chars/index";
import { FACE_TEMPLATE } from "../art/src/chars/face-template";
import { CHAR_KEY } from "../art/src/chars/key";
import type { CharDef, FacePart } from "../art/src/types";
import { Canvas, parseGrid } from "../scripts/art/canvas";
import {
  FACE_EXPRESSIONS as ART_EXPRESSIONS,
  buildFaceSprites,
  type FaceExpression,
} from "../scripts/art/faces";
import { validateSprite, type SpriteSpec } from "../scripts/art/sprite";
import * as assets from "../src/engine/assets";
import { choose, say } from "../src/game/dialogue";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import {
  FACE_EXPRESSIONS as RUNTIME_EXPRESSIONS,
  faceRow,
  withFaceExpression,
  type ScriptApi,
} from "../src/game/script-api";

type ImageCall = { sx: number; sy: number; sw: number; sh: number };
type TextCall = { text: string; x: number; y: number; color: string };

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillText" in value && "drawImage" in value && "createLinearGradient" in value;
}

function isImage(value: object): value is HTMLImageElement {
  return "width" in value && "height" in value;
}

function makeImage(height: number): HTMLImageElement {
  const image = { width: 32, height };
  if (!isImage(image)) throw new Error("Imagen de prueba inválida");
  return image;
}

function makeCtx(): { ctx: CanvasRenderingContext2D; texts: TextCall[]; images: ImageCall[] } {
  let fillStyle: unknown = "#000000";
  const texts: TextCall[] = [];
  const images: ImageCall[] = [];
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: unknown) {
      fillStyle = value;
    },
    font: "",
    textBaseline: "",
    globalAlpha: 1,
    strokeStyle: "",
    lineWidth: 1,
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect() {},
    strokeRect() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, color: String(fillStyle) });
    },
    drawImage(
      _image: HTMLImageElement,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      _dx: number,
      _dy: number,
      _dw: number,
      _dh: number,
    ) {
      images.push({ sx, sy, sw, sh });
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
  if (!isContext(ctx)) throw new Error("Contexto de prueba inválido");
  return { ctx, texts, images };
}

const originalImage = assets.getImage;
const originalState = game.state;

afterEach(() => {
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  game.state = originalState;
});

function openDialogue(
  who: string | null,
  text: string,
  expression?: FaceExpression,
  imageHeight = 96,
): { texts: TextCall[]; images: ImageCall[] } {
  const spy = spyOn(assets, "getImage").mockReturnValue(makeImage(imageHeight));
  try {
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    void say(who, text, expression);
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió el diálogo");
    scene.update(10);
    const rec = makeCtx();
    scene.draw(rec.ctx);
    return { texts: rec.texts, images: rec.images };
  } finally {
    spy.mockRestore();
    expect(assets.getImage).toBe(originalImage);
  }
}

const PHRASE = "¿Viste el mensaje de la cola del servidor? Lleva toda la noche esperando.";
const EXPRESSIVE_IDS = [
  "novato",
  "stiles",
  "tute07011988",
  "don_verde",
  "cryoned",
  "mystee",
  "xboss",
];

test("V16: los siete retratos del reparto exportan un atlas vertical 32x32 por expresión con neutro arriba", () => {
  const sprites = buildFaceSprites();
  expect(ART_EXPRESSIONS).toEqual(["neutral", "preocupacion", "alegria"]);
  expect(ART_EXPRESSIONS).toEqual([...RUNTIME_EXPRESSIONS]);
  for (const s of sprites) expect(() => validateSprite(s)).not.toThrow();
  for (const id of EXPRESSIVE_IDS) {
    const s = sprites.find((item) => item.id === id);
    if (!s) throw new Error(`Falta el retrato ${id}`);
    expect(s.width).toBe(32);
    expect(s.height).toBe(96);
    expect(s.frames).toHaveLength(1);
    expect(s.output).toBe("png");
    expect(s.layers).toEqual(["back", "face", "hair", "expr", "acc"]);
    for (const cel of Object.values(s.frames[0]?.cels ?? {})) {
      expect(cel.width).toBe(32);
      expect(cel.height).toBe(96);
    }
  }
  const plain = sprites.filter((s) => !EXPRESSIVE_IDS.includes(s.id));
  expect(plain.length).toBeGreaterThan(0);
  for (const s of plain) {
    expect(s.width).toBe(32);
    expect(s.height).toBe(32);
    expect(s.frames).toHaveLength(1);
    expect(s.layers).toEqual(["back", "face", "hair", "acc"]);
  }
});

function faceLayer(): Canvas {
  return new Canvas(32, 32);
}

function drawFaceParts(c: Canvas, parts: readonly FacePart[] | undefined): void {
  for (const p of parts ?? []) c.draw(parseGrid(p.grid, CHAR_KEY), { at: p.at ?? [0, 0] });
}

function oldNeutral(def: CharDef): Uint8Array {
  if (!def.face) throw new Error(`Falta face en ${def.id}`);
  const back = faceLayer();
  drawFaceParts(back, def.face.back);
  const face = faceLayer();
  face.draw(parseGrid(FACE_TEMPLATE, CHAR_KEY));
  const hair = faceLayer();
  drawFaceParts(hair, [{ grid: def.face.hair }]);
  const acc = faceLayer();
  drawFaceParts(acc, def.face.acc);
  const out = new Uint8Array(32 * 32);
  for (const c of [back, face, hair, acc]) {
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) if (c.get([x, y]) !== 0) out[y * 32 + x] = c.get([x, y]);
    }
  }
  return out;
}

function band(sprite: SpriteSpec, row: number): Uint8Array {
  const out = new Uint8Array(32 * 32);
  for (const name of sprite.layers) {
    const cel = sprite.frames[0]?.cels[name];
    if (!cel) continue;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const v = cel.get([x, y + row * 32]);
        if (v !== 0) out[y * 32 + x] = v;
      }
    }
  }
  return out;
}

test("V16: la fila neutra del atlas conserva píxel a píxel el retrato anterior", () => {
  const sprites = buildFaceSprites();
  for (const id of EXPRESSIVE_IDS) {
    const def = CHARACTERS.find((item) => item.id === id);
    const sprite = sprites.find((item) => item.id === id);
    if (!def || !sprite) throw new Error(`Falta ${id}`);
    const neutral = band(sprite, 0);
    expect(Array.from(neutral)).toEqual(Array.from(oldNeutral(def)));
    const expr = sprite.frames[0]?.cels["expr"];
    expect(expr).toBeDefined();
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) expect(expr?.get([x, y])).toBe(0);
    }
  }
});

test("V16: neutro, preocupación y alegría son legibles y no tocan fuera de ojos, cejas y boca", () => {
  const sprites = buildFaceSprites();
  for (const id of EXPRESSIVE_IDS) {
    const sprite = sprites.find((item) => item.id === id);
    if (!sprite) throw new Error(`Falta ${id}`);
    const bands = ART_EXPRESSIONS.map((_, row) => band(sprite, row));
    const [neutral, worry, joy] = bands;
    if (!neutral || !worry || !joy) throw new Error("Faltan bandas");
    for (const [name, other] of [
      ["preocupacion", worry],
      ["alegria", joy],
    ] as const) {
      let diff = 0;
      let features = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          if (neutral[y * 32 + x] === other[y * 32 + x]) continue;
          diff++;
          expect(x >= 10 && x <= 22 && y >= 14 && y <= 24).toBe(true);
          if ((y >= 14 && y <= 19) || (y >= 22 && y <= 24)) features++;
        }
      }
      expect(diff, `${id}/${name}`).toBeGreaterThanOrEqual(8);
      expect(features, `${id}/${name}`).toBeGreaterThanOrEqual(4);
    }
    expect(Array.from(worry)).not.toEqual(Array.from(joy));
    if (id === "novato" || id === "mystee") {
      // La alegría cierra los ojos en arcos; la preocupación solo añade cejas y frunces la boca.
      expect(joy[17 * 32 + 11]).not.toBe(neutral[17 * 32 + 11]);
      expect(worry[14 * 32 + 13]).toBe(1);
      expect(worry[24 * 32 + 12]).toBe(1);
    }
  }
});

test("V16: la misma frase dibuja la fila de cada expresión sin mover el texto", () => {
  for (const id of EXPRESSIVE_IDS) {
    const rowLayouts: TextCall[][] = [];
    for (const expression of RUNTIME_EXPRESSIONS) {
      const rec = openDialogue(id, PHRASE, expression);
      expect(rec.images).toHaveLength(1);
      expect(rec.images[0]).toEqual({ sx: 0, sy: faceRow(expression) * 32, sw: 32, sh: 32 });
      rowLayouts.push(rec.texts);
    }
    expect(rowLayouts[0]?.length).toBeGreaterThan(0);
    expect(rowLayouts[1]).toEqual(rowLayouts[0]);
    expect(rowLayouts[2]).toEqual(rowLayouts[0]);
  }
});

test("V16: el sufijo @expresion y elegir con expresión funcionan a través de FieldScene", () => {
  const spy = spyOn(assets, "getImage").mockReturnValue(makeImage(96));
  try {
    const field = new FieldScene();
    const api: ScriptApi = field;
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    void api.say(withFaceExpression("novato", "preocupacion"), PHRASE);
    const first = game.stack.top;
    if (!first) throw new Error("No se abrió el diálogo de say");
    first.update(10);
    const recSay = makeCtx();
    first.draw(recSay.ctx);
    expect(recSay.images[0]?.sy).toBe(32);

    const chooseWith = (expression?: FaceExpression): TextCall[] => {
      game.stack.reset({ transparent: true, update() {}, draw() {} });
      void api.choose({
        who: "mystee",
        text: PHRASE,
        choices: ["Sí", "No"],
        ...(expression === undefined ? {} : { expression }),
      });
      const scene = game.stack.top;
      if (!scene) throw new Error("No se abrió el diálogo de choose");
      scene.update(10);
      const rec = makeCtx();
      scene.draw(rec.ctx);
      expect(rec.images[0]?.sy).toBe(expression === "alegria" ? 64 : 0);
      return rec.texts;
    };
    expect(chooseWith("alegria")).toEqual(chooseWith(undefined));
  } finally {
    spy.mockRestore();
  }
});

test("V16: un personaje sin variantes sigue viéndose con el retrato neutro", () => {
  for (const id of ["viejo-mod", "kabraxis"]) {
    for (const expression of RUNTIME_EXPRESSIONS) {
      const rec = openDialogue(id, PHRASE, expression, 32);
      expect(rec.images).toHaveLength(1);
      expect(rec.images[0]?.sy).toBe(0);
      expect(rec.texts.length).toBeGreaterThan(0);
    }
  }
  const rec = openDialogue("viejo-mod", PHRASE, undefined, 96);
  expect(rec.images[0]?.sy).toBe(0);
  const unknown = openDialogue("novato@desconocida", PHRASE, undefined, 96);
  expect(unknown.images[0]?.sy).toBe(0);
  expect(openDialogue("novato", PHRASE, "alegria", 32).images[0]?.sy).toBe(0);
});

test("V16: elegir sin expresión mantiene neutro y la API directa de diálogo", async () => {
  const spy = spyOn(assets, "getImage").mockReturnValue(makeImage(96));
  try {
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    const picked = choose({ who: "novato", text: PHRASE, choices: ["Uno", "Dos"] });
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió el diálogo");
    scene.update(10);
    const rec = makeCtx();
    scene.draw(rec.ctx);
    expect(rec.images[0]?.sy).toBe(0);
    expect(typeof picked.then).toBe("function");
  } finally {
    spy.mockRestore();
  }
});
