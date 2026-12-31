import { expect, test } from "bun:test";
import type { MapDef } from "../src/data/map-types";
import { mapDef } from "../src/data/maps";
import { campaignMap } from "../src/data/timeline";
import type { ScriptApi } from "../src/game/script-api";
import { flag, joinParty, newGame, setFlag } from "../src/game/state";

function unexpected(): never {
  throw new Error("Acción inesperada durante el reclutamiento");
}

function closed() {
  const state = newGame();
  setFlag(state, "timeline", 1);
  const api: ScriptApi = {
    choose: unexpected,
    wait: unexpected,
    fadeOut: unexpected,
    fadeIn: unexpected,
    flash: unexpected,
    shake: unexpected,
    music: unexpected,
    sfx: unexpected,
    give: unexpected,
    battle: unexpected,
    warp: unexpected,
    npcWalk: unexpected,
    npcFace: unexpected,
    npcShow: unexpected,
    npcPlace: unexpected,
    playerWalk: unexpected,
    playerFace: unexpected,
    healParty: unexpected,
    shop: unexpected,
    saveMenu: unexpected,
    ending: unexpected,
    state,
    flag: (name: string) => flag(state, name),
    setFlag: (name: string) => setFlag(state, name),
    join: async (id: string) => joinParty(state, id),
    say: async () => {},
  };
  return api;
}

function exit(map: MapDef, to: string) {
  const warp = map.warps.find((w) => w.to === to);
  if (!warp) throw new Error(`${map.id} → ${to}`);
  return warp;
}

// Walk from a single landing without crossing exits or occupied tiles.
function approach(map: MapDef, from: MapDef) {
  const { tx, ty } = exit(from, map.id);
  const queue = [{ x: tx, y: ty }];
  const seen = new Set<string>();
  const occupied = [...map.npcs, ...map.chests, ...map.spawns];
  for (const { x, y } of queue) {
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    if (map.legend[map.ground[y]?.[x] ?? ""]?.solid !== false) continue;
    if (map.legend[map.ground[y + 1]?.[x] ?? ""]?.above) continue;
    if (occupied.some((p) => p.x === x && p.y === y)) continue;
    if (map.warps.some((w) => x >= w.x && x < w.x + (w.w ?? 1) && y >= w.y && y < w.y + (w.h ?? 1)))
      continue;
    seen.add(key);
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  expect(seen.has(`${tx},${ty}`)).toBe(true);
  return ({ x, y }: { x: number; y: number }) => {
    expect(
      [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`].some((k) => seen.has(k)),
    ).toBe(true);
  };
}

async function recruit(api: ScriptApi, map: MapDef, id: string) {
  const npc = map.npcs.find((n) => n.id === id);
  if (!npc?.talk || (npc.showIf && !api.flag(npc.showIf)) || (npc.hideIf && api.flag(npc.hideIf)))
    throw new Error(id);
  approach(map, mapDef("fin"))(npc);
  await npc.talk(api);
  expect(api.state.order).toContain(id);
}

for (const first of ["don_verde", "cryoned"]) {
  test(`2011: se puede reclutar primero a ${first} y abrir la mansión`, async () => {
    const api = closed();
    const oro = campaignMap(mapDef("oro"), api.state);
    expect(oro.npcs.some((n) => n.wander || n.id === "jastro")).toBe(false);
    expect(oro.spawns.length).toBeLessThan(mapDef("oro").spawns.length);
    const mansion = exit(oro, "mafia");
    expect(mansion.requires).toBe("mafia-open");
    await recruit(api, oro, first);
    expect(api.flag("mafia-open")).toBeFalsy();
    await recruit(api, oro, first === "don_verde" ? "cryoned" : "don_verde");
    expect(api.flag("mafia-open")).toBeTruthy();
    approach(oro, mapDef("fin"))(mansion);
  });
}

test("2036: xBoSS desbloquea el atajo y el regreso deja libre el camino al Fin", async () => {
  const api = closed();
  setFlag(api.state, "oro-boss");
  const future = campaignMap(mapDef("futuro"), api.state);
  expect(future.npcs.some((n) => n.wander)).toBe(false);
  expect(future.spawns.length).toBeLessThan(mapDef("futuro").spawns.length);
  expect(future.ground.join("")).not.toMatch(/[SR]/);
  const hatch = exit(future, "nucleo");
  expect(hatch.requires).toBe("xboss");
  expect(api.flag("xboss")).toBeFalsy();
  await recruit(api, future, "xboss");
  expect(api.flag("xboss")).toBeTruthy();
  approach(future, mapDef("fin"))(hatch);
  const core = campaignMap(mapDef("nucleo"), api.state);
  const back = exit(core, "futuro");
  expect(back.requires).toBeUndefined();
  approach(core, future)(back);
  const returned = approach(future, core);
  returned(exit(future, "fin"));
  returned(hatch);
});

test("el atajo solo sustituye la salida hacia la cueva", () => {
  const core = mapDef("nucleo");
  const extra = { x: 1, y: 10, to: "fin", tx: 9, ty: 8 };
  const variant = campaignMap({ ...core, warps: [...core.warps, extra] }, closed().state);
  expect(variant.warps).toContainEqual(extra);
});
