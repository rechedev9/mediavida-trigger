import { expect, test } from "bun:test";
import { BattleScene } from "../src/game/battle";
import { game } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

function menu(id = "tormenta-de-quotes", solo = false) {
  const previous = game.state;
  game.state = newGame();
  try {
    if (!solo) joinParty(game.state, "stiles");
    const scene = new BattleScene({ encounter: { enemies: [] }, backdrop: () => {} });
    const [actor, ally] = scene["party"];
    if (!actor) throw new Error("Falta el protagonista");
    for (const f of scene["party"]) Object.assign(f, { level: 3, atb: 1, mp: 4 });
    scene["openTechs"](actor);
    const list = scene["list"];
    list.index = scene["techOptions"].findIndex((o) => o.tech.id === id);
    function blocked(reason: string) {
      expect(list.current?.enabled).toBe(false);
      expect(scene["currentDesc"]()).toBe(reason);
    }
    return { actor, ally, blocked, list, scene };
  } finally {
    game.state = previous;
  }
}

test("PM del protagonista", () => {
  const { actor, blocked } = menu("bump");
  actor.mp = 1;
  blocked("PM insuficientes.");
});

test("nivel de aprendizaje individual", () => {
  menu("hilo-cortado").blocked("Se aprende al nivel 6.");
});

test("aliado ausente", () => {
  menu("tormenta-de-quotes", true).blocked("Falta STILES.");
});

for (const [reason, change] of [
  ["STILES necesita nivel 3.", { level: 2 }],
  ["STILES: PM insuficientes.", { mp: 3 }],
  ["STILES está KO.", { hp: 0, atb: 0 }],
  ["STILES está actuando.", { acting: true }],
] as const) {
  test(reason, () => {
    const { ally, blocked } = menu();
    if (!ally) throw new Error("Falta STILES");
    Object.assign(ally, change);
    blocked(reason);
  });
}

test("el bloqueo desaparece al llenarse el ATB con el menú abierto", () => {
  const { ally, blocked, list, scene } = menu();
  if (!ally) throw new Error("Falta STILES");
  ally.atb = 0.9;
  blocked("STILES: ATB incompleto.");
  ally.atb = 1;
  expect(list.current?.enabled).toBe(true);
  expect(scene["currentDesc"]()).toContain("y STILES.");
});
