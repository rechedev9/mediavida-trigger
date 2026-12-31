import { expect, test } from "bun:test";
import { iceFlag } from "../src/game/tactics/ice";
import { pushEnd, pushes } from "../src/game/tactics/push";
import type { Board, Cell, Device, Intent, Match, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

type Terrain = "floor" | "wall" | "table" | "stage";

function board(
  cells: { wall?: string[]; table?: string[]; left?: number; top?: number } = {},
): Board {
  const special = new Map<string, Terrain>();
  for (const entry of cells.wall ?? []) special.set(entry, "wall");
  for (const entry of cells.table ?? []) special.set(entry, "table");
  const left = cells.left ?? 0;
  const top = cells.top ?? 0;
  return {
    left,
    top,
    width: 16,
    height: 9,
    terrain: (p: Cell): Terrain => special.get(`${p.x},${p.y}`) ?? "floor",
  };
}

function unit(
  key: string,
  x: number,
  y: number,
  side: Unit["side"] = "party",
  overrides: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 2,
    x,
    y,
    hp: 20,
    maxHp: 20,
    mp: 4,
    maxMp: 8,
    stats: { ...STATS },
    steps: 3,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[], overrides: Partial<Match> = {}): Match {
  return {
    board: board(),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: [units[0]?.key ?? "nadie"],
    log: [],
    flags: {},
    ...overrides,
  };
}

test("T19: pushEnd prevé la casilla adyacente en los cuatro sentidos sin mutar nada", () => {
  const actor = unit("actor", 5, 4);
  const right = unit("right", 6, 4);
  const left = unit("left", 4, 4);
  const up = unit("up", 5, 3);
  const down = unit("down", 5, 5);
  const m = match([actor, right, left, up, down]);
  const before = JSON.stringify(m);

  expect(pushEnd(m, actor, right)).toEqual({ x: 7, y: 4 });
  expect(pushEnd(m, actor, left)).toEqual({ x: 3, y: 4 });
  expect(pushEnd(m, actor, up)).toEqual({ x: 5, y: 2 });
  expect(pushEnd(m, actor, down)).toEqual({ x: 5, y: 6 });
  expect(JSON.stringify(m)).toBe(before);
});

test("T19: pushEnd rechaza lejanos, diagonales, caídos, ajenos y el propio actor", () => {
  const actor = unit("actor", 5, 4);
  const far = unit("far", 7, 4);
  const diagonal = unit("diagonal", 6, 5);
  const dead = unit("dead", 6, 4, "party", { hp: 0 });
  const deadActor = unit("deadActor", 5, 4, "party", { hp: 0 });
  const foreign = unit("foreign", 6, 4);
  const m = match([actor, far, diagonal, dead, deadActor]);

  expect(pushEnd(m, actor, far)).toBeNull();
  expect(pushEnd(m, actor, diagonal)).toBeNull();
  expect(pushEnd(m, actor, dead)).toBeNull();
  expect(pushEnd(m, actor, actor)).toBeNull();
  expect(pushEnd(m, deadActor, actor)).toBeNull();
  expect(pushEnd(m, actor, foreign)).toBeNull();
});

function firstOrder(m: Match, u: Unit) {
  const order = pushes(m, u)[0];
  if (!order) throw new Error("Falta la orden de empujar");
  return order;
}

test("T19: pared, borde del tablero, mesa, objeto u otra unidad detienen el empujón", () => {
  const wallActor = unit("actor", 5, 4);
  const wallTarget = unit("target", 6, 4, "enemy");
  const wallCase = match([wallActor, wallTarget], { board: board({ wall: ["7,4"] }) });
  expect(pushEnd(wallCase, wallActor, wallTarget)).toBeNull();

  const edgeActor = unit("actor", 14, 4);
  const edgeTarget = unit("edge", 15, 4, "enemy");
  const atEdge = match([edgeActor, edgeTarget]);
  expect(pushEnd(atEdge, edgeActor, edgeTarget)).toBeNull();

  const tableActor = unit("actor", 5, 4);
  const tableTarget = unit("target", 6, 4, "enemy");
  const tableCase = match([tableActor, tableTarget], { board: board({ table: ["7,4"] }) });
  expect(pushEnd(tableCase, tableActor, tableTarget)).toBeNull();

  const deviceActor = unit("actor", 5, 4);
  const deviceTarget = unit("target", 6, 4, "enemy");
  const power: Device = { id: "power-7-4", kind: "power", x: 7, y: 4, on: true };
  const deviceMatch = match([deviceActor, deviceTarget], { devices: [power] });
  expect(pushEnd(deviceMatch, deviceActor, deviceTarget)).toBeNull();

  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const blocker = unit("blocker", 7, 4);
  const blocked = match([actor, target, blocker]);
  expect(pushEnd(blocked, actor, target)).toBeNull();

  const deadBlocker = unit("dead", 7, 4, "party", { hp: 0 });
  const withDead = match([actor, target, deadBlocker], { board: board() });
  expect(pushEnd(withDead, actor, target)).toEqual({ x: 7, y: 4 });
});

test("T19: empujar gasta solo la acción adicional y mueve al blanco una casilla", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const m = match([actor, target]);
  const orders = pushes(m, actor);
  expect(orders).toHaveLength(1);
  const order = firstOrder(m, actor);
  expect(order.label).toContain("Empujar");
  expect(order.label).toContain("target");
  expect(order.hint).toContain("acción adicional");
  expect(order.disabled).toBeUndefined();
  expect(order.focus).toEqual({ x: 7, y: 4 });
  expect(order.danger).toEqual([]);

  expect(order.apply()).toBe(true);
  expect(target.x).toBe(7);
  expect(target.y).toBe(4);
  expect(actor.x).toBe(5);
  expect(actor.y).toBe(4);
  expect(actor.bonus).toBe(false);
  expect(actor.action).toBe(true);
  expect(actor.steps).toBe(3);
  expect(target.hp).toBe(20);
  expect(order.apply()).toBe(false);
});

