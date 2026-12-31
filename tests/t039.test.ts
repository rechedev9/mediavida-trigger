import { expect, spyOn, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { plan } from "../src/game/tactics/enemies";
import type { Stats } from "../src/data/types";
import { DELAY_SIGNAL, delay } from "../src/game/tactics/delay";
import { startRound } from "../src/game/tactics/initiative";
import { RELAY_FLAG } from "../src/game/tactics/relay";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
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
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id,
    side,
    name: id === "ia-suprema" || id === "lagvos" ? enemyDef(id).name : key,
    x,
    y,
    level: 5,
    hp: 100,
    maxHp: 100,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...extra,
  };
}

function board(): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
}

function encounter(
  bossId: string,
  flags: Record<string, number> = {},
  extraEnemies: Unit[] = [],
): Match {
  const boss = unit("e0", bossId, "enemy", 8, 4, {
    stats: { ...STATS, velocidad: 99 },
  });
  const party = [unit("p1", "novato", "party", 5, 4), unit("p2", "stiles", "party", 6, 4)];
  return {
    board: board(),
    units: [...party, boss, ...extraEnemies],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags: { ...flags },
  };
}

function opening(m: Match): Match {
  startRound(m);
  plan(m);
  delay(m);
  return m;
}

test("T39 con repetidor el jefe de futuro o del núcleo pierde la primera iniciativa y lo señala", () => {
  for (const bossId of ["ia-suprema", "lagvos"]) {
    const m = encounter(bossId, { [RELAY_FLAG]: 1 });
    startRound(m);
    const indexBefore = m.order.indexOf("e0");
    expect(indexBefore).toBeGreaterThanOrEqual(0);
    plan(m);
    const original = m.intents.find((intent) => intent.actor === "e0");
    expect(original).toBeDefined();

    delay(m);

    const boss = m.units.find((u) => u.key === "e0");
    expect(boss).toBeDefined();
    expect(m.order.at(-1)).toBe("e0");
    expect(m.order[0]).toBe("p1");
    expect(m.order.slice(0, -1)).toEqual(["p1", "p2"].filter((key) => m.order.includes(key)));
    const delayed = m.intents.find((intent) => intent.actor === "e0");
    expect(delayed?.name.startsWith(`${DELAY_SIGNAL}: `)).toBe(true);
    expect(delayed?.name.endsWith(original?.name ?? "")).toBe(true);
    expect(delayed?.target).toBe(original?.target);
    expect(delayed?.cells).toEqual(original?.cells);
    expect(delayed?.damage).toBe(original?.damage);
    expect(
      m.log.some((line) => line.includes("repetidor") && line.includes(boss?.name ?? "")),
    ).toBe(true);
  }
});

test("T39 el mismo encuentro con y sin repetidor presenta aperturas distintas y deterministas", () => {
  const fakeRandom = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("delay no debe usar azar");
  });
  try {
    const without = opening(encounter("ia-suprema"));
    const withRelay = opening(encounter("ia-suprema", { [RELAY_FLAG]: 1 }));

    expect(without.order[0]).toBe("e0");
    expect(withRelay.order[0]).toBe("p1");
    expect(without.order).not.toEqual(withRelay.order);
    expect(without.log).toEqual([]);
    expect(without.intents.find((intent) => intent.actor === "e0")?.name).not.toContain(
      `${DELAY_SIGNAL}: `,
    );
    expect(withRelay.log).toHaveLength(1);

    const again = opening(encounter("ia-suprema", { [RELAY_FLAG]: 1 }));
    expect(again.order).toEqual(withRelay.order);
    expect(again.intents).toEqual(withRelay.intents);
    expect(again.log).toEqual(withRelay.log);
  } finally {
    fakeRandom.mockRestore();
  }
});

test("T39 sin repetidor o con la señal apagada no cambia nada", () => {
  for (const flags of [
    {},
    { [RELAY_FLAG]: 0 },
    { [RELAY_FLAG]: -1 },
    { [RELAY_FLAG]: Number.NaN },
  ]) {
    const m = encounter("lagvos", flags);
    startRound(m);
    plan(m);
    const before = JSON.stringify(m);
    delay(m);
    expect(JSON.stringify(m)).toBe(before);
  }
});

test("T39 otros jefes y aliados no se ven afectados por el repetidor", () => {
  for (const bossId of ["gran-troll", "banhammer"]) {
    const m = encounter(bossId, { [RELAY_FLAG]: 1 });
    startRound(m);
    plan(m);
    const before = JSON.stringify(m);
    delay(m);
    expect(JSON.stringify(m)).toBe(before);
  }
});

test("T39 solo aplaza la ronda inicial, una vez, y respeta al jefe caído", () => {
  const later = encounter("lagvos", { [RELAY_FLAG]: 1 });
  later.round = 2;
  startRound(later);
  plan(later);
  const beforeLater = JSON.stringify(later);
  delay(later);
  expect(JSON.stringify(later)).toBe(beforeLater);

  const dead = encounter("ia-suprema", { [RELAY_FLAG]: 1 });
  const boss = dead.units.find((u) => u.key === "e0");
  if (!boss) throw new Error("Falta el jefe");
  boss.hp = 0;
  startRound(dead);
  plan(dead);
  const beforeDead = JSON.stringify(dead);
  delay(dead);
  expect(JSON.stringify(dead)).toBe(beforeDead);

  const m = encounter("lagvos", { [RELAY_FLAG]: 1 });
  opening(m);
  const once = JSON.stringify(m);
  delay(m);
  expect(JSON.stringify(m)).toBe(once);
  expect(m.log).toHaveLength(1);
  expect(m.intents.filter((intent) => intent.actor === "e0")).toHaveLength(1);
  expect(
    m.intents.find((intent) => intent.actor === "e0")?.name.split(`${DELAY_SIGNAL}: `).length,
  ).toBe(2);
});

test("T39 mantiene las demás amenazas y su orden relativo al mover al jefe", () => {
  const bot = unit("e1", "spambot", "enemy", 2, 4, {
    stats: { ...STATS, velocidad: 50 },
  });
  const m = encounter("lagvos", { [RELAY_FLAG]: 1 }, [bot]);
  startRound(m);
  plan(m);
  const enemiesBefore = m.intents.filter((intent) => intent.actor !== "e0");
  delay(m);

  expect(m.order).toEqual(["e1", "p1", "p2", "e0"]);
  expect(m.intents.filter((intent) => intent.actor !== "e0")).toEqual(enemiesBefore);
  expect(m.intents.find((intent) => intent.actor === "e1")?.name).not.toContain(DELAY_SIGNAL);
  expect(m.order.filter((key) => key === "e0")).toHaveLength(1);
});
