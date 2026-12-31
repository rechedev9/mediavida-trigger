import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import * as input from "../src/engine/input";
import { game } from "../src/game/game";
import type { Encounter } from "../src/game/script-api";
import { newGame, type GameState } from "../src/game/state";
import { TacticalScene } from "../src/game/tactics/scene";
import { mapDef } from "../src/data/maps";
import { demoState } from "../src/game/tactics/demo";
import { prepareBattle } from "../src/game/tactics/encounter";
import type { Board, Match, Unit } from "../src/game/tactics/types";

type KeyHandler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;

const listeners = new Map<string, KeyHandler>();

function sendKey(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
}

function tap(scene: TacticalScene, code: string): void {
  sendKey("keydown", code);
  input.updateInput(0);
  scene.update(0);
  sendKey("keyup", code);
  input.updateInput(0);
}

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: KeyHandler) => listeners.set(type, fn),
      focus: () => {},
    },
  });
  input.initInput(() => {});
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

let savedState: GameState;

beforeEach(() => {
  savedState = game.state;
  game.state = newGame();
  game.state.settings.reducedMotion = true;
  input.updateInput(0);
});

afterEach(() => {
  game.state = savedState;
});

const FLOOR: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

const STATS = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function unit(overrides: Partial<Unit> & { key: string; id: string; side: Unit["side"] }): Unit {
  return {
    name: overrides.id,
    level: 1,
    x: 2,
    y: 2,
    hp: 12,
    maxHp: 12,
    mp: 4,
    maxMp: 4,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function makeMatch(): Match {
  const hero = unit({
    key: "novato",
    id: "novato",
    side: "party",
    name: "Reche",
    x: 2,
    y: 2,
    stats: { ...STATS, velocidad: 10 },
  });
  const foe = unit({
    key: "e0",
    id: "spambot",
    side: "enemy",
    name: "Spambot",
    x: 12,
    y: 2,
    stats: { ...STATS, velocidad: 4 },
  });
  return {
    board: FLOOR,
    units: [hero, foe],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: {},
  };
}

function makeScene(): TacticalScene {
  const encounter: Encounter = { enemies: ["spambot"], boss: true, canRun: false };
  return new TacticalScene(makeMatch(), encounter, () => {});
}

function trollScene() {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "location");
  try {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { search: "?demo=lan&tactics=1" },
    });
    const state = demoState(),
      map = mapDef("lan"),
      boss = map.spawns.find((s) => s.id === "boss");
    if (!state || !boss) throw new Error("Falta la demo");
    game.state = state;
    state.settings.reducedMotion = true;
    const match = prepareBattle(state, map, boss.encounter, boss);
    if (!match) throw new Error("No se pudo preparar la LAN");
    return new TacticalScene(match, boss.encounter, () => {});
  } finally {
    if (saved) Object.defineProperty(globalThis, "location", saved);
    else Reflect.deleteProperty(globalThis, "location");
  }
}

test("LAN: consultar técnicas futuras no consume turno ni registra acciones", () => {
  const b = trollScene();
  const original = snapshot(b);
  for (const key of ["ArrowDown", "KeyZ", "ArrowUp", "KeyZ"]) tap(b, key);
  expect(b["options"].every((o) => o.future)).toBe(true);
  tap(b, "KeyX");
  expect(b["options"][b["index"]]?.label).toStartWith("Otras técnicas");
  expect(snapshot(b)).toEqual(original);
});

test("LAN: la posición sugerida se puede cancelar y mover no dispara el ataque", () => {
  const b = trollScene();
  const target = b.match.units.find((v) => v.id === "gran-troll");
  const hp = target?.hp;
  const original = snapshot(b);
  tap(b, "ArrowDown");
  tap(b, "KeyZ");
  expect(b["options"][0]?.label).toStartWith("Rayo Quote");
  expect(b["options"].length).toBeLessThan(8);
  tap(b, "KeyZ");
  expect(b["panel"]).toBe("move");
  tap(b, "ShiftLeft");
  tap(b, "ArrowLeft");
  expect(b["page"]).toBe(2);
  tap(b, "KeyX");
  expect(b["panel"]).toBe("move");
  tap(b, "KeyX");
  expect(b["panel"]).toBe("orders");
  expect(snapshot(b)).toEqual(original);
  tap(b, "KeyZ");
  tap(b, "KeyZ");
  b.update(1);
  expect(b["panel"]).toBe("orders");
  expect(b["options"][b["index"]]?.disabled).not.toBe(true);
  expect(target?.hp).toBe(hp);
  tap(b, "KeyZ");
  expect(target?.hp).toBe(372);
  expect(b["options"][b["index"]]?.label).toBe("Fin de turno");
});

