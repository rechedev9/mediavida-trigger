import { describe, expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { react, reactions } from "../src/game/tactics/reactions";
import type { Intent, Match, Unit } from "../src/game/tactics/types";

function stats(velocidad: number): Stats {
  return {
    fuerza: 8,
    aguante: 7,
    velocidad,
    magia: 6,
    precision: 9,
    evasion: 8,
    defMagica: 5,
  };
}

function unit(
  key: string,
  o: { side?: "party" | "enemy"; velocidad?: number; hp?: number; x?: number } = {},
): Unit {
  return {
    key,
    id: key,
    side: o.side ?? "party",
    name: key,
    x: o.x ?? 1,
    y: 1,
    level: 3,
    hp: o.hp ?? 30,
    maxHp: 30,
    mp: 4,
    maxMp: 8,
    stats: stats(o.velocidad ?? 10),
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

function match(units: Unit[], order = units.map((u) => u.key), round = 1): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round,
    order,
    log: [],
    flags: {},
  };
}

function strike(
  actor: string,
  target: string | null,
  cells: Intent["cells"],
  damage: number,
): Intent {
  return { actor, name: "Golpe", target, cells, damage };
}

describe("T7 reacciones por ronda", () => {
  test("ofrece anticipar o automatizar sin mutar hasta aplicar y permite pasar implícito", () => {
    const ally = unit("novato");
    const foe = unit("e0", { side: "enemy" });
    const m = match([ally, foe], ["novato", "e0"]);
    const before = JSON.stringify(m);

    const options = reactions(m, ally);
    expect(options.map((o) => o.label)).toEqual(["Reacción anticipada", "Automatizar reacción"]);
    expect(options.some((o) => o.label.toLowerCase().includes("pasar"))).toBe(false);
    expect(options.every((o) => o.hint.length > 0 && !o.disabled)).toBe(true);
    expect(JSON.stringify(m)).toBe(before);

    // Pasar es no aplicar ninguna orden: la simulación sigue y no hay bucle.
    const intent = strike("e0", "novato", [{ x: 1, y: 1 }], 12);
    react(m, intent);
    expect(intent.damage).toBe(12);
    expect(ally.reaction).toBe(true);
    expect(JSON.stringify(m)).toBe(before);
  });

  test("la reacción anticipada se gasta una sola vez y reduce el daño a la mitad", () => {
    const ally = unit("novato");
    const foe = unit("e0", { side: "enemy" });
    const m = match([ally, foe], ["novato", "e0"]);

    const options = reactions(m, ally);
    expect(options[0]?.apply()).toBe(true);
    expect(ally.reaction).toBe(true);
    expect(options[0]?.apply()).toBe(false);
    expect(reactions(m, ally)[0]?.disabled).toBe(true);

    const first = strike("e0", "novato", [{ x: 1, y: 1 }], 15);
    react(m, first);
    expect(first.damage).toBe(7);
    expect(ally.reaction).toBe(false);

    // Segundo desencadenante en la misma ronda: no duplica la reacción.
    const second = strike("e0", "novato", [{ x: 1, y: 1 }], 15);
    react(m, second);
    expect(second.damage).toBe(15);
    expect(ally.reaction).toBe(false);
    expect(reactions(m, ally)).toEqual([]);
  });

  test("la preparada caduca al cambiar de ronda y hay que volver a elegir", () => {
    const ally = unit("novato");
    const foe = unit("e0", { side: "enemy" });
    const m = match([ally, foe], ["novato", "e0"]);

    expect(reactions(m, ally)[0]?.apply()).toBe(true);
    m.round = 2;
    ally.reaction = true;
    m.order = ["novato", "e0"];

    const stale = strike("e0", "novato", [{ x: 1, y: 1 }], 10);
    react(m, stale);
    expect(stale.damage).toBe(10);
    expect(ally.reaction).toBe(true);

    expect(reactions(m, ally)[0]?.apply()).toBe(true);
    const fresh = strike("e0", "novato", [{ x: 1, y: 1 }], 10);
    react(m, fresh);
    expect(fresh.damage).toBe(5);
    expect(ally.reaction).toBe(false);
  });

  test("la automática reacciona cada ronda sin confirmar y se puede desactivar", () => {
    const ally = unit("novato");
    const foe = unit("e0", { side: "enemy" });
    const m = match([ally, foe], ["novato", "e0"]);

    const options = reactions(m, ally);
    expect(options[1]?.apply()).toBe(true);
    expect(ally.reaction).toBe(true);

    const first = strike("e0", "novato", [{ x: 1, y: 1 }], 20);
    react(m, first);
    expect(first.damage).toBe(10);
    expect(ally.reaction).toBe(false);

    const again = strike("e0", "novato", [{ x: 1, y: 1 }], 20);
    react(m, again);
    expect(again.damage).toBe(20);

    m.round = 2;
    ally.reaction = true;
    m.order = ["novato", "e0"];
    const next = strike("e0", "novato", [{ x: 1, y: 1 }], 20);
    react(m, next);
    expect(next.damage).toBe(10);
    expect(ally.reaction).toBe(false);

    ally.reaction = true;
    m.order = ["novato", "e0"];
    expect(reactions(m, ally)[1]?.label).toBe("Desactivar reacción automática");
    expect(reactions(m, ally)[1]?.apply()).toBe(true);
    const off = strike("e0", "novato", [{ x: 1, y: 1 }], 20);
    react(m, off);
    expect(off.damage).toBe(20);
    expect(ally.reaction).toBe(true);
  });

  test("dos desencadenantes del mismo golpe no duplican la reacción de una unidad", () => {
    const ally = unit("novato");
    const foe = unit("e0", { side: "enemy" });
    const m = match([ally, foe], ["novato", "e0"]);

    reactions(m, ally)[0]?.apply();
    m.flags["reaction-auto:novato"] = 1;
    const area = strike(
      "e0",
      null,
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ],
      12,
    );
    react(m, area);
    expect(area.damage).toBe(6);
    expect(ally.reaction).toBe(false);
    react(m, area);
    expect(area.damage).toBe(6);
  });

  test("las reacciones simultáneas se resuelven por iniciativa y el daño agotado no gasta de más", () => {
    const slow = unit("lento", { velocidad: 4 });
    const fast = unit("rapido", { velocidad: 18 });
    const foe = unit("e0", { side: "enemy" });
    // `lento` aparece antes en units, pero `rapido` tiene más iniciativa.
    const m = match([slow, fast, foe], ["lento", "rapido", "e0"]);

    expect(reactions(m, slow)[1]?.apply()).toBe(true);
    m.order = ["rapido", "e0"];
    expect(reactions(m, fast)[1]?.apply()).toBe(true);
    m.order = ["e0"];

    const lethal = strike("e0", null, [{ x: 1, y: 1 }], 1);
    react(m, lethal);
    expect(lethal.damage).toBe(0);
    expect(fast.reaction).toBe(false);
    expect(slow.reaction).toBe(true);

    m.round = 2;
    m.order = ["lento", "rapido", "e0"];
    slow.reaction = true;
    fast.reaction = true;
    const area = strike("e0", null, [{ x: 1, y: 1 }], 9);
    react(m, area);
    expect(area.damage).toBe(2);
    expect(fast.reaction).toBe(false);
    expect(slow.reaction).toBe(false);
  });

  test("solo la unidad activa, viva y con reacción disponible puede elegir", () => {
    const active = unit("novato");
    const other = unit("stiles");
    const dead = unit("caido", { hp: 0 });
    const spent = unit("gastado");
    spent.reaction = false;
    const enemy = unit("e0", { side: "enemy" });
    const outsider = unit("fuera");
    const m = match([active, other, dead, spent, enemy], ["novato", "stiles", "e0"]);

    expect(reactions(m, active)).toHaveLength(2);
    expect(reactions(m, other)).toEqual([]);
    expect(reactions(m, dead)).toEqual([]);
    expect(reactions(m, spent)).toEqual([]);
    expect(reactions(m, enemy)).toEqual([]);
    expect(reactions(m, outsider)).toEqual([]);
    expect(reactions(m, active)[0]?.apply()).toBe(true);
    expect(reactions(m, other)).toEqual([]);
  });
});
