import { expect, test } from "bun:test";
import { COVER_REDUCTION, cover } from "../src/game/tactics/cover";
import { pathTo } from "../src/game/tactics/path";
import { tables } from "../src/game/tactics/table";
import type { Board, Cell, Device, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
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

function makeBoard(tablesAt: Cell[]): Board {
  const hasTable = (p: Cell) => tablesAt.some((t) => t.x === p.x && t.y === p.y);
  return {
    left: 2,
    top: 1,
    width: 10,
    height: 7,
    terrain: (p): "floor" | "wall" | "table" => {
      if (p.x < 2 || p.x >= 12 || p.y < 1 || p.y >= 8) return "wall";
      return hasTable(p) ? "table" : "floor";
    },
  };
}

function makeMatch(units: Unit[], tablesAt: Cell[], devices: Device[] = []): Match {
  return {
    board: makeBoard(tablesAt),
    units,
    devices,
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function toward(orders: ReturnType<typeof tables>, cell: Cell) {
  return orders.find((order) => order.focus?.x === cell.x && order.focus?.y === cell.y);
}

test("T25: volcar una mesa adyacente gasta la acción y cambia solo su terreno", () => {
  const actor = unit("hero", "party", 4, 4);
  const m = makeMatch([actor], [{ x: 5, y: 4 }]);
  const orders = tables(m, actor);

  const north = toward(orders, { x: 5, y: 3 });
  expect(north).toBeDefined();
  if (!north) throw new Error("Falta la orden de volcar al norte");
  expect(north.disabled).not.toBe(true);
  expect(north.label).toContain("norte");
  expect(north.hint).toContain("(5,3)");
  expect(north.focus).toEqual({ x: 5, y: 3 });
  expect(north.danger).toEqual([
    { x: 5, y: 4 },
    { x: 5, y: 3 },
  ]);

  // La vista previa no muta nada.
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("table");
  expect(m.board.terrain({ x: 5, y: 3 })).toBe("floor");
  expect(actor.action).toBe(true);

  expect(north.apply()).toBe(true);
  expect(actor.action).toBe(false);
  expect(actor.bonus).toBe(true);
  expect(actor.steps).toBe(4);
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("floor");
  expect(m.board.terrain({ x: 5, y: 3 })).toBe("table");
  expect(m.board.terrain({ x: 1, y: 1 })).toBe("wall");

  // No se puede volver a aplicar la misma orden ni gastar dos acciones.
  expect(north.apply()).toBe(false);
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("floor");
  expect(m.board.terrain({ x: 5, y: 3 })).toBe("table");
});

test("T25: la cobertura aparece en el lado previsto y rutas y líneas se actualizan", () => {
  const actor = unit("hero", "party", 4, 4);
  const m = makeMatch([actor], [{ x: 5, y: 4 }]);

  // Al este, la mesa original cubría la línea horizontal; al norte no cubría.
  expect(cover(m.board, { x: 8, y: 4 }, { x: 4, y: 4 })).toBe(COVER_REDUCTION);
  expect(cover(m.board, { x: 3, y: 3 }, { x: 7, y: 3 })).toBe(0);
  expect(pathTo(m, actor, { x: 5, y: 4 })).toBeNull();

  const north = toward(tables(m, actor), { x: 5, y: 3 });
  if (!north) throw new Error("Falta la orden al norte");
  expect(north.apply()).toBe(true);

  // La línea horizontal del este queda libre; la vertical del norte gana cobertura.
  expect(cover(m.board, { x: 8, y: 4 }, { x: 4, y: 4 })).toBe(0);
  expect(cover(m.board, { x: 3, y: 3 }, { x: 7, y: 3 })).toBe(COVER_REDUCTION);

  // La casilla liberada abre paso y la nueva mesa bloquea el otro lado.
  expect(pathTo(m, actor, { x: 5, y: 4 })).toEqual([{ x: 5, y: 4 }]);
  expect(pathTo(m, actor, { x: 5, y: 3 })).toBeNull();
  expect(pathTo(m, actor, { x: 6, y: 4 })).not.toBeNull();
});

test("T25: volcar sobre una unidad se rechaza y no gasta acción", () => {
  const actor = unit("hero", "party", 4, 4);
  const ally = unit("ally", "party", 6, 4);
  const m = makeMatch([actor, ally], [{ x: 5, y: 4 }]);

  const east = toward(tables(m, actor), { x: 6, y: 4 });
  expect(east).toBeDefined();
  expect(east?.disabled).toBe(true);
  expect(east?.hint).toContain("ally");
  expect(east?.apply()).toBe(false);
  expect(actor.action).toBe(true);
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("table");
  expect(m.board.terrain({ x: 6, y: 4 })).toBe("floor");

  // Tampoco sobre el propio actor, que ocupa la casilla oeste.
  const west = toward(tables(m, actor), { x: 4, y: 4 });
  expect(west?.disabled).toBe(true);
  expect(west?.apply()).toBe(false);
  expect(m.board.terrain({ x: 4, y: 4 })).toBe("floor");
});

test("T25: valida muros, bordes, objetos, otras mesas y falta de acción o turno", () => {
  const actor = unit("hero", "party", 4, 4);
  const m = makeMatch(
    [actor, unit("ally", "enemy", 9, 9)],
    [
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ],
    [{ id: "crate", kind: "drink", x: 5, y: 5, on: true }],
  );

  for (const target of [
    { x: 6, y: 4 }, // otra mesa
    { x: 5, y: 5 }, // objeto que bloquea el destino
  ]) {
    const order = toward(tables(m, actor), target);
    expect(order?.disabled, JSON.stringify(target)).toBe(true);
    expect(order?.apply()).toBe(false);
  }
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("table");

  // Fuera del tablero y contra un muro tampoco se permite.
  const edge = unit("edge", "party", 4, 1);
  const top = makeMatch([edge], [{ x: 5, y: 1 }]);
  expect(toward(tables(top, edge), { x: 5, y: 0 })?.disabled).toBe(true);
  expect(toward(tables(top, edge), { x: 5, y: 0 })?.apply()).toBe(false);
  expect(top.board.terrain({ x: 5, y: 1 })).toBe("table");

  const walled = makeMatch([actor], [{ x: 5, y: 4 }]);
  const base = walled.board.terrain;
  walled.board.terrain = (cell) => (cell.x === 5 && cell.y === 3 ? "wall" : base(cell));
  const wallOrder = toward(tables(walled, actor), { x: 5, y: 3 });
  expect(wallOrder?.disabled).toBe(true);
  expect(wallOrder?.apply()).toBe(false);
  expect(walled.board.terrain({ x: 5, y: 4 })).toBe("table");
  expect(actor.action).toBe(true);

  // Un objeto no-mesa encima de la mesa también impide volcarla.
  m.devices.push({ id: "drink", kind: "drink", x: 5, y: 4, on: true });
  const blockedSource = toward(tables(m, actor), { x: 5, y: 3 });
  expect(blockedSource?.disabled).toBe(true);
  expect(blockedSource?.apply()).toBe(false);
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("table");
  m.devices = m.devices.filter((device) => device.id !== "drink");

  // Sin acción, todas las órdenes quedan deshabilitadas.
  actor.action = false;
  const tired = tables(m, actor);
  expect(tired.length).toBeGreaterThan(0);
  expect(tired.every((order) => order.disabled)).toBe(true);
  expect(tired.every((order) => !order.apply())).toBe(true);
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("table");

  // Fuera de su turno o sin la unidad en el encuentro tampoco se aplica.
  actor.action = true;
  m.order = ["ally", "hero"];
  const notActive = tables(m, actor);
  expect(notActive.every((order) => order.disabled)).toBe(true);
  expect(notActive.every((order) => !order.apply())).toBe(true);
  m.order = ["hero", "ally"];

  const outsider = unit("outsider", "party", 4, 4);
  const foreign = tables(m, outsider);
  expect(foreign.every((order) => !order.apply())).toBe(true);
  expect(actor.action).toBe(true);

  // Al morir el actor no puede volcar.
  actor.hp = 0;
  expect(tables(m, actor).every((order) => order.disabled)).toBe(true);
});

test("T25: la mesa-objeto se mueve con el terreno y el wrapper no crea ciclos", () => {
  const actor = unit("hero", "party", 4, 4);
  const tableDevice: Device = { id: "table-5-4", kind: "table", x: 5, y: 4, on: true };
  const m = makeMatch([actor], [{ x: 5, y: 4 }], [tableDevice]);

  const north = toward(tables(m, actor), { x: 5, y: 3 });
  expect(north?.apply()).toBe(true);
  expect(m.devices[0]).toBe(tableDevice);
  expect(tableDevice.x).toBe(5);
  expect(tableDevice.y).toBe(3);

  // El wrapper convive con clausuras externas y el tablero sigue serializable.
  const previous = m.board.terrain;
  m.board.terrain = (cell) => (cell.x === 3 && cell.y === 2 ? "stage" : previous(cell));
  expect(m.board.terrain({ x: 3, y: 2 })).toBe("stage");
  expect(m.board.terrain({ x: 5, y: 3 })).toBe("table");
  expect(m.board.terrain({ x: 5, y: 4 })).toBe("floor");
  expect(() => JSON.stringify(m.board)).not.toThrow();
});

test("T25: sin mesas adyacentes no se ofrecen órdenes", () => {
  const actor = unit("hero", "party", 4, 4);
  const m = makeMatch([actor], [{ x: 8, y: 4 }]);
  expect(tables(m, actor)).toEqual([]);
  expect(tables(m, actor).some((order) => order.apply())).toBe(false);
});
