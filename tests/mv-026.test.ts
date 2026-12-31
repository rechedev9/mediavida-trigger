import { expect, spyOn, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { epilogue, timeline } from "../src/data/timeline";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

// Recorrido de guiones: FieldScene resuelve portales, visibilidad y encuentros.
// Simulamos posiciones, entradas y victorias; no prueba el camino a pie ni el combate.
async function openRoute(signed: boolean, surrender: boolean) {
  const state = newGame();
  const scene = new (class extends FieldScene {
    override get state() {
      return state;
    }
  })();
  const lines: string[] = [];
  const endings: string[] = [];
  const answers: string[] = [];
  const battles: string[][] = [];
  scene.say = async (_, text) => {
    lines.push(text);
  };
  scene.choose = async ({ choices }) => {
    const answer = answers.shift();
    if (!answer || !choices.includes(answer))
      throw new Error(`${answer ?? "Sin respuesta"} fuera de ${choices.join(", ")}`);
    return choices.indexOf(answer);
  };
  scene.wait = scene.flash = scene.fadeOut = scene.fadeIn = scene.npcWalk = async () => {};
  scene.shake = scene.sfx = scene.music = () => {};
  scene.join = async (id) => joinParty(state, id);
  scene.battle = async ({ enemies }) => {
    battles.push(enemies);
    return true;
  };
  scene.ending = async () => {
    endings.push(epilogue(state)[0] ?? "");
  };

  // Un portal puede lanzar otro guion al entrar en el mapa de destino.
  const pending: Promise<void>[] = [];
  const run = scene["run"].bind(scene);
  scene["run"] = (script) => {
    const action = run(script);
    pending.push(action);
    return action;
  };
  async function finish() {
    expect(pending.length).toBeGreaterThan(0);
    while (pending.length) await pending.shift();
    expect(answers).toHaveLength(0);
    return lines.splice(0).join(" ");
  }
  function position({ x, y }: { x: number; y: number }) {
    scene["player"].x = (x + 0.5) * tiles.TILE;
    scene["player"].y = (y + 1) * tiles.TILE;
  }
  async function go(to: string) {
    const portal = scene["map"].warps.find((w) => w.to === to);
    if (!portal) throw new Error(`Falta portal ${state.map} → ${to}`);
    position(portal);
    scene["checkWarps"]();
    const text = await finish();
    expect(state.map).toBe(to);
    return text;
  }
  async function boss(id: string, ...choices: string[]) {
    const spawn = scene["map"].spawns.find((s) => s.id === "boss");
    if (!spawn) throw new Error(`Falta jefe en ${state.map}`);
    answers.push(...choices);
    position(spawn);
    scene["checkSpawns"]();
    await finish();
    expect(battles.at(-1)).toEqual([id]);
  }
  async function talk(id: string, ...choices: string[]) {
    const npc = scene["npcs"].find((n) => n.id === id && n.visible);
    if (!npc?.def.talk) throw new Error(`No se puede hablar con ${state.map}/${id}`);
    answers.push(...choices);
    await scene["run"](npc.def.talk);
    return finish();
  }
  const swarm = () =>
    scene["map"].spawns.map((s) => s.id).filter((id) => ["flood", "s3", "s4"].includes(id));

  await scene.warp(state);
  await finish();
  await talk("tute07011988");
  await talk("vitrina");
  await boss("gran-troll", "Dejarlo abierto", "Confirmar");
  expect(timeline(state)).toBe("open");
  await go("fin");
  await go("oro");
  await talk("don_verde");
  await talk("cryoned");
  await go("mafia");
  await boss("banhammer");
  await go("oro");
  await go("fin");
  expect(await go("futuro")).toContain("Ochenta y tres respuestas");
  expect(swarm().toSorted()).toEqual(["flood", "s3", "s4"]);
  const witness = await talk("futuro-1");
  expect(witness).toContain("Mi bot");

  await go("fin");
  await go("oro");
  if (signed) {
    await talk("jastro", "Pasar lista");
    await talk("kaos");
    await talk("hda");
    await talk("jastro");
  } else {
    await talk("jastro", "Otro día");
  }
  expect(Boolean(scene.flag("relay"))).toBe(signed);
  await go("fin");
  expect(await go("futuro")).toBe("");
  expect(swarm().toSorted()).toEqual(signed ? [] : ["flood", "s3", "s4"]);
  const returned = await talk("futuro-1");
  if (signed) expect(returned).toContain("Gracias por salvarme");
  else expect(returned).toBe(witness);
  expect(await talk("xboss")).toContain(signed ? "Kaos y hda" : "¿Humanos?");
  await go("cueva");
  await boss("ia-suprema");
  expect(await talk("viejo-mod", "Entrar")).toContain("terminal de abajo a la izquierda");
  expect(state.map).toBe("nucleo");

  const before = structuredClone(state);
  await talk("terminal", "Escuchar", "Desconectar");
  expect(state).toEqual(before);
  expect(endings).toEqual([]);
  if (surrender) {
    await talk("terminal", "Escuchar", "Ceder mi cuenta");
    expect(scene.flag("eternal")).toBe(1);
    expect(battles.flat()).not.toContain("lagvos");
  } else {
    await boss("lagvos");
  }
  return endings;
}

for (const [signed, surrender, title] of [
  [false, false, "Después del ruido"],
  [true, false, "La quedada"],
  [true, true, "Lagvos eterno"],
] as const) {
  test(`Abierto: regreso ${signed ? "con" : "sin"} firmas, cancelar y obtener ${title}`, async () => {
    const load = spyOn(tiles, "loadTileset").mockResolvedValue({
      id: mapDef("plaza").tileset,
      image: null,
      size: tiles.TILE,
      columns: 16,
      tiles: new Map(),
    });
    // Sin bucle de juego, avanzar cada mitad del CRT en un reloj aislado.
    const clock = new Timers();
    const tween = spyOn(game.timers, "tween").mockImplementation((seconds, step, ease) => {
      const done = clock.tween(seconds, step, ease);
      clock.update(seconds);
      return done;
    });
    try {
      expect(await openRoute(signed, surrender)).toEqual([title]);
    } finally {
      tween.mockRestore();
      load.mockRestore();
    }
  });
}
