import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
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
import { SAVE_AFTER_GRAN_TROLL, SAVE_BEFORE_LAN, SAVE_IN_NUCLEO } from "./fixtures/temporal";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// La confirmación de ruta abre con Volver preseleccionado. El bot solo mueve el cursor aquí.
function isRouteConfirmation(scene: Scene): boolean {
  const raw: unknown = scene;
  if (!isRecord(raw)) return false;
  const { menu, shown, page, pages } = raw;
  if (!isRecord(menu) || typeof shown !== "number" || typeof page !== "number") return false;
  if (!Array.isArray(menu.items) || !Array.isArray(pages)) return false;
  const items: readonly unknown[] = menu.items;
  if (items.length !== 2) return false;
  const labels = items.map((item) =>
    isRecord(item) && typeof item.label === "string" ? item.label : "",
  );
  if (labels[0] !== "Confirmar" || labels[1] !== "Volver") return false;
  const rawLines = pages[page];
  if (!Array.isArray(rawLines)) return false;
  const lines: readonly unknown[] = rawLines;
  let total = 0;
  for (const line of lines) if (typeof line === "string") total += Array.from(line).length;
  return page === pages.length - 1 && shown >= total;
}

// Piloto en modo Espera. Selecciona órdenes del menú; el ATB, daño, botín y XP son del juego.
function command(b: BattleScene): input.Button | undefined {
  const actor = b["actor"];
  if (!actor || b["busy"]) return undefined;
  const boss = b["encounter"].boss;
  const wounded = b["party"].find((f) => f.hp > 0 && f.hp < f.maxHp * 0.45);
  const healer = b["party"].find((f) => f.id === "don_verde" || f.id === "xboss");
  const useCoffee = wounded && game.state.items["cafe-doble"] && actor !== healer;
  const target = useCoffee
    ? wounded
    : healer && healer.hp > 0 && healer.mp < 8 && game.state.items.cerveza
      ? healer
      : undefined;
  const item = useCoffee ? "cafe-doble" : "cerveza";
  if (b["ui"] === "target") {
    if (b["pending"]?.kind === "item" && target && b["targets"][b["targetIndex"]] !== target)
      return "down";
    return "confirm";
  }
  const healThreshold = actor.id === "xboss" ? 85 : 35;
  const priority = [
    ...(boss && !actor.guard ? ["ahorro"] : []),
    ...(b["party"].some((f) => f.hp === 0) ? ["desbaneo"] : []),
    ...(b["party"].some((f) => f.hp < f.maxHp - healThreshold)
      ? ["cafe-para-todos", "red-neuronal"]
      : []),
    ...(b["foes"].length > 1 ? ["cita-multiple", "hilo-cortado"] : []),
    ...(b["foes"][0]?.enemy?.weak.includes("rayo") ? ["rayo-quote"] : []),
    "bump",
    "spoiler",
    "critica-fria",
    "huchazo",
  ];
  const options = b["techsFor"](actor);
  const id = priority.find((name) => options.some((o) => o.enabled && o.tech.id === name));
  if (b["ui"] === "command")
    return b["command"].index === (target ? 2 : id ? 1 : 0) ? "confirm" : "down";
  const i = b["list"].index;
  return (target ? b["itemIds"][i] === item : b["techOptions"][i]?.tech.id === id)
    ? "confirm"
    : "down";
}