test("T19: sin cupo adicional, inactiva o caída no ofrece empujes", () => {
  const actor = unit("actor", 5, 4);
  const adjacent = unit("adjacent", 6, 4, "enemy");
  const withoutBonus = match([actor, adjacent]);
  actor.bonus = false;
  expect(pushes(withoutBonus, actor)).toEqual([]);

  actor.bonus = true;
  const inactive = match([actor, adjacent], { order: ["otro", "actor"] });
  expect(pushes(inactive, actor)).toEqual([]);

  const dead = match([actor, adjacent]);
  actor.hp = 0;
  expect(pushes(dead, actor)).toEqual([]);

  actor.hp = 20;
  const foreign = unit("foreign", 6, 4, "enemy");
  expect(pushes(dead, foreign)).toEqual([]);
});

test("T19: solo lista unidades vivas adyacentes en ortogonal y admite empujar aliados", () => {
  const actor = unit("actor", 5, 4);
  const ally = unit("ally", 4, 4, "party");
  const diagonal = unit("diagonal", 6, 5, "enemy");
  const dead = unit("dead", 5, 5, "enemy", { hp: 0 });
  const far = unit("far", 8, 4, "enemy");
  const m = match([actor, ally, diagonal, dead, far]);

  const orders = pushes(m, actor);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.label).toContain("ally");
  expect(orders[0]?.disabled).toBeUndefined();
  expect(orders[0]?.apply()).toBe(true);
  expect(ally.x).toBe(3);
  expect(ally.y).toBe(4);
  expect(actor.bonus).toBe(false);
});

test("T19: los choques se señalan deshabilitados con el motivo y apply no altera nada", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const blocker = unit("blocker", 7, 4);

  const cases: { m: Match; word: string }[] = [
    { m: match([actor, target], { board: board({ wall: ["7,4"] }) }), word: "pared" },
    { m: match([actor, target], { board: board({ table: ["7,4"] }) }), word: "mesa" },
    {
      m: match([actor, target], {
        devices: [{ id: "speaker-7-4", kind: "speaker", x: 7, y: 4, on: true } satisfies Device],
      }),
      word: "altavoz",
    },
    { m: match([actor, target, blocker]), word: "blocker" },
  ];

  for (const { m, word } of cases) {
    actor.bonus = true;
    const before = JSON.stringify(m);
    const orders = pushes(m, actor);
    expect(orders).toHaveLength(1);
    const order = firstOrder(m, actor);
    expect(order.disabled).toBe(true);
    expect(order.hint?.toLowerCase()).toContain(word.toLowerCase());
    expect(order.danger).toEqual([]);
    expect(order.apply()).toBe(false);
    expect(JSON.stringify(m)).toBe(before);
    expect(actor.bonus).toBe(true);
  }
});

test("T19: el borde con tablero siempre-suelo también se detecta como pared", () => {
  const actor = unit("actor", 14, 4);
  const target = unit("target", 15, 4, "enemy");
  const m = match([actor, target], {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
  });
  const before = JSON.stringify(m);
  const orders = pushes(m, actor);
  expect(orders).toHaveLength(1);
  expect(orders[0]?.disabled).toBe(true);
  expect(orders[0]?.hint).toContain("pared");
  expect(orders[0]?.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(before);
});

test("T19: marca en danger la casilla prevista dentro de una zona enemiga fija", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const enemy = unit("e0", 12, 2, "enemy");
  const area: Intent = {
    actor: "e0",
    name: "Controlar pasillo",
    target: null,
    cells: [{ x: 7, y: 4 }],
    damage: 10,
  };
  const direct: Intent = {
    actor: "e0",
    name: "Zasca gigante",
    target: "target",
    cells: [{ x: 7, y: 4 }],
    damage: 10,
  };
  const m = match([actor, target, enemy], { intents: [area] });
  const orders = pushes(m, actor);
  expect(orders[0]?.danger).toEqual([{ x: 7, y: 4 }]);
  expect(orders[0]?.hint).toContain("zona peligrosa");

  const withDirect = match([actor, target, enemy], { intents: [direct] });
  expect(pushes(withDirect, actor)[0]?.danger).toEqual([]);

  const deadEnemy = unit("e0", 12, 2, "enemy", { hp: 0 });
  const withDead = match([actor, target, deadEnemy], { intents: [area] });
  expect(pushes(withDead, actor)[0]?.danger).toEqual([]);
});

