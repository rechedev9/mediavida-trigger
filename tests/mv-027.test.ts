import { expect, spyOn, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import { epilogue, timeline } from "../src/data/timeline";
import * as tiles from "../src/engine/tilemap";
import { Timers } from "../src/engine/tween";
import { FieldScene } from "../src/game/field";
import { game as engine } from "../src/game/game";
import { joinParty, newGame, parseSave, serialize, type GameState } from "../src/game/state";
import { addItem } from "../src/game/inventory";

// FieldScene ejecuta los guiones y comprueba los portales y encuentros. Simulamos
// posición, entradas, presentación y victorias con los objetos garantizados.
function play(state: GameState) {
  const scene = new (class extends FieldScene {
    override get state() {
      return state;
    }
  })();
  const lines: string[] = [];
  const answers: string[] = [];
  const endings: string[] = [];
  const battles: string[] = [];
  scene.say = async (who, text) => {
    lines.push(`${who}: ${text}`);
  };
  scene.choose = async ({ choices }) => {
    const answer = answers.shift();
    if (!answer || !choices.includes(answer))
      throw new Error(`Elección inesperada: ${choices.join(", ")}`);
    return choices.indexOf(answer);
  };
  scene.wait = scene.flash = scene.fadeIn = scene.fadeOut = scene.npcWalk = async () => {};
  scene.sfx = scene.shake = scene.music = () => {};
  scene.join = async (id) => joinParty(state, id);
  scene.battle = async ({ enemies }) => {
    battles.push(...enemies);
    for (const id of enemies) {
      const drop = enemyDef(id).drop;
      if (drop?.chance === 1) addItem(state, drop.item);
    }
    return true;
  };
  scene.ending = async () => {
    endings.push(epilogue(state)[0] ?? "");
  };

  const pending: Promise<void>[] = [];
  const run = scene["run"].bind(scene);
  scene["run"] = (script) => {
    const task = run(script);
    pending.push(task);
    return task;
  };
  async function finish() {
    while (pending.length) await pending.shift();
    expect(answers).toHaveLength(0);
    return lines.splice(0).join("\n");
  }
  function stand({ x, y }: { x: number; y: number }) {
    scene["player"].x = (x + 0.5) * tiles.TILE;
    scene["player"].y = (y + 1) * tiles.TILE;
  }
  async function go(...maps: string[]) {
    for (const to of maps) {
      const portal = scene["map"].warps.find((w) => w.to === to);
      if (!portal) throw new Error(`Falta portal ${state.map} → ${to}`);
      stand(portal);
      scene["checkWarps"]();
      await finish();
      expect(state.map).toBe(to);
    }
  }
  async function talk(id: string, ...choices: string[]) {
    const npc = scene["npcs"].find((n) => n.visible && n.id === id);
    if (!npc?.def.talk) throw new Error(`Falta diálogo ${state.map}/${id}`);
    answers.push(...choices);
    await scene["run"](npc.def.talk);
    return finish();
  }
  async function boss(id: string, ...choices: string[]) {
    const spawn = scene["map"].spawns.find((s) => s.id === "boss");
    if (!spawn) throw new Error(`Falta jefe en ${state.map}`);
    answers.push(...choices);
    const before = battles.length;
    stand(spawn);
    scene["checkSpawns"]();
    const text = await finish();
    expect(battles.slice(before)).toEqual([id]);
    return text;
  }
  async function start() {
    await scene.warp(state);
    await finish();
  }
  return { start, go, talk, boss, endings, battles };
}

for (const [route, label, peace, fight] of [
  ["copy", "Guardar una copia", "Renacimiento", "La última copia"],
  ["trace", "Investigar con Mystee", "Una silla más", "La silla vacía"],
] as const) {
  test(`${label}: regreso al Núcleo y recarga para ${peace} y ${fight}`, async () => {
    const load = spyOn(tiles, "loadTileset").mockResolvedValue({
      id: mapDef("lan").tileset,
      image: null,
      size: tiles.TILE,
      columns: 16,
      tiles: new Map(),
    });
    // Sin bucle de juego, avanzar cada mitad del CRT en un reloj aislado.
    const clock = new Timers();
    const tween = spyOn(engine.timers, "tween").mockImplementation((seconds, step, ease) => {
      const done = clock.tween(seconds, step, ease);
      clock.update(seconds);
      return done;
    });
    try {
      const state = newGame();
      const game = play(state);
      await game.start();
      await game.talk("tute07011988");
      await game.talk("vitrina");
      expect(state.map).toBe("lan");
      await game.talk("mystee");
      expect(state.order).toContain("mystee");
      const clue = await game.boss("gran-troll", label, "Confirmar");
      expect(timeline(state)).toBe(route);
      await game.go("fin", "oro");
      if (route === "trace") {
        expect(clue).toContain("El 07, justo al lado, estaba desenchufado");
        const record = await game.talk("hda", "PC 07");
        expect(record).toContain("mystee: ¡El 07! Sin corriente");
        expect(record).not.toContain("disquete");
      } else {
        expect(clue).toContain("disquete");
        const record = await game.talk("hda");
        expect(record).toContain("hda: ¡Un disquete!");
        expect(record).not.toContain("mystee:");
      }
      expect(state.flags.record).toBe(1);
      await game.talk("don_verde");
      await game.talk("cryoned");
      await game.go("mafia");
      await game.boss("banhammer");
      await game.go("oro", "fin", "futuro");
      expect(await game.talk("futuro-2")).toContain("Antes había karma");
      await game.talk("xboss");
      await game.go("cueva");
      await game.boss("ia-suprema");
      await game.talk("viejo-mod", "Entrar");
      expect(await game.talk("terminal")).toContain("Sin señal");

      await game.go("cueva", "futuro", "fin", "lan");
      const repair = await game.talk("viejo-mod", "Instalar la pieza");
      expect(repair).toContain(`${route === "trace" ? "mystee" : "stiles"}: Lagvos.`);
      await game.go("fin", "futuro");
      expect(await game.talk("futuro-2")).toContain("escribiendo desde la LAN");
      await game.go("cueva");
      expect(await game.talk("viejo-mod", "Entrar")).toContain("está recibiendo un mensaje");
      expect(state.map).toBe("nucleo");
      expect(game.endings).toEqual([]);

      const save = serialize(state);
      for (const answer of ["Yo me apunto", "Desconectar"]) {
        const restored = parseSave(save);
        if (!restored) throw new Error("No se pudo recargar el Núcleo");
        const last = play(restored);
        await last.start();
        const reply = await last.talk("terminal", answer);
        expect(reply).toContain("¿Hay alguien para jugar mañana?");
        if (answer === "Desconectar") {
          expect(last.endings).toEqual([]);
          await last.boss("lagvos");
          expect(last.endings).toEqual([fight]);
        } else {
          expect(reply.includes("mystee: En la última fila")).toBe(route === "trace");
          expect(last.battles).toEqual([]);
          expect(last.endings).toEqual([peace]);
        }
      }
    } finally {
      tween.mockRestore();
      load.mockRestore();
    }
  });
}
