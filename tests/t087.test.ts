import { describe, expect, spyOn, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { roles } from "../src/game/tactics/roles";
import type { Board, Match, Order, Unit } from "../src/game/tactics/types";

const stats: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 12,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(
  id: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key: id,
    id,
    side,
    name: id,
    x,
    y,
    level: 3,
    hp: 50,
    maxHp: 50,
    mp: 4,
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

function party(id: string, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  return unit(id, "party", x, y, extra);
}

function enemy(key: string, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  return unit(key, "enemy", x, y, { name: key, ...extra });
}

function makeMatch(
  units: Unit[],
  options: {
    order?: string[];
    round?: number;
    terrain?: Board["terrain"];
    flags?: Record<string, number>;
  } = {},
): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: options.terrain ?? (() => "floor") },
    units,
    devices: [],
    intents: [],
    round: options.round ?? 1,
    order: options.order ?? units.slice(0, 1).map((u) => u.key),
    log: [],
    flags: options.flags ?? {},
  };
}

function onlyOrder(m: Match, u: Unit): Order {
  const orders = roles(m, u);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("roles no devolvió ninguna orden");
  return order;
}

function lead(m: Match): Unit {
  const first = m.units[0];
  if (!first) throw new Error("encuentro sin unidades");
  return first;
}

