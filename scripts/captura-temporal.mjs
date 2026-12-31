// Uso desde la raíz: node scripts/captura-temporal.mjs [directorio-de-salida]
// Requiere Chrome y playwright-core instalado aparte en %TEMP%/opencode/mv-audit
// (o indica su directorio de instalación con MV_AUDIT).
// Genera capturas 256×224 reproducibles con partidas sintéticas (v1), tiempo 0,
// azar sembrado, cámara/grupo/estado fijos y metadatos PNG + manifest.json.
// No lee ni escribe localStorage ni la partida personal.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createServer } from "vite";

const SEED = 0x5eed2036;
const temp = resolve(tmpdir(), "opencode");
const audit = process.env.MV_AUDIT ?? resolve(temp, "mv-audit");
const { chromium } = createRequire(resolve(audit, "package.json"))("playwright-core");
const output = resolve(process.argv[2] ?? resolve(temp, "MV-007", "fin"));

async function capture(seedValue) {
  const { game, setState } = await import("/src/game/game.ts");
  const { FieldScene } = await import("/src/game/field.ts");
  const { BattleScene } = await import("/src/game/battle.ts");
  const { say, choose } = await import("/src/game/dialogue.ts");
  const { memberDef } = await import("/src/data/party.ts");
  const { maxHp, maxMp } = await import("/src/game/combat.ts");
  const { parseSave } = await import("/src/game/state.ts");
  const { loadTileset } = await import("/src/engine/tilemap.ts");
  const { setWindowTheme } = await import("/src/engine/gfx.ts");

  // Precargar los tilesets evita esperas de red entre capturas.
  await Promise.all(["lan", "oro", "fin", "futuro", "plaza", "cueva"].map((id) => loadTileset(id)));

  const GROUP = ["novato", "stiles", "tute07011988", "don_verde", "cryoned", "mystee", "xboss"];
  const LEVEL = 8;
  const MEMBERS = Object.fromEntries(
    GROUP.map((id) => {
      const def = memberDef(id);
      return [id, { id, level: LEVEL, xp: 120, hp: maxHp(def, LEVEL), mp: maxMp(def, LEVEL) }];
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
      flags: {},
      map: "plaza",
      x: 14,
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

  function synthetic(o) {
    const raw = JSON.parse(JSON.stringify(BASE_SAVE));
    raw.state.map = o.map;
    raw.state.x = o.x;
    raw.state.y = o.y;
    raw.state.dir = o.dir;
    raw.state.flags = { ...o.flags };
    const state = parseSave(JSON.stringify(raw));
    if (!state) throw new Error("Partida sintética no válida");
    return state;
  }

  function makeMeta(o) {
    return {
      id: o.id,
      archivo: o.file ?? `${o.id}.png`,
      tipo: "montaje",
      categoria: o.categoria,
      descripcion: o.descripcion,
      estado: {
        partida: "sintética v1",
        mapa: o.map ?? null,
        camara: o.map ? `${o.x},${o.y},${o.dir}` : null,
        x: o.x ?? null,
        y: o.y ?? null,
        dir: o.dir ?? null,
        flags: o.flags ?? {},
        grupo: [...GROUP],
        tiempo: 0,
        ventanaTema: 0,
        reducedMotion: false,
        semilla: seedValue,
        ...o.extra,
      },
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 224;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  function clearCanvas() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, 256, 224);
  }

  function grab(meta) {
    const png = canvas.toDataURL("image/png").split(",")[1];
    const pixels = ctx.getImageData(0, 0, 256, 224).data;
    let h = 2166136261;
    for (let i = 0; i < pixels.length; i++) {
      h ^= pixels[i];
      h = Math.imul(h, 16777619);
    }
    return {
      ...meta,
      png,
      pixelsFnv: (h >>> 0).toString(16).padStart(8, "0"),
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

  async function prepareField(o) {
    reseed();
    const state = synthetic(o);
    setState(state);
    setWindowTheme(state.settings.windowTheme);
    freezeTime();
    const field = new FieldScene();
    await field.load({ map: o.map, x: o.x, y: o.y, dir: o.dir });
    freezeTime();
    field.banner = o.banner ?? 0;
    field.player.t = 0;
    field.player.moving = false;
    field.player.dist = 0;
    for (const f of field.followers) {
      f.t = 0;
      f.moving = false;
      f.dist = 0;
    }
    for (const npc of field.npcs) {
      npc.t = 0;
      npc.wanderT = 0;
      npc.moving = false;
      npc.dist = 0;
    }
    return field;
  }

  async function captureField(o) {
    const field = await prepareField(o);
    clearCanvas();
    if (o.hud) {
      game.stack.reset(field);
      field.draw(ctx);
    } else {
      field.drawWorld(ctx);
    }
    return grab(makeMeta(o));
  }

  async function captureDialogue(o) {
    const field = await prepareField(o);
    game.stack.reset(field);
    const pending = o.choices
      ? choose({ who: o.who, text: o.text, choices: o.choices })
      : say(o.who, o.text);
    const dialogue = game.stack.top;
    if (!dialogue) throw new Error(`No se abrió el diálogo ${o.id}`);
    dialogue.page = 0;
    dialogue.shown = 9999;
    dialogue.blink = 0;
    if (dialogue.menu) dialogue.menu.t = 0;
    clearCanvas();
    game.stack.draw(ctx);
    const result = grab(
      makeMeta({
        ...o,
        extra: {
          dialogo: { quien: o.who, texto: o.text, opciones: o.choices ?? [] },
          ...o.extra,
        },
      }),
    );
    game.stack.finish(dialogue, 0);
    void pending;
    return result;
  }

  async function captureCombat(o) {
    const field = await prepareField(o);
    reseed();
    freezeTime();
    const battle = new BattleScene({
      encounter: { enemies: ["spambot", "troll"] },
      backdrop: (c) => field.drawWorld(c, { actors: false }),
    });
    game.stack.reset(battle);
    game.timers.update(0.6);
    game.timers.clear();
    battle.phase = "run";
    battle.t = 0;
    battle.ready = [battle.party[0]];
    battle.openNextCommand();
    battle.party[0].guard = 0.5;
    battle.pop({ target: battle.foes[0], text: "Crítico Débil 53", color: "#f8c060" });
    battle.pop({ target: battle.foes[1], text: "Resiste 12", color: "#ffffff" });
    clearCanvas();
    battle.draw(ctx);
    return grab(
      makeMeta({
        ...o,
        extra: {
          combate: {
            enemigos: ["spambot", "troll"],
            fase: "run",
            menu: "Atacar (comando)",
            guardia: 0.5,
          },
          ...o.extra,
        },
      }),
    );
  }

  try {
    const out = [];
    const routes = [
      { id: 1, key: "cerrado", label: "Cerrar el hilo" },
      { id: 2, key: "abierto", label: "Dejarlo abierto" },
      { id: 3, key: "copia", label: "Guardar una copia" },
      { id: 4, key: "investigacion", label: "Investigar con Mystee" },
    ];
    const fieldBase = { x: 14, y: 17, dir: "up" };

    // LAN (2005): campaña original y cuatro rutas, con y sin servidor reparado.
    out.push(
      await captureField({
        id: "lan-original",
        categoria: "campo",
        descripcion: "LAN 2005, cámara de llegada; campaña original sin decisión de ruta.",
        map: "lan",
        ...fieldBase,
        flags: {},
      }),
    );
    for (const route of routes) {
      out.push(
        await captureField({
          id: `lan-${route.key}`,
          categoria: "campo",
          descripcion: `LAN 2005, cámara de llegada; ruta ${route.label} (timeline=${route.id}).`,
          map: "lan",
          ...fieldBase,
          flags: { timeline: route.id, "lan-boss": 1, "oro-boss": 1 },
        }),
      );
    }
    for (const [route, key] of [
      [routes[2], "lan-copia-reparada"],
      [routes[3], "lan-investigacion-reparada"],
    ]) {
      out.push(
        await captureField({
          id: key,
          categoria: "campo",
          descripcion: `LAN 2005, cámara de llegada; ruta ${route.label} con servidor reparado (monitor enlazado).`,
          map: "lan",
          ...fieldBase,
          flags: { timeline: route.id, "lan-boss": 1, "oro-boss": 1, repaired: 1, record: 1 },
        }),
      );
    }

    out.push(
      await captureField({
        id: "lan-pc07-cerca",
        categoria: "campo",
        descripcion:
          "LAN 2005, cámara cercana al PC 07 (10,12) y su silla reservada; ruta Investigar con Mystee sin reparar.",
        map: "lan",
        x: 10,
        y: 14,
        dir: "up",
        flags: { timeline: 4, "lan-boss": 1, "oro-boss": 1 },
        extra: { camaraPx: "40,96", foco: "PC 07 (10,12)" },
      }),
    );

    // Puente de 2011: original y las cuatro rutas.
    out.push(
      await captureField({
        id: "oro-original",
        categoria: "campo",
        descripcion: "Puente de la Edad de Oro 2011, cámara de llegada; campaña original sin ruta.",
        map: "oro",
        x: 14,
        y: 19,
        dir: "up",
        flags: {},
      }),
    );
    for (const route of routes) {
      out.push(
        await captureField({
          id: `oro-${route.key}`,
          categoria: "campo",
          descripcion: `Puente 2011, cámara de llegada; ruta ${route.label} (timeline=${route.id}).`,
          map: "oro",
          x: 14,
          y: 19,
          dir: "up",
          flags: { timeline: route.id, "lan-boss": 1, "oro-boss": 1 },
        }),
      );
    }

    // Vistas cercanas al puesto de la valla de 2011, con cámara centrada en x=20.
    out.push(
      await captureField({
        id: "oro-copia-puesto-x20",
        categoria: "campo",
        descripcion:
          "Puente 2011, cámara cercana al puesto de la valla centrada en x=20 (cam.x=200): ruta Guardar una copia, lector de disquetes y cajas de archivo.",
        map: "oro",
        x: 20,
        y: 16,
        dir: "up",
        flags: { timeline: 3, "lan-boss": 1, "oro-boss": 1 },
        extra: { camaraPx: "200,128", foco: "puesto de oro x=20 (20,16,up)" },
      }),
    );
    out.push(
      await captureField({
        id: "oro-investigacion-puesto-x20",
        categoria: "campo",
        descripcion:
          "Puente 2011, cámara cercana al puesto de la valla centrada en x=20 (cam.x=200): ruta Investigar con Mystee, lector, mesa de firmas y cable rastreable.",
        map: "oro",
        x: 20,
        y: 16,
        dir: "up",
        flags: { timeline: 4, "lan-boss": 1, "oro-boss": 1 },
        extra: { camaraPx: "200,128", foco: "puesto de oro x=20 (20,16,up)" },
      }),
    );

    // Mansión de Mafia desde la puerta, antes y después de Banhammer.
    out.push(
      await captureField({
        id: "mafia-antes-puerta",
        categoria: "campo",
        descripcion:
          "Mansión de Mafia 2011, vista desde la puerta (9,15,up); antes de derrotar a Banhammer (mesas de partida y velas encendidas).",
        map: "mafia",
        x: 9,
        y: 15,
        dir: "up",
        flags: {},
        extra: { camaraPx: "24,32", foco: "puerta de la Mansión de Mafia" },
      }),
    );
    out.push(
      await captureField({
        id: "mafia-despues-puerta",
        categoria: "campo",
        descripcion:
          "Mansión de Mafia 2011, vista desde la puerta (9,15,up); después de derrotar a Banhammer (vitrina con la pieza, mesas recogidas y velas apagadas).",
        map: "mafia",
        x: 9,
        y: 15,
        dir: "up",
        flags: { "oro-boss": 1 },
        extra: { camaraPx: "24,32", foco: "puerta de la Mansión de Mafia" },
      }),
    );

    // Portales: se conservan los nombres históricos antes.png y despues.png.
    out.push(
      await captureField({
        id: "fin-antes",
        file: "antes.png",
        categoria: "campo",
        descripcion:
          "El Fin del Hilo, portales; 2036 bloqueado antes de derrotar a Banhammer (sin oro-boss).",
        map: "fin",
        x: 9,
        y: 6,
        dir: "up",
        flags: {},
      }),
    );
    out.push(
      await captureField({
        id: "fin-despues",
        file: "despues.png",
        categoria: "campo",
        descripcion:
          "El Fin del Hilo, portales; 2036 disponible tras derrotar a Banhammer (oro-boss=1).",
        map: "fin",
        x: 9,
        y: 6,
        dir: "up",
        flags: { "oro-boss": 1 },
      }),
    );

    // 2036: entrada sur y terminales del norte, con variantes por ruta.
    const futureVariants = [
      {
        key: "original",
        label: "campaña original (sin ruta)",
        flags: { "oro-boss": 1 },
      },
      {
        key: "cerrada",
        label: "ruta Cerrar el hilo",
        flags: { timeline: 1, "lan-boss": 1, "oro-boss": 1 },
      },
      {
        key: "abierta",
        label: "ruta Dejarlo abierto",
        flags: { timeline: 2, "lan-boss": 1, "oro-boss": 1 },
      },
      {
        key: "abierta-relay",
        label: "ruta Dejarlo abierto con lista de Jastro firmada (relay)",
        flags: {
          timeline: 2,
          "lan-boss": 1,
          "oro-boss": 1,
          relay: 1,
          "firma-kaos": 1,
          "firma-hda": 1,
        },
      },
      {
        key: "copia",
        label: "ruta Guardar una copia",
        flags: { timeline: 3, "lan-boss": 1, "oro-boss": 1 },
      },
      {
        key: "investigacion-reparada",
        label: "ruta Investigar con Mystee con servidor reparado (señal humana)",
        flags: {
          timeline: 4,
          "lan-boss": 1,
          "oro-boss": 1,
          repaired: 1,
          record: 1,
        },
      },
    ];
    for (const [viewKey, viewLabel, x, y] of [
      ["entrada", "entrada sur desde El Fin del Hilo", 14, 17],
      ["norte", "terminales del norte y xBoSS", 14, 5],
    ]) {
      for (const variant of futureVariants) {
        out.push(
          await captureField({
            id: `futuro-${viewKey}-${variant.key}`,
            categoria: "campo",
            descripcion: `2036, ${viewLabel}; ${variant.label}.`,
            map: "futuro",
            x,
            y,
            dir: "up",
            flags: variant.flags,
          }),
        );
      }
    }

    // Plaza 2026: composición de entrada inicial, sin rótulo de mapa.
    out.push(
      await captureField({
        id: "plaza-entrada",
        categoria: "campo",
        descripcion:
          "Plaza del Pueblo 2026, entrada inicial del juego en (15,19,up) con el título del mapa oculto; puesto de la fuente y caminos despejados.",
        map: "plaza",
        x: 15,
        y: 19,
        dir: "up",
        flags: {},
        extra: { camaraPx: "120,128", foco: "entrada inicial de la Plaza" },
      }),
    );

    // Núcleo: llegada y aviso contextual de la terminal inferior izquierda.
    const nucleoBase = { map: "nucleo", x: 10, y: 12, dir: "up" };
    const nucleoVariants = [
      {
        key: "original",
        label: "campaña original, terminal oculta y Lagvos delante",
        flags: { "oro-boss": 1, "ia-boss": 1 },
      },
      {
        key: "cerrado",
        label: "ruta Cerrar el hilo, acceso directo por la trampilla",
        flags: { timeline: 1, "lan-boss": 1, "oro-boss": 1 },
      },
      {
        key: "abierto",
        label: "ruta Dejarlo abierto, terminal activa sin reparar",
        flags: { timeline: 2, "lan-boss": 1, "oro-boss": 1, "ia-boss": 1 },
      },
      {
        key: "copia-reparada",
        label: "ruta Guardar una copia con servidor reparado",
        flags: {
          timeline: 3,
          "lan-boss": 1,
          "oro-boss": 1,
          "ia-boss": 1,
          repaired: 1,
          record: 1,
        },
      },
      {
        key: "investigacion-reparada",
        label: "ruta Investigar con Mystee con servidor reparado",
        flags: {
          timeline: 4,
          "lan-boss": 1,
          "oro-boss": 1,
          "ia-boss": 1,
          repaired: 1,
          record: 1,
        },
      },
    ];
    for (const variant of nucleoVariants) {
      out.push(
        await captureField({
          id: `nucleo-${variant.key}`,
          categoria: "campo",
          descripcion: `Núcleo de Lagvos, llegada; ${variant.label}.`,
          ...nucleoBase,
          flags: variant.flags,
        }),
      );
    }
    out.push(
      await captureField({
        id: "nucleo-terminal-aviso",
        categoria: "campo",
        hud: true,
        descripcion:
          "Núcleo, terminal inferior izquierda; aviso contextual «Z o Enter: Usar terminal» con la ruta Investigar reparada.",
        map: "nucleo",
        x: 3,
        y: 12,
        dir: "up",
        flags: {
          timeline: 4,
          "lan-boss": 1,
          "oro-boss": 1,
          "ia-boss": 1,
          repaired: 1,
          record: 1,
        },
      }),
    );

    out.push(
      await captureField({
        id: "nucleo-llegada-banner",
        categoria: "campo",
        hud: true,
        banner: 2.5,
        descripcion:
          "Núcleo de Lagvos, llegada desde la Cueva en (10,12,up) con el rótulo del mapa visible; Lagvos se ve entero y el cartel no lo tapa.",
        ...nucleoBase,
        flags: { "oro-boss": 1, "ia-boss": 1 },
        extra: { camaraPx: "40,-2", banner: 2.5 },
      }),
    );

    // Cueva 2036: refugio humano y zona abandonada con la misma cámara.
    out.push(
      await captureField({
        id: "cueva-refugio",
        categoria: "campo",
        descripcion:
          "Alcantarillas de Datos 2036, cámara (24,64) hacia el refugio y el panel del muro sur; ruta Investigar con servidor reparado (señal humana).",
        map: "cueva",
        x: 9,
        y: 13,
        dir: "up",
        flags: {
          timeline: 4,
          "lan-boss": 1,
          "oro-boss": 1,
          "ia-boss": 1,
          repaired: 1,
          record: 1,
        },
        extra: { camaraPx: "24,64", foco: "refugio de la Cueva" },
      }),
    );
    out.push(
      await captureField({
        id: "cueva-abandonada",
        categoria: "campo",
        descripcion:
          "Alcantarillas de Datos 2036, cámara (24,64) hacia el refugio y el panel del muro sur; ruta Cerrar el hilo (señal apagada, zona abandonada).",
        map: "cueva",
        x: 9,
        y: 13,
        dir: "up",
        flags: { timeline: 1, "lan-boss": 1, "oro-boss": 1, "ia-boss": 1 },
        extra: { camaraPx: "24,64", foco: "refugio de la Cueva" },
      }),
    );

    // Diálogos: con retrato y selector, con retrato, sin retrato y narración.
    out.push(
      await captureDialogue({
        id: "dialogo-eleccion",
        categoria: "dialogo",
        descripcion:
          "LAN 2005, diálogo de decisión del Viejo Mod con retrato y selector de cinco opciones.",
        map: "lan",
        ...fieldBase,
        flags: { "lan-boss": 1, mystee: 1 },
        who: "viejo-mod",
        text: "¿Qué hacemos con el hilo?",
        choices: [
          "Cerrar el hilo",
          "Dejarlo abierto",
          "Guardar una copia",
          "Investigar con Mystee",
          "Decidir después",
        ],
      }),
    );
    out.push(
      await captureDialogue({
        id: "dialogo-mystee",
        categoria: "dialogo",
        descripcion: "LAN 2005, pista de Mystee con retrato y sin selector (ruta Investigar).",
        map: "lan",
        ...fieldBase,
        flags: { "lan-boss": 1, timeline: 4, mystee: 1 },
        who: "mystee",
        text: "Yo estaba en el PC 06. El 07, justo al lado, estaba desenchufado.",
      }),
    );
    out.push(
      await captureDialogue({
        id: "dialogo-narracion",
        categoria: "dialogo",
        descripcion:
          "LAN 2005, narración sin retrato ni nombre tras cerrar el hilo (ruta Cerrar el hilo).",
        map: "lan",
        ...fieldBase,
        flags: { "lan-boss": 1, timeline: 1 },
        who: null,
        text: "Hilo cerrado. Mensajes pendientes: 0. En la última fila se apaga un monitor.",
      }),
    );
    out.push(
      await captureDialogue({
        id: "dialogo-lagvos",
        categoria: "dialogo",
        descripcion:
          "Núcleo, presentación de Lagvos: nombre y color propios sin retrato, sobre la llegada.",
        map: "nucleo",
        ...nucleoBase,
        flags: {
          timeline: 4,
          "lan-boss": 1,
          "oro-boss": 1,
          "ia-boss": 1,
          repaired: 1,
          record: 1,
        },
        who: "lagvos",
        text: "Bienvenidos. Os he leído a todos. Cada post, cada firma, cada hilo de cuarenta páginas.",
      }),
    );

    // Combate: escena preparada de ATB contra Spambot y Troll.
    out.push(
      await captureCombat({
        id: "combate",
        categoria: "combate",
        descripcion:
          "Combate ATB preparado contra Spambot y Troll: grupo base, guardia activa, menú de comando y avisos de daño.",
        map: "lan",
        x: 15,
        y: 5,
        dir: "up",
        flags: {},
      }),
    );

    return out;
  } finally {
    Math.random = originalRandom;
  }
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

function itxtChunk(keyword, text) {
  const data = Buffer.concat([
    Buffer.from(keyword, "latin1"),
    Buffer.from([0, 0, 0, 0, 0]),
    Buffer.from(text, "utf8"),
  ]);
  return pngChunk("iTXt", data);
}

function withMetadata(png, meta) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!png.subarray(0, 8).equals(signature)) throw new Error("PNG no válido");
  const estado = JSON.stringify(meta.estado);
  const chunks = [
    itxtChunk("Title", meta.id),
    itxtChunk("Description", meta.descripcion),
    itxtChunk("Software", "scripts/captura-temporal.mjs"),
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

const server = await createServer({
  root: resolve(import.meta.dirname, ".."),
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
try {
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio"] });
  try {
    const page = await browser.newPage();
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(async () => !!(await import("/src/game/game.ts")).game.stack.top);
    const shots = await page.evaluate(capture, SEED);
    const before = shots.find((shot) => shot.id === "fin-antes");
    const after = shots.find((shot) => shot.id === "fin-despues");
    if (!before || !after || before.pixelsFnv === after.pixelsFnv)
      throw new Error("El portal no cambia al derrotar a Banhammer");
    const seen = new Set();
    for (const shot of shots) {
      if (seen.has(shot.archivo)) throw new Error(`Archivo duplicado: ${shot.archivo}`);
      seen.add(shot.archivo);
    }
    await mkdir(output, { recursive: true });
    const manifest = {
      script: "scripts/captura-temporal.mjs",
      ancho: 256,
      alto: 224,
      tipo: "montaje",
      nota: "Capturas sintéticas reproducibles; no son recorridos de partida ni tocan localStorage.",
      tiempo: 0,
      semilla: SEED,
      escenas: [],
    };
    for (const shot of shots) {
      const png = withMetadata(Buffer.from(shot.png, "base64"), shot);
      const path = resolve(output, shot.archivo);
      await writeFile(path, png);
      manifest.escenas.push({
        id: shot.id,
        archivo: shot.archivo,
        tipo: shot.tipo,
        categoria: shot.categoria,
        descripcion: shot.descripcion,
        estado: shot.estado,
        pixelsFnv: shot.pixelsFnv,
        sha256: createHash("sha256").update(png).digest("hex"),
        bytes: png.length,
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
