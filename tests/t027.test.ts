import { describe, expect, test } from "bun:test";
import { freeze, icy, ICE_PREFIX, iceFlag, slide } from "../src/game/tactics/ice";
import type { Board, Cell, Device, Match, Order, Unit } from "../src/game/tactics/types";
import { spillFlag, wet } from "../src/game/tactics/water";

const STATS = {
  fuerza: 8,
  aguante: 8,
  velocidad: 8,
  magia: 8,
  precision: 8,
  evasion: 8,
  defMagica: 8,
};

function unit(key: string, side: Unit["side"], x: number, y: number): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function hasCell(list: Cell[], p: Cell): boolean {
  return list.some((cell) => cell.x === p.x && cell.y === p.y);
}

function boardWith(walls: Cell[] = [], tables: Cell[] = []): Board {
  return {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => {
      if (p.x < 0 || p.x >= 16 || p.y < 0 || p.y >= 9) return "wall";
      if (hasCell(walls, p)) return "wall";
      if (hasCell(tables, p)) return "table";
      return "floor";
    },
  };
}

function wall(x: number, y: number): Cell {
  return { x, y };
}

function table(x: number, y: number): Cell {
  return { x, y };
}

function makeMatch(
  units: Unit[],
  options: { board?: Board; devices?: Device[]; flags?: Record<string, number> } = {},
): Match {
  return {
    board: options.board ?? boardWith(),
    units,
    devices: options.devices ?? [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: options.flags ?? {},
  };
}

function wetAt(cells: Cell[], round = 3): Record<string, number> {
  const flags: Record<string, number> = {};
  for (const cell of cells) flags[spillFlag(cell)] = round;
  return flags;
}

function only(orders: Order[]): Order {
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden");
  return order;
}

function iced(
  cells: Cell[],
  options: { units?: Unit[]; board?: Board; devices?: Device[] } = {},
): Match {
  return makeMatch(options.units ?? [], {
    board: options.board ?? boardWith(),
    devices: options.devices ?? [],
    flags: Object.fromEntries(cells.map((cell) => [iceFlag(cell), 1])),
  });
}

describe("congelar derrames", () => {
  test("convierte todo el derrame conectado en hielo y gasta una sola acción", () => {
    const actor = unit("hero", "party", 6, 5);
    const spill = [
      { x: 6, y: 4 },
      { x: 7, y: 4 },
      { x: 8, y: 4 },
    ];
    const m = makeMatch([actor], { flags: wetAt(spill) });
    const beforeFlags = { ...m.flags };

    const order = only(freeze(m, actor));
    expect(order.disabled).not.toBe(true);
    expect(order.label).toContain("(6,4)");
    expect(order.hint).toContain("3 casillas");
    expect(order.focus).toEqual({ x: 6, y: 4 });
    expect(order.danger).toEqual(spill);

    // La vista previa no muta nada.
    expect(m.flags).toEqual(beforeFlags);
    expect(m.log).toEqual([]);
    expect(actor.action).toBe(true);
    expect(spill.every((cell) => wet(m, cell))).toBe(true);
    expect(spill.some((cell) => icy(m, cell))).toBe(false);

    expect(order.apply()).toBe(true);
    expect(actor.action).toBe(false);
    expect(actor.bonus).toBe(true);
    expect(spill.every((cell) => icy(m, cell))).toBe(true);
    expect(spill.every((cell) => !wet(m, cell))).toBe(true);
    expect(spill.every((cell) => m.flags[iceFlag(cell)] === 1)).toBe(true);
    expect(spill.every((cell) => m.flags[spillFlag(cell)] === undefined)).toBe(true);
    expect(icy(m, { x: 5, y: 4 })).toBe(false);
    expect(m.log.some((line) => line.includes("hielo"))).toBe(true);

    // Repetir o volver a pedir órdenes no duplica el efecto.
    expect(order.apply()).toBe(false);
    expect(freeze(m, actor)).toEqual([]);
    expect(m.flags).not.toEqual({});
    expect(Object.keys(m.flags).every((key) => key.startsWith(ICE_PREFIX))).toBe(true);
  });

  test("solo ve derrames dentro del alcance y separa componentes no conectadas", () => {
    const actor = unit("hero", "party", 6, 5);
    const near = [
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ];
    const far = [{ x: 6, y: 7 }];
    const otherNear = [{ x: 7, y: 5 }];
    const m = makeMatch([actor], { flags: wetAt([...near, ...far, ...otherNear]) });

    const orders = freeze(m, actor);
    expect(orders).toHaveLength(2);
    expect(orders[0]?.danger).toEqual([
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ]);
    expect(orders[1]?.danger).toEqual([{ x: 7, y: 5 }]);

    // Un componente lejano no genera orden.
    const away = unit("far", "enemy", 15, 8);
    const awayMatch = makeMatch([away], { flags: wetAt(far) });
    expect(freeze(awayMatch, away)).toEqual([]);
  });

  test("rechaza derrames vencidos, muros, mesas, falta de acción o de turno sin mutar", () => {
    const actor = unit("hero", "party", 6, 5);
    const expired = makeMatch([actor], {
      flags: { [spillFlag({ x: 6, y: 4 })]: 1 },
    });
    expect(wet(expired, { x: 6, y: 4 })).toBe(false);
    expect(freeze(expired, actor)).toEqual([]);

    const walls = makeMatch([actor], {
      board: boardWith([wall(6, 4)], [table(5, 5)]),
      flags: {
        ...wetAt([{ x: 6, y: 4 }]),
        ...wetAt([{ x: 5, y: 5 }]),
      },
    });
    expect(freeze(walls, actor)).toEqual([]);

    const dry = unit("hero", "party", 6, 5);
    dry.action = false;
    const m = makeMatch([dry], { flags: wetAt([{ x: 6, y: 4 }]) });
    const blocked = only(freeze(m, dry));
    expect(blocked.disabled).toBe(true);
    expect(blocked.hint).toContain("acción");
    expect(blocked.apply()).toBe(false);
    expect(wet(m, { x: 6, y: 4 })).toBe(true);
    expect(icy(m, { x: 6, y: 4 })).toBe(false);

    const waiting = unit("hero", "party", 6, 5);
    const m2 = makeMatch([waiting, unit("other", "enemy", 10, 8)], {
      flags: wetAt([{ x: 6, y: 4 }]),
    });
    m2.order = ["other", "hero"];
    const notTurn = only(freeze(m2, waiting));
    expect(notTurn.disabled).toBe(true);
    expect(notTurn.apply()).toBe(false);
    expect(waiting.action).toBe(true);
    expect(wet(m2, { x: 6, y: 4 })).toBe(true);
  });

  test("si el agua desaparece antes de confirmar, apply falla sin gastar la acción", () => {
    const actor = unit("hero", "party", 6, 5);
    const m = makeMatch([actor], { flags: wetAt([{ x: 6, y: 4 }]) });
    const order = only(freeze(m, actor));
    delete m.flags[spillFlag({ x: 6, y: 4 })];
    expect(order.apply()).toBe(false);
    expect(actor.action).toBe(true);
    expect(icy(m, { x: 6, y: 4 })).toBe(false);
    expect(m.log).toEqual([]);
  });
});

describe("deslizar sobre hielo", () => {
  test("sin hielo no se desliza y una dirección inválida tampoco", () => {
    const m = iced([]);
    expect(slide(m, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 5, y: 4 });
    expect(slide(m, { x: 4, y: 4 }, { x: 4, y: 4 })).toEqual({ x: 4, y: 4 });
    expect(slide(m, { x: 4, y: 4 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
    expect(icy(m, { x: 5, y: 4 })).toBe(false);
  });

  test("atraviesa el hielo y se detiene al salir a suelo libre", () => {
    const ice = [
      { x: 5, y: 4 },
      { x: 6, y: 4 },
      { x: 7, y: 4 },
    ];
    const m = iced(ice);
    const end = slide(m, { x: 4, y: 4 }, { x: 5, y: 4 });
    expect(end).toEqual({ x: 8, y: 4 });
    // No muta casillas ni unidades al predecir.
    expect(icy(m, { x: 8, y: 4 })).toBe(false);
    expect(m.units).toEqual([]);

    // Una sola casilla de hielo también resta un paso al salir.
    const single = iced([{ x: 5, y: 4 }]);
    expect(slide(single, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 6, y: 4 });
  });

  test("funciona en cualquier dirección sobre el derrame congelado", () => {
    const ice = [
      { x: 6, y: 4 },
      { x: 7, y: 4 },
      { x: 8, y: 4 },
    ];
    const m = iced(ice);
    expect(slide(m, { x: 9, y: 4 }, { x: 8, y: 4 })).toEqual({ x: 5, y: 4 });
    expect(slide(m, { x: 7, y: 3 }, { x: 7, y: 4 })).toEqual({ x: 7, y: 5 });
    expect(slide(m, { x: 7, y: 5 }, { x: 7, y: 4 })).toEqual({ x: 7, y: 3 });
  });

  test("el primer obstáculo corta el deslizamiento y no hay rebotes", () => {
    const ice = [
      { x: 5, y: 4 },
      { x: 6, y: 4 },
      { x: 7, y: 4 },
    ];
    const wallMatch = iced(ice, { board: boardWith([wall(8, 4)], []) });
    expect(slide(wallMatch, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 7, y: 4 });

    const tableMatch = iced(ice, { board: boardWith([], [table(8, 4)]) });
    expect(slide(tableMatch, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 7, y: 4 });

    const edge = iced([
      { x: 14, y: 4 },
      { x: 15, y: 4 },
    ]);
    expect(slide(edge, { x: 13, y: 4 }, { x: 14, y: 4 })).toEqual({ x: 15, y: 4 });

    const blocker = unit("ally", "party", 7, 4);
    const unitMatch = iced(ice, { units: [blocker] });
    expect(slide(unitMatch, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 6, y: 4 });
    expect(blocker).toMatchObject({ x: 7, y: 4, hp: 10 });

    const device: Device = { id: "crate", kind: "drink", x: 7, y: 4, on: true };
    const deviceMatch = iced(ice, { devices: [device] });
    expect(slide(deviceMatch, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 6, y: 4 });

    // Un cuerpo caído no bloquea; la unidad que se desliza en from/to sí se ignora.
    const down = unit("down", "enemy", 7, 4);
    down.hp = 0;
    const slider = unit("slider", "enemy", 5, 4);
    const crowdMatch = iced(ice, { units: [down, slider] });
    expect(slide(crowdMatch, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 8, y: 4 });
    expect(down.hp).toBe(0);
    expect(slider.hp).toBe(10);
    expect(crowdMatch.log).toEqual([]);
  });

  test("integrar congelar y empujar sobre el hielo recién formado", () => {
    const caster = unit("hero", "party", 6, 5);
    const rival = unit("rival", "enemy", 5, 4);
    const spill = [
      { x: 6, y: 4 },
      { x: 7, y: 4 },
      { x: 8, y: 4 },
    ];
    const m = makeMatch([caster, rival], { flags: wetAt(spill) });
    const order = only(freeze(m, caster));
    expect(order.apply()).toBe(true);

    // Empujón de (4,4) a (5,4) no toca hielo; uno de (5,4) a (6,4) recorre el hielo.
    expect(slide(m, { x: 4, y: 4 }, { x: 5, y: 4 })).toEqual({ x: 5, y: 4 });
    const end = slide(m, { x: 5, y: 4 }, { x: 6, y: 4 });
    expect(end).toEqual({ x: 9, y: 4 });
    expect(rival).toMatchObject({ x: 5, y: 4, hp: 10 });
    expect(m.log.filter((line) => line.includes("congela"))).toHaveLength(1);
  });
});
