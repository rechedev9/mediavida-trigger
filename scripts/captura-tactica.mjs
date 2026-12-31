// Uso desde la raíz: node scripts/captura-tactica.mjs [directorio-de-salida]
// Requiere Chrome y playwright-core instalado aparte en %TEMP%/opencode/mv-audit
// (o indica su directorio de instalación con MV_AUDIT).
// Genera capturas 256×224 reproducibles de la demo táctica de la LAN (?tactics=1):
// inicio, área amenazada, cobertura real en los cuatro temas, combo, acuerdo y regreso al mapa.
// Cada estado se captura dos veces en páginas independientes y debe coincidir.
// No lee ni escribe localStorage ni la partida personal.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { createServer } from "vite";

export const SEED = 0x5eed2036;
export const MODE = "tactics=1";
export const WIDTH = 256;
export const HEIGHT = 224;
export const REVIEW_SCALE = 3;
const temp = resolve(tmpdir(), "opencode");
const audit = process.env.MV_AUDIT ?? resolve(temp, "mv-audit");
const output = resolve(process.argv[2] ?? resolve(temp, "mv100-shots"));

async function capture(seedValue) {
  const pageMode = "tactics=1";
  const { game, setState } = await import("../src/game/game.ts");
  const { FieldScene } = await import("../src/game/field.ts");
  const { say } = await import("../src/game/dialogue.ts");
  const { memberDef } = await import("../src/data/party.ts");
  const { maxHp, maxMp } = await import("../src/game/combat.ts");
  const { parseSave } = await import("../src/game/state.ts");
  const { loadTileset, TILE } = await import("../src/engine/tilemap.ts");
  const { setWindowTheme, WINDOW_THEMES } = await import("../src/engine/gfx.ts");
  const { prepareBattle } = await import("../src/game/tactics/encounter.ts");
  const { TacticalScene } = await import("../src/game/tactics/scene.ts");
  const { reserve } = await import("../src/game/tactics/reserve.ts");
  const { cover, COVER_REDUCTION } = await import("../src/game/tactics/cover.ts");
  const { SHELTER_RADIUS } = await import("../src/game/tactics/shelter.ts");
  const { pathTo } = await import("../src/game/tactics/path.ts");
  const { reward } = await import("../src/game/tactics/rewards.ts");
  const { techDef } = await import("../src/data/techs.ts");
  const { comboLabel } = await import("../src/game/tactics/combo-label.ts");
  const { mapDef } = await import("../src/data/maps/index.ts");

  // Precargar el tileset evita esperas de red entre capturas.
  await Promise.all(["lan"].map((id) => loadTileset(id)));

  const FNV_OFFSET = 2166136261;
  const PNG_TYPE = "image/png";
  const ACTOR_REST = { t: 0, moving: false, dist: 0, gestureT: 0 };
  const CANVAS_W = 256;
  const CANVAS_H = 224;

  const GROUP = ["novato", "stiles", "tute07011988"];
  const LEVEL = 5;
  const MEMBERS = Object.fromEntries(
    GROUP.map((id) => {
      const def = memberDef(id);
      return [id, { id, level: LEVEL, xp: 0, hp: maxHp(def, LEVEL), mp: maxMp(def, LEVEL) }];
    }),
  );
  const BASE_SAVE = {
    version: 1,
    state: {
      heroName: "Novato",
      members: MEMBERS,
      order: [...GROUP],
      items: { cafe: 3, cerveza: 1, "cafe-doble": 1, desbaneo: 1 },
      karma: 50,
      flags: { "lan-intro": 1 },
      map: "lan",
      x: 15,
      y: 5,
      dir: "up",
      playtime: 240,
      settings: {
        battleMode: "wait",
        windowTheme: 0,
        music: 0.6,
        sfx: 0.8,
        reducedMotion: false,
      },
    },
  };

  function synthetic(o = {}) {
    const raw = JSON.parse(JSON.stringify(BASE_SAVE));
    raw.state.map = o.map ?? "lan";
    raw.state.x = o.x ?? 15;
    raw.state.y = o.y ?? 5;
    raw.state.dir = o.dir ?? "up";
    raw.state.flags = { ...(o.flags ?? { "lan-intro": 1 }) };
    raw.state.settings.windowTheme = o.windowTheme ?? 0;
    const state = parseSave(JSON.stringify(raw));
    if (!state) throw new Error("Partida sintética no válida");
    return state;
  }

  function makeMeta(o) {
    return {
      id: o.id,
      archivo: o.file ?? `${o.id}.png`,
      tipo: "montaje",
      preparada: true,
      categoria: o.categoria ?? "tactica",
      descripcion: o.descripcion,
      estado: {
        partida: "sintética v1",
        escena: o.escena ?? "TacticalScene",
        preparada: true,
        mapa: o.map ?? "lan",
        camara: o.camara ?? null,
        x: o.x ?? null,
        y: o.y ?? null,
        dir: o.dir ?? null,
        flags: o.flags ?? {},
        grupo: [...GROUP],
        nivelAliados: LEVEL,
        aliados: 3,
        tiempo: 0,
        ventanaTema: o.windowTheme ?? 0,
        reducedMotion: false,
        semilla: seedValue,
        modo: pageMode,
        ...o.extra,
      },
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  function clearCanvas() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  }

  function pixelHash(pixels) {
    let h = FNV_OFFSET;
    for (let i = 0; i < pixels.length; i++) {
      h ^= pixels[i];
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function toPng(source) {
    return source.toDataURL(PNG_TYPE).split(",")[1];
  }

  function grab(meta) {
    const png = toPng(canvas);
    const pixels = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H).data;
    const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    let encoded = "";
    for (let i = 0; i < bytes.length; i += 0x2000) {
      encoded += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
    }
    return {
      ...meta,
      png,
      pixelsFnv: pixelHash(pixels),
      rgba: btoa(encoded),
    };
  }

  let randomState = seedValue;
  const originalRandom = Math.random;
  Math.random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  function reseed() {
    randomState = seedValue;
  }

  function freezeTime() {
    game.time = 0;
    game.shake = 0;
    game.fade = { color: "#000000", alpha: 0 };
    game.timers.clear();
  }

  function freezeActors(field) {
    for (const actor of [field.player, ...field.followers, ...field.npcs]) {
      Object.assign(actor, ACTOR_REST);
    }
    for (const npc of field.npcs) npc.wanderT = 0;
  }

  async function prepareField(o) {
    reseed();
    const state = synthetic(o);
    setState(state);
    setWindowTheme(state.settings.windowTheme);
    freezeTime();
    const field = new FieldScene();
    await field.load({ map: o.map ?? "lan", x: o.x ?? 15, y: o.y ?? 5, dir: o.dir ?? "up" });
    freezeTime();
    field.banner = o.banner ?? 0;
    field.lanStompRemaining = 0;
    freezeActors(field);
    return field;
  }

  async function prepareTactical(o = {}) {
    reseed();
    const state = synthetic({ ...o.state, windowTheme: o.theme ?? 0 });
    setState(state);
    setWindowTheme(state.settings.windowTheme);
    freezeTime();
    const field = new FieldScene();
    await field.load({ map: "lan", x: 15, y: 5, dir: "up" });
    freezeTime();
    field.banner = 0;
    field.lanStompRemaining = 0;
    freezeActors(field);
    const encounter = { enemies: ["gran-troll"], boss: true };
    const map = mapDef("lan");
    const spawn = map.spawns.find((s) => s.id === "boss") ?? { x: 15, y: 3 };
    const match = prepareBattle(state, map, encounter, spawn);
    if (!match) throw new Error("No se pudo preparar el tablero táctico del Gran Troll");
    const backdrop = (c) => {
      const previous = field["cam"];
      field["cam"] = { x: match.board.left * TILE, y: match.board.top * TILE - 32 };
      try {
        field.drawWorld(c, { actors: false });
      } finally {
        field["cam"] = previous;
      }
    };
    const scene = new TacticalScene(match, encounter, backdrop);
    scene["time"] = 0;
    scene["wait"] = 0;
    scene["impact"] = undefined;
    scene["walk"] = null;
    scene["note"] = "";
    return { state, field, match, scene };
  }

  function tacticalExtra(t, extra = {}) {
    return {
      tablero: {
        left: t.match.board.left,
        top: t.match.board.top,
        ancho: t.match.board.width,
        alto: t.match.board.height,
        casilla: TILE,
      },
      ronda: t.match.round,
      orden: [...t.match.order],
      activo: t.match.order[0] ?? null,
      unidades: t.match.units.map((u) => `${u.key}:${u.side}@${u.x},${u.y}`),
      ...extra,
    };
  }

  async function captureStart() {
    const t = await prepareTactical();
    clearCanvas();
    t.scene.draw(ctx);
    return grab(
      makeMeta({
        id: "tactica-inicio",
        categoria: "tactica",
        descripcion:
          "Inicio del combate táctico de la LAN: tablero 16×9 alrededor del Gran Troll con tres aliados de nivel 5, cola de turnos y menú de la unidad activa.",
        escena: "TacticalScene",
        extra: {
          fase: "inicio",
          ...tacticalExtra(t, {
            intenciones: t.match.intents.map((i) => ({
              actor: i.actor,
              nombre: i.name,
              objetivo: i.target,
              celdas: i.cells.length,
              dano: i.damage,
            })),
          }),
        },
      }),
    );
  }

  async function captureThreatArea() {
    const t = await prepareTactical();
    const { match, scene } = t;
    const actor = match.units.find((u) => u.key === match.order[0]);
    if (!actor) throw new Error("El tablero táctico no tiene unidad activa");
    const move = (scene["options"] ?? []).find((o) => o.label === "Mover");
    if (!move || !move.apply()) throw new Error("No se abrió el modo de movimiento táctico");
    const intent =
      match.intents.find((i) => i.target === null && i.cells.length > 0) ?? match.intents[0];
    let destination = null;
    let route = null;
    if (intent) {
      const cells = intent.cells
        .filter((c) => !(c.x === actor.x && c.y === actor.y))
        .toSorted(
          (a, b) =>
            Math.abs(a.x - actor.x) +
            Math.abs(a.y - actor.y) -
            (Math.abs(b.x - actor.x) + Math.abs(b.y - actor.y)),
        );
      for (const cell of cells) {
        const candidate = pathTo(match, actor, cell);
        if (candidate && candidate.length > 0) {
          destination = cell;
          route = candidate;
          break;
        }
      }
    }
    if (!destination) destination = { x: actor.x, y: Math.max(match.board.top, actor.y - 1) };
    scene["panel"] = "move";
    scene["cursor"] = destination;
    clearCanvas();
    scene.draw(ctx);
    return grab(
      makeMeta({
        id: "tactica-area-amenazada",
        categoria: "tactica",
        descripcion:
          "Tablero táctico, ronda 1: área amenazada por «Flame masivo» del Gran Troll (pasillo 12..17 × 6..9) con la ruta de Novato hacia una casilla de la zona.",
        escena: "TacticalScene",
        extra: {
          fase: "area-amenazada",
          panel: "move",
          cursor: destination,
          ruta: route,
          ...tacticalExtra(t, {
            intencion: intent
              ? {
                  actor: intent.actor,
                  nombre: intent.name,
                  objetivo: intent.target,
                  celdas: intent.cells.map((c) => `${c.x},${c.y}`),
                  dano: intent.damage,
                }
              : null,
          }),
        },
      }),
    );
  }

  async function captureCover(themeIndex, themeName) {
    const t = await prepareTactical({ theme: themeIndex });
    const { match, scene } = t;
    const actor = match.units.find((u) => u.key === match.order[0]);
    const troll = match.units.find((u) => u.side === "enemy");
    if (!actor || !troll) throw new Error("Faltan unidades para la cobertura");
    // Escena real de cobertura en la LAN: Novato tras la mesa izquierda y el Gran Troll
    // en el escenario, a distancia de cobertura para que drawShelter pinte escudo y %.
    troll.x = 9;
    troll.y = 4;
    actor.x = 10;
    actor.y = 7;
    const reduction = cover(match.board, troll, actor);
    const distance = Math.abs(troll.x - actor.x) + Math.abs(troll.y - actor.y);
    if (!(reduction > 0) || distance > SHELTER_RADIUS) {
      throw new Error("La escena de cobertura no cumple la condición de drawShelter");
    }
    const percent = Math.max(1, Math.round(reduction * 100));
    scene["menu"]();
    clearCanvas();
    scene.draw(ctx);
    const slug =
      themeIndex === 0
        ? ""
        : `-${themeName
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")}`;
    return grab(
      makeMeta({
        id: `tactica-cobertura${slug}`,
        categoria: "tactica",
        descripcion: `Tablero táctico real de la LAN, tema ${themeName}: Novato se cubre tras una mesa frente al Gran Troll; drawShelter dibuja el escudo y el porcentaje ${percent}%.`,
        escena: "TacticalScene",
        windowTheme: themeIndex,
        extra: {
          fase: "cobertura",
          panel: scene["panel"],
          tema: themeName,
          ...tacticalExtra(t, {
            cobertura: {
              fuente: "drawShelter",
              insignia: "escudo+porcentaje",
              porcentaje: percent,
              unidad: actor.key,
              posicion: { x: actor.x, y: actor.y },
              atacante: troll.key,
              posicionAtacante: { x: troll.x, y: troll.y },
              distancia: distance,
              radioShelter: SHELTER_RADIUS,
              reduccion: reduction,
              fraccion: COVER_REDUCTION,
            },
          }),
        },
      }),
    );
  }

  async function captureCombo() {
    const t = await prepareTactical();
    const { match, scene } = t;
    const actor = match.units.find((u) => u.key === match.order[0]);
    const mate = match.units.find((u) => u.id === "stiles" && u.key !== actor?.key);
    if (!actor || !mate) throw new Error("Faltan unidades para el combo");
    if (!reserve(match, mate)) throw new Error("No se pudo reservar la acción de STILES");
    // Reconstruir el menú para que las órdenes reflejen la reserva recién confirmada.
    scene["menu"]();
    const tech = techDef("tormenta-de-quotes");
    if (!tech) throw new Error("Falta la técnica combinada Tormenta de Quotes");
    const label = comboLabel(match, actor, tech, true);
    let selected = null;
    let fallback = true;
    const attackGroup = (scene["options"] ?? []).find(
      (entry) => typeof entry?.label === "string" && entry.label.startsWith("Atacar"),
    );
    const attackOptions =
      attackGroup && typeof attackGroup.apply === "function" && attackGroup.apply()
        ? (scene["options"] ?? [])
        : null;
    if (attackOptions) {
      const matchIndex = attackOptions.findIndex((o) => {
        const text = `${o.label ?? ""} ${o.hint ?? ""}`;
        return (
          text.includes("Tormenta de Quotes") ||
          text.includes("Tormenta") ||
          (o.label?.includes("+") && text.includes("STILES")) ||
          text.includes(label)
        );
      });
      if (matchIndex >= 0) {
        scene["index"] = matchIndex;
        scene["panel"] = "orders";
        selected = attackOptions[matchIndex];
        fallback = false;
      }
    }
    if (fallback) {
      scene["panel"] = "menu";
      scene["index"] = 0;
      const groupIndex = (scene["options"] ?? []).findIndex((o) => o.label === "Atacar / técnicas");
      if (groupIndex >= 0) scene["index"] = groupIndex;
    }
    clearCanvas();
    scene.draw(ctx);
    return grab(
      makeMeta({
        id: "tactica-combo",
        categoria: "tactica",
        descripcion:
          "Tablero táctico: STILES queda reservado (candado en la cola de turnos) y Novato revisa «Tormenta de Quotes», combo de pareja con su coste conjunto.",
        escena: "TacticalScene",
        extra: {
          fase: "combo",
          panel: scene["panel"],
          menuSeleccionado: selected?.label ?? null,
          menuPista: selected?.hint ?? null,
          ...tacticalExtra(t, {
            activo: actor.key,
            reservado: mate.key,
            combo: tech.name,
            comboEtiqueta: label,
            tecnicaCombinada: tech.id,
          }),
        },
      }),
    );
  }

  async function captureAgreement() {
    const o = {
      id: "tactica-acuerdo",
      categoria: "acuerdo",
      map: "lan",
      x: 15,
      y: 5,
      dir: "up",
      flags: {
        "lan-intro": 1,
        "lan-proof": 1,
        "agreement:lan:boss": 1,
        "lan-boss": 1,
      },
    };
    const field = await prepareField(o);
    reseed();
    const encounter = { enemies: ["gran-troll"], boss: true };
    const lines = reward(game.state, encounter, "lan:boss", "deal");
    game.stack.reset(field);
    const pending = say(null, lines.join("\n"));
    const dialogue = game.stack.top;
    if (!dialogue) throw new Error("No se abrió el diálogo de acuerdo");
    dialogue.page = 0;
    dialogue.shown = 9999;
    dialogue.blink = 0;
    clearCanvas();
    game.stack.draw(ctx);
    const result = grab(
      makeMeta({
        ...o,
        escena: "DialogueScene",
        descripcion:
          "Acuerdo con el Gran Troll: diálogo sin retrato con «Acuerdo alcanzado. 120 XP y 100 de karma.» y la pieza obligatoria obtenida.",
        extra: {
          fase: "acuerdo",
          resultado: "deal",
          dialogo: { quien: null, texto: lines.join("\n") },
          recompensa: lines,
        },
      }),
    );
    game.stack.finish(dialogue, 0);
    void pending;
    return result;
  }

  async function captureReturn() {
    const o = {
      id: "tactica-regreso-mapa",
      categoria: "campo",
      descripcion:
        "Regreso al mapa de la LAN tras el acuerdo: el Gran Troll ya no está en el escenario, el viejo mod aparece junto a él y el grupo vuelve a poder moverse.",
      escena: "FieldScene",
      map: "lan",
      x: 15,
      y: 7,
      dir: "up",
      flags: {
        "lan-intro": 1,
        "lan-proof": 1,
        "agreement:lan:boss": 1,
        "lan-boss": 1,
      },
    };
    const field = await prepareField(o);
    clearCanvas();
    field.draw(ctx);
    return grab(
      makeMeta({
        ...o,
        extra: {
          fase: "regreso-al-mapa",
          camaraPx: `${Math.round(field["cam"].x)},${Math.round(field["cam"].y)}`,
          foco: "escenario de la LAN sin Gran Troll, con viejo-mod visible",
        },
      }),
    );
  }

  try {
    const out = [];
    out.push(await captureStart());
    out.push(await captureThreatArea());
    for (const [index, theme] of WINDOW_THEMES.entries()) {
      out.push(await captureCover(index, theme.name));
    }
    out.push(await captureCombo());
    out.push(await captureAgreement());
    out.push(await captureReturn());
    return out;
  } finally {
    Math.random = originalRandom;
  }
}

export function hashPixels(pixels) {
  let h = 2166136261;
  for (let i = 0; i < pixels.length; i++) {
    h ^= pixels[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Escalado entero por repetición del píxel más cercano, sin interpolar ni depender de un canvas. */
export function scalePixels(pixels, width, height, factor = REVIEW_SCALE) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error("Dimensiones de origen inválidas");
  }
  if (!Number.isInteger(factor) || factor <= 0) throw new Error("Factor de escala inválido");
  if (pixels.length !== width * height * 4) throw new Error("RGBA de origen inválido");
  const outWidth = width * factor;
  const outHeight = height * factor;
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const target = ((y * factor + dy) * outWidth + x * factor + dx) * 4;
          out[target] = pixels[source];
          out[target + 1] = pixels[source + 1];
          out[target + 2] = pixels[source + 2];
          out[target + 3] = pixels[source + 3];
        }
      }
    }
  }
  return { width: outWidth, height: outHeight, pixels: out };
}

