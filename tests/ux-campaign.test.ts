import { afterAll, beforeAll, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import * as input from "../src/engine/input";
import { SceneStack } from "../src/engine/scene";
import { maxHp, maxMp } from "../src/game/combat";
import { game } from "../src/game/game";
import { newGame, type GameState } from "../src/game/state";
import { prepareBattle } from "../src/game/tactics/encounter";
import { TacticalScene } from "../src/game/tactics/scene";
import { tacticalCommand } from "./tactical-pilot";

// Campaña táctica real: prepareBattle + TacticalScene + entradas del piloto.
// No se alteran PV, orden, ni resultado del encuentro: la escena termina por sí sola.
type KeyHandler = (e: { code: string; repeat: boolean; preventDefault(): void }) => void;

type Run = {
  result: string;
  frames: number;
  seconds: number;
  rounds: number;
  partyActions: number;
  partyAlive: number;
  enemiesAlive: number;
  partyHp: number;
  partyMaxHp: number;
  spent: number;
  overspent: boolean;
};

type FightCase = {
  mapId: string;
  level: number;
  items: Record<string, number>;
  spawnId?: string;
};

const STEP = 1 / 60;
const MAX_SECONDS = 60;
const MAX_FRAMES = Math.round(MAX_SECONDS / STEP);
const ACTIVE = ["novato", "stiles", "tute07011988"];
const PARTY_LINE = /^(Novato|STILES|tute07011988): /;
const CODES = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  confirm: "KeyZ",
  cancel: "KeyX",
  menu: "KeyC",
  run: "ShiftLeft",
} satisfies Record<input.Button, string>;

const listeners = new Map<string, KeyHandler>();

function sendKey(type: "keydown" | "keyup", code: string): void {
  listeners.get(type)?.({ code, repeat: false, preventDefault() {} });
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

function frame(scene: TacticalScene, button: input.Button | undefined, seconds: number): void {
  const code = button === undefined ? undefined : CODES[button];
  if (code) sendKey("keydown", code);
  try {
    input.updateInput(seconds);
    scene.update(seconds);
  } finally {
    if (code) {
      sendKey("keyup", code);
      input.updateInput(0);
    }
  }
}

function partyState(level: number, items: Record<string, number>): GameState {
  const state = newGame();
  state.members = {};
  state.order = [];
  for (const id of ACTIVE) {
    const def = memberDef(id);
    state.members[id] = { id, level, xp: 0, hp: maxHp(def, level), mp: maxMp(def, level) };
    state.order.push(id);
  }
  state.items = { ...items };
  state.flags = {};
  state.settings.reducedMotion = false;
  return state;
}

function spentItems(before: Record<string, number>, after: Record<string, number>) {
  let spent = 0;
  let overspent = false;
  for (const [id, count] of Object.entries(before)) {
    const left = after[id] ?? 0;
    if (left < 0 || left > count) overspent = true;
    spent += Math.max(0, count - left);
  }
  return { spent, overspent };
}

async function fight(spec: FightCase): Promise<Run> {
  const map = mapDef(spec.mapId);
  const spawn =
    spec.spawnId === undefined
      ? map.spawns[0]
      : map.spawns.find((candidate) => candidate.id === spec.spawnId);
  if (!spawn) throw new Error(`Falta el encuentro ${spec.mapId}/${spec.spawnId ?? "?"}`);
  const state = partyState(spec.level, spec.items);
  state.map = spec.mapId;
  state.x = spawn.x;
  // Llegada desde la entrada sur, a dos casillas del encuentro, como al caminar por el mapa.
  state.y = spawn.y + 2;
  const match = prepareBattle(state, map, spawn.encounter, spawn);
  if (!match) throw new Error(`No se pudo preparar ${spec.mapId}/${spawn.id}`);

  const previousState = game.state;
  const previousStack = game.stack;
  game.state = state;
  game.stack = new SceneStack();
  try {
    const scene = new TacticalScene(match, spawn.encounter, () => {});
    const done = game.stack.run(scene);
    let frames = 0;
    while (game.stack.top === scene && frames < MAX_FRAMES) {
      frame(scene, tacticalCommand(scene), STEP);
      frames++;
    }
    if (game.stack.top === scene) {
      throw new Error(
        `Encuentro sin resolver ${spec.mapId}/${spawn.id} tras ${MAX_SECONDS} s ` +
          `(ronda ${match.round}, último: ${match.log.at(-1) ?? "sin registro"})`,
      );
    }
    const result = String(await done);
    const party = match.units.filter((unit) => unit.side === "party");
    const enemies = match.units.filter((unit) => unit.side === "enemy");
    const items = spentItems(spec.items, scene.items);
    return {
      result,
      frames,
      seconds: frames * STEP,
      rounds: match.round,
      partyActions: match.log.filter((line) => PARTY_LINE.test(line)).length,
      partyAlive: party.filter((unit) => unit.hp > 0).length,
      enemiesAlive: enemies.filter((unit) => unit.hp > 0).length,
      partyHp: party.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0),
      partyMaxHp: party.reduce((sum, unit) => sum + unit.maxHp, 0),
      spent: items.spent,
      overspent: items.overspent,
    };
  } finally {
    game.state = previousState;
    game.stack = previousStack;
    input.updateInput(0);
  }
}

