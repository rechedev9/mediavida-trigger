import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { itemDef } from "../src/data/items";
import * as input from "../src/engine/input";
import { type Scene, SceneStack } from "../src/engine/scene";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { EndingScene } from "../src/game/ending";
import { FieldScene } from "../src/game/field";
import { game, update } from "../src/game/game";
import { GameOverScene } from "../src/game/gameover";
import { ShopScene } from "../src/game/shop";
import * as saves from "../src/game/state";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

type Dir = "up" | "down" | "left" | "right";
type Route = "open" | "copy" | "trace";

type DialogueView = {
  scene: Scene;
  menu: { items: { label: string }[]; index: number } | null;
  ready: boolean;
};

function menuItems(value: unknown): { label: string }[] | null {
  if (!Array.isArray(value)) return null;
  const items: { label: string }[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.label !== "string") return null;
    items.push({ label: item.label });
  }
  return items;
}

function dialogue(scene: Scene | null): DialogueView | null {
  if (!scene?.transparent || scene instanceof BattleScene || scene instanceof ShopScene)
    return null;
  const raw: unknown = scene;
  if (!isRecord(raw)) return null;
  const { menu, shown, page, pages } = raw;
  if (typeof shown !== "number" || typeof page !== "number" || !Array.isArray(pages)) return null;
  let total = 0;
  const rawLines = pages[page];
  if (Array.isArray(rawLines))
    for (const line of rawLines) if (typeof line === "string") total += Array.from(line).length;
  let view: DialogueView["menu"] = null;
  if (isRecord(menu) && typeof menu.index === "number") {
    const items = menuItems(menu.items);
    if (items) view = { items, index: menu.index };
  }
  return { scene, menu: view, ready: page === pages.length - 1 && shown >= total };
}

