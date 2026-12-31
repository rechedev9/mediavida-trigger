import { afterEach, expect, test } from "bun:test";
import { lan } from "../src/data/maps/lan";
import type { ScriptApi } from "../src/game/script-api";
import { type GameState, newGame, parseSave, serialize } from "../src/game/state";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

function withSearch(search: string, fn: () => Promise<void>) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  return fn().finally(restoreLocation);
}

afterEach(restoreLocation);

const done = async () => {};
const noop = () => {};

function setup(state: GameState = newGame()) {
  const said: { who: string | null; text: string }[] = [];
  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      said.push({ who, text });
    },
    choose: async () => 0,
    wait: done,
    fadeOut: done,
    fadeIn: done,
    flash: done,
    shake: noop,
    music: noop,
    sfx: noop,
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: done,
    give: done,
    battle: async () => true,
    warp: done,
    npcWalk: done,
    npcFace: noop,
    npcShow: noop,
    npcPlace: noop,
    playerWalk: done,
    playerFace: noop,
    healParty: noop,
    shop: done,
    saveMenu: done,
    ending: done,
  };
  return { api, state, said };
}

function proofNpc() {
  const npc = lan.npcs.find((n) => n.talk && n.x === 2 && n.y === 12);
  if (!npc?.talk) throw new Error("Falta la interacción del registro de la LAN");
  return npc;
}

test("T54: el registro es un puesto visible opcional de la LAN, documentado en (2, 12)", () => {
  const npc = proofNpc();
  expect(npc.sprite).toBeNull();
  expect(lan.ground[12]?.[2]).toBe("P");
  expect(lan.legend.P?.solid).toBe(true);
  expect(lan.ground[13]?.[2]).toBe("h");
});

test("T54: sin modo táctico el puesto no entrega la prueba", async () => {
  await withSearch("", async () => {
    const { api, state, said } = setup();
    await proofNpc().talk?.(api);
    expect(said).toEqual([]);
    expect(state.flags["lan-proof"]).toBeUndefined();
  });
});

test("T54: sin modo táctico el jefe conserva su diálogo original aunque exista la prueba", async () => {
  const boss = lan.spawns.find((spawn) => spawn.id === "boss")?.before;
  if (!boss) throw new Error("Falta la escena del Gran Troll");
  await withSearch("", async () => {
    const { api, state, said } = setup();
    state.flags["lan-proof"] = 1;
    await boss(api);
    expect(said.map((line) => line.text)).not.toContainEqual(expect.stringContaining("Invitado"));
    expect(said.map((line) => line.text)).not.toContainEqual(expect.stringContaining("registro"));
  });
});

test("T54: con ?tactics=1 se obtiene y se puede releer el registro del hilo #69", async () => {
  await withSearch("?tactics=1", async () => {
    const { api, state, said } = setup();
    await proofNpc().talk?.(api);
    expect(state.flags["lan-proof"]).toBe(1);
    expect(said).toHaveLength(1);
    expect(said[0]?.who).toBeNull();
    expect(said[0]?.text).toContain("hilo #69");
    expect(said[0]?.text).toContain("Invitado");
    expect(said[0]?.text).toContain("antes");

    await proofNpc().talk?.(api);
    expect(state.flags["lan-proof"]).toBe(1);
    expect(said).toHaveLength(2);
    expect(said[1]?.text).toContain("registro");
    expect(said[1]?.text).toContain("Invitado");
  });
});

test("T54: la prueba sobrevive al guardado y sigue habilitando la réplica", async () => {
  const boss = lan.spawns.find((spawn) => spawn.id === "boss")?.before;
  if (!boss) throw new Error("Falta la escena del Gran Troll");

  await withSearch("?tactics=1", async () => {
    const first = setup();
    await proofNpc().talk?.(first.api);
    const saved = parseSave(serialize(first.state));
    if (!saved) throw new Error("Partida ilegible");
    expect(saved.flags["lan-proof"]).toBe(1);

    const withoutProof = setup();
    await boss(withoutProof.api);
    expect(withoutProof.said.some((line) => line.text.includes("No es tuyo"))).toBe(false);
    expect(
      withoutProof.said.some(
        (line) => line.text.includes("registro del hilo #69") && line.text.includes("fondo"),
      ),
    ).toBe(true);

    const reloaded = setup(saved);
    await boss(reloaded.api);
    const reply = reloaded.said.find((line) => line.who === "tute07011988");
    const lines = reloaded.said.map((line) => line.text);
    expect(
      reloaded.said.some(
        (line) =>
          line.who === "tute07011988" &&
          line.text.includes("registro") &&
          line.text.includes("Invitado") &&
          line.text.includes("No es tuyo"),
      ),
    ).toBe(true);
    expect(reply).toBeDefined();
    expect(lines.some((text) => text.includes("Venimos a cerrarlo"))).toBe(true);
  });
});