test("T19: cancelar o quedar obsoleta la orden deja todo intacto y sin gastar el cupo", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const intruder = unit("intruder", 10, 4);
  const m = match([actor, target, intruder]);
  const before = JSON.stringify(m);
  const order = firstOrder(m, actor);

  // Cancelar: no se llama a apply.
  expect(JSON.stringify(m)).toBe(before);

  // El destino se ocupa antes de confirmar: apply revalida y no muta.
  intruder.x = 7;
  intruder.y = 4;
  const occupied = JSON.stringify(m);
  expect(order.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(occupied);
  expect(actor.bonus).toBe(true);
  expect(target.x).toBe(6);

  // Otra orden nueva con el destino libre, pero el turno cambia antes de aplicar.
  intruder.x = 10;
  const fresh = firstOrder(m, actor);
  actor.bonus = false;
  const withoutBonus = JSON.stringify(m);
  expect(fresh.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(withoutBonus);
  expect(target.x).toBe(6);
});

test("T19: apply rechaza si el blanco cambió a otra adyacente y el destino ya no coincide", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const m = match([actor, target]);
  const order = firstOrder(m, actor);
  expect(order.focus).toEqual({ x: 7, y: 4 });

  target.x = 5;
  target.y = 3;
  const moved = JSON.stringify(m);
  expect(pushEnd(m, actor, target)).toEqual({ x: 5, y: 2 });
  expect(order.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(moved);
  expect(target.x).toBe(5);
  expect(target.y).toBe(3);
  expect(actor.bonus).toBe(true);
});

test("T19: el hielo se anticipa en pushEnd y focus, y apply ejecuta el deslizamiento", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const m = match([actor, target], {
    flags: { [iceFlag({ x: 7, y: 4 })]: 1, [iceFlag({ x: 8, y: 4 })]: 1 },
  });

  expect(pushEnd(m, actor, target)).toEqual({ x: 9, y: 4 });
  const order = firstOrder(m, actor);
  expect(order.disabled).toBeUndefined();
  expect(order.focus).toEqual({ x: 9, y: 4 });
  expect(order.hint).toContain("hielo");
  expect(order.hint).toContain("(9,4)");
  expect(order.danger).toEqual([]);

  expect(order.apply()).toBe(true);
  expect(target.x).toBe(9);
  expect(target.y).toBe(4);
  expect(actor.bonus).toBe(false);
  expect(m.flags[iceFlag({ x: 7, y: 4 })]).toBe(1);
});

test("T19: el deslizamiento se detiene ante el primer obstáculo y marca su destino final", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const blocker = unit("blocker", 9, 4);
  const enemy = unit("e0", 12, 2, "enemy");
  const area: Intent = {
    actor: "e0",
    name: "Controlar pasillo",
    target: null,
    cells: [{ x: 8, y: 4 }],
    damage: 10,
  };
  const m = match([actor, target, blocker, enemy], {
    flags: { [iceFlag({ x: 7, y: 4 })]: 1, [iceFlag({ x: 8, y: 4 })]: 1 },
    intents: [area],
  });

  expect(pushEnd(m, actor, target)).toEqual({ x: 8, y: 4 });
  const order = firstOrder(m, actor);
  expect(order.focus).toEqual({ x: 8, y: 4 });
  expect(order.danger).toEqual([{ x: 8, y: 4 }]);
  expect(order.hint).toContain("zona peligrosa");
  expect(order.apply()).toBe(true);
  expect(target.x).toBe(8);
  expect(target.y).toBe(4);
  expect(blocker.x).toBe(9);
  expect(actor.bonus).toBe(false);
});

test("T19: si el hielo cambia antes de confirmar, apply invalida el destino previsto", () => {
  const actor = unit("actor", 5, 4);
  const target = unit("target", 6, 4, "enemy");
  const m = match([actor, target], {
    flags: { [iceFlag({ x: 7, y: 4 })]: 1, [iceFlag({ x: 8, y: 4 })]: 1 },
  });
  const order = firstOrder(m, actor);
  expect(order.focus).toEqual({ x: 9, y: 4 });

  delete m.flags[iceFlag({ x: 7, y: 4 })];
  const changed = JSON.stringify(m);
  expect(pushEnd(m, actor, target)).toEqual({ x: 7, y: 4 });
  expect(order.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(changed);
  expect(target.x).toBe(6);
  expect(actor.bonus).toBe(true);
});
