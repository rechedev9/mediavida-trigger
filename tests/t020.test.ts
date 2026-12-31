import { expect, test } from "bun:test";
import { effect } from "../src/game/tactics/effect";
import { provoke, risks, withdraw } from "../src/game/tactics/opportunity";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";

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
  overrides: Partial<Unit> = {},
): Unit {
  return {
    key,
    id: key,
    side,
    name: key === "hero" ? "Novato" : key,
    level: 1,
    hp: 100,
    maxHp: 100,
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
    ...overrides,
  };
}

function board(terrain: (p: Cell) => "floor" | "wall" | "table" | "stage" = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

function match(units: Unit[], order = units.map((u) => u.key)): Match {
  return {
    board: board(),
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

test("T20: risks avisa de cada salida de alcance y de una ruta que cruza dos amenazas", () => {
  const hero = unit("hero", "party", 5, 4);
  const first = unit("first", "enemy", 4, 4);
  const second = unit("second", "enemy", 5, 1);
  const m = match([second, hero, first]);

  // Sale del alcance de first en el primer paso y del de second en el tercero.
  const path: Cell[] = [
    { x: 5, y: 3 },
    { x: 5, y: 2 },
    { x: 6, y: 2 },
    { x: 7, y: 2 },
  ];
  expect(risks(m, hero, path)).toEqual([first, second]);

  // Pasar cerca sin salir del alcance no amenaza, y una ruta vacía no provoca nada.
  expect(risks(m, hero, [{ x: 5, y: 4 }])).toEqual([]);
  expect(risks(m, hero, [])).toEqual([]);
});

test("T20: risks solo muestra enemigos vivos con reacción y no muta la partida", () => {
  const hero = unit("hero", "party", 4, 4);
  const ally = unit("ally", "party", 3, 4);
  const dead = unit("dead", "enemy", 5, 4, { hp: 0 });
  const spent = unit("spent", "enemy", 5, 4, { reaction: false });
  const ready = unit("ready", "enemy", 5, 4);
  const m = match([hero, ally, dead, spent, ready]);
  const before = JSON.stringify(m);
  const path: Cell[] = [{ x: 4, y: 3 }];

  expect(risks(m, hero, path)).toEqual([ready]);
  expect(JSON.stringify(m)).toBe(before);

  // Entrar en alcance y luego salir también es una salida; repetirla no duplica.
  const wanderer = unit("wanderer", "party", 3, 4);
  const approach = unit("approach", "enemy", 5, 4);
  const m2 = match([wanderer, approach]);
  const around: Cell[] = [
    { x: 4, y: 4 },
    { x: 4, y: 3 },
    { x: 4, y: 4 },
    { x: 4, y: 3 },
  ];
  expect(risks(m2, wanderer, around)).toEqual([approach]);
});

test("T20: provoke aplica un ataque determinista por amenaza y gasta solo su reacción", () => {
  const hero = unit("hero", "party", 5, 4);
  const left = unit("left", "enemy", 4, 4);
  const right = unit("right", "enemy", 6, 4);
  const m = match([hero, left, right]);
  const expected = effect(left, hero, null);
  const path: Cell[] = [{ x: 5, y: 3 }];

  provoke(m, hero, path);

  expect(hero.hp).toBe(100 - expected * 2);
  expect(hero.x).toBe(5);
  expect(hero.y).toBe(4);
  expect(hero.action).toBe(true);
  expect(hero.steps).toBe(4);
  expect(left.reaction).toBe(false);
  expect(right.reaction).toBe(false);
  expect(left.action).toBe(true);
  expect(right.hp).toBe(100);
  expect(m.log.filter((line) => line.includes("oportunidad"))).toHaveLength(2);

  // Sin reacción disponible no hay segundo ataque encadenado.
  provoke(m, hero, path);
  expect(hero.hp).toBe(100 - expected * 2);
});

test("T20: provoke no ataca si no se sale del alcance ni encadena por repetir la ruta", () => {
  const hero = unit("hero", "party", 3, 4);
  const enemy = unit("enemy", "enemy", 5, 4);
  const m = match([hero, enemy]);
  const enter: Cell[] = [{ x: 4, y: 4 }];

  provoke(m, hero, enter);
  expect(hero.hp).toBe(100);
  expect(enemy.reaction).toBe(true);

  // Entra, sale, vuelve a entrar y vuelve a salir: una sola reacción.
  const leave: Cell[] = [
    { x: 4, y: 4 },
    { x: 4, y: 3 },
    { x: 4, y: 4 },
    { x: 4, y: 3 },
  ];
  const one = effect(enemy, hero, null);
  provoke(m, hero, leave);
  expect(hero.hp).toBe(100 - one);
  expect(enemy.reaction).toBe(false);
  provoke(m, hero, leave);
  expect(hero.hp).toBe(100 - one);
});

test("T20: provoke se detiene si la unidad cae y conserva la reacción de los que no llegaron", () => {
  const hero = unit("hero", "party", 4, 4, { hp: 20, maxHp: 20 });
  const first = unit("first", "enemy", 5, 4);
  const second = unit("second", "enemy", 3, 5);
  const third = unit("third", "enemy", 1, 5);
  const m = match([hero, first, second, third]);
  const path: Cell[] = [
    { x: 3, y: 4 },
    { x: 2, y: 4 },
    { x: 1, y: 4 },
    { x: 0, y: 4 },
  ];

  expect(risks(m, hero, path)).toEqual([first, second, third]);
  provoke(m, hero, path);

  expect(hero.hp).toBe(0);
  expect(first.reaction).toBe(false);
  expect(second.reaction).toBe(false);
  expect(third.reaction).toBe(true);
  expect(m.order).not.toContain("hero");
  expect(m.log.filter((line) => line.includes("oportunidad"))).toHaveLength(2);
});

test("T20: withdraw gasta la acción principal y permite moverse sin provocar", () => {
  const hero = unit("hero", "party", 4, 4);
  const enemy = unit("enemy", "enemy", 5, 4);
  const m = match([hero, enemy]);
  const before = JSON.stringify(m);
  const orders = withdraw(m, hero);

  expect(orders).toHaveLength(1);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de retirada");
  expect(order.label.toLowerCase()).toContain("retirada");
  expect(order.disabled).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  const leave: Cell[] = [{ x: 4, y: 3 }];
  expect(risks(m, hero, leave)).toEqual([enemy]);
  expect(order.apply()).toBe(true);
  expect(hero.action).toBe(false);
  expect(hero.steps).toBe(4);
  expect(hero.bonus).toBe(true);
  expect(hero.reaction).toBe(true);
  expect(hero.x).toBe(4);
  expect(hero.y).toBe(4);
  expect(enemy.reaction).toBe(true);
  expect(risks(m, hero, leave)).toEqual([]);

  provoke(m, hero, leave);
  expect(hero.hp).toBe(100);
  expect(enemy.reaction).toBe(true);
  expect(order.apply()).toBe(false);
});

test("T20: la retirada segura caduca al cambiar de ronda y la orden se deshabilita sin poder actuar", () => {
  const hero = unit("hero", "party", 4, 4);
  const enemy = unit("enemy", "enemy", 5, 4);
  const m = match([hero, enemy]);
  const orders = withdraw(m, hero);
  const order = orders[0];
  if (!order) throw new Error("Falta la orden de retirada");
  expect(order.apply()).toBe(true);

  const leave: Cell[] = [{ x: 4, y: 3 }];
  m.round = 2;
  expect(risks(m, hero, leave)).toEqual([enemy]);
  provoke(m, hero, leave);
  expect(hero.hp).toBeLessThan(100);
  expect(enemy.reaction).toBe(false);

  const spent = withdraw(m, hero)[0];
  if (!spent) throw new Error("Falta la orden deshabilitada");
  expect(spent.disabled).toBe(true);
  const before = JSON.stringify(m);
  expect(spent.apply()).toBe(false);
  expect(JSON.stringify(m)).toBe(before);

  const idle = unit("idle", "party", 4, 4);
  const m2 = match([idle, unit("enemy2", "enemy", 5, 4)], ["enemy2", "idle"]);
  const disabled = withdraw(m2, idle)[0];
  if (!disabled) throw new Error("Falta la orden fuera de turno");
  expect(disabled.disabled).toBe(true);
  expect(disabled.apply()).toBe(false);

  const fallen = unit("fallen", "party", 4, 4, { hp: 0 });
  const m3 = match([fallen, unit("enemy3", "enemy", 5, 4)], ["fallen"]);
  const down = withdraw(m3, fallen)[0];
  if (!down) throw new Error("Falta la orden de unidad caída");
  expect(down.disabled).toBe(true);
  expect(down.apply()).toBe(false);
});
