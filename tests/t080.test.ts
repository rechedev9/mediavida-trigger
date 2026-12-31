import { describe, expect, spyOn, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { lagvosIntent } from "../src/game/tactics/memory";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const stats: Stats = {
  fuerza: 10,
  aguante: 8,
  velocidad: 9,
  magia: 12,
  precision: 9,
  evasion: 8,
  defMagica: 9,
};

function unit(
  key: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: side === "enemy" ? "lagvos" : key,
    side,
    name: key,
    x,
    y,
    level: 17,
    hp: 100,
    maxHp: 100,
    mp: 0,
    maxMp: 0,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...extra,
  };
}

function match(
  units: Unit[],
  flags: Record<string, number> = {},
  terrain: Board["terrain"] = () => "floor",
): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain },
    units,
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: [],
    flags,
  };
}

const ROUTES: ReadonlyArray<readonly [string, number | undefined, string]> = [
  ["closed", 1, "Hilo cerrado"],
  ["open", 2, "Hilo abierto"],
  ["copy", 3, "Copia guardada"],
  ["trace", 4, "Rastro de Mystee"],
  ["legacy", undefined, "Bucle de 2005"],
];

function routeFlags(
  timeline: number | undefined,
  extra: Record<string, number> = {},
): Record<string, number> {
  return timeline === undefined ? { ...extra } : { timeline, ...extra };
}

