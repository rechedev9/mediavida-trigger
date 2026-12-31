import { expect, test } from "bun:test";
import { MAPS } from "../src/data/maps";
import { enemyDef } from "../src/data/enemies";
import { ITEMS, itemDef } from "../src/data/items";
import { PARTY } from "../src/data/party";
import { techDef } from "../src/data/techs";
import type { Stats } from "../src/data/types";
import { maxMp } from "../src/game/combat";
import { REST_FRACTION, REST_MIN_MP, rest, restGain } from "../src/game/tactics/rest";
import type { Board, Match, Order, Unit } from "../src/game/tactics/types";

const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

const stats: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 12,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    x: 3,
    y: 4,
    level: 1,
    hp: 40,
    maxHp: 40,
    mp: 0,
    maxMp: 16,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[]): Match {
  return {
    board,
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
  };
}

function only(orders: Order[]): Order {
  const order = orders[0];
  if (!order) throw new Error("No hay órdenes");
  expect(orders).toHaveLength(1);
  return order;
}

test("T86: Descansar recupera un cuarto de los PM a cambio de la acción sin mutar al previsualizar", () => {
  const u = unit("novato", { name: "Novato", mp: 0, maxMp: 16 });
  const m = match([u]);
  const before = JSON.stringify(m);

  const order = only(rest(m, u));

  expect(order.label).toBe("Descansar");
  expect(order.disabled).toBeUndefined();
  expect(order.hint).toContain("4 PM");
  expect(order.hint).toContain("acción");
  expect(order.focus).toEqual({ x: 3, y: 4 });
  expect(JSON.stringify(m)).toBe(before);

  expect(order.apply()).toBe(true);
  expect(u.mp).toBe(4);
  expect(u.action).toBe(false);
  expect(u.bonus).toBe(true);
  expect(u.reaction).toBe(true);
  expect(u.steps).toBe(4);
  expect(m.log).toHaveLength(1);
  expect(m.log[0]).toContain("Novato");
  expect(m.log[0]).toContain("4 PM");
  expect(u.hp).toBe(40);

  const after = JSON.stringify(m);
  expect(order.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(after);
  expect(u.mp).toBe(4);
});

test("T86: no pasa del máximo y avisa del PM real recuperado", () => {
  const u = unit("stiles", { mp: 7, maxMp: 8 });
  const m = match([u]);

  const order = only(rest(m, u));

  expect(order.disabled).toBeUndefined();
  expect(order.hint).toContain("1 PM");
  expect(order.apply()).toBe(true);
  expect(u.mp).toBe(8);
  expect(m.log[0]).toContain("1 PM");

  const full = only(rest(m, u));
  expect(full.disabled).toBe(true);
  expect(full.apply()).toBe(false);
  expect(u.mp).toBe(8);
});

test("T86: con pocos PM o cero PM y sin karma ni consumibles nunca queda bloqueado", () => {
  for (const member of PARTY) {
    for (const level of [1, 10]) {
      const mpMax = maxMp(member, level);
      const u = unit(member.id, { level, mp: 0, maxMp: mpMax });
      const m = match([u]);
      const order = only(rest(m, u));
      expect(order.disabled).toBeUndefined();
      expect(restGain(u)).toBe(Math.max(REST_MIN_MP, Math.ceil(mpMax * REST_FRACTION)));
      expect(order.hint).toContain(`${restGain(u)} PM`);
      expect(order.apply()).toBe(true);
      expect(u.mp).toBe(restGain(u));
      expect(u.action).toBe(false);
    }
  }

  const zero = unit("tute07011988", { mp: 0, maxMp: 4 });
  const m = match([zero]);
  expect(only(rest(m, zero)).apply()).toBe(true);
  expect(zero.mp).toBe(REST_MIN_MP);
});

test("T86: unidad no activa, caída, sin acción o enemiga quedan deshabilitadas sin mutar", () => {
  const active = unit("novato", { mp: 0, maxMp: 16 });
  const second = unit("stiles", { mp: 0, maxMp: 16 });
  const cases: { u: Unit; m: Match; reason: RegExp }[] = [];
  {
    const m = match([active, second]);
    cases.push({ u: second, m, reason: /activa/ });
  }
  {
    const fallen = unit("kaido", { hp: 0, mp: 0 });
    cases.push({ u: fallen, m: match([fallen]), reason: /fuera de combate/ });
  }
  {
    const spent = unit("cansado", { action: false, mp: 0 });
    cases.push({ u: spent, m: match([spent]), reason: /acción/ });
  }
  {
    const enemy = unit("troll", { side: "enemy", mp: 0 });
    cases.push({ u: enemy, m: match([enemy]), reason: /grupo/ });
  }
  {
    const outsider = unit("fuera", { mp: 0 });
    const other = unit("otro", { mp: 0 });
    cases.push({ u: outsider, m: match([other]), reason: /participa/ });
  }
  {
    const noMp = unit("sinpm", { mp: 0, maxMp: 0 });
    cases.push({ u: noMp, m: match([noMp]), reason: /PM/ });
  }
  {
    const corrupt = unit("roto", { mp: Number.NaN, maxMp: 16 });
    cases.push({ u: corrupt, m: match([corrupt]), reason: /PM/ });
  }

  for (const { u, m, reason } of cases) {
    const before = JSON.stringify(m);
    const order = only(rest(m, u));
    expect(order.disabled).toBe(true);
    expect(order.hint).toMatch(reason);
    expect(order.apply()).toBe(false);
    expect(JSON.stringify(m)).toBe(before);
  }
});

test("T86: la vista previa es estable y no depende de azar", () => {
  const u = unit("cryoned", { mp: 3, maxMp: 12 });
  const m = match([u]);
  const before = JSON.stringify(m);

  const a = only(rest(m, u));
  const b = only(rest(m, u));

  expect(a.label).toBe(b.label);
  expect(a.hint).toBe(b.hint);
  expect(a.disabled).toBe(b.disabled);
  expect(a.focus).toEqual(b.focus);
  expect(a.hint).toContain("3 PM");
  expect(JSON.stringify(m)).toBe(before);
});

test("T86: la economía real tiene guardado en cada mapa y no deja rutas sin recursos", () => {
  const mapIds = Object.keys(MAPS);
  expect(mapIds).toHaveLength(8);
  for (const id of mapIds) {
    const map = MAPS[id];
    expect(map?.saves.length).toBeGreaterThan(0);
    for (const chest of map?.chests ?? []) {
      const item = itemDef(chest.item);
      expect(item).not.toBeNull();
      expect(item?.price ?? -1).toBeGreaterThanOrEqual(0);
    }
    for (const spawn of map?.spawns ?? []) {
      for (const enemyId of spawn.encounter.enemies) {
        const enemy = enemyDef(enemyId);
        expect(enemy.karma).toBeGreaterThanOrEqual(0);
        expect(enemy.xp).toBeGreaterThanOrEqual(0);
      }
    }
  }

  // Precios reales de la tienda (ShopScene cobra itemDef.price en karma).
  expect(ITEMS.cafe?.price).toBe(10);
  expect(ITEMS["cafe-doble"]?.price).toBe(40);
  expect(ITEMS.cerveza?.price).toBe(30);
  expect(ITEMS.desbaneo?.price).toBe(80);
  expect(ITEMS.cafe?.amount).toBe(60);
  expect(ITEMS["cafe-doble"]?.amount).toBe(200);
  expect(ITEMS.cerveza?.amount).toBe(20);

  // La ruta mínima (intro de plaza + tres jefes con karma) supera de sobra el coste de una tienda.
  const intro = 2 * enemyDef("spambot").karma;
  const bosses = ["gran-troll", "banhammer", "ia-suprema", "lagvos"]
    .map((id) => enemyDef(id).karma)
    .reduce((a, b) => a + b, 0);
  expect(intro + bosses).toBe(708);

  // Los PM de Descansar cubren al menos una técnica básica por miembro desde nivel 1.
  for (const member of PARTY) {
    const first = techDef(member.techs[0]?.id ?? "");
    expect(first).not.toBeNull();
    expect(restGain(unit(member.id, { maxMp: maxMp(member, 1) }))).toBeGreaterThanOrEqual(
      first?.mp ?? 99,
    );
  }
});
