import { afterEach, expect, spyOn, test } from "bun:test";
import { buildFaceSprites } from "../scripts/art/faces";
import type { SpriteSpec } from "../scripts/art/sprite";
import { futuro } from "../src/data/maps/futuro";
import { lan } from "../src/data/maps/lan";
import { oro } from "../src/data/maps/oro";
import { plaza } from "../src/data/maps/plaza";
import { decide, terminal } from "../src/data/timeline";
import * as assets from "../src/engine/assets";
import { say } from "../src/game/dialogue";
import { game } from "../src/game/game";
import {
  faceRow,
  parseSpeakerRef,
  type FaceExpression,
  type ScriptApi,
} from "../src/game/script-api";
import { newGame } from "../src/game/state";

const EXPRESSIVE_IDS = [
  "novato",
  "stiles",
  "tute07011988",
  "don_verde",
  "cryoned",
  "mystee",
  "xboss",
];

type Spoken = { who: string | null; text: string };
type ChoiceCall = {
  who: string | null;
  text: string;
  choices: string[];
  expression?: FaceExpression;
};
type TextCall = { text: string; x: number; y: number; color: string };
type ImageCall = { sx: number; sy: number; sw: number; sh: number };

const noop = () => {};
const done = async () => {};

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

function scriptApi(
  initialFlags: Record<string, number> = {},
  answer: (o: ChoiceCall) => number = () => 0,
): { api: ScriptApi; said: Spoken[]; choices: ChoiceCall[] } {
  const said: Spoken[] = [];
  const choices: ChoiceCall[] = [];
  const state = newGame();
  state.flags = { ...initialFlags };
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      said.push({ who, text });
    },
    choose: async (o) => {
      choices.push(o);
      return answer(o);
    },
    wait: done,
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: done,
    give: done,
    battle: async () => true,
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: noop,
    shop: done,
    saveMenu: done,
    ending: done,
  };
  return { api, said, choices };
}

function playerExpressions(calls: Spoken[]): FaceExpression[] {
  return calls
    .filter((call) => call.who && EXPRESSIVE_IDS.includes(parseSpeakerRef(call.who).id ?? ""))
    .map((call) => parseSpeakerRef(call.who).expression);
}

function hasIntentionalChange(calls: Spoken[]): boolean {
  const expressions = playerExpressions(calls);
  return expressions.includes("preocupacion") || expressions.includes("alegria")
    ? new Set(expressions).size >= 2
    : false;
}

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dialoguePages(scene: object): string[][] {
  const raw: unknown = scene;
  if (!isRecord(raw) || !Array.isArray(raw.pages)) throw new Error("Sin páginas en el diálogo");
  const pages: string[][] = [];
  for (const page of raw.pages) {
    if (!Array.isArray(page)) throw new Error("Página inválida");
    const lines: string[] = [];
    for (const line of page) {
      if (typeof line !== "string") throw new Error("Línea inválida");
      lines.push(line);
    }
    pages.push(lines);
  }
  return pages;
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
    drawImage(_image: HTMLImageElement, sx: number, sy: number, sw: number, sh: number) {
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

type RenderedDialogue = {
  pages: string[][];
  texts: TextCall[];
  images: ImageCall[];
};

function renderDialogue(who: string | null, text: string): RenderedDialogue {
  const spy = spyOn(assets, "getImage").mockReturnValue(makeImage(96));
  try {
    game.stack.reset({ transparent: true, update() {}, draw() {} });
    void say(who, text);
    const scene = game.stack.top;
    if (!scene) throw new Error("No se abrió el diálogo");
    scene.update(0.25);
    const rec = makeCtx();
    scene.draw(rec.ctx);
    return {
      pages: dialoguePages(scene),
      texts: rec.texts,
      images: rec.images,
    };
  } finally {
    spy.mockRestore();
  }
}

const originalState = game.state;

afterEach(() => {
  game.stack.reset({ transparent: true, update() {}, draw() {} });
  game.state = originalState;
});

test("V17: los siete del reparto tienen neutro y dos variantes visibles dentro de cejas, ojos y boca", () => {
  const sprites = buildFaceSprites();
  for (const id of EXPRESSIVE_IDS) {
    const sprite = sprites.find((item) => item.id === id);
    if (!sprite) throw new Error(`Falta el retrato ${id}`);
    expect(sprite.height).toBe(96);
    expect(sprite.layers).toContain("expr");
    const [neutral, worry, joy] = [0, 1, 2].map((row) => band(sprite, row));
    if (!neutral || !worry || !joy) throw new Error(`Faltan bandas en ${id}`);
    for (const [name, other] of [
      ["preocupacion", worry],
      ["alegria", joy],
    ] as const) {
      let diff = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          if (neutral[y * 32 + x] === other[y * 32 + x]) continue;
          diff++;
          expect(x >= 10 && x <= 22 && y >= 14 && y <= 24).toBe(true);
        }
      }
      expect(diff, `${id}/${name}`).toBeGreaterThanOrEqual(8);
    }
    expect(Array.from(worry)).not.toEqual(Array.from(joy));
  }
});