/** Escala de grises Rec.709 determinista sobre RGBA, conservando alfa opaco. */
export function grayscalePixels(pixels, width, height) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error("Dimensiones de origen inválidas");
  }
  if (pixels.length !== width * height * 4) throw new Error("RGBA de origen inválido");
  const out = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = Math.max(
      0,
      Math.min(
        255,
        Math.round(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]),
      ),
    );
    out[i] = luma;
    out[i + 1] = luma;
    out[i + 2] = luma;
    out[i + 3] = pixels[i + 3];
  }
  return out;
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

/** Codifica RGBA de 8 bits por canal en un PNG válido (filtro 0 y deflate determinista). */
export function encodePng(width, height, pixels) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error("Dimensiones PNG inválidas");
  }
  if (pixels.length !== width * height * 4) throw new Error("RGBA PNG inválido");
  const bytes = ArrayBuffer.isView(pixels)
    ? new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength)
    : Uint8Array.from(pixels);
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(bytes.buffer, bytes.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Genera las revisiones 3× y en gris a partir del RGBA de la captura principal. */
export function reviewImages(rgba, width = WIDTH, height = HEIGHT, factor = REVIEW_SCALE) {
  const triple = scalePixels(rgba, width, height, factor);
  const gray = grayscalePixels(rgba, width, height);
  return {
    triple: {
      png: encodePng(triple.width, triple.height, triple.pixels),
      pixelsFnv: hashPixels(triple.pixels),
      ancho: triple.width,
      alto: triple.height,
    },
    gris: {
      png: encodePng(width, height, gray),
      pixelsFnv: hashPixels(gray),
      ancho: width,
      alto: height,
    },
  };
}

function itxtChunk(keyword, text) {
  const data = Buffer.concat([
    Buffer.from(keyword, "latin1"),
    Buffer.from([0, 0, 0, 0, 0]),
    Buffer.from(text, "utf8"),
  ]);
  return pngChunk("iTXt", data);
}

export function withMetadata(png, meta) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!png.subarray(0, 8).equals(signature)) throw new Error("PNG no válido");
  const estado = JSON.stringify(meta.estado);
  const chunks = [
    itxtChunk("Title", meta.id),
    itxtChunk("Description", meta.descripcion),
    itxtChunk("Software", "scripts/captura-tactica.mjs"),
    itxtChunk("Tipo", "montaje"),
    itxtChunk("Comment", "Montaje: escena sintética preparada; no es un recorrido de partida."),
    itxtChunk("Estado", estado),
  ];
  const parts = [signature];
  let offset = 8;
  let inserted = false;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const end = offset + 12 + length;
    if (type === "IDAT" && !inserted) {
      parts.push(...chunks);
      inserted = true;
    }
    parts.push(png.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(parts);
}