test("LAN: la reserva adelanta el combo y la corriente anticipa el daño por aliado", () => {
  const b = trollScene();
  const select = (scene: TacticalScene, label: string) => {
    for (let i = 0; i < scene["options"].length; i++) {
      if (scene["options"][scene["index"]]?.label === label) {
        tap(scene, "KeyZ");
        return;
      }
      tap(scene, "ArrowDown");
    }
    throw new Error(`Orden ausente: ${label}`);
  };
  select(b, "Cooperar");
  select(b, "Reservar");
  b.update(1);
  select(b, "Fin de turno");
  select(b, "Atacar / técnicas");
  expect(b["options"][0]?.label).toStartWith("Tormenta de Quotes");
  tap(b, "KeyZ");
  expect(b.match.units.find((u) => u.id === "gran-troll")?.hp).toBe(294);
  const c = trollScene();
  for (const key of ["KeyZ", "ArrowRight", "ArrowUp", "KeyZ"]) tap(c, key);
  c.update(1);
  select(c, "Entorno");
  const preview = c["options"][0]?.hint.split("\n")[1];
  expect(preview).toBe("Novato -22  STILES -22  Tute -44");
  select(c, "Cortar corriente");
  expect(c["options"][c["index"]]?.hint).toBe(preview);
});

function snapshot(scene: TacticalScene): string {
  return JSON.stringify({ match: scene.match, state: game.state });
}

function heroOf(scene: TacticalScene): Unit {
  const hero = scene.match.units.find((u) => u.key === "novato");
  if (!hero) throw new Error("Falta el héroe");
  return hero;
}

test("T4: esperar 60 segundos en el menú no cambia PV, orden ni recursos", () => {
  const scene = makeScene();
  expect(scene.match.round).toBe(1);
  expect(scene.match.order[0]).toBe("novato");
  const before = snapshot(scene);
  const hero = heroOf(scene);
  const resources = {
    hp: hero.hp,
    mp: hero.mp,
    steps: hero.steps,
    action: hero.action,
    bonus: hero.bonus,
    reaction: hero.reaction,
  };

  for (let second = 0; second < 60; second++) scene.update(1);

  expect(snapshot(scene)).toBe(before);
  expect(heroOf(scene)).toMatchObject(resources);
  expect(scene.match.order[0]).toBe("novato");
  expect(scene["panel"]).toBe("menu");
});

test("T4: confirmar abre el menú sin mutar y cancelar deja volver a elegir", () => {
  const scene = makeScene();
  const before = snapshot(scene);

  tap(scene, "KeyZ");
  expect(scene["panel"]).toBe("move");
  expect(snapshot(scene)).toBe(before);

  tap(scene, "KeyX");
  expect(scene["panel"]).toBe("menu");
  expect(snapshot(scene)).toBe(before);

  tap(scene, "ArrowDown");
  tap(scene, "KeyZ");
  expect(scene["panel"]).toBe("orders");
  expect(snapshot(scene)).toBe(before);

  tap(scene, "KeyX");
  expect(scene["panel"]).toBe("menu");
  expect(snapshot(scene)).toBe(before);

  // Tras cancelar se puede volver a abrir la misma orden.
  expect(scene["options"][scene["index"]]?.label).toBe("Atacar / técnicas");
  tap(scene, "KeyZ");
  expect(scene["panel"]).toBe("orders");
  expect(snapshot(scene)).toBe(before);
});

test("T4: atacar preselecciona el fin, pero permite moverse antes de terminar", () => {
  const m = makeMatch();
  const rival = m.units[1];
  if (!rival) throw new Error("Falta el rival");
  rival.x = 3;
  rival.hp = rival.maxHp = 500;
  const scene = new TacticalScene(m, { enemies: ["spambot"] }, () => {});
  tap(scene, "ArrowDown");
  tap(scene, "KeyZ");
  expect(scene["panel"]).toBe("orders");
  const initial = snapshot(scene);
  tap(scene, "KeyC");
  expect(scene["details"]).toBe(true);
  scene.update(60);
  tap(scene, "KeyX");
  expect(snapshot(scene)).toBe(initial);
  tap(scene, "KeyZ");
  scene.update(1);
  expect(rival.hp).toBeLessThan(500);
  expect(scene["options"][scene["index"]]?.label).toBe("Fin de turno");
  scene.update(60);
  expect(m.order[0]).toBe("novato");
  expect(heroOf(scene).action).toBe(false);
  tap(scene, "KeyX");
  tap(scene, "KeyZ");
  expect(scene["panel"]).toBe("move");
  expect(heroOf(scene).steps).toBe(4);
});

test("T4: terminar turno es una acción distinta que quita al activo sin gastar recursos", () => {
  const scene = makeScene();
  const hero = heroOf(scene);
  const before = snapshot(scene);
  const stateBefore = JSON.stringify(game.state);
  const order = scene.match.order.slice();

  // La última opción del menú es Fin de turno (no hay huida en este encuentro).
  tap(scene, "ArrowUp");
  expect(scene["options"][scene["index"]]?.label).toBe("Fin de turno");
  expect(snapshot(scene)).toBe(before);

  tap(scene, "KeyZ");
  expect(scene.match.order).toEqual(order.slice(1));
  expect(scene.match.order).not.toContain("novato");
  expect(scene.match.round).toBe(1);
  expect(hero).toMatchObject({
    hp: 12,
    mp: 4,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
  });
  expect(JSON.stringify(game.state)).toBe(stateBefore);
});