test("V17: cada época tiene una conversación con cambio de expresión y cada compañero la usa", async () => {
  const seen = new Set<string>();

  const record = (calls: Spoken[]) => {
    for (const call of calls) {
      if (!call.who) continue;
      const ref = parseSpeakerRef(call.who);
      if (ref.id && ref.expression !== "neutral") seen.add(ref.id);
    }
  };

  const plaza2026 = scriptApi();
  await plaza.onEnter?.(plaza2026.api);
  expect(hasIntentionalChange(plaza2026.said)).toBe(true);
  record(plaza2026.said);

  const tute2026 = scriptApi({ stiles: 1 });
  const tuteTalk = plaza.npcs.find((npc) => npc.id === "tute07011988")?.talk;
  if (!tuteTalk) throw new Error("Falta el diálogo de tute07011988 en la plaza");
  await tuteTalk(tute2026.api);
  expect(hasIntentionalChange(tute2026.said)).toBe(true);
  record(tute2026.said);

  const lan2005 = scriptApi();
  await lan.onEnter?.(lan2005.api);
  expect(hasIntentionalChange(lan2005.said)).toBe(true);
  record(lan2005.said);

  const mystee2005 = scriptApi();
  const mysteeTalk = lan.npcs.find((npc) => npc.id === "mystee")?.talk;
  if (!mysteeTalk) throw new Error("Falta el diálogo de mystee en la LAN");
  await mysteeTalk(mystee2005.api);
  expect(hasIntentionalChange(mystee2005.said)).toBe(true);
  record(mystee2005.said);

  const donVerde2011 = scriptApi();
  const donVerdeTalk = oro.npcs.find((npc) => npc.id === "don_verde")?.talk;
  if (!donVerdeTalk) throw new Error("Falta el diálogo de don_verde en 2011");
  await donVerdeTalk(donVerde2011.api);
  expect(hasIntentionalChange(donVerde2011.said)).toBe(true);
  record(donVerde2011.said);

  const cryoned2011 = scriptApi({ stiles: 1, tute07011988: 1, don_verde: 1 });
  const cryonedTalk = oro.npcs.find((npc) => npc.id === "cryoned")?.talk;
  if (!cryonedTalk) throw new Error("Falta el diálogo de cryoned en 2011");
  await cryonedTalk(cryoned2011.api);
  expect(hasIntentionalChange(cryoned2011.said)).toBe(true);
  record(cryoned2011.said);

  const futuro2036 = scriptApi();
  const xbossTalk = futuro.npcs.find((npc) => npc.id === "xboss")?.talk;
  if (!xbossTalk) throw new Error("Falta el diálogo de xboss en 2036");
  await xbossTalk(futuro2036.api);
  expect(hasIntentionalChange(futuro2036.said)).toBe(true);
  record(futuro2036.said);

  const terminal2036 = scriptApi({ timeline: 4, repaired: 1, mystee: 1 }, (o) =>
    o.choices.indexOf("Desconectar"),
  );
  await terminal(terminal2036.api);
  const warning = terminal2036.choices.find((call) => parseSpeakerRef(call.who).id === "novato");
  expect(warning).toBeDefined();
  expect(parseSpeakerRef(warning?.who).expression).toBe("preocupacion");
  record([{ who: warning?.who ?? null, text: warning?.text ?? "" }]);

  expect([...seen].toSorted()).toEqual([...EXPRESSIVE_IDS].toSorted());

  const decision = scriptApi({}, (o) => {
    if (o.choices.includes("Guardar una copia")) return o.choices.indexOf("Guardar una copia");
    if (o.choices.includes("Confirmar")) return o.choices.indexOf("Confirmar");
    return 0;
  });
  await decide(decision.api);
  expect(decision.api.state.flags.timeline).toBe(3);
  expect(
    decision.said.some(
      (call) => call.who === "stiles@preocupacion" && call.text.includes("disquete"),
    ),
  ).toBe(true);
});

test("V17: cambiar la expresión conserva paginación y texto sin reiniciar el avance", () => {
  const lines: Spoken[] = [
    {
      who: "stiles@preocupacion",
      text: "Mira la fecha del último post... ¡es de hoy! Alguien lo acaba de necropostear.",
    },
    {
      who: "don_verde@alegria",
      text: "Pues invito yo al café y vamos. Pero sin Cryoned no abrimos esa cerradura.",
    },
    {
      who: "mystee@preocupacion",
      text: "Dice que es el dueño del hilo y que nadie juega hasta que le den la razón.",
    },
    {
      who: "tute07011988@preocupacion",
      text: "Mira el contador de posts. Sube mil por segundo y nadie lo lee.",
    },
  ];
  for (const line of lines) {
    const ref = parseSpeakerRef(line.who);
    if (!ref.id) throw new Error("Falta hablante");
    const withExpression = renderDialogue(line.who, line.text);
    const neutral = renderDialogue(ref.id, line.text);
    expect(withExpression.pages).toEqual(neutral.pages);
    expect(withExpression.texts).toEqual(neutral.texts);
    expect(withExpression.texts.some((call) => call.text.length > 0)).toBe(true);
    expect(withExpression.images[0]?.sy).toBe(faceRow(ref.expression) * 32);
    expect(neutral.images[0]?.sy).toBe(0);
  }
});
