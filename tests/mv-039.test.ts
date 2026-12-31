import { expect, test } from "bun:test";
import { TILE } from "../src/engine/tilemap";
import { FieldScene } from "../src/game/field";
import { newGame } from "../src/game/state";

function setup() {
  const field = new FieldScene();
  Object.defineProperty(field, "state", { value: newGame() });
  Object.assign(field["player"], { x: 1.5 * TILE, y: 2 * TILE, dir: "right" });
  field["map"] = { ...field["map"], saves: [], chests: [] };
  const hint = () => {
    let text = "";
    const ctx = {
      fillRect() {},
      strokeRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      fillText: (value: string) => (text = value),
    };
    // @ts-expect-error -- El lienzo de prueba solo implementa el dibujo sin recursos cargados.
    field.draw(ctx);
    return text;
  };
  return { field, hint };
}

test("MV-039: hablar tras el mostrador tiene prioridad y el aviso desaparece durante el diálogo", async () => {
  const { field, hint } = setup();
  field["map"].saves = [{ x: 1, y: 1 }];
  const calls: string[] = [];
  const npc = {
    ...field["player"],
    id: "tienda",
    x: 3.5 * TILE,
    visible: true,
    wanderT: 0,
    def: {
      id: "tienda",
      sprite: "npc",
      x: 3,
      y: 1,
      talk: async () => {
        calls.push("npc");
      },
    },
  };
  field["npcs"] = [npc];
  expect(hint()).toBe("Z o Enter: Hablar");
  expect(npc.dir).toBe("right");
  expect(calls).toEqual([]);
  field["interact"]();
  expect(hint()).toBe("");
  expect(npc.dir).toBe("left");
  await Promise.resolve();
  field.npcShow("tienda", false);
  expect(hint()).toBe("Z o Enter: Guardar");
  field["map"].saves = [{ x: 2, y: 1 }];
  field.saveMenu = async () => {
    calls.push("guardar");
  };
  expect(hint()).toBe("Z o Enter: Guardar");
  field["interact"]();
  expect(calls).toEqual(["npc", "guardar"]);
});

test("MV-039: el cofre solo se abre al confirmar y solo una vez", async () => {
  const { field, hint } = setup();
  field["map"].chests = [{ id: "a", x: 2, y: 1, item: "pocion", n: 2 }];
  let count = 0;
  field.give = async (_, n) => {
    count += n ?? 1;
  };
  field.playerFace("left");
  expect(hint()).toBe("");
  field.playerFace("right");
  expect(hint()).toBe("Z o Enter: Abrir");
  expect(count).toBe(0);
  field["interact"]();
  await Promise.resolve();
  expect(field["busy"]).toBe(0);
  expect(hint()).toBe("");
  field["interact"]();
  expect(count).toBe(2);
});

for (const [id, label] of [
  ["terminal", "Usar terminal"],
  ["vitrina", "Examinar"],
] as const) {
  test(`MV-039: ${label}`, () => {
    const { field, hint } = setup();
    let used = false;
    field["npcs"] = [
      {
        ...field["player"],
        id,
        x: 2.5 * TILE,
        visible: true,
        wanderT: 0,
        def: {
          id,
          sprite: null,
          x: 2,
          y: 1,
          talk: async () => {
            used = true;
          },
        },
      },
    ];
    expect(hint()).toBe(`Z o Enter: ${label}`);
    expect(used).toBe(false);
    field["interact"]();
    expect(used).toBe(true);
  });
}