describe("T80 memoria de Lagvos sobre la campaña", () => {
  test("los pactos amortiguan solo la apertura sin cambiar el blanco", () => {
    const boss = unit("e0", "enemy", 8, 4);
    const m = match([boss, unit("novato", "party", 2, 2)], { timeline: 3 });
    const original = lagvosIntent(m, boss);
    m.flags["agreement:mafia:boss"] = 1;
    m.flags["agreement:inventado"] = 1;
    expect(lagvosIntent(m, boss)).toEqual({ ...original, damage: original.damage - 3 });
    m.round = 4;
    expect(lagvosIntent(m, boss)).toEqual(original);
  });
  test("reconoce las cuatro rutas y el legado con nombres breves y daño 65..95", () => {
    const fakeRandom = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("lagvosIntent no debe usar azar");
    });
    try {
      const party = [
        unit("novato", "party", 2, 2, { hp: 40, maxHp: 50 }),
        unit("stiles", "party", 6, 2, { hp: 30, maxHp: 40 }),
      ];
      const boss = unit("e0", "enemy", 8, 4);
      const names = new Set<string>();

      for (const [, timeline, expectedName] of ROUTES) {
        const m = match([boss, ...party], routeFlags(timeline));
        const before = JSON.stringify(m);
        const first = lagvosIntent(m, boss);
        const second = lagvosIntent(m, boss);

        expect(first).toEqual(second);
        expect(JSON.stringify(m)).toBe(before);
        expect(first.actor).toBe("e0");
        expect(first.name).toBe(expectedName);
        expect(first.name.length).toBeLessThanOrEqual(18);
        expect(Number.isInteger(first.damage)).toBe(true);
        expect(first.damage).toBeGreaterThanOrEqual(65);
        expect(first.damage).toBeLessThanOrEqual(95);
        names.add(first.name);
      }

      expect(names.size).toBe(5);
    } finally {
      fakeRandom.mockRestore();
    }
  });

  test("cada ruta tiene un objetivo único reconocible y excluye a los caídos", () => {
    const party = [
      unit("a", "party", 1, 4, { hp: 10, maxHp: 50 }),
      unit("b", "party", 4, 4, { hp: 8, maxHp: 40 }),
      unit("c", "party", 7, 4, { hp: 30, maxHp: 35 }),
      unit("caido", "party", 8, 5, { hp: 0, maxHp: 99 }),
    ];
    const boss = unit("e0", "enemy", 8, 4);

    const closed = lagvosIntent(match([boss, ...party], { timeline: 1 }), boss);
    expect(closed.target).toBe("c");
    expect(closed.cells).toEqual([{ x: 7, y: 4 }]);

    const legacy = lagvosIntent(match([boss, ...party]), boss);
    expect(legacy.target).toBe("c");

    const copy = lagvosIntent(match([boss, ...party], { timeline: 3 }), boss);
    expect(copy.target).toBe("a");
    expect(copy.cells).toEqual([{ x: 1, y: 4 }]);

    const trace = lagvosIntent(match([boss, ...party], { timeline: 4 }), boss);
    expect(trace.target).toBe("b");
    expect(trace.cells).toEqual([{ x: 4, y: 4 }]);
  });

  test("el hilo abierto inunda con un 3x3 el grupo más numeroso, sin muros ni salir del tablero", () => {
    const party = [unit("a", "party", 2, 7), unit("b", "party", 4, 4), unit("c", "party", 5, 4)];
    const boss = unit("e0", "enemy", 8, 4);
    const walls = new Set(["5,3"]);
    const terrain: Board["terrain"] = (p) => (walls.has(`${p.x},${p.y}`) ? "wall" : "floor");

    const open = lagvosIntent(match([boss, ...party], { timeline: 2 }, terrain), boss);
    expect(open.target).toBeNull();
    expect(open.damage).toBeGreaterThanOrEqual(65);
    expect(open.damage).toBeLessThanOrEqual(95);
    expect(open.cells.length).toBe(8);
    expect(open.cells).toContainEqual({ x: 4, y: 4 });
    expect(open.cells).toContainEqual({ x: 5, y: 4 });
    expect(open.cells.some((p) => p.x === 5 && p.y === 3)).toBe(false);
    for (const p of open.cells) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThan(16);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThan(9);
      expect(terrain(p)).not.toBe("wall");
    }

    // En la esquina superior izquierda el 3x3 queda recortado a 4 casillas.
    const cornerBoss = unit("e1", "enemy", 8, 8);
    const corner = lagvosIntent(
      match([cornerBoss, unit("a", "party", 0, 0)], { timeline: 2 }),
      cornerBoss,
    );
    expect(corner.target).toBeNull();
    expect(corner.cells).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ]);
  });

  test("las pruebas obtenidas refuerzan el daño sin salir de 65..95 y mantienen el nombre", () => {
    const boss = unit("e0", "enemy", 8, 4);
    const ally = unit("novato", "party", 2, 2);
    const evidence = ["repaired", "record", "answered", "lan-proof", "mystee"] as const;

    for (const [, timeline, expectedName] of ROUTES) {
      const base = lagvosIntent(match([boss, ally], routeFlags(timeline)), boss);
      for (const flag of evidence) {
        const boosted = lagvosIntent(
          match([boss, ally], routeFlags(timeline, { [flag]: 1 })),
          boss,
        );
        expect(boosted.name).toBe(expectedName);
        expect(boosted.damage).toBeGreaterThan(base.damage);
        expect(boosted.damage).toBeLessThanOrEqual(95);
      }
      const ignored = lagvosIntent(
        match(
          [boss, ally],
          routeFlags(timeline, { repaired: 0, record: -1, answered: Number.NaN, mystee: 0 }),
        ),
        boss,
      );
      expect(ignored.damage).toBe(base.damage);

      for (let mask = 0; mask < 1 << evidence.length; mask++) {
        const flags = routeFlags(timeline);
        evidence.forEach((flag, index) => {
          if (mask & (1 << index)) flags[flag] = 1;
        });
        const intent = lagvosIntent(match([boss, ally], flags), boss);
        expect(intent.damage).toBeGreaterThanOrEqual(65);
        expect(intent.damage).toBeLessThanOrEqual(95);
      }
    }
  });

  test("los guardados antiguos sin timeline válido conservan la alternativa de legado", () => {
    const boss = unit("e0", "enemy", 8, 4);
    const ally = unit("novato", "party", 2, 2);
    const legacy = lagvosIntent(match([boss, ally], {}), boss);
    expect(legacy.name).toBe("Bucle de 2005");

    for (const invalid of [0, 5, -1, 99, Number.NaN, Number.POSITIVE_INFINITY]) {
      const old = lagvosIntent(match([boss, ally], { timeline: invalid }), boss);
      expect(old).toEqual(legacy);
    }
  });

  test("sin aliados vivos devuelve una intención vacía con daño 0", () => {
    const boss = unit("e0", "enemy", 8, 4);
    const fallen = unit("novato", "party", 2, 2, { hp: 0 });
    const m = match([boss, fallen], { timeline: 2, repaired: 1 });
    const intent = lagvosIntent(m, boss);
    expect(intent).toEqual({
      actor: "e0",
      name: "Hilo abierto",
      target: null,
      cells: [],
      damage: 0,
    });
    expect(lagvosIntent(match([boss], { timeline: 1 }), boss)).toEqual({
      actor: "e0",
      name: "Hilo cerrado",
      target: null,
      cells: [],
      damage: 0,
    });
  });
});
