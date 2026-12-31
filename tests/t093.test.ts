import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as input from "../src/engine/input";
import { type Scene, SceneStack } from "../src/engine/scene";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { FieldScene } from "../src/game/field";
import { game, update } from "../src/game/game";
import { GameOverScene } from "../src/game/gameover";
import * as saves from "../src/game/state";
import { TacticalScene } from "../src/game/tactics/scene";
import { SAVE_BEFORE_LAN } from "./fixtures/temporal";
import { tacticalCommand } from "./tactical-pilot";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

type Dir = "up" | "down" | "left" | "right";
type Route = "force" | "environment" | "agreement";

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
  if (scene?.transparent !== true || scene instanceof BattleScene) return null;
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

// Piloto ATB en modo Espera heredado de v43 para los encuentros no tácticos.
function atbCommand(b: BattleScene): input.Button | undefined {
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

// Piloto de derrota deliberada: solo pasa turno con la orden real de Fin de turno.
function passCommand(b: TacticalScene): input.Button | undefined {
  const wait = b["wait"];
  if (typeof wait === "number" && wait > 0) return undefined;
  if (b["walk"]) return undefined;
  const panel = b["panel"];
  const options = b["options"];
  const index = b["index"];
  if (panel === "menu") {
    const target = options.findIndex((order) => order.label.startsWith("Fin de turno"));
    if (target < 0) return undefined;
    if (index === target) return "confirm";
    const length = options.length;
    const down = (target - index + length) % length;
    const up = (index - target + length) % length;
    return down <= up ? "down" : "up";
  }
  if (panel === "orders" || panel === "confirm") return "cancel";
  return undefined;
}

type Prompt = { who: string | null; text: string; choices: string[] };

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function setSearch(search: string) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
}

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

type PlayResult = {
  battles: string[][];
  tactical: TacticalScene[];
  prompts: Prompt[];
  lines: string[];
  flags: Record<string, number>;
  decisionSeen: boolean;
  hadSave: boolean;
  reloaded: boolean;
  reloadedFlags: Record<string, number> | undefined;
  gameOvers: number;
};