// Sin navegador: entradas sintéticas, partida en memoria y colisiones de los tiles publicados.
// Cada desplazamiento pasa por FieldScene.update, incluidas las transiciones y los encuentros.
async function play(start: string | undefined, level: number, expectedBosses: string[]) {
  const previous = { ...game };
  let button: input.Button | undefined;
  let slot = "";
  let seed = 25;
  const pressed = (key: input.Button) => key === button;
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
  const closed = !start || start === SAVE_BEFORE_LAN;
  const bosses: string[] = [];
  const lines: string[] = [];
  const movedToConfirm = new WeakSet<Scene>();
  let field = new FieldScene();
  const frame = (key?: input.Button) => {
    button = key;
    update(1 / 36); // Dos píxeles por fotograma a pie.
  };
  async function settle() {
    for (let i = 0; i < 20000; i++) {
      const scene = game.stack.top;
      if (!field["busy"]) return;
      if (scene instanceof GameOverScene)
        throw new Error(`Derrota en ${game.state.map}: ${bosses.join(", ")}`);
      if (scene instanceof ShopScene) {
        // Comprar hasta ocho cafés dobles y ocho cervezas con el karma obtenido.
        for (let row = 1; row <= 2; row++) {
          frame("down");
          for (let j = 0; j < 8; j++) frame("confirm");
        }
        frame("cancel");
      } else if (scene instanceof BattleScene) frame(command(scene));
      else if (scene?.transparent && isRouteConfirmation(scene) && !movedToConfirm.has(scene)) {
        movedToConfirm.add(scene);
        frame("up");
      } else frame(scene?.transparent ? "confirm" : undefined);
      await Promise.resolve();
    }
    throw new Error(`Escena sin resolver: ${game.state.map} ${game.stack.top?.constructor.name}`);
  }
  async function enter(state: saves.GameState | null) {
    if (!state) throw new Error("Guardado ilegible");
    game.state = state;
    const battle = field.battle.bind(field);
    field.battle = async (encounter) => {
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
  async function walk(x: number, y: number, to?: string) {
    const p = field["player"];
    const map = game.state.map;
    const tx = (x + 0.5) * tiles.TILE,
      ty = (y + 1) * tiles.TILE;
    for (let i = 0; i < 500 && (p.x !== tx || p.y !== ty); i++) {
      frame(p.x < tx ? "right" : p.x > tx ? "left" : p.y < ty ? "down" : "up");
      if (field["busy"]) await settle();
      if (game.state.map !== map || game.stack.top instanceof EndingScene) break;
    }
    expect(game.state.map).toBe(to ?? map);
    if (!to && game.stack.top === field)
      expect([map, game.state.x, game.state.y]).toEqual([map, x, y]);
  }
  async function save() {
    slot = "";
    await press("confirm");
    expect(saves.parseSave(slot)?.map).toBe(game.state.map);
  }
  async function saveAndReload() {
    await save();
    field = new FieldScene();
    await enter(saves.loadGame());
  }
  async function formation(healer: string) {
    // Formación: intercambiar el segundo y el cuarto miembro.
    await press(
      "menu",
      "down",
      "down",
      "down",
      "confirm",
      "down",
      "confirm",
      "down",
      "down",
      "confirm",
      "cancel",
      "cancel",
    );
    expect(saves.activeIds(game.state)).toEqual(["novato", healer, "tute07011988"]);
  }
  async function mansion() {
    await walk(14, 3, "mafia");
    if (!start) {
      await walk(13, 13);
      await save();
    }
    // Los dos encuentros ordinarios reaparecen al volver a entrar por la puerta.
    const visits = start ? 2 : 3;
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
    await walk(14, 21, "fin");
  }
  try {
    game.stack = new SceneStack();
    game.timers = new Timers();
    game.fade = { ...game.fade };
    await enter(start ? saves.parseSave(start) : saves.newGame());
    if (!start) {
      await walk(15, 10);
      await walk(7, 9);
      await press("confirm");
      expect(field.flag("tute")).toBe(1);
      await walk(12, 6);
      await walk(14, 5);
    }
    if (start !== SAVE_IN_NUCLEO) {
      if (closed) {
        await press("confirm"); // Vitrina de 2026
        expect(game.state.map).toBe("lan");
        if (!start) {
          await walk(16, 16);
          await save();
          await walk(16, 17);
        }
        await walk(4, 17);
        await walk(24, 17);
        await walk(16, 16);
        await save();
        await walk(15, 4);
        expect(field.flag("timeline")).toBe(1);
      }
      await walk(14, 17);
      await walk(16, 16);
      await saveAndReload();
      expect(field.flag("timeline")).toBe(closed ? 1 : 0);
      await walk(14, 19, "fin");
      await walk(9, 3, "lan");
      await walk(14, 19, "fin");
      await walk(9, 4);
      await walk(15, 3, "oro");
      await walk(14, 10);
      await walk(6, 10);
      await press("confirm");
      expect(field.flag("don_verde")).toBe(1);
      expect(field.flag("mafia-open")).toBe(0);
      await walk(23, 10);
      await press("confirm");
      expect(field.flag("mafia-open")).toBe(1);
      await formation("don_verde");
      await mansion();
      await walk(10, 6);
      await walk(11, 6);
      await press("confirm");
      expect(lines.join(" ")).toContain(closed ? "guardiana está desconectada" : "IA Suprema");
      await walk(11, 8);
      await walk(13, 8);
      await press("confirm");
      await walk(9, 9, "futuro");
      await walk(14, 11);
      for (let i = 0; i < tiles.TILE && !field["busy"]; i++) frame("up");
      await settle();
      expect(game.state.map).toBe("futuro");
      expect(lines.at(-1)).toContain("trampilla sellada");
      await walk(12, 8);
      await walk(13, 8);
      await press("confirm");
      expect(field.flag("xboss")).toBe(1);
      expect(game.state.order).toContain("xboss");
      await walk(13, 17);
      await walk(17, 17);
      await save();
      if (closed) {
        await walk(14, 10, "nucleo");
        await walk(3, 13);
        await walk(3, 12);
        await press("confirm");
        expect(lines.at(-1)).toContain("Solo lectura");
        expect(field.flag("lagvos")).toBe(0);
        await walk(10, 14, "futuro");
        expect([game.state.x, game.state.y]).toEqual([14, 11]);
        await walk(14, 19, "fin");
        await walk(9, 9, "futuro");
        await walk(14, 10, "nucleo");
      } else {
        await walk(14, 10, "cueva");
        await walk(14, 11);
        expect(field.flag("ia-boss")).toBe(1);
        await press("confirm");
        expect(game.state.map).toBe("nucleo");
        await walk(10, 14, "cueva");
        await walk(14, 14);
        await walk(14, 13);
        await press("confirm");
        expect(game.state.map).toBe("nucleo");
      }
    } else await formation("xboss");
    await walk(14, 12);
    await saveAndReload();
    expect(game.state.flags.timeline).toBe(closed ? 1 : undefined);
    expect(game.state.items["maquina-bump"]).toBe(1);
    expect(field.flag("ia-boss")).toBe(closed ? 0 : 1);
    expect(field.flag("lagvos")).toBe(0);
    expect(saves.activeIds(game.state).map((id) => game.state.members[id]?.level)).toEqual([
      level,
      level,
      level,
    ]);
    await walk(10, 5);
    expect(field.flag("lagvos")).toBe(1);
    expect(bosses).toEqual(expectedBosses);
    expect(lines.join(" ")).toContain(closed ? "En 2005 pregunté" : "Nací de un bug de 2005");
    const end = game.stack.top;
    if (!(end instanceof EndingScene)) throw new Error("Faltan los créditos");
    expect(end["lines"][1]?.text).toBe(
      closed ? "El último usuario" : "Lagvos ha caído. El foro vuelve a cargar.",
    );
    expect(end["lines"].at(-1)?.text).toBe("FIN");
    let title = false;
    game.hooks = {
      ...game.hooks,
      title: () => {
        title = true;
      },
    };
    for (let i = 0; i < 36 * 60; i++) frame();
    expect(title).toBe(false);
    frame("confirm");
    expect(title).toBe(true);
  } finally {
    for (const mock of mocks) mock.mockRestore();
    Object.assign(game, previous);
  }
}

const shortcut = ["gran-troll", "banhammer", "lagvos"];
test("Cierre: desde una partida nueva", () => play(undefined, 8, shortcut));
test("Cierre: de la vitrina al último usuario por el atajo de ida y vuelta", () =>
  play(SAVE_BEFORE_LAN, 8, shortcut));
test("Legado: de la LAN tras el Gran Troll al final original por la IA Suprema", () =>
  play(SAVE_AFTER_GRAN_TROLL, 10, ["banhammer", "ia-suprema", "lagvos"]));
test("Legado: el guardado del Núcleo permite vencer a Lagvos", () =>
  play(SAVE_IN_NUCLEO, 13, ["lagvos"]));
