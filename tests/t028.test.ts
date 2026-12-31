import { expect, test } from "bun:test";
import {
  clearSmoke,
  fanDirection,
  fanUsedFlag,
  fans,
  obscured,
  placeSmoke,
  seedSmoke,
  smokeCells,
  smokeFlag,
  smoky,
} from "../src/game/tactics/smoke";
import type { Board, Cell, Device, Match, Unit } from "../src/game/tactics/types";

type Terrain = "floor" | "wall" | "table" | "stage";

function hasCell(list: Cell[] | undefined, p: Cell): boolean {
  return (list ?? []).some((cell) => cell.x === p.x && cell.y === p.y);
}

function board(
  walls: Cell[] = [],
  extras: {
    tables?: Cell[];
    stages?: Cell[];
    left?: number;
    top?: number;
    width?: number;
    height?: number;
  } = {},
): Board {
  const left = extras.left ?? 7;
  const top = extras.top ?? 1;
  const width = extras.width ?? 16;
  const height = extras.height ?? 9;
  return {
    left,
    top,
    width,
    height,
    terrain: (p): Terrain => {
      if (hasCell(walls, p)) return "wall";
      if (hasCell(extras.tables, p)) return "table";
      if (hasCell(extras.stages, p)) return "stage";
      return "floor";
    },
  };
}

