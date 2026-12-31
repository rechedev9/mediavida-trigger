import { expect, test } from "bun:test";
import { ignoreKey, isIgnored, isReported, reportKey, reports } from "../src/game/tactics/report";
import { same } from "../src/game/tactics/types";
import type { Board, Intent, Match, Order, Unit } from "../src/game/tactics/types";

const BOARD: Board = {
  left: 7,
  top: 1,
  width: 16,
  height: 9,
  terrain: () => "floor",
};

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
  side: Unit["side"],
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name: key,
    level: 3,
    hp: 30,
    maxHp: 30,
    mp: 0,
    maxMp: 0,
    stats: STATS,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x,
    y,
    ...extra,
  };
}

function matchOf(units: Unit[], intents: Intent[], round = 1): Match {
  return {
    board: BOARD,
    units,
    devices: [],
    intents,
    round,
    order: units.filter((v) => v.hp > 0).map((v) => v.key),
    log: [],
    flags: {},
  };
}

function withOrders(orders: Order[], prefix: string): Order[] {
  return orders.filter((o) => o.label.startsWith(prefix));
}

function snapshot(m: Match, u: Unit): string {
  return JSON.stringify({
    flags: m.flags,
    log: m.log,
    intents: m.intents,
    action: u.action,
    reaction: u.reaction,
    order: m.order,
  });
}

test("T47: Reportar marca un área para interrumpirla con ayuda y no muta al previsualizar", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 9, 3);
  const enemy = unit("e0", "enemy", 15, 5, { name: "Troll" });
  const intent: Intent = {
    actor: "e0",
    name: "Flame masivo",
    target: null,
    cells: [
      { x: 8, y: 3 },
      { x: 9, y: 3 },
    ],
    damage: 12,
  };
  const m = matchOf([u, ally, enemy], [intent]);
  const before = snapshot(m, u);

  const orders = reports(m, u);
  expect(snapshot(m, u)).toBe(before);
  const report = withOrders(orders, "Reportar")[0];
  const ignore = withOrders(orders, "Ignorar")[0];
  if (!report || !ignore) throw new Error("Faltan respuestas de reporte o ignorar");
  expect(report.disabled).toBeUndefined();
  expect(report.hint).toContain("Gasta tu acción");
  expect(report.hint).toContain("stiles");
  expect(report.hint).toContain("no cancela");
  expect(report.focus).toEqual({ x: 15, y: 5 });
  expect(report.danger).toEqual([
    { x: 8, y: 3 },
    { x: 9, y: 3 },
  ]);
  expect(ignore.disabled).toBe(true);
  expect(ignore.hint).toContain("área");
  expect(ignore.apply()).toBe(false);
  expect(snapshot(m, u)).toBe(before);

  expect(report.apply()).toBe(true);
  expect(m.flags[reportKey("e0")]).toBe(1);
  expect(isReported(m, "e0")).toBe(true);
  expect(u.action).toBe(false);
  expect(intent.target).toBeNull();
  expect(intent.cells).toEqual([
    { x: 8, y: 3 },
    { x: 9, y: 3 },
  ]);
  expect(m.log.length).toBe(1);
  expect(m.log[0]).toContain("reporta");

  // Ya no queda acción ni se puede repetir el mismo reporte sin gastar otra.
  expect(report.apply()).toBe(false);
  expect(
    reports(m, u).every((o) => (o.label.startsWith("Reportar") ? o.disabled === true : true)),
  ).toBe(true);
});

test("T47: Reportar sin aliado con reacción o fuera de turno queda deshabilitado sin mutar", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 9, 3, { reaction: false });
  const enemy = unit("e0", "enemy", 15, 5);
  const intent: Intent = {
    actor: "e0",
    name: "Zasca",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 9,
  };
  const m = matchOf([u, ally, enemy], [intent]);
  const before = snapshot(m, u);

  const report = withOrders(reports(m, u), "Reportar")[0];
  if (!report) throw new Error("Falta Reportar");
  expect(report.disabled).toBe(true);
  expect(report.hint).toContain("reacción");
  expect(report.apply()).toBe(false);
  expect(snapshot(m, u)).toBe(before);

  // Preparar el turno del aliado y gastar su reacción: tampoco ayuda sin reacción.
  ally.reaction = true;
  m.order = ["stiles", "u"];
  const inactive = withOrders(reports(m, u), "Reportar")[0];
  if (!inactive) throw new Error("Falta Reportar inactivo");
  expect(inactive.disabled).toBe(true);
  expect(inactive.hint).toContain("unidad activa");
  expect(inactive.apply()).toBe(false);
  expect(snapshot(m, u)).toContain('"action":true');

  // Con acción agotada, ninguna respuesta aplica.
  m.order = ["u", "stiles"];
  u.action = false;
  for (const order of reports(m, u)) {
    expect(order.disabled).toBe(true);
    expect(order.apply()).toBe(false);
  }
  expect(m.flags).toEqual({});
});

