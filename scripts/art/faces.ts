import { CHARACTERS } from "../../art/src/chars/index";
import { FACE_TEMPLATE } from "../../art/src/chars/face-template";
import { CHAR_KEY } from "../../art/src/chars/key";
import { mysteeFarewell, tuteDoubt } from "../../art/src/faces/acting";
import type { CharDef, FaceDef, FacePart } from "../../art/src/types";
import { Canvas, parseGrid } from "./canvas";
import type { SpriteSpec } from "./sprite";

/** Vertical atlas order: the neutral portrait stays at the top (row 0). */
export const FACE_EXPRESSIONS = ["neutral", "preocupacion", "alegria"] as const;
export type FaceExpression = (typeof FACE_EXPRESSIONS)[number];

const DEFAULT_LAYERS = ["back", "face", "hair", "acc"] as const;
const EXPRESSION_LAYERS = ["back", "face", "hair", "expr", "acc"] as const;

const ERASE_EYE_LEFT: FacePart = { grid: ["1111", "1111", "1111", "1111"], at: [11, 16] };
const ERASE_EYE_RIGHT: FacePart = { grid: ["1111", "1111", "1111", "1111"], at: [19, 16] };
const ERASE_MOUTH: FacePart = { grid: ["111111"], at: [13, 23] };

/** Happy closed eyes and a broad open grin with a row of teeth. */
const ALEGRIA: readonly FacePart[] = [
  ERASE_EYE_LEFT,
  ERASE_EYE_RIGHT,
  { grid: ["....", ".oo.", "o..o"], at: [11, 16] },
  { grid: ["....", ".oo.", "o..o"], at: [19, 16] },
  ERASE_MOUTH,
  { grid: ["owwwwwwo", ".o3333o."], at: [12, 22] },
];

/** Raised inner brows and a downturned mouth. */
const PREOCUPACION: readonly FacePart[] = [
  { grid: ["...o", "ooo."], at: [10, 14] },
  { grid: ["o...", ".ooo"], at: [18, 14] },
  ERASE_MOUTH,
  { grid: ["..oooo..", ".o....o.", "o......o"], at: [12, 22] },
];

const VARIANT_PARTS: Readonly<
  Record<string, Partial<Record<FaceExpression, readonly FacePart[]>>>
> = {
  novato: { preocupacion: PREOCUPACION, alegria: ALEGRIA },
  stiles: { preocupacion: PREOCUPACION, alegria: ALEGRIA },
  tute07011988: { preocupacion: tuteDoubt, alegria: ALEGRIA },
  don_verde: { preocupacion: PREOCUPACION, alegria: ALEGRIA },
  cryoned: { preocupacion: PREOCUPACION, alegria: ALEGRIA },
  mystee: { preocupacion: PREOCUPACION, alegria: mysteeFarewell },
  xboss: { preocupacion: PREOCUPACION, alegria: ALEGRIA },
};

function drawParts(c: Canvas, parts: readonly FacePart[] | undefined): void {
  for (const p of parts ?? []) c.draw(parseGrid(p.grid, CHAR_KEY), { at: p.at ?? [0, 0] });
}

function layer(): Canvas {
  return new Canvas(32, 32);
}

function faceFrame(
  def: CharDef,
  face: FaceDef,
  expression: FaceExpression,
): Record<string, Canvas> {
  const back = layer();
  drawParts(back, face.back);
  const base = layer();
  base.draw(parseGrid(FACE_TEMPLATE, CHAR_KEY));
  const hair = layer();
  drawParts(hair, [{ grid: face.hair }]);
  const acc = layer();
  drawParts(acc, face.acc);
  if (!VARIANT_PARTS[def.id]) return { back, face: base, hair, acc };
  const expr = layer();
  drawParts(expr, VARIANT_PARTS[def.id]?.[expression]);
  return { back, face: base, hair, expr, acc };
}

function faceSprite(def: CharDef, face: FaceDef): SpriteSpec {
  const hasVariants = VARIANT_PARTS[def.id] !== undefined;
  const expressions: readonly FaceExpression[] = hasVariants ? FACE_EXPRESSIONS : ["neutral"];
  const layerNames: readonly string[] = hasVariants ? EXPRESSION_LAYERS : DEFAULT_LAYERS;
  const height = 32 * expressions.length;
  const frames = expressions.map((expression) => faceFrame(def, face, expression));
  const cels: Record<string, Canvas> = {};
  for (const name of layerNames) {
    const atlas = new Canvas(32, height);
    frames.forEach((celsFrame, i) => {
      const cel = celsFrame[name];
      if (cel) atlas.draw(cel, { at: [0, i * 32] });
    });
    cels[name] = atlas;
  }
  return {
    group: "faces",
    id: def.id,
    width: 32,
    height,
    palette: def.palette,
    layers: layerNames,
    frames: [{ ms: 100, cels }],
    tags: [],
    output: "png",
  };
}

export function buildFaceSprites(): SpriteSpec[] {
  return CHARACTERS.flatMap((def) => (def.face === undefined ? [] : [faceSprite(def, def.face)]));
}
