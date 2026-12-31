import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { itemDef } from "../src/data/items";
import { enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import { maxHp, maxMp, gainXp } from "../src/game/combat";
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
import { TacticalScene } from "../src/game/tactics/scene";
import { SAVE_AFTER_GRAN_TROLL } from "./fixtures/temporal";
import { tacticalCommand } from "./tactical-pilot";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

type Dir = "up" | "down" | "left" | "right";
type Mode = "atb" | "tactics";
type CaseId = "closed" | "open-unsigned" | "open-signed" | "copy" | "trace" | "legacy";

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
  if (scene?.transparent !== true || scene instanceof BattleScene || scene instanceof ShopScene)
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

// Piloto ATB en modo Espera (heredado de tests/v43.test.ts).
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
function shopStep(scene: ShopScene, tactical: boolean): input.Button {
  const raw: unknown = scene;
  if (!isRecord(raw)) return "cancel";
  const ids = raw.ids;
  const menu = raw.menu;
  if (!Array.isArray(ids) || !isRecord(menu) || typeof menu.index !== "number") return "cancel";
  const goals: [string, number][] = tactical
    ? [
        ["cafe-doble", 40],
        ["cerveza", 20],
        ["cafe", 10],
      ]
    : [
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

// Elecciones de las escenas añadidas por ?tactics=all que no fijan ruta ni final:
// decir la verdad en la LAN, luchar sin acuerdo y rechazar testimonios cuando no toca.
function tacticalChoice(labels: readonly string[]): number {
  // Acuerdos reales cuando la prueba obtenida en la ruta los habilita.
  for (const pattern of [
    /^Que Tute presente/,
    /^Que Mystee corrobore/,
    /^Retirar el apoyo al Banhammer/,
    /^Que la comunidad retire/,
    /^Usar el repetidor/,
    /^Presentar el registro/,
    /^Citar el registro/,
    /^Presentar la prueba$/,
    /^Mostrar (?:la )?prueba/,
    /^Decir la verdad/,
  ]) {
    const index = labels.findIndex((label) => pattern.test(label));
    if (index >= 0) return index;
  }
  for (const label of [
    "Luchar ahora",
    "Luchar",
    "Retirarse y luchar",
    "Resolverlo en combate",
    "Dejar que lo resuelva el combate",
  ]) {
    const index = labels.indexOf(label);
    if (index >= 0) return index;
  }
  return labels.findIndex((label) => label.startsWith("Resolverlo sin"));
}

type PlayResult = {
  endings: string[];
  battles: string[][];
  bosses: string[];
  lines: string[];
  levels: number[];
  flags: Record<string, number>;
  tacticalBattles: number;
  saves: number;
  loads: number;
};

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function setSearch(search: string) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
}

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

test("T22: futuro/s5 sin espacio usa ATB y entrega una sola recompensa", async () => {
  const previous = { ...game };
  const map = mapDef("futuro");
  const spawn = map.spawns.find((s) => s.id === "s5");
  if (!spawn) throw new Error("Falta futuro/s5");
  const state = saves.newGame();
  state.map = map.id;
  state.x = 2;
  state.y = 18;
  state.order = ["novato", "stiles", "tute07011988"];
  for (const id of state.order) {
    const def = memberDef(id);
    state.members[id] = { id, level: 11, xp: 0, hp: maxHp(def, 11), mp: maxMp(def, 11) };
  }
  const enemies = spawn.encounter.enemies.map(enemyDef);
  const karma = state.karma + enemies.reduce((n, e) => n + e.karma, 0);
  const xp = gainXp({ level: 11, xp: 0, gained: enemies.reduce((n, e) => n + e.xp, 0) });
  let seed = 25;
  let button: input.Button | undefined;
  const pressed = (k: input.Button) => k === button;
  const mocks = [
    spyOn(input, "wasPressed").mockImplementation(pressed),
    spyOn(input, "wasRepeated").mockImplementation(pressed),
    spyOn(input, "isHeld").mockImplementation(pressed),
    spyOn(Math, "random").mockImplementation(
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32,
    ),
  ];
  try {
    setSearch("?tactics=all");
    Object.assign(game, {
      state,
      stack: new SceneStack(),
      timers: new Timers(),
      fade: { ...game.fade },
    });
    const field = new FieldScene();
    field["map"] = map;
    let won: boolean | undefined;
    const result = field.battle(spawn.encounter, spawn).then((value) => {
      won = value;
    });
    let atb = false;
    for (let i = 0; i < 20000; i++) {
      if (won !== undefined) break;
      const top = game.stack.top;
      if (top instanceof TacticalScene || top instanceof GameOverScene)
        throw new Error("Salida ATB incorrecta");
      if (top instanceof BattleScene) atb = true;
      button = top instanceof BattleScene ? command(top) : "confirm";
      update(1 / 36);
      await Promise.resolve();
    }
    expect(atb).toBe(true);
    expect(won).toBe(true);
    await result;
    expect(state.karma).toBe(karma);
    for (const id of state.order)
      expect(state.members[id]).toMatchObject({ xp: xp.xp, level: xp.level });
    expect(state.flags["agreement:futuro:s5"]).toBeUndefined();
  } finally {
    for (const mock of mocks) mock.mockRestore();
    Object.assign(game, previous);
    restoreLocation();
  }
});

// Sin navegador: entradas sintéticas, partida en memoria, colisiones de los tiles publicados y
// combates reales. Los jefes y encuentros se registran al entrar en FieldScene.battle; jamás se
// sustituye su resultado. En ?tactics=all el menú táctico lo conduce tacticalCommand.
async function play(id: CaseId, mode: Mode): Promise<PlayResult> {
  const tactical = mode === "tactics";
  setSearch(tactical ? "?tactics=all" : "");
  const previous = { ...game };
  let button: input.Button | undefined;
  let slot = "";
  let seed = 25;
  let savesWritten = 0;
  let savesLoaded = 0;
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
      savesWritten++;
      slot = saves.serialize(s);
      return true;
    }),
    spyOn(saves, "loadGame").mockImplementation(() => {
      savesLoaded++;
      return saves.parseSave(slot);
    }),
    spyOn(tiles, "loadTileset").mockImplementation(async (tilesetId) => {
      const path = new URL(`../public/assets/tiles/${tilesetId}.tiles.json`, import.meta.url);
      const data = JSON.parse(readFileSync(path, "utf8"));
      return {
        id: tilesetId,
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
  const seenTactical = new WeakSet<TacticalScene>();
  let tacticalBattles = 0;
  let lastTactical: TacticalScene | null = null;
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
                .map((memberId) => [
                  memberId,
                  game.state.members[memberId]?.level,
                  game.state.members[memberId]?.hp,
                  game.state.members[memberId]?.mp,
                ]),
            ) +
            ` karma=${game.state.karma} items=${JSON.stringify(game.state.items)}` +
            (lastTactical
              ? ` ronda=${lastTactical.match.round} restos=${JSON.stringify(lastTactical.items)} actores=${lastTactical.match.units.map((u) => `${u.id}:${u.hp}/${u.maxHp}@${u.x},${u.y}`).join(";")} log=${lastTactical.match.log.slice(-8).join(" / ")}`
              : ""),
        );
      if (scene instanceof ShopScene) {
        frame(shopStep(scene, tactical));
      } else if (scene instanceof TacticalScene) {
        lastTactical = scene;
        if (!seenTactical.has(scene)) {
          seenTactical.add(scene);
          tacticalBattles++;
        }
        frame(tacticalCommand(scene));
      } else if (scene instanceof BattleScene) {
        frame(command(scene));
      } else {
        const view = dialogue(scene);
        if (view?.menu) {
          if (!view.ready) frame("confirm");
          else {
            const labels = view.menu.items.map((item) => item.label);
            const answer = answers[0];
            let target = -1;
            let consume = false;
            if (answer !== undefined && labels.includes(answer)) {
              target = labels.indexOf(answer);
              consume = true;
            } else if (tactical) {
              target = tacticalChoice(labels);
              if (target >= 0) consume = false;
            }
            if (target < 0)
              throw new Error(
                answer
                  ? `Respuesta «${answer}» fuera de: ${labels.join(" / ")}`
                  : `Elección sin respuesta: ${labels.join(" / ")}`,
              );
            if (view.menu.index !== target) frame("down");
            else {
              if (consume) answers.shift();
              frame("confirm");
            }
          }
        } else frame(scene?.transparent === true ? "confirm" : undefined);
      }
      await Promise.resolve();
    }
    const stuck = game.stack.top;
    const detail =
      stuck instanceof TacticalScene
        ? ` panel=${stuck["panel"]} index=${stuck["index"]} options=${stuck["options"].map((o) => o.label).join("|")} actor=${stuck.match.order[0]} units=${stuck.match.units.map((u) => `${u.key}:${u.side}:${u.hp}/${u.maxHp}@${u.x},${u.y}`).join(";")} log=${stuck.match.log.slice(-4).join(" / ")}`
        : "";
    throw new Error(
      `Escena sin resolver: ${game.state.map} ${game.stack.top?.constructor.name}${detail}`,
    );
  }

  async function enter(state: saves.GameState | null) {
    if (!state) throw new Error("Guardado ilegible");
    answers.length = 0;
    game.state = state;
    const battle = field.battle.bind(field);
    field.battle = async (encounter, spawn) => {
      battles.push([...encounter.enemies]);
      if (encounter.boss) bosses.push(...encounter.enemies);
      return battle(encounter, spawn);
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

  async function openChest(stand: [number, number], dir: Dir, item: string) {
    await walk(stand[0], stand[1]);
    if (field["player"].dir !== dir) frame(dir);
    const before = game.state.items[item] ?? 0;
    frame("confirm");
    await settle();
    expect(game.state.items[item] ?? 0).toBeGreaterThan(before);
  }

  async function save(specialize = false, relay = false) {
    slot = "";
    if (tactical && specialize) {
      // camp() -> specialize() -> saveMenu(): decisiones reales de los diálogos.
      answers.push("Especialización", "Daño +15%", "Daño +15%", "Guardar");
    } else if (tactical && relay) {
      // camp() -> relay() -> saveMenu(): repetidor [[], /\, O] resuelto con el diálogo real.
      answers.push("Repetidor", "Cuadrado []", "Triángulo /\\", "Círculo O", "Guardar");
    } else {
      answers.push("Guardar");
      if (tactical) answers.push("Guardar"); // camp() elige Guardar y después saveMenu().
    }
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

  async function formation(first: string, second: string) {
    const order = game.state.order;
    const from = order.indexOf(first);
    const to = order.indexOf(second);
    if (from < 0 || to < 0) throw new Error(`No se puede formar con ${first} y ${second}`);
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

  // Una sola pasada por la mansión en táctica; en ATB se conservan las visitas de v43/mv-025.
  async function mansion(passes: number, initialSave: boolean) {
    if (initialSave) {
      await walk(13, 13);
      await save();
    }
    for (let visit = 0; visit < passes; visit++) {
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
    if (tactical) {
      await talk([4, 10], "left"); // Papeletas del voto 125: prueba para el juicio.
      await openChest([18, 3], "up", "cafe-doble");
    }
    await walk(10, 4);
    expect(field.flag("oro-boss")).toBe(1);
    expect(game.state.items["maquina-bump"]).toBe(1);
    await walk(10, 15, "oro");
    expect(game.state.map).toBe("oro");
  }

  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    game.fade = { ...game.fade };
    const legacyStart = id === "legacy" ? saves.parseSave(SAVE_AFTER_GRAN_TROLL) : null;
    await enter(legacyStart ?? saves.newGame());

    if (id === "closed" || id === "legacy") {
      if (id === "closed") {
        // Plaza inicial -> LAN; cierre del hilo y recorrido lateral de la LAN.
        await walk(15, 10);
        await walk(7, 9);
        await talk([7, 9], "up");
        await walk(12, 6);
        await walk(14, 5);
        await press("confirm");
        expect(game.state.map).toBe("lan");
        expect(field.flag("portal1")).toBe(1);
        await walk(16, 16);
        await save(true);
        if (tactical) {
          await talk([2, 13], "up"); // Registro del hilo #69 en el PC del fondo.
          await talk([8, 11], "up"); // Reclutamiento real de Mystee.
          expect(game.state.order).toContain("mystee");
          await walk(22, 11); // Acuerdo con el Troll del escenario usando la prueba.
        }
        await walk(16, 17);
        await walk(4, 17);
        await walk(24, 17);
        await walk(16, 16);
        await save();
        answers.push("Cerrar el hilo", "Confirmar");
        await walk(15, 4);
        expect(field.flag("lan-boss")).toBe(1);
        expect(field.flag("timeline")).toBe(1);
        expect(bosses).toEqual(tactical ? [] : ["gran-troll"]);
        if (tactical) expect(field.flag("agreement:lan:boss")).toBe(1);
      }
      await walk(14, 17);
      await walk(16, 16);
      await save(id === "legacy");
      await reload();
      expect(field.flag("timeline")).toBe(id === "closed" ? 1 : 0);
      await walk(14, 19, "fin");
      await walk(9, 3, "lan");
      await walk(14, 19, "fin");
      await walk(9, 4);
      await walk(15, 3, "oro");
      await walk(14, 10);
      await walk(6, 10);
      await talk([6, 10], "left");
      expect(field.flag("don_verde")).toBe(1);
      expect(field.flag("mafia-open")).toBe(0);
      await walk(23, 10);
      await talk([23, 10], "right");
      expect(field.flag("cryoned")).toBe(1);
      expect(field.flag("mafia-open")).toBe(1);
      await formation("stiles", "don_verde");

      await walk(14, 3, "mafia");
      const passes = tactical ? 1 : id === "closed" ? 3 : 2;
      await mansion(passes, id === "closed");
      await walk(14, 21, "fin");
      await walk(10, 6);
      await walk(11, 6);
      await talk([11, 6], "right");
      expect(lines.join(" ")).toContain(
        id === "closed" ? "guardiana está desconectada" : "IA Suprema",
      );
      await walk(11, 8);
      await walk(13, 8);
      await talk([13, 8], "right"); // tienda
      if (tactical) await openChest([16, 9], "down", "cafe-doble");
      await walk(9, 9, "futuro");
      await walk(14, 11);
      for (let i = 0; i < tiles.TILE * 2 && !field["busy"]; i++) frame("up");
      await settle();
      expect(game.state.map).toBe("futuro");
      expect(lines.at(-1)).toContain("trampilla sellada");
      await walk(12, 8);
      await walk(13, 8);
      await talk([13, 8], "right");
      expect(field.flag("xboss")).toBe(1);
      expect(game.state.order).toContain("xboss");
      if (tactical) await openChest([27, 2], "right", "cafe-doble");

      if (id === "closed") {
        await walk(13, 17);
        await walk(17, 17);
        await save(false, tactical);
        await walk(14, 10, "nucleo");
        await walk(3, 13);
        await walk(3, 12);
        await talk([3, 12], "up");
        expect(lines.at(-1)).toContain("Solo lectura");
        expect(field.flag("lagvos")).toBe(0);
        await walk(10, 14, "futuro");
        expect([game.state.x, game.state.y]).toEqual([14, 11]);
        await walk(14, 19, "fin");
        await walk(9, 9, "futuro");
        await walk(14, 10, "nucleo");
      } else {
        if (tactical) {
          await walk(17, 17);
          await save(false, true);
        }
        await walk(14, 10, "cueva");
        await walk(14, 11);
        expect(field.flag("ia-boss")).toBe(1);
        if (tactical) await openChest([1, 3], "up", "cafe-doble");
        await talk([14, 11], "down", ["Entrar"]);
        expect(game.state.map).toBe("nucleo");
        await walk(10, 14, "cueva");
        await walk(14, 14);
        await walk(14, 13);
        await talk([14, 13], "up", ["Entrar"]);
        expect(game.state.map).toBe("nucleo");
      }
      await walk(14, 12);
      await save();
      await reload();
      expect(field.flag("timeline")).toBe(id === "closed" ? 1 : 0);
      expect(game.state.items["maquina-bump"]).toBe(1);
      expect(field.flag("ia-boss")).toBe(id === "closed" ? 0 : 1);
      expect(field.flag("lagvos")).toBe(0);
      await walk(10, 5);
      expect(field.flag("lagvos")).toBe(1);
      expect(bosses).toEqual(
        tactical
          ? ["lagvos"]
          : id === "closed"
            ? ["gran-troll", "banhammer", "lagvos"]
            : ["banhammer", "ia-suprema", "lagvos"],
      );
      if (tactical) {
        expect(field.flag("agreement:mafia:boss")).toBe(1);
        if (id === "closed") expect(field.flag("agreement:lan:boss")).toBe(1);
        else expect(field.flag("agreement:cueva:boss")).toBe(1);
      }
      expect(lines.join(" ")).toContain(
        id === "closed" ? "En 2005 pregunté" : "Nací de un bug de 2005",
      );
      expect(await finish()).toBe(
        id === "closed" ? "El último usuario" : "Lagvos ha caído. El foro vuelve a cargar.",
      );
    } else {
      // Recorridos de v43: abierta (con/sin firmas), copia e investigación.
      const route = id.startsWith("open") ? "open" : id === "copy" ? "copy" : "trace";
      await walk(15, 10);
      await walk(7, 9);
      await talk([7, 9], "up");
      await walk(12, 6);
      await walk(14, 5);
      await press("confirm");
      expect(game.state.map).toBe("lan");
      expect(field.flag("portal1")).toBe(1);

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
      await save(true);
      expect(game.state.map).toBe("lan");
      if (tactical) await talk([2, 13], "up"); // Registro del hilo #69 en el PC del fondo.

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
      expect(bosses).toEqual(tactical ? [] : ["gran-troll"]);
      if (tactical) expect(field.flag("agreement:lan:boss")).toBe(1);
      if (route === "trace")
        expect(lines.join(" ")).toContain("El 07, justo al lado, estaba desenchufado");
      if (route === "copy") expect(lines.join(" ")).toContain("disquete");

      await walk(14, 19, "fin");
      await walk(9, 4);
      await walk(15, 3, "oro");

      await walk(14, 17);
      await walk(11, 17);
      await walk(11, 16);
      await walk(4, 16);
      await walk(4, 10);
      await talk([4, 10], "right");
      expect(field.flag("don_verde")).toBe(1);
      await walk(8, 9);
      await walk(25, 10);
      await talk([25, 10], "left");
      expect(field.flag("cryoned")).toBe(1);
      expect(field.flag("mafia-open")).toBe(1);
      await formation("stiles", "don_verde");
      expect(saves.activeIds(game.state)).toContain("don_verde");

      if (id === "open-signed") {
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

      const passes = tactical ? 1 : id === "open-unsigned" ? 7 : 6;
      await mansion(passes, true);

      if (route === "open") {
        await walk(14, 21, "fin");
        await walk(13, 4);
        await walk(13, 8);
        await talk([13, 8], "right");
        if (tactical) await openChest([16, 9], "down", "cafe-doble");
        await walk(9, 9, "futuro");
      } else {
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
        if (tactical) await openChest([16, 9], "down", "cafe-doble");
        await walk(9, 9, "futuro");
      }
      expect(game.state.items["cafe-doble"] ?? 0).toBeGreaterThan(0);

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
        if (id === "open-signed") {
          expect(lines.join(" ")).toContain("Reconozco las firmas de Jastro");
        } else {
          expect(lines.join(" ")).toContain("¿Humanos? ¿Escribiendo a mano?");
        }
      } else {
        expect(lines.join(" ")).toContain("Alguien ha abierto un canal con la LAN");
      }
      if (tactical) {
        await openChest([27, 2], "right", "cafe-doble");
        await walk(17, 17);
        await save(false, true);
      }
      await walk(14, 10, "cueva");
      await walk(14, 8);
      expect(field.flag("ia-boss")).toBe(1);
      if (tactical && route === "open") {
        // Volver a la tienda con el karma del acuerdo y regresar por el recorrido real.
        await walk(14, 1, "futuro");
        await walk(14, 19, "fin");
        await walk(13, 8);
        await talk([13, 8], "right");
        await walk(9, 9, "futuro");
        await walk(14, 10, "cueva");
      }
      if (tactical) await openChest([1, 3], "up", "cafe-doble");
      await walk(14, 11);
      await talk([14, 11], "down", ["Entrar"]);
      expect(game.state.map).toBe("nucleo");

      await walk(14, 12);
      await save();
      expect(field.flag("timeline")).toBe({ open: 2, copy: 3, trace: 4 }[route]);

      if (id === "open-unsigned") {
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
      } else if (id === "open-signed") {
        await walk(4, 12);
        await walk(4, 11);
        await talk([4, 11], "left", ["Escuchar", "Rechazar"]);
        expect(game.stack.top).toBe(field);
        await walk(10, 6);
        expect(await finish()).toBe("La quedada");
        const lagvosFights = bosses.filter((boss) => boss === "lagvos").length;
        await reload();
        expect(field.flag("repaired")).toBe(0);
        await walk(4, 12);
        await walk(4, 11);
        await talk([4, 11], "left", ["Escuchar", "Ceder mi cuenta"]);
        expect(field.flag("eternal")).toBe(1);
        expect(bosses.filter((boss) => boss === "lagvos").length).toBe(lagvosFights);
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
    }

    const levels = saves
      .activeIds(game.state)
      .map((memberId) => game.state.members[memberId]?.level ?? 0);
    return {
      endings,
      battles,
      bosses,
      lines,
      levels,
      flags: { ...game.state.flags },
      tacticalBattles,
      saves: savesWritten,
      loads: savesLoaded,
    };
  } finally {
    for (const mock of mocks) mock.mockRestore();
    restoreLocation();
    Object.assign(game, previous);
  }
}

const CASES: readonly {
  id: CaseId;
  endings: string[];
  bosses: string[];
  clues: string[];
  battles: string[];
}[] = [
  {
    id: "closed",
    endings: ["El último usuario"],
    bosses: ["gran-troll", "banhammer", "lagvos"],
    clues: ["guardiana está desconectada", "Solo lectura", "En 2005 pregunté"],
    battles: ["spambot,spambot"],
  },
  {
    id: "open-unsigned",
    endings: ["Después del ruido"],
    bosses: ["gran-troll", "banhammer", "ia-suprema", "lagvos"],
    clues: ["¿Humanos? ¿Escribiendo a mano?"],
    battles: ["spambot,spambot", "spambot,spambot,clon"],
  },
  {
    id: "open-signed",
    endings: ["La quedada", "Lagvos eterno"],
    bosses: ["gran-troll", "banhammer", "ia-suprema", "lagvos"],
    clues: ["Kaos y hda, de su puño y letra", "Reconozco las firmas de Jastro"],
    battles: ["spambot,spambot"],
  },
  {
    id: "copy",
    endings: ["Renacimiento", "La última copia"],
    bosses: ["gran-troll", "banhammer", "ia-suprema", "lagvos"],
    clues: ["¡Un disquete!", "Alguien ha abierto un canal con la LAN"],
    battles: ["spambot,spambot"],
  },
  {
    id: "trace",
    endings: ["Una silla más", "La silla vacía"],
    bosses: ["gran-troll", "banhammer", "ia-suprema", "lagvos"],
    clues: ["¡El 07! Sin corriente", "El 06 era el mío", "Alguien ha abierto un canal con la LAN"],
    battles: ["spambot,spambot"],
  },
  {
    id: "legacy",
    endings: ["Lagvos ha caído. El foro vuelve a cargar."],
    bosses: ["banhammer", "ia-suprema", "lagvos"],
    clues: ["Nací de un bug de 2005"],
    battles: ["banhammer", "ia-suprema", "lagvos"],
  },
];

for (const mode of ["atb", "tactics"] as const) {
  for (const spec of CASES) {
    test(`T99 ${mode} ${spec.id}: ${spec.endings.join(" / ")}`, async () => {
      const result = await play(spec.id, mode);
      expect(result.endings).toEqual(spec.endings);
      expect(result.bosses).toEqual(mode === "atb" ? spec.bosses : ["lagvos"]);
      for (const clue of spec.clues) expect(result.lines.join(" ")).toContain(clue);
      for (const enemies of mode === "atb" ? spec.battles : ["lagvos"])
        expect(result.battles.some((battle) => battle.join(",") === enemies)).toBe(true);
      expect(result.saves).toBeGreaterThan(0);
      expect(result.loads).toBeGreaterThan(0);
      const flags = result.flags;
      expect(flags["lan-boss"]).toBe(1);
      expect(flags["oro-boss"]).toBe(1);
      expect(flags.timeline ?? 0).toBe(
        { closed: 1, "open-unsigned": 2, "open-signed": 2, copy: 3, trace: 4, legacy: 0 }[spec.id],
      );
      if (spec.id === "open-signed") expect(flags.eternal).toBe(1);
      else expect(flags.lagvos).toBe(1);
      if (spec.id === "closed") expect(flags["ia-boss"] ?? 0).toBe(0);
      else expect(flags["ia-boss"]).toBe(1);
      if (mode === "tactics") {
        // Vínculo de la mansión, campamento (especialización y repetidor), pruebas
        // obtenidas con interacciones reales y acuerdos que evitan los combates de jefe.
        expect(flags["fire-shield"]).toBe(1);
        expect(flags["spec:novato"]).toBe(2);
        expect(flags["spec:stiles"]).toBe(2);
        expect(flags["tactical-relay"]).toBe(1);
        expect(flags["vote-proof"]).toBe(1);
        expect(flags["agreement:mafia:boss"]).toBe(1);
        if (spec.id !== "legacy") expect(flags["agreement:lan:boss"]).toBe(1);
        if (spec.id === "closed") expect(flags["agreement:lan:s3"]).toBe(1);
        else expect(flags["agreement:cueva:boss"]).toBe(1);
        expect(result.tacticalBattles).toBeGreaterThan(0);
      } else {
        expect(result.tacticalBattles).toBe(0);
      }
    });
  }
}