test("T47: las intenciones caducadas, sin daño o de un rival caído no ofrecen respuestas", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 9, 3);
  const aliveEnemy = unit("e0", "enemy", 15, 5);
  const deadEnemy = unit("e1", "enemy", 14, 5, { hp: 0 });
  const intents: Intent[] = [
    {
      actor: "e0",
      name: "Empujón",
      target: "u",
      cells: [{ x: 8, y: 3 }],
      damage: 0,
    },
    {
      actor: "e1",
      name: "Zasca",
      target: "u",
      cells: [{ x: 8, y: 3 }],
      damage: 7,
    },
  ];
  const m = matchOf([u, ally, aliveEnemy, deadEnemy], intents);
  expect(reports(m, u)).toEqual([]);

  const stale: Intent = {
    actor: "e0",
    name: "Zasca",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 4,
  };
  m.intents = [stale];
  const orders = reports(m, u);
  expect(orders.length).toBe(2);
  const report = withOrders(orders, "Reportar")[0];
  if (!report) throw new Error("Falta Reportar");
  m.intents = [];
  const before = snapshot(m, u);
  expect(report.apply()).toBe(false);
  expect(snapshot(m, u)).toBe(before);
});

test("T47: Ignorar desvía a otro aliado una provocación dirigida a u con coste visible", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 10, 3);
  const farAlly = unit("tute", "party", 9, 8);
  const enemy = unit("e0", "enemy", 15, 5, { name: "Reportón" });
  const intent: Intent = {
    actor: "e0",
    name: "Reporte",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 11,
  };
  const m = matchOf([u, ally, farAlly, enemy], [intent]);
  const before = snapshot(m, u);

  const orders = reports(m, u);
  expect(snapshot(m, u)).toBe(before);
  const report = withOrders(orders, "Reportar")[0];
  const ignore = withOrders(orders, "Ignorar")[0];
  if (!report || !ignore) throw new Error("Faltan respuestas");
  expect(report.disabled).toBeUndefined();
  expect(ignore.disabled).toBeUndefined();
  expect(ignore.hint.toLowerCase()).toContain("gasta tu acción");
  expect(ignore.hint).toContain("hacia stiles");
  expect(ignore.hint).toContain("no se anula");
  expect(ignore.focus).toEqual({ x: 15, y: 5 });
  expect(ignore.danger).toEqual([{ x: 10, y: 3 }]);

  expect(ignore.apply()).toBe(true);
  expect(u.action).toBe(false);
  expect(isIgnored(m, "e0")).toBe(true);
  expect(m.flags[ignoreKey("e0")]).toBe(1);
  expect(intent.target).toBe("stiles");
  expect(intent.cells).toEqual([{ x: 10, y: 3 }]);
  expect(m.intents).toContain(intent);
  expect(intent.name).toBe("Reporte");
  expect(intent.damage).toBe(11);
  expect(m.log.at(-1)).toContain("ignora");

  // El nuevo blanco tampoco puede encadenar otro Ignorar sobre la misma provocación.
  m.order = ["stiles", "u", "tute"];
  const chain = withOrders(reports(m, ally), "Ignorar")[0];
  if (!chain) throw new Error("Falta Ignorar del nuevo blanco");
  expect(chain.disabled).toBe(true);
  expect(chain.hint).toContain("ya fue desviada");
  expect(chain.apply()).toBe(false);
  expect(intent.target).toBe("stiles");
  expect(intent.cells).toEqual([{ x: 10, y: 3 }]);
  expect(ally.action).toBe(true);
});

