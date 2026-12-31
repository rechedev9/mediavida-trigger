import { describe, expect, spyOn, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { finishTurn } from "../src/game/tactics/budget";
import { announce, invert } from "../src/game/tactics/inversion";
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

function unit(key: string, side: "party" | "enemy", name: string, extra: Partial<Unit> = {}): Unit {
  return {
    key,
    id: side === "enemy" ? "lagvos" : key,
    side,
    name,
    x: 1,
    y: 1,
    level: 17,
    hp: 100,
    maxHp: 100,
    mp: 10,
    maxMp: 10,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...extra,
  };
}

function match(order: string[], units: Unit[], round = 1): Match {
  const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };
  return {
    board,
    units,
    devices: [],
    intents: [],
    round,
    order,
    log: [],
    flags: {},
  };
}

function battle(order: string[], round = 1): Match {
  const units = [
    unit("a", "party", "Ana"),
    unit("b", "party", "Beto"),
    unit("c", "party", "Carla"),
    unit("e0", "enemy", "Lagvos"),
  ];
  return match(order, units, round);
}

describe("T81 Lagvos altera el orden de iniciativa", () => {
  test("anuncia la inversión con el orden resultante sin mutar el orden ni usar azar", () => {
    const mock = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("announce no debe usar azar");
    });
    try {
      const m = battle(["a", "e0", "b", "c"], 1);
      const before = JSON.stringify(m.order);
      announce(m);
      expect(JSON.stringify(m.order)).toBe(before);
      expect(m.log).toHaveLength(1);
      expect(m.log[0]).toContain("inversión");
      expect(m.log[0]).toContain("Ana > Lagvos > Carla > Beto");
      expect(m.log[0]).toContain("Bump");
      expect(m.flags["inversion-round"]).toBe(1);
    } finally {
      mock.mockRestore();
    }
  });

  test("aplica la inversión tras el turno de Lagvos sin duplicar turnos ni perder reservas", () => {
    const m = battle(["a", "e0", "b", "c"], 1);
    const b = m.units.find((v) => v.key === "b");
    if (!b) throw new Error("Falta Beto");
    b.reserved = true;
    announce(m);
    finishTurn(m); // actúa Ana
    finishTurn(m); // actúa Lagvos

    const mock = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("invert no debe usar azar");
    });
    try {
      invert(m);
    } finally {
      mock.mockRestore();
    }

    expect(m.order).toEqual(["c", "b"]);
    expect(b.reserved).toBe(true);
    expect(new Set(m.order).size).toBe(m.order.length);
    expect(m.log.at(-1)).toContain("Carla > Beto");
    expect(m.log.at(-1)).toContain("invierte");

    const after = [...m.log];
    invert(m);
    expect(m.order).toEqual(["c", "b"]);
    expect(m.log).toEqual(after);
  });

  test("en ronda par anuncia y aplica el retraso del siguiente aliado conservando su reserva", () => {
    const m = battle(["e0", "a", "b", "c"], 2);
    const a = m.units.find((v) => v.key === "a");
    if (!a) throw new Error("Falta Ana");
    a.reserved = true;
    announce(m);
    expect(m.order).toEqual(["e0", "a", "b", "c"]);
    expect(m.log[0]).toContain("retrasará a Ana");
    expect(m.log[0]).toContain("Lagvos > Beto > Carla > Ana");

    finishTurn(m); // actúa Lagvos
    invert(m);
    expect(m.order).toEqual(["b", "c", "a"]);
    expect(a.reserved).toBe(true);
    expect(m.log.at(-1)).toContain("retrasa a Ana");
    expect(m.log.at(-1)).toContain("reserva de combo");
  });

  test("un Bump de la misma ronda contrarresta el efecto; uno de otra ronda no", () => {
    const countered = battle(["e0", "a", "b"], 3);
    announce(countered);
    countered.flags.bumped = 3;
    finishTurn(countered);
    invert(countered);
    expect(countered.order).toEqual(["a", "b"]);
    expect(countered.log.at(-1)).toContain("Bump");
    expect(countered.log.at(-1)).toContain("contrarresta");
    expect(countered.log.join(" ")).not.toContain("invierte");

    const otherRound = battle(["e0", "a", "b"], 3);
    announce(otherRound);
    otherRound.flags.bumped = 2;
    finishTurn(otherRound);
    invert(otherRound);
    expect(otherRound.order).toEqual(["b", "a"]);
    expect(otherRound.log.at(-1)).toContain("invierte");
  });

  test("sin Lagvos vivo, al final de la cola o con una sola unidad detrás no anuncia nada", () => {
    const noBoss = match(["a", "b"], [unit("a", "party", "Ana"), unit("b", "party", "Beto")]);
    announce(noBoss);
    invert(noBoss);
    expect(noBoss.order).toEqual(["a", "b"]);
    expect(noBoss.log).toEqual([]);

    const dead = battle(["a", "e0", "b"], 1);
    const boss = dead.units.find((v) => v.key === "e0");
    if (!boss) throw new Error("Falta Lagvos");
    boss.hp = 0;
    announce(dead);
    invert(dead);
    expect(dead.order).toEqual(["a", "e0", "b"]);
    expect(dead.log).toEqual([]);

    const last = battle(["a", "b", "e0"], 1);
    announce(last);
    invert(last);
    expect(last.order).toEqual(["a", "b", "e0"]);
    expect(last.log).toEqual([]);

    const single = battle(["e0", "a"], 1);
    announce(single);
    invert(single);
    expect(single.order).toEqual(["e0", "a"]);
    expect(single.log).toEqual([]);
  });

  test("no aplica avisos de otra ronda y deduplica claves repetidas sin inventar turnos", () => {
    const stale = battle(["e0", "a", "b"], 1);
    announce(stale);
    stale.round = 2;
    finishTurn(stale);
    invert(stale);
    expect(stale.order).toEqual(["a", "b"]);

    const dup = match(
      ["e0", "b", "b", "c"],
      [unit("b", "party", "Beto"), unit("c", "party", "Carla"), unit("e0", "enemy", "Lagvos")],
      1,
    );
    announce(dup);
    expect(dup.log[0]).toContain("Lagvos > Carla > Beto");
    finishTurn(dup);
    invert(dup);
    expect(dup.order).toEqual(["c", "b"]);
    expect(new Set(dup.order).size).toBe(dup.order.length);
  });
});