/** Cabecera del manifiesto: estructura común a toda captura reproducible. */
export function createManifest(shots, options = {}) {
  const seed = options.seed ?? SEED;
  const mode = options.mode ?? MODE;
  return {
    script: "scripts/captura-tactica.mjs",
    ancho: WIDTH,
    alto: HEIGHT,
    tipo: "montaje",
    preparada: true,
    nota: "Capturas sintéticas reproducibles de la demo táctica de la LAN; no son recorridos de partida ni tocan localStorage.",
    tiempo: 0,
    semilla: seed,
    modo: mode,
    dobleEjecucion: {
      comprobada: true,
      paginas: 2,
      estados: shots.length,
      imagen: "píxeles y PNG idénticos por estado",
    },
    revision: {
      triple: `3× vecino más cercano (${WIDTH * REVIEW_SCALE}×${HEIGHT * REVIEW_SCALE})`,
      gris: `gris Rec.709 (${WIDTH}×${HEIGHT})`,
    },
    escenasPreparadas: shots.map((shot) => shot.id),
    escenas: [],
  };
}

function fileBase(archivo) {
  return archivo.endsWith(".png") ? archivo.slice(0, -4) : archivo;
}

export async function run() {
  const { chromium } = createRequire(resolve(audit, "package.json"))("playwright-core");
  const server = await createServer({
    root: resolve(import.meta.dirname, ".."),
    server: { host: "127.0.0.1", port: 0, hmr: false },
  });
  try {
    await server.listen();
    const target = new URL(server.resolvedUrls.local[0]);
    target.searchParams.set("tactics", "1");
    const browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio"] });
    try {
      async function runCapture() {
        const page = await browser.newPage();
        try {
          await page.goto(target.href);
          await page.waitForFunction(async () => {
            try {
              const mod = await import("../src/game/game.ts");
              return !!mod.game.stack.top;
            } catch {
              return false;
            }
          });
          return await page.evaluate(capture, SEED);
        } finally {
          await page.close();
        }
      }
      const shots = await runCapture();
      const repeat = await runCapture();
      if (repeat.length !== shots.length)
        throw new Error("La segunda ejecución devolvió otro número de estados");
      for (const [index, shot] of shots.entries()) {
        const again = repeat[index];
        if (!again || again.id !== shot.id)
          throw new Error(`Orden de captura inestable en ${shot.id}`);
        if (again.pixelsFnv !== shot.pixelsFnv || again.png !== shot.png)
          throw new Error(
            `La imagen de ${shot.id} cambia entre ejecuciones (${MODE}, semilla ${SEED})`,
          );
        if (again.rgba !== shot.rgba)
          throw new Error(`El RGBA de ${shot.id} cambia entre ejecuciones`);
      }
      const before = shots.find((shot) => shot.id === "tactica-area-amenazada");
      const comboShot = shots.find((shot) => shot.id === "tactica-combo");
      const coverShots = shots.filter((shot) => shot.estado?.fase === "cobertura");
      if (!before || !comboShot) throw new Error("Faltan estados tácticos obligatorios");
      if (
        coverShots.length !== 4 ||
        new Set(coverShots.map((shot) => shot.estado?.ventanaTema)).size !== 4 ||
        coverShots.some(
          (shot) =>
            shot.estado?.cobertura?.fuente !== "drawShelter" ||
            !(shot.estado?.cobertura?.porcentaje > 0),
        )
      ) {
        throw new Error("La cobertura debe cubrir los cuatro temas con drawShelter");
      }
      const seen = new Set();
      for (const shot of shots) {
        if (seen.has(shot.archivo)) throw new Error(`Archivo duplicado: ${shot.archivo}`);
        seen.add(shot.archivo);
      }
      await mkdir(output, { recursive: true });
      const manifest = createManifest(shots, { seed: SEED, mode: MODE });
      for (const shot of shots) {
        const rgba = new Uint8Array(Buffer.from(shot.rgba, "base64"));
        if (hashPixels(rgba) !== shot.pixelsFnv) {
          throw new Error(`El RGBA recibido de ${shot.id} no coincide con su huella`);
        }
        const reviews = reviewImages(rgba);
        const png = withMetadata(Buffer.from(shot.png, "base64"), shot);
        const path = resolve(output, shot.archivo);
        await writeFile(path, png);
        const revision = {};
        for (const [key, suffix] of [
          ["triple", "3x"],
          ["gris", "gris"],
        ]) {
          const variant = reviews[key];
          const variantFile = `${fileBase(shot.archivo)}-${suffix}.png`;
          const variantBuffer = variant.png;
          await writeFile(resolve(output, variantFile), variantBuffer);
          revision[key] = {
            archivo: variantFile,
            ancho: variant.ancho,
            alto: variant.alto,
            pixelsFnv: variant.pixelsFnv,
            sha256: createHash("sha256").update(variantBuffer).digest("hex"),
            bytes: variantBuffer.length,
          };
          console.log(resolve(output, variantFile));
        }
        manifest.escenas.push({
          id: shot.id,
          archivo: shot.archivo,
          tipo: shot.tipo,
          preparada: shot.preparada,
          categoria: shot.categoria,
          descripcion: shot.descripcion,
          semilla: SEED,
          modo: MODE,
          estado: shot.estado,
          pixelsFnv: shot.pixelsFnv,
          sha256: createHash("sha256").update(png).digest("hex"),
          bytes: png.length,
          revision,
        });
        console.log(path);
      }
      const manifestPath = resolve(output, "manifest.json");
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(manifestPath);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

const entry = process.argv[1] ? resolve(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) await run();
