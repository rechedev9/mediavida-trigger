import { expect, test } from "bun:test";
import { epilogue, terminal } from "../src/data/timeline";
import { flag, newGame, setFlag } from "../src/game/state";

async function visit(route: number, repaired: boolean, ...inputs: number[]) {
  const state = newGame();
  setFlag(state, "timeline", route);
  if (repaired) setFlag(state, "repaired");
  if (route === 4) setFlag(state, "mystee");
  const before = structuredClone(state);
  const menus: string[][] = [];
  const endings: string[] = [];
  await terminal({
    state,
    flag: (name) => flag(state, name),
    setFlag: (name, value) => setFlag(state, name, value),
    say: async () => {},
    flash: async () => {},
    choose: async ({ choices }) => {
      menus.push(choices);
      const input = inputs.shift();
      if (input === undefined) throw new Error("Menú inesperado");
      return input === -1 ? choices.length - 1 : input;
    },
    ending: async () => {
      endings.push(epilogue(state)[0] ?? "");
    },
  });
  expect(inputs).toHaveLength(0);
  if (!endings.length) expect(state).toEqual(before);
  return { state, menus, endings };
}

test("Abierto: cancelar o aceptar por defecto nunca cede la cuenta", async () => {
  for (const inputs of [[-1], [0, 0], [0, -1]]) {
    expect((await visit(2, false, ...inputs)).endings).toEqual([]);
  }
  const { menus, endings } = await visit(2, false, 0, 1);
  expect(menus[1]?.[1]).toBe("Ceder mi cuenta");
  expect(endings).toEqual(["Lagvos eterno"]);
});

for (const [route, battle, peace] of [
  [3, "La última copia", "Renacimiento"],
  [4, "La silla vacía", "Una silla más"],
] as const) {
  test(`${battle}: sin reparar no hay respuesta, incluso con una marca residual`, async () => {
    const { state, endings } = await visit(route, false);
    expect(endings).toEqual([]);
    setFlag(state, "answered");
    expect(epilogue(state)[0]).toBe(battle);
  });

  test(`${battle}: tras reparar se puede desconectar para luchar o responder`, async () => {
    const { state, endings } = await visit(route, true, -1);
    expect(endings).toEqual([]);
    expect(epilogue(state)[0]).toBe(battle);
    expect((await visit(route, true, 0)).endings).toEqual([peace]);
  });
}

test("Las marcas de otras rutas no cambian el epílogo", async () => {
  for (const route of [0, 1, 2]) {
    const { state, endings } = await visit(route, true, ...(route === 2 ? [-1] : []));
    expect(endings).toEqual([]);
    const expected = epilogue(state);
    setFlag(state, "answered");
    if (route !== 2) setFlag(state, "eternal");
    expect(epilogue(state)).toEqual(expected);
  }
});