describe("T87 apoyo táctico distinto por compañero", () => {
  test("Novato presta PM a un aliado dentro de 3 casillas sin pasarse del máximo", () => {
    const novato = party("novato", 2, 2, { mp: 6, maxMp: 8 });
    const ally = party("stiles", 4, 3, { mp: 3, maxMp: 10 });
    const far = party("tute07011988", 8, 8, { mp: 0, maxMp: 10 });
    const m = makeMatch([novato, ally, far]);

    const order = onlyOrder(m, novato);
    expect(order.disabled).toBeFalsy();
    expect(order.focus).toEqual({ x: 4, y: 3 });
    expect(order.label).toContain("Chispa prestada");
    expect(order.label).toContain("stiles");

    const before = JSON.stringify(m);
    const again = onlyOrder(m, novato);
    expect({ label: again.label, hint: again.hint, focus: again.focus }).toEqual({
      label: order.label,
      hint: order.hint,
      focus: order.focus,
    });
    expect(JSON.stringify(m)).toBe(before);

    expect(order.apply()).toBe(true);
    expect(ally.mp).toBe(5);
    expect(far.mp).toBe(0);
    expect(novato.action).toBe(false);
    expect(ally.hp).toBe(50);
    expect(m.log.at(-1)).toContain("chispa");

    const nearMax = party("stiles", 3, 2, { mp: 9, maxMp: 10 });
    const capped = makeMatch([party("novato", 2, 2), nearMax]);
    expect(onlyOrder(capped, lead(capped)).apply()).toBe(true);
    expect(nearMax.mp).toBe(10);

    const full = makeMatch([party("novato", 2, 2), party("stiles", 3, 2, { mp: 10, maxMp: 10 })]);
    const blocked = onlyOrder(full, lead(full));
    expect(blocked.disabled).toBe(true);
    expect(blocked.apply()).toBe(false);
  });

  test("STILES congela la reacción del enemigo más cercano a 3 casillas o menos", () => {
    const stiles = party("stiles", 2, 2);
    const near = enemy("e0", 4, 2);
    const sameDistance = enemy("e1", 2, 4);
    const far = enemy("e2", 6, 2);
    const m = makeMatch([stiles, near, sameDistance, far]);

    const order = onlyOrder(m, stiles);
    expect(order.focus).toEqual({ x: 4, y: 2 });
    expect(order.label).toContain("Cita helada");
    const preview = JSON.stringify(m);

    expect(order.apply()).toBe(true);
    expect(JSON.stringify(m)).not.toBe(preview);
    expect(near.reaction).toBe(false);
    expect(sameDistance.reaction).toBe(true);
    expect(far.reaction).toBe(true);
    expect(near.steps).toBe(4);
    expect(near.hp).toBe(50);
    expect(stiles.action).toBe(false);
  });

  test("tute07011988 devuelve una acción adicional a un aliado cercano", () => {
    const tute = party("tute07011988", 2, 2);
    const ally = party("don_verde", 3, 3, { bonus: false });
    const far = party("cryoned", 10, 8, { bonus: false });
    const m = makeMatch([tute, ally, far]);

    const order = onlyOrder(m, tute);
    expect(order.focus).toEqual({ x: 3, y: 3 });
    expect(order.label).toContain("Hucha común");
    expect(order.apply()).toBe(true);
    expect(ally.bonus).toBe(true);
    expect(far.bonus).toBe(false);
    expect(tute.action).toBe(false);
    expect(ally.hp).toBe(50);

    const none = makeMatch([party("tute07011988", 2, 2), party("don_verde", 3, 3)]);
    expect(onlyOrder(none, lead(none)).disabled).toBe(true);
  });

  test("Don_Verde devuelve la reacción a un aliado dentro de 3 casillas", () => {
    const verde = party("don_verde", 2, 2);
    const ally = party("mystee", 5, 2, { reaction: false });
    const m = makeMatch([verde, ally]);

    const order = onlyOrder(m, verde);
    expect(order.focus).toEqual({ x: 5, y: 2 });
    expect(order.label).toContain("Café del FEDA");
    expect(order.apply()).toBe(true);
    expect(ally.reaction).toBe(true);
    expect(verde.action).toBe(false);
    expect(ally.action).toBe(true);
    expect(ally.hp).toBe(50);
  });

  test("Cryoned da pasos al aliado más necesitado y respeta el tope de 6", () => {
    const cryoned = party("cryoned", 2, 2);
    const tired = party("novato", 5, 2, { steps: 1 });
    const ok = party("stiles", 3, 2, { steps: 4 });
    const m = makeMatch([cryoned, ok, tired]);

    const order = onlyOrder(m, cryoned);
    expect(order.focus).toEqual({ x: 5, y: 2 });
    expect(order.label).toContain("Atajo de soldadura");
    expect(order.apply()).toBe(true);
    expect(tired.steps).toBe(3);
    expect(ok.steps).toBe(4);
    expect(cryoned.steps).toBe(4);
    expect(cryoned.action).toBe(false);

    const capped = party("novato", 3, 2, { steps: 5 });
    const m2 = makeMatch([party("cryoned", 2, 2), capped]);
    expect(onlyOrder(m2, lead(m2)).apply()).toBe(true);
    expect(capped.steps).toBe(6);

    const maxed = party("novato", 3, 2, { steps: 6 });
    const m3 = makeMatch([party("cryoned", 2, 2), maxed]);
    expect(onlyOrder(m3, lead(m3)).disabled).toBe(true);
  });

  test("Mystee intercambia casilla con un aliado adyacente sin alterar nada más", () => {
    const mystee = party("mystee", 2, 2);
    const ally = party("xboss", 3, 2);
    const far = party("novato", 8, 8);
    const m = makeMatch([mystee, ally, far]);

    const order = onlyOrder(m, mystee);
    expect(order.focus).toEqual({ x: 3, y: 2 });
    expect(order.label).toContain("Rotación LAN");
    expect(order.apply()).toBe(true);
    expect({ x: mystee.x, y: mystee.y }).toEqual({ x: 3, y: 2 });
    expect({ x: ally.x, y: ally.y }).toEqual({ x: 2, y: 2 });
    expect({ x: far.x, y: far.y }).toEqual({ x: 8, y: 8 });
    expect(mystee.action).toBe(false);
    expect(ally.action).toBe(true);
    expect(mystee.hp).toBe(50);
    expect(ally.hp).toBe(50);

    const alone = makeMatch([party("mystee", 2, 2), party("novato", 4, 2)]);
    expect(onlyOrder(alone, lead(alone)).disabled).toBe(true);
  });

  test("xBoSS deja sin pasos al enemigo más cercano con movilidad", () => {
    const xboss = party("xboss", 2, 2);
    const still = enemy("e0", 3, 2, { steps: 0 });
    const near = enemy("e1", 4, 2);
    const other = enemy("e2", 5, 2);
    const m = makeMatch([xboss, still, near, other]);

    const order = onlyOrder(m, xboss);
    expect(order.focus).toEqual({ x: 4, y: 2 });
    expect(order.label).toContain("Alucinación");
    expect(order.apply()).toBe(true);
    expect(near.steps).toBe(0);
    expect(other.steps).toBe(4);
    expect(still.steps).toBe(0);
    expect(near.reaction).toBe(true);
    expect(near.hp).toBe(50);
    expect(xboss.action).toBe(false);
  });

  test("las siete acciones son distintas, deterministas y no usan azar ni dañan", () => {
    const fakeRandom = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("roles no debe usar azar");
    });
    try {
      const setups: Array<{ id: string; build: () => { m: Match; actor: Unit } }> = [
        {
          id: "novato",
          build: () => {
            const m = makeMatch([
              party("novato", 2, 2, { mp: 2, maxMp: 8 }),
              party("stiles", 3, 2, { mp: 1, maxMp: 8 }),
            ]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "stiles",
          build: () => {
            const m = makeMatch([party("stiles", 2, 2), enemy("e0", 3, 2)]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "tute07011988",
          build: () => {
            const m = makeMatch([
              party("tute07011988", 2, 2),
              party("stiles", 3, 2, { bonus: false }),
            ]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "don_verde",
          build: () => {
            const m = makeMatch([
              party("don_verde", 2, 2),
              party("stiles", 3, 2, { reaction: false }),
            ]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "cryoned",
          build: () => {
            const m = makeMatch([party("cryoned", 2, 2), party("stiles", 3, 2, { steps: 2 })]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "mystee",
          build: () => {
            const m = makeMatch([party("mystee", 2, 2), party("stiles", 3, 2)]);
            return { m, actor: lead(m) };
          },
        },
        {
          id: "xboss",
          build: () => {
            const m = makeMatch([party("xboss", 2, 2), enemy("e0", 3, 2)]);
            return { m, actor: lead(m) };
          },
        },
      ];

      const titles = new Set<string>();
      const logs = new Set<string>();
      for (const setup of setups) {
        const { m, actor } = setup.build();
        const hpBefore = m.units.map((u) => u.hp);
        const first = onlyOrder(m, actor);
        const second = onlyOrder(m, actor);
        expect(first.disabled).toBeFalsy();
        expect(first.label).toBe(second.label);
        expect(first.hint).toBe(second.hint);
        expect(first.focus).toEqual(second.focus);
        expect(first.hint.length).toBeGreaterThan(10);
        titles.add(first.label.split(":")[0] ?? "");
        expect(first.apply()).toBe(true);
        expect(m.units.map((u) => u.hp)).toEqual(hpBefore);
        logs.add(m.log.at(-1) ?? "");
      }
      expect(titles.size).toBe(7);
      expect(logs.size).toBe(7);
    } finally {
      fakeRandom.mockRestore();
    }
  });

  test("fuera de alcance, fuera del tablero o sin permiso devuelve orden deshabilitada o vacía", () => {
    const novato = party("novato", 2, 2);
    const far = party("stiles", 6, 2, { mp: 0, maxMp: 10 });
    const m = makeMatch([novato, far]);
    const farOrder = onlyOrder(m, novato);
    expect(farOrder.disabled).toBe(true);
    expect(farOrder.apply()).toBe(false);
    expect(far.mp).toBe(0);
    expect(novato.action).toBe(true);

    const edge = party("novato", 15, 2);
    const outside = party("stiles", 16, 2, { mp: 0, maxMp: 10 });
    const m2 = makeMatch([edge, outside]);
    expect(onlyOrder(m2, edge).disabled).toBe(true);

    const inMatch = party("novato", 2, 2);
    const other = party("stiles", 3, 2);
    const m3 = makeMatch([inMatch, other], { order: ["stiles"] });
    const inactive = onlyOrder(m3, inMatch);
    expect(inactive.disabled).toBe(true);
    expect(inactive.hint).toContain("activa");
    expect(inactive.apply()).toBe(false);
    expect(inMatch.action).toBe(true);

    inMatch.action = false;
    expect(onlyOrder(m3, inMatch).disabled).toBe(true);
    inMatch.action = true;
    inMatch.hp = 0;
    expect(onlyOrder(m3, inMatch).disabled).toBe(true);

    const deadMatch = makeMatch([party("novato", 2, 2, { hp: 0 }), other]);
    expect(onlyOrder(deadMatch, lead(deadMatch)).disabled).toBe(true);

    const stranger = party("novato", 2, 2);
    const m4 = makeMatch([other]);
    expect(onlyOrder(m4, stranger).disabled).toBe(true);

    const enemyActor = enemy("e9", 2, 2);
    expect(roles(makeMatch([enemyActor]), enemyActor)).toEqual([]);

    const unknown = party("desconocido", 2, 2);
    expect(roles(makeMatch([unknown]), unknown)).toEqual([]);
  });

  test("una sola vez por ronda y sin ciclos: bandera acotada, siguiente ronda reutilizable", () => {
    const novato = party("novato", 2, 2);
    const ally = party("stiles", 3, 2, { mp: 0, maxMp: 10 });
    const m = makeMatch([novato, ally]);

    expect(onlyOrder(m, novato).apply()).toBe(true);
    expect(ally.mp).toBe(2);
    const flagsAfterFirst = { ...m.flags };
    expect(Object.keys(flagsAfterFirst)).toHaveLength(1);

    novato.action = true;
    const repeated = onlyOrder(m, novato);
    expect(repeated.disabled).toBe(true);
    expect(repeated.apply()).toBe(false);
    expect(ally.mp).toBe(2);
    expect(m.flags).toEqual(flagsAfterFirst);

    for (let i = 0; i < 50; i++) {
      novato.action = true;
      expect(onlyOrder(m, novato).apply()).toBe(false);
    }
    expect(ally.mp).toBe(2);
    expect(m.flags).toEqual(flagsAfterFirst);

    m.round = 2;
    novato.action = true;
    ally.mp = 0;
    expect(onlyOrder(m, novato).apply()).toBe(true);
    expect(ally.mp).toBe(2);
    expect(Object.keys(m.flags)).toHaveLength(1);

    for (let round = 3; round <= 102; round++) {
      m.round = round;
      novato.action = true;
      ally.mp = 0;
      const order = onlyOrder(m, novato);
      expect(order.disabled).toBeFalsy();
      expect(order.apply()).toBe(true);
      expect(ally.mp).toBe(2);
    }
    expect(Object.keys(m.flags)).toHaveLength(1);
    expect(() => JSON.stringify(m)).not.toThrow();
    expect(m.log.length).toBeLessThanOrEqual(32);
  });
});