// Piloto en modo Espera. Selecciona órdenes del menú; el ATB, daño, botín y XP son del juego.
function command(b: BattleScene): input.Button | undefined {
  const actor = b["actor"];
  if (!actor || b["busy"]) return undefined;
  type Pick =
    | { kind: "attack" }
    | { kind: "tech"; id: string }
    | { kind: "item"; id: string; target: unknown };
  const boss = b["encounter"].boss;
  const options = b["techsFor"](actor);
  const hasTech = (name: string) => options.some((o) => o.enabled && o.tech.id === name);
  const dead = b["party"].find((f) => f.hp === 0);
  const wounded = b["party"]
    .filter((f) => f.hp > 0 && f.hp < f.maxHp * 0.45)
    .toSorted((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
  const healer = b["party"].find((f) => f.id === "don_verde" || f.id === "xboss");
  const items = game.state.items;
  let action: Pick | undefined;
  if (dead && hasTech("desbaneo")) action = { kind: "tech", id: "desbaneo" };
  else if (dead && items.desbaneo) action = { kind: "item", id: "desbaneo", target: dead };
  else if (wounded && actor !== healer && items["cafe-doble"])
    action = { kind: "item", id: "cafe-doble", target: wounded };
  else if (healer && healer.hp > 0 && healer.mp < 8 && items.cerveza)
    action = { kind: "item", id: "cerveza", target: healer };
  else if (wounded && wounded.hp < wounded.maxHp * 0.5 && actor !== healer && items.cafe)
    action = { kind: "item", id: "cafe", target: wounded };
  if (!action) {
    const healThreshold = actor.id === "xboss" ? 85 : 35;
    const weak = b["foes"][0]?.enemy?.weak ?? [];
    const weakness = options.find(
      (o) =>
        o.enabled &&
        (o.tech.kind === "magic" || o.tech.kind === "physical") &&
        o.tech.element &&
        weak.includes(o.tech.element),
    );
    const priority = [
      ...(boss && !actor.guard ? ["ahorro"] : []),
      ...(b["party"].some((f) => f.hp < f.maxHp - healThreshold)
        ? ["cafe-para-todos", "red-neuronal"]
        : []),
      ...(b["foes"].length > 1 ? ["cita-multiple", "hilo-cortado", "rafaga"] : []),
      ...(weakness ? [weakness.tech.id] : []),
      "bump",
      "chat-helado",
      "overclock",
      "headshot",
      "awp",
      "spoiler",
      "critica-fria",
      "huchazo",
      "prompt-oscuro",
    ];
    const id = priority.find(hasTech);
    action = id ? { kind: "tech", id } : { kind: "attack" };
  }
  if (b["ui"] === "target") {
    if (action.kind === "item" || action.kind === "tech") {
      const desired =
        action.kind === "item"
          ? action.target
          : dead && action.id === "desbaneo"
            ? dead
            : undefined;
      if (desired && b["targets"][b["targetIndex"]] !== desired) return "down";
    }
    return "confirm";
  }
  if (b["ui"] === "command") {
    const index = action.kind === "attack" ? 0 : action.kind === "tech" ? 1 : 2;
    return b["command"].index === index ? "confirm" : "down";
  }
  const i = b["list"].index;
  if (action.kind === "tech")
    return b["techOptions"][i]?.tech.id === action.id ? "confirm" : "down";
  if (action.kind === "item") return b["itemIds"][i] === action.id ? "confirm" : "down";
  return "confirm";
}

// Compra en la tienda de El Fin del Hilo hasta agotar existencias objetivo o karma.
function shopStep(scene: ShopScene): input.Button {
  const raw: unknown = scene;
  if (!isRecord(raw)) return "cancel";
  const ids = raw.ids;
  const menu = raw.menu;
  if (!Array.isArray(ids) || !isRecord(menu) || typeof menu.index !== "number") return "cancel";
  const goals: [string, number][] = [
    ["desbaneo", 2],
    ["cafe-doble", 5],
    ["cerveza", 4],
  ];
  for (const [id, goal] of goals) {
    const row = ids.findIndex((value) => value === id);
    const item = itemDef(id);
    if (row < 0 || !item || (game.state.items[id] ?? 0) >= goal) continue;
    if (game.state.karma < item.price) continue;
    if (menu.index === row) return "confirm";
    return menu.index < row ? "down" : "up";
  }
  return "cancel";
}

type PlayResult = {
  endings: string[];
  battles: string[][];
  bosses: string[];
  lines: string[];
  levels: number[];
};

// Sin navegador: entradas sintéticas, partida en memoria, colisiones de los tiles publicados y
// combates reales. Cada desplazamiento pasa por FieldScene.update, incluidas las transiciones y
// los encuentros. Las respuestas de diálogo se eligen recorriendo el menú con el cursor.
async function play(route: Route, scenario: "unsigned" | "signed" | "single"): Promise<PlayResult> {
  const previous = { ...game };
  let button: input.Button | undefined;
  let slot = "";
  let seed = 25;
  const pressed = (key: input.Button) => key === button;
  const answers: string[] = [];
  const mocks = [
    spyOn(input, "wasPressed").mockImplementation(pressed),
    spyOn(input, "wasRepeated").mockImplementation(pressed),
    spyOn(input, "isHeld").mockImplementation(pressed),
    spyOn(Math, "random").mockImplementation(() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }),
    spyOn(saves, "saveGame").mockImplementation((s) => {
      slot = saves.serialize(s);
      return true;
    }),
    spyOn(saves, "loadGame").mockImplementation(() => saves.parseSave(slot)),
    spyOn(tiles, "loadTileset").mockImplementation(async (id) => {
      const path = new URL(`../public/assets/tiles/${id}.tiles.json`, import.meta.url);
      const data = JSON.parse(readFileSync(path, "utf8"));
      return {
        id,
        image: null,
        columns: data.columns,
        size: data.tileSize,
        tiles: new Map(Object.entries(data.tiles)),
      };
    }),
  ];
  const bosses: string[] = [];
  const battles: string[][] = [];
  const lines: string[] = [];
  const endings: string[] = [];
  let field = new FieldScene();
  const frame = (key?: input.Button) => {
    button = key;
    update(1 / 36); // Dos píxeles por fotograma a pie.
  };
  async function settle() {
    for (let i = 0; i < 40000; i++) {
      const scene = game.stack.top;
      if (!field["busy"]) return;
      if (scene instanceof GameOverScene)
        throw new Error(
          `Derrota en ${game.state.map} @${game.state.x},${game.state.y} (${battles.at(-1)?.join(",")}) con ${bosses.join(", ")} ` +
            `[${battles.map((b) => b.join("+")).join(" | ")}] ` +
            JSON.stringify(
              saves
                .activeIds(game.state)
                .map((id) => [
                  id,
                  game.state.members[id]?.level,
                  game.state.members[id]?.hp,
                  game.state.members[id]?.mp,
                ]),
            ),
        );
      if (scene instanceof ShopScene) {
        frame(shopStep(scene));
      } else if (scene instanceof BattleScene) {
        frame(command(scene));
      } else {
        const view = dialogue(scene);
        if (view?.menu) {
          if (!view.ready) frame("confirm");
          else {
            const answer = answers[0];
            if (!answer)
              throw new Error(
                `Elección sin respuesta: ${view.menu.items.map((it) => it.label).join(" / ")}`,
              );
            const target = view.menu.items.findIndex((it) => it.label === answer);
            if (target < 0)
              throw new Error(
                `Respuesta «${answer}» fuera de: ${view.menu.items.map((it) => it.label).join(" / ")}`,
              );
            if (view.menu.index !== target) frame("down");
            else {
              answers.shift();
              frame("confirm");
            }
          }
        } else frame(scene?.transparent ? "confirm" : undefined);
      }
      await Promise.resolve();
    }
    throw new Error(`Escena sin resolver: ${game.state.map} ${game.stack.top?.constructor.name}`);
  }
  async function enter(state: saves.GameState | null) {
    if (!state) throw new Error("Guardado ilegible");
    answers.length = 0;
    game.state = state;
    const battle = field.battle.bind(field);
    field.battle = async (encounter) => {
      battles.push([...encounter.enemies]);
      if (encounter.boss) bosses.push(...encounter.enemies);
      return battle(encounter);
    };
    const say = field.say.bind(field);
    field.say = (who, text) => {
      lines.push(text);
      return say(who, text);
    };
    game.stack.reset(field);
    await field.enter(state);
    await settle();
  }
  async function press(...keys: input.Button[]) {
    for (const key of keys) frame(key);
    await settle();
  }
  function tilePath(from: { x: number; y: number }, to: { x: number; y: number }) {
    const cells = field["cells"];
    const h = cells.length;
    const w = cells[0]?.length ?? 0;
    const blocked: boolean[][] = Array.from({ length: h }, () =>
      Array.from({ length: w }, () => false),
    );
    const block = (x: number, y: number) => {
      const row = blocked[y];
      if (row) row[x] = true;
    };
    const isBlocked = (x: number, y: number) => blocked[y]?.[x] === true;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell: { solid?: boolean } | undefined = cells[y]?.[x];
        if (cell?.solid) block(x, y);
      }
    }
    for (const c of field["map"].chests) block(c.x, c.y);
    for (const n of field["npcs"]) {
      if (!n.visible) continue;
      const nx = Math.floor(n.x / tiles.TILE);
      const ny = Math.floor((n.y - 1) / tiles.TILE);
      if (!(nx === from.x && ny === from.y)) block(nx, ny);
    }
    if (isBlocked(to.x, to.y) && !(to.x === from.x && to.y === from.y)) return null;
    // Evitar activar encuentros que no son el destino del paseo.
    for (const s of field["map"].spawns) {
      if (!field["spawnVisible"](s)) continue;
      const sx = (s.x + 0.5) * tiles.TILE;
      const sy = (s.y + 1) * tiles.TILE;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const nearTarget = x === to.x && y === to.y;
          const adjacent = Math.abs(x - to.x) + Math.abs(y - to.y) <= 1;
          if (nearTarget || adjacent) continue;
          const cx = (x + 0.5) * tiles.TILE;
          const cy = (y + 1) * tiles.TILE;
          if (Math.hypot(cx - sx, cy - sy) <= 22) block(x, y);
        }
    }
    const start = from.y * w + from.x;
    const goal = to.y * w + to.x;
    const prev: (number | null)[] = Array.from({ length: w * h }, () => null);
    prev[start] = start;
    const queue: number[] = [start];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur === undefined || cur === goal) break;
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const idx = ny * w + nx;
        if (prev[idx] !== null || isBlocked(nx, ny)) continue;
        prev[idx] = cur;
        queue.push(idx);
      }
    }
    if (prev[goal] === null) return null;
    const path: { x: number; y: number }[] = [];
    let cur = goal;
    while (cur !== start) {
      const px = prev[cur];
      if (px == null) break;
      path.push({ x: cur % w, y: Math.floor(cur / w) });
      cur = px;
    }
    return path.toReversed();
  }
  async function walk(x: number, y: number, to?: string) {
    const p = field["player"];
    const map = game.state.map;
    const tx = (x + 0.5) * tiles.TILE,
      ty = (y + 1) * tiles.TILE;
    let path: { x: number; y: number }[] = [];
    let tileX = Number.NaN;
    let tileY = Number.NaN;
    let blockedFrames = 0;
    let lastX = p.x;
    let lastY = p.y;
    for (let i = 0; i < 1600 && (p.x !== tx || p.y !== ty); i++) {
      const cx = Math.floor(p.x / tiles.TILE);
      const cy = Math.floor((p.y - 1) / tiles.TILE);
      if (!path.length || cx !== tileX || cy !== tileY || blockedFrames >= 6) {
        tileX = cx;
        tileY = cy;
        blockedFrames = 0;
        path = tilePath({ x: cx, y: cy }, { x, y }) ?? [];
      }
      const next = path[0];
      let key: input.Button;
      if (next) {
        const wx = (next.x + 0.5) * tiles.TILE;
        const wy = (next.y + 1) * tiles.TILE;
        if (p.x !== wx) key = p.x < wx ? "right" : "left";
        else if (p.y !== wy) key = p.y < wy ? "down" : "up";
        else {
          path.shift();
          continue;
        }
      } else {
        key = p.x < tx ? "right" : p.x > tx ? "left" : p.y < ty ? "down" : "up";
      }
      frame(key);
      if (field["busy"]) await settle();
      if (game.state.map !== map || game.stack.top instanceof EndingScene) break;
      if (p.x === lastX && p.y === lastY) blockedFrames++;
      else blockedFrames = 0;
      lastX = p.x;
      lastY = p.y;
    }
    expect(game.state.map).toBe(to ?? map);
    if (!to && game.stack.top === field)
      expect([map, game.state.x, game.state.y]).toEqual([map, x, y]);
  }
  async function talk(stand: [number, number], dir: Dir, expected: string[] = []) {
    await walk(stand[0], stand[1]);
    if (field["player"].dir !== dir) frame(dir);
    answers.push(...expected);
    frame("confirm");
    await settle();
    expect(answers).toHaveLength(0);
  }
  async function save() {
    slot = "";
    answers.push("Guardar");
    await press("confirm");
    expect(answers).toHaveLength(0);
    expect(saves.parseSave(slot)?.map).toBe(game.state.map);
  }
  async function reload() {
    const state = saves.loadGame();
    if (!state) throw new Error("No se pudo recargar el guardado");
    field = new FieldScene();
    await enter(state);
  }
  async function formation(healer: string) {
    const order = game.state.order;
    const from = order.indexOf("stiles");
    const to = order.indexOf(healer);
    if (from < 0 || to < 0) throw new Error(`No se puede formar con ${healer}`);
    const keys: input.Button[] = ["menu", "down", "down", "down", "confirm"];
    for (let i = 0; i < from; i++) keys.push("down");
    keys.push("confirm");
    for (let i = 0; i < (to - from + order.length) % order.length; i++) keys.push("down");
    keys.push("confirm", "cancel", "cancel");
    await press(...keys);
  }
  async function finish(): Promise<string> {
    const top = game.stack.top;
    if (!(top instanceof EndingScene)) throw new Error("Faltan los créditos");
    const title = top["lines"][1]?.text ?? "";
    expect(top["lines"].at(-1)?.text).toBe("FIN");
    endings.push(title);
    return title;
  }
  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    game.fade = { ...game.fade };
    await enter(saves.newGame());
    await walk(15, 10);
    await walk(7, 9);
    await talk([7, 9], "up");
    await walk(12, 6);
    await walk(14, 5);
    await press("confirm");
    expect(game.state.map).toBe("lan");
    expect(field.flag("portal1")).toBe(1);

    // Encuentros de la LAN, recluta opcional de Mystee y guardado junto a la puerta.
    await walk(4, 17);
    await walk(24, 17);
    if (route === "trace") {
      await walk(12, 17);
      await walk(12, 11);
      await talk([8, 11], "up");
      expect(field.flag("mystee")).toBe(1);
      expect(game.state.order).toContain("mystee");
      await walk(12, 11);
      await walk(12, 16);
      await walk(16, 16);
    } else {
      await walk(16, 16);
    }
    await save();
    expect(game.state.map).toBe("lan");

    // Gran Troll y decisión de ruta (el bot mueve el cursor hasta la opción pedida).
    const label = {
      open: "Dejarlo abierto",
      copy: "Guardar una copia",
      trace: "Investigar con Mystee",
    }[route];
    answers.push(label, "Confirmar");
    await walk(15, 9);
    await walk(15, 4);
    expect(field.flag("lan-boss")).toBe(1);
    expect(field.flag("timeline")).toBe({ open: 2, copy: 3, trace: 4 }[route]);
    expect(bosses).toEqual(["gran-troll"]);
    if (route === "trace")
      expect(lines.join(" ")).toContain("El 07, justo al lado, estaba desenchufado");
    if (route === "copy") expect(lines.join(" ")).toContain("disquete");

    // LAN -> Fin del Hilo -> 2011.
    await walk(14, 19, "fin");
    await walk(9, 4);
    await walk(15, 3, "oro");

    // Reclutar a Don_Verde (oeste) y Cryoned (este) para abrir la mansión.
    await walk(14, 17);
    await walk(11, 17);
    await walk(11, 16);
    await walk(4, 16);
    await walk(4, 10);
    await talk([4, 10], "right");
    expect(field.flag("don_verde")).toBe(1);
    // El camino natural por el centro activa el encuentro de multicuentas (s1).
    await walk(8, 9);
    await walk(25, 10);
    await talk([25, 10], "left");
    expect(field.flag("cryoned")).toBe(1);
    expect(field.flag("mafia-open")).toBe(1);
    await formation("don_verde");
    expect(saves.activeIds(game.state)).toContain("don_verde");

    if (route === "open" && scenario === "signed") {
      // Lista de Jastro: Kaos (noroeste del puente) y hda (este del puente).
      await walk(25, 10);
      await walk(12, 10);
      await walk(12, 8);
      await talk([12, 8], "left", ["Pasar lista"]);
      expect(field.flag("lista-jastro")).toBe(1);
      await walk(18, 8);
      await walk(18, 6);
      await talk([18, 6], "up");
      expect(field.flag("firma-kaos")).toBe(1);
      await walk(18, 10);
      await walk(19, 10);
      await walk(19, 14);
      await talk([19, 14], "right");
      expect(field.flag("firma-hda")).toBe(1);
      await walk(19, 10);
      await walk(12, 10);
      await walk(12, 8);
      await talk([12, 8], "left");
      expect(field.flag("relay")).toBe(1);
      await walk(14, 8);
      await walk(14, 3, "mafia");
    } else if (route === "open") {
      await walk(25, 17);
      await walk(14, 17);
      await walk(14, 3, "mafia");
    } else {
      // Copia e investigación: hda en 2011, al este del puente.
      await walk(25, 14);
      await walk(21, 14);
      if (route === "trace") {
        await talk([21, 14], "left", ["PC 06", "PC 07"]);
        expect(lines.join(" ")).toContain("El 06 era el mío");
      } else {
        await talk([21, 14], "left");
      }
      expect(field.flag("record")).toBe(1);
      await walk(14, 14);
      await walk(14, 3, "mafia");
    }

    // Mansión de Mafia: encuentros normales, descanso en el guardado y Banhammer.
    await walk(13, 13);
    await save();
    // Con la semilla 25, la recarga sin firmas necesita una visita más para vencer a Lagvos.
    const visits = scenario === "unsigned" ? 7 : 6;
    for (let visit = 0; visit < visits; visit++) {
      if (visit > 0) {
        await walk(10, 15, "oro");
        await walk(14, 3, "mafia");
      }
      await walk(9, 12);
      await walk(4, 12);
      await walk(13, 13);
      await save();
      await walk(13, 4);
      await walk(15, 4);
      await walk(13, 13);
      await save();
    }
    await walk(10, 4);
    expect(field.flag("oro-boss")).toBe(1);
    expect(game.state.items["maquina-bump"]).toBe(1);
    await walk(10, 15, "oro");
    expect(game.state.map).toBe("oro");

    if (route === "open") {
      await walk(14, 21, "fin");
      await walk(13, 4);
      await walk(13, 8);
      await talk([13, 8], "right");
      await walk(9, 9, "futuro");
    } else {
      // Volver a la LAN a instalar la pieza y comprar en El Fin del Hilo.
      await walk(14, 21, "fin");
      await walk(9, 3, "lan");
      await walk(14, 7);
      await walk(15, 7);
      await talk([15, 7], "up", ["Instalar la pieza"]);
      expect(field.flag("repaired")).toBe(1);
      expect(game.state.items["maquina-bump"]).toBeUndefined();
      await walk(14, 19, "fin");
      await walk(13, 8);
      await talk([13, 8], "right");
      await walk(9, 9, "futuro");
    }
    expect(game.state.items["cafe-doble"] ?? 0).toBeGreaterThan(0);

    // 2036: trampilla sellada, xBoSS, IA Suprema y viejo-mod -> Núcleo.
    await walk(14, 11);
    for (let i = 0; i < tiles.TILE * 2 && !field["busy"]; i++) frame("up");
    await settle();
    expect(game.state.map).toBe("futuro");
    expect(lines.at(-1)).toContain("trampilla sellada");
    await walk(12, 11);
    await walk(12, 8);
    await walk(13, 8);
    await talk([13, 8], "right");
    expect(field.flag("xboss")).toBe(1);
    expect(game.state.order).toContain("xboss");
    if (route === "open") {
      if (scenario === "signed") {
        expect(lines.join(" ")).toContain("Reconozco las firmas de Jastro");
      } else {
        expect(lines.join(" ")).toContain("¿Humanos? ¿Escribiendo a mano?");
      }
    } else {
      expect(lines.join(" ")).toContain("Alguien ha abierto un canal con la LAN");
    }
    await walk(14, 10, "cueva");
    await walk(14, 8);
    expect(field.flag("ia-boss")).toBe(1);
    await walk(14, 11);
    await talk([14, 11], "down", ["Entrar"]);
    expect(game.state.map).toBe("nucleo");

    // Guardado real en el Núcleo y recarga para separar los desenlaces.
    await walk(14, 12);
    await save();
    expect(field.flag("timeline")).toBe({ open: 2, copy: 3, trace: 4 }[route]);

    if (route === "open" && scenario === "unsigned") {
      await reload();
      expect(game.state.map).toBe("nucleo");
      expect(field.flag("timeline")).toBe(2);
      expect(field.flag("lan-boss")).toBe(1);
      await walk(4, 12);
      await walk(4, 11);
      await talk([4, 11], "left", ["Desconectar"]);
      expect(game.stack.top).toBe(field);
      await walk(10, 6);
      expect(await finish()).toBe("Después del ruido");
    } else if (route === "open") {
      await walk(4, 12);
      await walk(4, 11);
      await talk([4, 11], "left", ["Escuchar", "Rechazar"]);
      expect(game.stack.top).toBe(field);
      await walk(10, 6);
      expect(await finish()).toBe("La quedada");
      const lagvosFights = bosses.filter((id) => id === "lagvos").length;
      await reload();
      expect(field.flag("repaired")).toBe(0);
      await walk(4, 12);
      await walk(4, 11);
      await talk([4, 11], "left", ["Escuchar", "Ceder mi cuenta"]);
      expect(field.flag("eternal")).toBe(1);
      expect(bosses.filter((id) => id === "lagvos").length).toBe(lagvosFights);
      expect(await finish()).toBe("Lagvos eterno");
    } else {
      const peace = route === "copy" ? "Renacimiento" : "Una silla más";
      const fight = route === "copy" ? "La última copia" : "La silla vacía";
      await walk(4, 12);
      await walk(4, 11);
      await talk([4, 11], "left", ["Yo me apunto"]);
      expect(field.flag("answered")).toBe(1);
      expect(await finish()).toBe(peace);
      await reload();
      expect(field.flag("repaired")).toBe(1);
      expect(field.flag("record")).toBe(1);
      expect(field.flag("answered")).toBe(0);
      expect(game.state.items["maquina-bump"]).toBeUndefined();
      await walk(4, 12);
      await walk(4, 11);
      await talk([4, 11], "left", ["Desconectar"]);
      expect(game.stack.top).toBe(field);
      await walk(10, 6);
      expect(await finish()).toBe(fight);
    }

    const levels = saves.activeIds(game.state).map((id) => game.state.members[id]?.level ?? 0);
    return { endings, battles, bosses, lines, levels };
  } finally {
    for (const mock of mocks) mock.mockRestore();
    Object.assign(game, previous);
  }
}