async function play(
  route: Route,
  options: { loseOnce?: boolean; decision?: string } = {},
): Promise<PlayResult> {
  setSearch("?tactics=1");
  const previous = { ...game };
  const previousHooks = { ...game.hooks };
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
    spyOn(saves, "saveGame").mockImplementation((state) => {
      slot = saves.serialize(state);
      return true;
    }),
    spyOn(saves, "loadGame").mockImplementation(() => saves.parseSave(slot)),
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
  const battles: string[][] = [];
  const tactical: TacticalScene[] = [];
  const prompts: Prompt[] = [];
  const lines: string[] = [];
  const seenTactical = new WeakSet<TacticalScene>();
  let field = new FieldScene();
  let usingPass = false;
  let passWhileLosing = false;
  let environmentPilot = false;
  let gameOvers = 0;
  let reloaded = false;
  let reloadedFlags: Record<string, number> | undefined;

  const frame = (key?: input.Button) => {
    button = key;
    update(1 / 36);
  };

  async function settle() {
    for (let i = 0; i < 40000; i++) {
      const scene = game.stack.top;
      if (!field["busy"]) return;
      if (scene instanceof GameOverScene) {
        if (passWhileLosing) {
          gameOvers++;
          return;
        }
        throw new Error(`Derrota inesperada en ${game.state.map} @${game.state.x},${game.state.y}`);
      }
      if (scene instanceof TacticalScene) {
        if (!seenTactical.has(scene)) {
          seenTactical.add(scene);
          tactical.push(scene);
        }
        frame(usingPass ? passCommand(scene) : tacticalCommand(scene, environmentPilot));
      } else if (scene instanceof BattleScene) {
        frame(atbCommand(scene));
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
        } else frame(scene?.transparent === true ? "confirm" : undefined);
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
    field.battle = async (encounter, spawn) => {
      battles.push([...encounter.enemies]);
      return battle(encounter, spawn);
    };
    const say = field.say.bind(field);
    field.say = (who, text) => {
      lines.push(text);
      return say(who, text);
    };
    const pick = field.choose.bind(field);
    field.choose = async (choice) => {
      prompts.push({ who: choice.who, text: choice.text, choices: [...choice.choices] });
      return pick(choice);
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
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const cell: { solid?: boolean } | undefined = cells[y]?.[x];
        if (cell?.solid) block(x, y);
      }
    for (const c of field["map"].chests) block(c.x, c.y);
    for (const n of field["npcs"]) {
      if (!n.visible) continue;
      const nx = Math.floor(n.x / tiles.TILE);
      const ny = Math.floor((n.y - 1) / tiles.TILE);
      if (!(nx === from.x && ny === from.y)) block(nx, ny);
    }
    if (isBlocked(to.x, to.y) && !(to.x === from.x && to.y === from.y)) return null;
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
    const tx = (x + 0.5) * tiles.TILE;
    const ty = (y + 1) * tiles.TILE;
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
      if (
        game.state.map !== map ||
        game.stack.top instanceof GameOverScene ||
        !(game.stack.top instanceof FieldScene)
      )
        break;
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

  function hasDecisionPrompt(): boolean {
    return prompts.some((prompt) => prompt.text.includes("¿Qué hacemos con el hilo?"));
  }

  const decision = options.decision ?? "Dejarlo abierto";

  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    game.fade = { ...game.fade };
    game.hooks = { ...previousHooks };
    await enter(saves.parseSave(SAVE_BEFORE_LAN));
    expect(game.state.map).toBe("plaza");

    // Entrada real desde la Plaza: vitrina, combate ATB de spambots y portal a la LAN.
    frame("confirm");
    await settle();
    expect(game.state.map).toBe("lan");
    expect(game.state.x).toBe(14);
    expect(game.state.y).toBe(17);

    // Encuentros de la LAN hasta el guardado junto a la puerta, como v43.
    await walk(4, 17);
    await walk(24, 17);
    await walk(16, 16);
    await save();
    expect(game.state.map).toBe("lan");
    expect(field.flag("lan-boss")).toBe(0);
    expect(field.flag("timeline")).toBe(0);

    if (route === "agreement") {
      await walk(2, 13);
      await talk([2, 13], "up");
      expect(field.flag("lan-proof")).toBe(1);
      expect(lines.join(" ")).toContain("hilo #69");
      answers.push("Que Tute presente el registro", decision, "Confirmar");
      await walk(15, 4);
      expect(field.flag("timeline")).toBe(2);
      expect(field.flag("lan-boss")).toBe(1);
      expect(field.flag("agreement:lan:boss")).toBe(1);
      expect(tactical).toHaveLength(0);
      expect(lines.join(" ")).toContain("El hilo no es tuyo");
    } else if (options.loseOnce) {
      passWhileLosing = true;
      usingPass = true;
      answers.push("Luchar ahora");
      await walk(15, 4);
      expect(game.stack.top).toBeInstanceOf(GameOverScene);
      expect(gameOvers).toBe(1);
      expect(field.flag("lan-boss")).toBe(0);
      expect(field.flag("timeline")).toBe(0);
      expect(tactical).toHaveLength(1);
      const lost = tactical[0];
      if (!lost) throw new Error("No se abrió el combate táctico de derrota");
      expect(lost.match.units.filter((u) => u.side === "enemy").some((u) => u.hp > 0)).toBe(true);

      // Continuar en la pantalla de derrota recarga el guardado anterior a la puerta.
      let continued = false;
      game.hooks = {
        ...game.hooks,
        continueGame: () => {
          continued = true;
        },
        title: () => {},
      };
      for (let i = 0; i < 120; i++) frame();
      const over = game.stack.top;
      if (!(over instanceof GameOverScene)) throw new Error("La pantalla de derrota desapareció");
      expect(over["menu"].index).toBe(0);
      expect(over["menu"].items[0]?.enabled).not.toBe(false);
      frame("confirm");
      expect(continued).toBe(true);

      usingPass = false;
      passWhileLosing = false;
      field = new FieldScene();
      await enter(saves.loadGame());
      reloaded = true;
      reloadedFlags = { ...game.state.flags };
      expect(game.state.map).toBe("lan");
      expect([game.state.x, game.state.y]).toEqual([16, 16]);
      expect(game.state.flags["lan-boss"]).toBeUndefined();
      expect(game.state.flags.timeline).toBeUndefined();

      answers.push("Luchar ahora", decision, "Confirmar");
      await walk(15, 4);
      expect(field.flag("timeline")).toBe(2);
      expect(field.flag("lan-boss")).toBe(1);
      expect(tactical).toHaveLength(2);
      const won = tactical[1];
      if (!won) throw new Error("No se reanudó el combate táctico");
      expect(won.match.units.filter((u) => u.side === "enemy").every((u) => u.hp <= 0)).toBe(true);
    } else {
      if (route === "environment") environmentPilot = true;
      answers.push("Luchar ahora", decision, "Confirmar");
      await walk(15, 4);
      expect(field.flag("timeline")).toBe(2);
      expect(field.flag("lan-boss")).toBe(1);
      expect(tactical).toHaveLength(1);
      const scene = tactical[0];
      if (!scene) throw new Error("No se abrió el combate táctico del Gran Troll");
      expect(scene.match.units.filter((u) => u.side === "enemy").every((u) => u.hp <= 0)).toBe(
        true,
      );
      const log = scene.match.log.join("\n");
      if (route === "environment") {
        expect(log).toMatch(/Cortar corriente|Interrumpir|Volcar mesa/);
      } else {
        expect(log).toMatch(/Atacar a Gran Troll|Bump|Rayo Quote|Hucha/);
      }
    }

    return {
      battles,
      tactical,
      prompts,
      lines,
      flags: { ...game.state.flags },
      decisionSeen: hasDecisionPrompt(),
      hadSave: saves.parseSave(slot) !== null,
      reloaded,
      reloadedFlags,
      gameOvers,
    };
  } finally {
    for (const mock of mocks) mock.mockRestore();
    restoreLocation();
    Object.assign(game, previous);
    game.hooks = previousHooks;
  }
}

test("T93: la vía de fuerza vence al Gran Troll con controles tácticos y llega a decidir el hilo", async () => {
  const result = await play("force");
  expect(result.tactical).toHaveLength(1);
  expect(result.decisionSeen).toBe(true);
  expect(result.flags.timeline).toBe(2);
  expect(result.flags["lan-boss"]).toBe(1);
  expect(result.battles.some((e) => e.join(",") === "gran-troll")).toBe(true);
  expect(result.prompts.some((p) => p.choices.some((c) => c.includes("Luchar ahora")))).toBe(true);
});

test("T93: la vía de manipulación del entorno usa objetos del tablero y llega a decidir el hilo", async () => {
  const result = await play("environment");
  expect(result.tactical).toHaveLength(1);
  expect(result.decisionSeen).toBe(true);
  expect(result.flags.timeline).toBe(2);
  expect(result.flags["lan-boss"]).toBe(1);
  const scene = result.tactical[0];
  if (!scene) throw new Error("Falta la escena táctica de entorno");
  expect(scene.match.units.filter((u) => u.side === "enemy").every((u) => u.hp <= 0)).toBe(true);
  expect(scene.match.log.join("\n")).toMatch(/Cortar corriente|Interrumpir|Volcar mesa/);
});

test("T93: la vía de acuerdo presenta el registro y llega a decidir el hilo sin combate", async () => {
  const result = await play("agreement");
  expect(result.tactical).toHaveLength(0);
  expect(result.decisionSeen).toBe(true);
  expect(result.flags.timeline).toBe(2);
  expect(result.flags["lan-boss"]).toBe(1);
  expect(result.flags["agreement:lan:boss"]).toBe(1);
  expect(result.battles.some((e) => e.join(",") === "gran-troll")).toBe(false);
  expect(result.lines.join(" ")).toContain("hilo #69");
  expect(result.lines.join(" ")).toContain("El hilo no es tuyo");
});

test("T93: derrota, reintento y carga del guardado anterior a la puerta", async () => {
  const result = await play("force", { loseOnce: true, decision: "Dejarlo abierto" });
  expect(result.gameOvers).toBe(1);
  expect(result.reloaded).toBe(true);
  expect(result.reloadedFlags?.["lan-boss"]).toBeUndefined();
  expect(result.reloadedFlags?.timeline).toBeUndefined();
  expect(result.tactical).toHaveLength(2);
  expect(result.decisionSeen).toBe(true);
  expect(result.flags.timeline).toBe(2);
  expect(result.flags["lan-boss"]).toBe(1);
});