test("T47: Ignorar no toca áreas, no redirige provocaciones ajenas ni deja a todos inmunes", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 10, 3);
  const enemy = unit("e0", "enemy", 15, 5);
  const area: Intent = {
    actor: "e0",
    name: "Flame masivo",
    target: null,
    cells: [
      { x: 8, y: 3 },
      { x: 10, y: 3 },
    ],
    damage: 12,
  };
  const againstU: Intent = {
    actor: "e0",
    name: "Zasca",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 9,
  };
  const againstAlly: Intent = {
    actor: "e0",
    name: "Reporte",
    target: "stiles",
    cells: [{ x: 10, y: 3 }],
    damage: 7,
  };
  const m = matchOf([u, ally, enemy], [area, againstU, againstAlly]);

  const orders = reports(m, u);
  const areaIgnore = orders.find((o) => o.label === "Ignorar: Flame masivo");
  const allyIgnore = orders.find((o) => o.label === "Ignorar: Reporte");
  const ownIgnore = orders.find((o) => o.label === "Ignorar: Zasca");
  if (!areaIgnore || !allyIgnore || !ownIgnore) throw new Error("Faltan opciones Ignorar");

  expect(areaIgnore.disabled).toBe(true);
  expect(areaIgnore.hint).toContain("área");
  expect(areaIgnore.apply()).toBe(false);
  expect(area.target).toBeNull();
  expect(area.cells).toEqual([
    { x: 8, y: 3 },
    { x: 10, y: 3 },
  ]);
  expect(isIgnored(m, "e0")).toBe(false);

  expect(allyIgnore.disabled).toBe(true);
  expect(allyIgnore.hint).toContain("Solo quien recibe");
  expect(allyIgnore.apply()).toBe(false);
  expect(againstAlly.target).toBe("stiles");

  expect(ownIgnore.disabled).toBeUndefined();
  expect(ownIgnore.apply()).toBe(true);
  expect(againstU.target).toBe("stiles");
  expect(againstU.cells).toEqual([{ x: 10, y: 3 }]);
  expect(area.target).toBeNull();
  expect(area.cells.some((cell) => same(cell, { x: 8, y: 3 }))).toBe(true);
  expect(againstAlly.target).toBe("stiles");
  expect(m.intents).toEqual([area, againstU, againstAlly]);
});

test("T47: Ignorar sin otro aliado vivo queda deshabilitado y conserva el blanco original", () => {
  const u = unit("u", "party", 8, 3);
  const enemy = unit("e0", "enemy", 15, 5);
  const intent: Intent = {
    actor: "e0",
    name: "Zasca",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 6,
  };
  const m = matchOf([u, enemy], [intent]);
  const before = snapshot(m, u);

  const report = withOrders(reports(m, u), "Reportar")[0];
  const ignore = withOrders(reports(m, u), "Ignorar")[0];
  if (!report || !ignore) throw new Error("Faltan respuestas");
  expect(report.disabled).toBe(true);
  expect(ignore.disabled).toBe(true);
  expect(ignore.hint).toContain("No hay otro aliado vivo");
  expect(report.apply()).toBe(false);
  expect(ignore.apply()).toBe(false);
  expect(snapshot(m, u)).toBe(before);
  expect(intent.target).toBe("u");
});

test("T47: un reporte caduca al cambiar de ronda y permite volver a marcar la amenaza", () => {
  const u = unit("u", "party", 8, 3);
  const ally = unit("stiles", "party", 9, 3);
  const enemy = unit("e0", "enemy", 15, 5);
  const intent: Intent = {
    actor: "e0",
    name: "Zasca",
    target: "u",
    cells: [{ x: 8, y: 3 }],
    damage: 8,
  };
  const m = matchOf([u, ally, enemy], [intent], 1);
  const report = withOrders(reports(m, u), "Reportar")[0];
  if (!report) throw new Error("Falta Reportar");
  expect(report.apply()).toBe(true);
  expect(isReported(m, "e0")).toBe(true);

  m.round = 2;
  u.action = true;
  expect(isReported(m, "e0")).toBe(false);
  const next = withOrders(reports(m, u), "Reportar")[0];
  if (!next) throw new Error("Falta Reportar en ronda 2");
  expect(next.disabled).toBeUndefined();
  expect(next.apply()).toBe(true);
  expect(m.flags[reportKey("e0")]).toBe(2);
  expect(m.log.filter((line) => line.includes("reporta")).length).toBe(2);
});
