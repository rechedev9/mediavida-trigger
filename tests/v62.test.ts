import { afterEach, beforeEach, expect, test } from "bun:test";
import { plaza } from "../src/data/maps/plaza";
import { terminal } from "../src/data/timeline";
import { initInput, updateInput } from "../src/engine/input";
import { SceneStack } from "../src/engine/scene";
import { dialoguePose } from "../src/game/dialogue";
import { FieldScene } from "../src/game/field";
import { game } from "../src/game/game";
import { newGame } from "../src/game/state";
import { confrontLie, LIE_FLAG, LIE_TOLD, LIE_ADMITTED, LIE_DENIED } from "../src/game/tactics/lie";

const original = { stack: game.stack, state: game.state };
const player = { id: "novato", sheet: "chars/novato", x: 56, y: 208, moving: false, t: 1 };
let field: FieldScene;
let keys: EventTarget;
let oldWindow: PropertyDescriptor | undefined;
beforeEach(() => {
  keys = new EventTarget();
  oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: keys });
  initInput(() => {});
  game.state = newGame();
  game.stack = new SceneStack();
  field = new FieldScene();
  game.stack.push(field);
});
afterEach(() => {
  Object.assign(game, original);
  if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

async function press(code = "KeyZ") {
  for (const name of ["keydown", "keyup"]) {
    keys.dispatchEvent(Object.assign(new Event(name), { code }));
    updateInput(0);
    if (name === "keydown") game.stack.update(0);
  }
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function dialogue() {
  const scene = game.stack.top;
  if (!scene || scene === field) throw Error("Falta diálogo");
  return scene;
}

function pose() {
  return dialoguePose([player]);
}

async function advance() {
  const scene = game.stack.top;
  for (let i = 0; i < 12 && scene === game.stack.top; i++) {
    game.stack.update(5);
    await press();
  }
  expect(game.stack.top).not.toBe(scene);
}

test("V62: Tute saluda, escucha y duda antes de unirse; el actor original queda intacto", async () => {
  game.state.flags.stiles = 1;
  const npc = plaza.npcs.find((n) => n.id === "tute07011988");
  if (!npc?.talk) throw Error("Falta Tute");
  const tute = Object.freeze({ ...player, id: npc.id, sheet: `chars/${npc.sprite}` });
  const run = npc.talk(field);
  expect(dialoguePose([tute, player])?.tag).toBe("victory");
  await advance();
  expect(dialoguePose([tute, player])).toBeNull();
  await advance();
  expect(dialoguePose([tute, player])?.tag).toBe("weary-down");
  await advance();
  expect(dialoguePose([tute, player])).toBeNull();
  await advance();
  await run;
  expect(game.state.flags.tute).toBe(1);
});

for (const deny of [false, true])
  test(`V62: Jastro, páginas, salto, X y respuesta ${deny ? "negada" : "admitida"}`, async () => {
    game.state.map = "oro";
    game.state.settings.reducedMotion = deny;
    game.state.flags[LIE_FLAG] = LIE_TOLD;
    const run = confrontLie(field);
    await advance();
    expect(pose()?.tag).toBe("cast");
    await press();
    await press();
    expect(Reflect.get(dialogue(), "page")).toBe(1);
    expect(pose()?.tag).toBe("cast");
    await advance();
    game.stack.update(5);
    await press("KeyX");
    expect(pose()?.tag).toBe("idle-down");
    if (deny) await press("ArrowDown");
    await press();
    expect(game.state.flags[LIE_FLAG]).toBe(deny ? LIE_DENIED : LIE_ADMITTED);
    expect(pose()?.tag).toBe(deny ? "cast" : "victory");
    await advance();
    expect(pose()).toBeNull();
    await advance();
    await run;
  });

test("V62: desconectar no anticipa la despedida; al aceptar sale una sola Mystee incluso en reserva", async () => {
  game.state.map = "nucleo";
  game.state.flags = { timeline: 4, repaired: 1, mystee: 1 };
  field.flash = async () => {};
  field.ending = async () => {};
  for (const cancel of [true, false]) {
    const run = terminal(field);
    await advance();
    for (let i = 0; i < 12 && !Reflect.get(dialogue(), "lastPage"); i++) {
      game.stack.update(5);
      await press();
    }
    game.stack.update(5);
    expect(dialoguePose([player])).toBeNull();
    if (cancel) await press("KeyX");
    else {
      await press("ArrowUp");
      await press();
      await advance();
      await advance();
      const active = { ...player, id: "mystee", sheet: "chars/mystee" };
      for (const actors of [[player], [active, player]]) {
        expect(dialoguePose(actors)?.tag).toBe("victory");
        expect(actors.filter((a) => a.id === "mystee")).toHaveLength(1);
      }
      await advance();
      await advance();
    }
    await run;
    expect(dialoguePose([player])).toBeNull();
    expect(field.flag("answered")).toBe(cancel ? 0 : 1);
  }
});