test("V43: abierta sin firmas por el Núcleo y Lagvos", async () => {
  const result = await play("open", "unsigned");
  expect(result.endings).toEqual(["Después del ruido"]);
  expect(result.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
  expect(result.battles.some((e) => e.join(",") === "spambot,spambot,clon")).toBe(true);
  expect(result.levels).toEqual([12, 12, 12]);
});

test("V43: abierta con firmas de Jastro, rechazo y cesión", async () => {
  const result = await play("open", "signed");
  expect(result.endings).toEqual(["La quedada", "Lagvos eterno"]);
  expect(result.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
  expect(result.lines.join(" ")).toContain("Kaos y hda, de su puño y letra");
  expect(result.levels).toEqual([11, 11, 11]);
});

test("V43: copia con disquete, reparación y dos desenlaces", async () => {
  const result = await play("copy", "single");
  expect(result.endings).toEqual(["Renacimiento", "La última copia"]);
  expect(result.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
  expect(result.lines.join(" ")).toContain("¡Un disquete!");
  expect(result.levels).toEqual([11, 11, 11]);
});

test("V43: investigación con Mystee, PC 07 y dos desenlaces", async () => {
  const result = await play("trace", "single");
  expect(result.endings).toEqual(["Una silla más", "La silla vacía"]);
  expect(result.bosses).toEqual(["gran-troll", "banhammer", "ia-suprema", "lagvos"]);
  expect(result.lines.join(" ")).toContain("¡El 07! Sin corriente");
  expect(result.levels).toEqual([11, 11, 11]);
});