function unit(key: string, x: number, y: number, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: "Novato",
    x,
    y,
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function fan(id: string, x: number, y: number, on = true): Device {
  return { id, kind: "fan", x, y, on };
}

function match(
  b: Board,
  options: {
    devices?: Device[];
    units?: Unit[];
    order?: string[];
    round?: number;
    flags?: Record<string, number>;
  } = {},
): Match {
  return {
    board: b,
    units: options.units ?? [],
    devices: options.devices ?? [],
    intents: [],
    round: options.round ?? 1,
    order: options.order ?? [],
    log: [],
    flags: options.flags ?? {},
  };
}

function sorted(cells: Cell[]): Cell[] {
  return cells.map((cell) => ({ x: cell.x, y: cell.y })).toSorted((a, b) => a.y - b.y || a.x - b.x);
}

test("T28: sin humo no hay casillas cubiertas ni visión interrumpida", () => {
  const m = match(board());
  expect(smokeCells(m)).toEqual([]);
  expect(smoky(m, { x: 10, y: 4 })).toBe(false);
  expect(obscured(m, { x: 9, y: 4 }, { x: 12, y: 4 })).toBe(false);
  expect(Object.keys(m.flags)).toEqual([]);
});

test("T28: la nube ocupa casillas de mundo, respeta muros y se recorta al tablero", () => {
  const b = board([{ x: 9, y: 3 }], { left: 7, top: 1 });
  const m = match(b, { flags: { otro: 7 } });
  const placed = placeSmoke(m, { x: 9, y: 4 }, 1);
  expect(placed).toHaveLength(8);
  expect(smoky(m, { x: 9, y: 3 })).toBe(false);
  expect(smoky(m, { x: 9, y: 4 })).toBe(true);
  expect(smoky(m, { x: 8, y: 5 })).toBe(true);
  expect(smoky(m, { x: 6, y: 4 })).toBe(false);
  expect(smoky(m, { x: 15, y: 4 })).toBe(false);
  expect(m.flags["otro"]).toBe(7);

  // Un flag de humo fuera del tablero o sobre una pared nunca cuenta.
  m.flags[smokeFlag({ x: 6, y: 4 })] = 1;
  m.flags[smokeFlag({ x: 9, y: 3 })] = 1;
  m.flags[smokeFlag({ x: 9, y: 4 })] = 0;
  expect(smoky(m, { x: 6, y: 5 })).toBe(false);
  expect(smoky(m, { x: 9, y: 3 })).toBe(false);
  expect(smoky(m, { x: 9, y: 4 })).toBe(false);
  expect(smokeCells(m).some((cell) => (cell.x === 6 || cell.x === 9) && cell.y === 4)).toBe(false);

  // Recorte en la esquina superior izquierda del tablero.
  const clipped = match(board([], { left: 7, top: 1 }));
  expect(sorted(placeSmoke(clipped, { x: 7, y: 1 }, 1))).toEqual([
    { x: 7, y: 1 },
    { x: 8, y: 1 },
    { x: 7, y: 2 },
    { x: 8, y: 2 },
  ]);

  clearSmoke(clipped);
  expect(smokeCells(clipped)).toEqual([]);
  expect(clipped.flags["otro"]).toBeUndefined();

  const seeded = match(board([], { left: 7, top: 1 }), { flags: { otro: 7 } });
  seedSmoke(seeded, [
    { x: 10, y: 4 },
    { x: 10, y: 4 },
    { x: 6, y: 4 },
  ]);
  expect(smokeCells(seeded)).toEqual([{ x: 10, y: 4 }]);
  clearSmoke(seeded);
  expect(seeded.flags["otro"]).toBe(7);
  expect(smokeCells(seeded)).toEqual([]);
});

test("T28: el humo se puede colocar sobre mesas y escenario, no solo en suelo", () => {
  const m = match(board([], { tables: [{ x: 10, y: 4 }], stages: [{ x: 11, y: 4 }] }));
  seedSmoke(m, [
    { x: 10, y: 4 },
    { x: 11, y: 4 },
  ]);
  expect(smoky(m, { x: 10, y: 4 })).toBe(true);
  expect(smoky(m, { x: 11, y: 4 })).toBe(true);
});

test("T28: una nube interrumpe la línea de visión aunque no haya paredes", () => {
  const m = match(board());
  seedSmoke(m, [
    { x: 10, y: 4 },
    { x: 10, y: 5 },
  ]);
  const before = JSON.stringify(m.flags);
  expect(obscured(m, { x: 8, y: 4 }, { x: 12, y: 4 })).toBe(true);
  expect(obscured(m, { x: 12, y: 4 }, { x: 8, y: 4 })).toBe(true);
  expect(obscured(m, { x: 8, y: 6 }, { x: 12, y: 6 })).toBe(false);
  expect(obscured(m, { x: 10, y: 4 }, { x: 12, y: 4 })).toBe(true);
  expect(obscured(m, { x: 8, y: 4 }, { x: 10, y: 5 })).toBe(true);
  expect(obscured(m, { x: 10, y: 4 }, { x: 10, y: 4 })).toBe(false);
  expect(obscured(m, { x: 6, y: 4 }, { x: 12, y: 4 })).toBe(false);
  expect(JSON.stringify(m.flags)).toBe(before);
});

test("T28: la vista previa del ventilador coincide con el área tras confirmar", () => {
  const leftFan = fan("fan-9-4", 9, 4);
  const u = unit("novato", 10, 4);
  const m = match(board(), { devices: [leftFan], units: [u], order: [u.key] });
  seedSmoke(m, [
    { x: 12, y: 4 },
    { x: 12, y: 5 },
  ]);
  const flagsBefore = JSON.stringify(m.flags);
  const logBefore = JSON.stringify(m.log);
  const orders = fans(m, u);
  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden del ventilador");
  expect(order.label).toBe("Ventilador");
  expect(order.hint).toContain("ronda");
  expect(order.disabled).toBeFalsy();
  expect(order.focus).toEqual({ x: 9, y: 4 });
  expect(sorted(order.danger ?? [])).toEqual([
    { x: 13, y: 4 },
    { x: 13, y: 5 },
  ]);
  // Prever no muta nada.
  expect(JSON.stringify(m.flags)).toBe(flagsBefore);
  expect(JSON.stringify(m.log)).toBe(logBefore);
  expect(u.action).toBe(true);

  expect(order.apply()).toBe(true);
  expect(sorted(smokeCells(m))).toEqual(sorted(order.danger ?? []));
  expect(smoky(m, { x: 12, y: 4 })).toBe(false);
  expect(smoky(m, { x: 13, y: 5 })).toBe(true);
  expect(u.action).toBe(false);
  expect(m.flags[fanUsedFlag(leftFan)]).toBe(1);
  expect(m.log).toEqual([]);

  // Segunda pulsación en la misma ronda rechazada sin cambios.
  expect(order.apply()).toBe(false);
  const again = fans(m, u);
  expect(again).toHaveLength(1);
  expect(again[0]?.disabled).toBe(true);
  expect(again[0]?.hint).toContain("ronda");
  expect(sorted(again[0]?.danger ?? [])).toEqual([
    { x: 14, y: 4 },
    { x: 14, y: 5 },
  ]);

  // En la ronda siguiente vuelve a estar disponible.
  m.round = 2;
  u.action = true;
  const next = fans(m, u)[0];
  if (!next) throw new Error("Falta la orden en la ronda 2");
  expect(next.disabled).toBeFalsy();
  expect(sorted(next.danger ?? [])).toEqual([
    { x: 14, y: 4 },
    { x: 14, y: 5 },
  ]);
  expect(next.apply()).toBe(true);
  expect(smoky(m, { x: 13, y: 4 })).toBe(false);
  expect(smoky(m, { x: 14, y: 4 })).toBe(true);
  expect(m.flags[fanUsedFlag(leftFan)]).toBe(2);
});

test("T28: cada ventilador se gasta una vez por ronda y solo alcanza a distancia 1", () => {
  const first = fan("fan-a", 9, 4);
  const second = fan("fan-b", 10, 5);
  const far = fan("fan-far", 20, 4);
  const u = unit("novato", 10, 4);
  const m = match(board(), { devices: [first, second, far], units: [u], order: [u.key] });
  seedSmoke(m, [{ x: 12, y: 4 }]);

  const initial = fans(m, u);
  expect(initial.map((order) => order.focus)).toEqual([
    { x: 9, y: 4 },
    { x: 10, y: 5 },
  ]);
  const a = initial[0];
  const b = initial[1];
  if (!a || !b) throw new Error("Faltan órdenes");
  expect(b.focus).not.toEqual(far);
  expect(a.apply()).toBe(true);
  expect(m.flags[fanUsedFlag(first)]).toBe(1);
  expect(m.flags[fanUsedFlag(second)]).toBeUndefined();

  // Otra unidad dispone de acción, pero el primer ventilador sigue gastado.
  u.action = true;
  const afterFirst = fans(m, u);
  expect(afterFirst[0]?.disabled).toBe(true);
  expect(afterFirst[1]?.disabled).toBeFalsy();
  expect(afterFirst[1]?.apply()).toBe(true);
  expect(m.flags[fanUsedFlag(second)]).toBe(1);
});

test("T28: el humo no atraviesa paredes y la vista previa respeta el bloqueo", () => {
  const b = board([{ x: 13, y: 4 }]);
  const vent = fan("fan-9-4", 9, 4);
  const u = unit("novato", 10, 4);
  const m = match(b, { devices: [vent], units: [u], order: [u.key] });
  seedSmoke(m, [
    { x: 12, y: 4 },
    { x: 12, y: 5 },
    { x: 12, y: 3 },
  ]);
  const order = fans(m, u)[0];
  if (!order) throw new Error("Falta la orden");
  expect(sorted(order.danger ?? [])).toEqual([
    { x: 13, y: 3 },
    { x: 12, y: 4 },
    { x: 13, y: 5 },
  ]);
  expect(order.apply()).toBe(true);
  expect(sorted(smokeCells(m))).toEqual(sorted(order.danger ?? []));
  expect(smoky(m, { x: 12, y: 4 })).toBe(true);
  expect(smoky(m, { x: 13, y: 3 })).toBe(true);
  expect(smoky(m, { x: 12, y: 3 })).toBe(false);
  expect(smoky(m, { x: 14, y: 4 })).toBe(false);
  expect(smoky(m, { x: 13, y: 4 })).toBe(false);

  // Si toda la nube choca contra la pared, no se gasta la acción ni la ronda.
  const stuckUnit = unit("stiles", 10, 4);
  const stuck = match(board([{ x: 13, y: 4 }]), {
    devices: [fan("fan-9-4", 9, 4)],
    units: [stuckUnit],
    order: [stuckUnit.key],
  });
  seedSmoke(stuck, [
    { x: 11, y: 4 },
    { x: 12, y: 4 },
  ]);
  const blocked = fans(stuck, stuckUnit)[0];
  if (!blocked) throw new Error("Falta la orden bloqueada");
  expect(blocked.disabled).toBe(true);
  expect(blocked.hint).toContain("pared");
  expect(sorted(blocked.danger ?? [])).toEqual([
    { x: 11, y: 4 },
    { x: 12, y: 4 },
  ]);
  expect(blocked.apply()).toBe(false);
  expect(stuckUnit.action).toBe(true);
  expect(stuck.flags[fanUsedFlag(fan("fan-9-4", 9, 4))]).toBeUndefined();
  expect(smokeCells(stuck)).toEqual([
    { x: 11, y: 4 },
    { x: 12, y: 4 },
  ]);
});

test("T28: ventilador hacia el centro en ambos lados y en vertical", () => {
  const wide = board([], { left: 7, top: 1 });
  const m = match(wide);
  expect(fanDirection(m, { x: 9, y: 4 })).toEqual({ x: 1, y: 0 });
  expect(fanDirection(m, { x: 21, y: 4 })).toEqual({ x: -1, y: 0 });

  const odd = board([], { left: 7, top: 1, width: 15, height: 9 });
  const centered = match(odd);
  expect(fanDirection(centered, { x: 14, y: 2 })).toEqual({ x: 0, y: 1 });
  expect(fanDirection(centered, { x: 14, y: 8 })).toEqual({ x: 0, y: -1 });

  // Un ventilador a la derecha empuja el humo hacia la izquierda.
  const rightFan = fan("fan-21-4", 21, 4);
  const actor = unit("novato", 20, 4);
  const right = match(board(), { devices: [rightFan], units: [actor], order: [actor.key] });
  seedSmoke(right, [{ x: 18, y: 4 }]);
  const order = fans(right, actor)[0];
  if (!order) throw new Error("Falta la orden derecha");
  expect(sorted(order.danger ?? [])).toEqual([{ x: 17, y: 4 }]);
  expect(order.apply()).toBe(true);
  expect(smoky(right, { x: 18, y: 4 })).toBe(false);
  expect(smoky(right, { x: 17, y: 4 })).toBe(true);
});

test("T28: sin acción, sin turno, caído, apagado, lejos o sin humo no se puede usar", () => {
  const setup = (
    overrides: { action?: boolean; hp?: number; on?: boolean; round?: number; x?: number } = {},
  ) => {
    const vent = fan("fan-9-4", 9, 4, overrides.on ?? true);
    const actor = unit("novato", 10, 4, {
      action: overrides.action ?? true,
      hp: overrides.hp ?? 10,
    });
    const m = match(board(), {
      devices: [vent],
      units: [actor],
      order: ["otro"],
      round: overrides.round ?? 1,
    });
    seedSmoke(m, [{ x: 12, y: 4 }]);
    return { m, vent, actor };
  };

  // Sin acción.
  const noAction = setup({ action: false });
  noAction.m.order = [noAction.actor.key];
  const aOrder = fans(noAction.m, noAction.actor)[0];
  expect(aOrder?.disabled).toBe(true);
  expect(aOrder?.hint).toContain("acción");
  expect(aOrder?.apply()).toBe(false);
  expect(noAction.actor.action).toBe(false);
  expect(noAction.m.flags[fanUsedFlag(noAction.vent)]).toBeUndefined();

  // Turno de otra unidad.
  const wrongTurn = setup();
  const tOrder = fans(wrongTurn.m, wrongTurn.actor)[0];
  expect(tOrder?.disabled).toBe(true);
  expect(tOrder?.apply()).toBe(false);
  expect(wrongTurn.actor.action).toBe(true);
  expect(wrongTurn.m.flags[fanUsedFlag(wrongTurn.vent)]).toBeUndefined();

  // Unidad caída, aunque sea su turno.
  const down = setup({ hp: 0 });
  down.m.order = [down.actor.key];
  const dOrder = fans(down.m, down.actor)[0];
  expect(dOrder?.disabled).toBe(true);
  expect(dOrder?.apply()).toBe(false);

  // Ventilador apagado.
  const off = setup({ on: false });
  off.m.order = [off.actor.key];
  const oOrder = fans(off.m, off.actor)[0];
  expect(oOrder?.disabled).toBe(true);
  expect(oOrder?.hint).toContain("apagado");
  expect(oOrder?.apply()).toBe(false);
  expect(off.actor.action).toBe(true);

  // Sin humo.
  const empty = setup();
  empty.m.order = [empty.actor.key];
  clearSmoke(empty.m);
  const eOrder = fans(empty.m, empty.actor)[0];
  expect(eOrder?.disabled).toBe(true);
  expect(eOrder?.hint).toContain("humo");
  expect(eOrder?.danger).toEqual([]);
  expect(eOrder?.apply()).toBe(false);

  // Lejos: no aparece la orden.
  const farVent = fan("fan-lejos", 12, 4);
  const farActor = unit("novato", 10, 4);
  const far = match(board(), { devices: [farVent], units: [farActor], order: [farActor.key] });
  seedSmoke(far, [{ x: 14, y: 4 }]);
  expect(fans(far, farActor)).toEqual([]);

  // Si el ventilador deja de pertenecer al encuentro, confirmar falla sin mutar.
  const gone = setup();
  gone.m.order = [gone.actor.key];
  const gOrder = fans(gone.m, gone.actor)[0];
  if (!gOrder) throw new Error("Falta la orden");
  gone.m.devices = [];
  const flagsBefore = JSON.stringify(gone.m.flags);
  expect(gOrder.apply()).toBe(false);
  expect(JSON.stringify(gone.m.flags)).toBe(flagsBefore);
  expect(gone.actor.action).toBe(true);
});
