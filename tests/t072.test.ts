import { expect, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import { maxHp, memberStats } from "../src/game/combat";
import { makeBoard } from "../src/game/tactics/board";
import {
  IGNORED_FLAG,
  REPLIES_FLAG,
  amplify,
  audience,
  audienceCount,
} from "../src/game/tactics/audience";
import { createDevices } from "../src/game/tactics/devices";
import { trollIntent } from "../src/game/tactics/troll";
import { type Board, type Device, type Match, type Unit } from "../src/game/tactics/types";

function lanBoard(): Board {
  return makeBoard(mapDef("lan"), { x: 15, y: 3 });
}

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(
  key: string,
  id: string,
  side: Unit["side"],
  x: number,
  y: number,
  level = 1,
  hp = 10,
  stats = STATS,
): Unit {
  return {
    key,
    id,
    side,
    name: id,
    level,
    hp,
    maxHp: hp,
    mp: 0,
    maxMp: 0,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function boss(): Unit {
  const def = enemyDef("gran-troll");
  return unit("e0", "gran-troll", "enemy", 15, 3, def.level, def.hp, { ...def.stats });
}

function memberAt(key: string, defId: string, x: number, y: number, level = 3): Unit {
  const def = memberDef(defId);
  const hp = maxHp(def, level);
  return unit(key, defId, "party", x, y, level, hp, memberStats(def, level));
}

function match(units: Unit[], devices: Device[] = [], round = 1): Match {
  return {
    board: lanBoard(),
    units,
    devices,
    intents: [],
    round,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function freshDevices(): Device[] {
  return createDevices(lanBoard(), "lan");
}

test("T72: ignorar provocaciones gasta la acción, reduce la audiencia y revalida", () => {
  const troll = boss();
  const ally = memberAt("p1", "novato", 15, 7);
  const m = match([ally, troll], freshDevices());

  // La generación de opciones no muta el encuentro.
  const before = JSON.stringify(m);
  const options = audience(m, ally);
  expect(JSON.stringify(m)).toBe(before);
  expect(options).toHaveLength(1);
  const ignore = options[0];
  expect(ignore?.label.toLowerCase()).toContain("ignorar");
  expect(ignore?.disabled).toBeUndefined();

  expect(audienceCount(m)).toBe(3); // 1 aliado vivo + 2 regletas conectadas
  expect(ignore?.apply()).toBe(true);
  expect(ally.action).toBe(false);
  expect(m.flags[IGNORED_FLAG]).toBe(1);
  expect(audienceCount(m)).toBe(2);

  // Una orden caducada no vuelve a gastar ni a modificar nada.
  expect(ignore?.apply()).toBe(false);
  expect(m.flags[IGNORED_FLAG]).toBe(1);

  // Al agotar la audiencia la orden queda deshabilitada y no muta.
  ally.action = true;
  const second = audience(m, ally)[0];
  expect(second?.apply()).toBe(true);
  ally.action = true;
  const third = audience(m, ally)[0];
  expect(third?.apply()).toBe(true);
  expect(audienceCount(m)).toBe(0);
  ally.action = true;
  const exhausted = audience(m, ally)[0];
  expect(exhausted?.disabled).toBe(true);
  const snapshot = JSON.stringify(m);
  expect(exhausted?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(snapshot);
});

test("T72: audience solo ofrece la orden a un aliado activo con acción y Troll vivo", () => {
  const troll = boss();
  const ally = memberAt("p1", "novato", 15, 7);
  const other = memberAt("p2", "stiles", 14, 7);
  const m = match([ally, other, troll], freshDevices());

  expect(audience(m, other)).toEqual([]); // no es su turno
  ally.action = false;
  expect(audience(m, ally)).toEqual([]);
  ally.action = true;
  ally.hp = 0;
  expect(audience(m, ally)).toEqual([]);
  ally.hp = ally.maxHp;
  troll.hp = 0;
  expect(audience(m, ally)).toEqual([]);
});

test("T72: las respuestas explícitas del hilo se suman a los CRT conectados", () => {
  const troll = boss();
  const ally = memberAt("p1", "novato", 15, 7);
  const m = match([ally, troll], freshDevices());
  m.flags[REPLIES_FLAG] = 5;
  expect(audienceCount(m)).toBe(7);
  const option = audience(m, ally)[0];
  expect(option?.apply()).toBe(true);
  expect(audienceCount(m)).toBe(6);

  // Valores raros no rompen el cálculo.
  m.flags[REPLIES_FLAG] = Number.NaN;
  m.flags[IGNORED_FLAG] = -3;
  expect(audienceCount(m)).toBe(3);
});

test("T72: amplify escala el daño con la audiencia y cambia el patrón al reducirla", () => {
  const troll = boss();
  const p1 = memberAt("p1", "novato", 15, 7);
  const p2 = memberAt("p2", "stiles", 14, 7);
  const devices = freshDevices();
  const m = match([troll, p1, p2], devices, 1);
  m.intents = [trollIntent(m, troll)];
  const baseFlame = m.intents[0]?.damage ?? 0;
  expect(m.intents[0]?.name).toBe("Flame masivo");
  expect(baseFlame).toBeGreaterThan(0);

  // Audiencia completa (2 respuestas + 2 CRT): 1,5× y conserva el patrón.
  amplify(m);
  expect(m.intents[0]?.name).toBe("Flame masivo");
  expect(m.intents[0]?.damage).toBe(Math.round(baseFlame * 1.5));
  expect(m.units).toEqual([troll, p1, p2]);

  // Una regleta apagada reduce audiencia y alterna a Zasca dirigido.
  const power = devices.filter((d) => d.kind === "power");
  const first = power[0];
  const second = power[1];
  if (!first || !second) throw new Error("Faltan regletas en la LAN");
  first.on = false;
  const zascaBase = trollIntent({ ...m, round: 2 }, troll).damage;
  m.intents = [trollIntent(m, troll)];
  amplify(m);
  expect(m.intents[0]?.name).toBe("Zasca gigante");
  expect(m.intents[0]?.target).toBe("p1");
  expect(m.intents[0]?.damage).toBe(Math.round(zascaBase * 1.25));

  // Con todas las regletas apagadas sigue habiendo provocación dañina.
  second.on = false;
  for (const round of [1, 2]) {
    m.round = round;
    m.intents = [trollIntent(m, troll)];
    amplify(m);
    expect(m.intents[0]?.actor).toBe(troll.key);
    expect(m.intents[0]?.damage).toBeGreaterThan(0);
    expect(m.intents[0]?.cells.length).toBeGreaterThan(0);
  }

  // Ignorar hasta dejar la audiencia a cero no atasca el combate.
  m.order = [p1.key, troll.key, p2.key];
  p1.action = true;
  for (let i = 0; i < 2; i++) {
    const option = audience(m, p1)[0];
    expect(option?.apply()).toBe(true);
    p1.action = true;
  }
  expect(audienceCount(m)).toBe(0);
  for (const round of [1, 2, 3, 4]) {
    m.round = round;
    m.intents = [trollIntent(m, troll)];
    amplify(m);
    const intent = m.intents[0];
    expect(intent).toBeDefined();
    expect(intent?.damage).toBeGreaterThan(0);
    expect(intent?.damage).toBeLessThanOrEqual(9999);
  }

  // El ataque directo sigue siendo viable: amplify no toca PV ni el Troll.
  expect(troll.hp).toBe(troll.maxHp);
  expect(p1.hp).toBe(p1.maxHp);
  expect(p2.hp).toBe(p2.maxHp);
});

test("T72: con ronda par y aliado fuera del pasillo mantiene Zasca si Flame queda sin víctimas", () => {
  const troll = boss();
  const p1 = memberAt("p1", "novato", 15, 4);
  const devices = freshDevices();
  const strip = devices.find((device) => device.kind === "power");
  if (!strip) throw new Error("Falta regleta en la LAN");
  strip.on = false;
  const m = match([troll, p1], devices, 2);
  m.intents = [trollIntent(m, troll)];
  const before = m.intents[0];
  expect(before?.name).toBe("Zasca gigante");
  expect(before?.target).toBe(p1.key);
  expect(before?.damage).toBeGreaterThan(0);

  amplify(m);
  const after = m.intents[0];
  expect(after?.name).toBe("Zasca gigante");
  expect(after?.target).toBe(p1.key);
  expect(after?.cells).toEqual([{ x: p1.x, y: p1.y }]);
  expect(after?.damage).toBeGreaterThan(0);
  const threatened = m.units.filter(
    (ally) =>
      ally.side === "party" && after?.cells.some((cell) => cell.x === ally.x && cell.y === ally.y),
  );
  expect(threatened).toHaveLength(1);
});

test("T72: ampliar es determinista, no altera otros flags y no falla sin intención", () => {
  const troll = boss();
  const p1 = memberAt("p1", "novato", 15, 7);
  const base = match([troll, p1], freshDevices(), 2);
  base.flags["otro"] = 9;
  base.intents = [trollIntent(base, troll)];
  const clone: Match = {
    ...base,
    board: base.board,
    units: structuredClone(base.units),
    devices: structuredClone(base.devices),
    intents: structuredClone(base.intents),
    order: [...base.order],
    log: [...base.log],
    flags: { ...base.flags },
  };
  const flagsBefore = JSON.stringify(base.flags);

  amplify(base);
  amplify(clone);
  expect(clone).toEqual(base);
  expect(JSON.stringify(base.flags)).toBe(flagsBefore);

  const empty = match([troll, p1], freshDevices(), 1);
  const snapshot = JSON.stringify(empty);
  amplify(empty);
  expect(JSON.stringify(empty)).toBe(snapshot);
});