const COMMON: readonly FightCase[] = [
  {
    mapId: "futuro",
    level: 10,
    items: { cafe: 3, cerveza: 2, "cafe-doble": 2, desbaneo: 1 },
  },
  {
    mapId: "cueva",
    level: 12,
    items: { cafe: 3, cerveza: 2, "cafe-doble": 2, desbaneo: 1 },
  },
];

const BOSSES: readonly (FightCase & { name: string })[] = [
  {
    name: "Gran Troll",
    mapId: "lan",
    spawnId: "boss",
    level: 5,
    items: { cafe: 2, cerveza: 1, desbaneo: 1 },
  },
  {
    name: "Banhammer",
    mapId: "mafia",
    spawnId: "boss",
    level: 10,
    items: { cafe: 3, cerveza: 2, "cafe-doble": 2, desbaneo: 1 },
  },
  {
    name: "IA Suprema",
    mapId: "cueva",
    spawnId: "boss",
    level: 12,
    items: { cafe: 3, cerveza: 2, "cafe-doble": 2, desbaneo: 1 },
  },
  {
    name: "Lagvos",
    mapId: "nucleo",
    spawnId: "boss",
    level: 13,
    items: { cafe: 5, "cafe-doble": 2, cerveza: 1, desbaneo: 1, "maquina-bump": 1 },
  },
];

for (const config of COMMON) {
  const map = mapDef(config.mapId);
  for (const spawn of map.spawns) {
    if (spawn.encounter.boss) continue;
    test(`UX campaña ${config.mapId}/${spawn.id} (${spawn.encounter.enemies.join("+")}) nivel ${config.level}: se gana por entradas`, async () => {
      const run = await fight({ ...config, spawnId: spawn.id });
      expect(run.result).toBe("win");
      expect(run.frames).toBeLessThan(MAX_FRAMES);
      expect(run.seconds).toBeLessThan(30);
      expect(run.rounds).toBeGreaterThanOrEqual(1);
      expect(run.rounds).toBeLessThanOrEqual(8);
      expect(run.partyActions).toBeGreaterThan(0);
      expect(run.enemiesAlive).toBe(0);
      expect(run.partyAlive).toBeGreaterThan(0);
      expect(run.partyHp / run.partyMaxHp).toBeGreaterThan(0.25);
      expect(run.overspent).toBe(false);
    });
  }
}

for (const boss of BOSSES) {
  test(`UX campaña jefe por fuerza ${boss.mapId}/${boss.spawnId} (${boss.name}) nivel ${boss.level}: desgasta recursos y se gana`, async () => {
    const map = mapDef(boss.mapId);
    const spawn = map.spawns.find((candidate) => candidate.id === boss.spawnId);
    expect(spawn?.encounter.boss).toBe(true);
    const run = await fight(boss);
    expect(run.result).toBe("win");
    expect(run.frames).toBeLessThan(MAX_FRAMES);
    expect(run.seconds).toBeLessThan(MAX_SECONDS);
    expect(run.rounds).toBeGreaterThanOrEqual(3);
    expect(run.rounds).toBeLessThanOrEqual(15);
    expect(run.partyActions).toBeGreaterThanOrEqual(3);
    expect(run.enemiesAlive).toBe(0);
    expect(run.partyAlive).toBeGreaterThan(0);
    expect(run.partyHp / run.partyMaxHp).toBeGreaterThan(0.25);
    expect(run.spent).toBeGreaterThanOrEqual(1);
    expect(run.overspent).toBe(false);
  });
}
