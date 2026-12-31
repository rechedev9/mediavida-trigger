import { expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { startRound } from "../src/game/tactics/initiative";
import {
  banCooldownFlag,
  banCooldownUntil,
  banFlag,
  bannedUntil,
  isBanned,
  moderation,
  restoreBans,
} from "../src/game/tactics/moderation";
import { outcome } from "../src/game/tactics/outcome";
import type { Board, Cell, Intent, Match, Order, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

const FLAT: Board = {
  left: 0,
  top: 0,
  width: 16,
  height: 9,
  terrain: () => "floor",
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
    level: 5,
    hp: side === "party" ? 40 : 30,
    maxHp: side === "party" ? 40 : 30,
    mp: 10,
    maxMp: 10,
    stats: { ...STATS },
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

function party(key: string, x = 1, y = 1, extra: Partial<Unit> = {}): Unit {
  return unit(key, "party", x, y, { id: "novato", ...extra, stats: { ...STATS, velocidad: 20 } });
}

function enemy(key: string, id: string, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  return unit(key, "enemy", x, y, { id, name: id, ...extra });
}

function intent(
  actor: string,
  name: string,
  cells: Cell[],
  target: string | null = "hero",
): Intent {
  return { actor, name, target, cells, damage: 5 };
}

function match(o: {
  units: Unit[];
  intents?: Intent[];
  flags?: Record<string, number>;
  order?: string[];
  board?: Board;
  round?: number;
}): Match {
  return {
    board: o.board ?? FLAT,
    units: o.units,
    devices: [],
    intents: o.intents ?? [],
    round: o.round ?? 1,
    order: o.order ?? o.units.map((u) => u.key),
    log: [],
    flags: o.flags ?? {},
  };
}

function snapshot(m: Match): string {
  return JSON.stringify({
    units: m.units,
    order: m.order,
    intents: m.intents,
    flags: m.flags,
    log: m.log,
    round: m.round,
    devices: m.devices,
  });
}

function findOrder(orders: Order[], text: string): Order {
  const found = orders.find((order) => order.label.includes(text));
  if (!found) throw new Error(`Falta la orden ${text}`);
  return found;
}

function validCell(m: Match, target: Unit, cell: Cell): boolean {
  return (
    cell.x >= m.board.left &&
    cell.x < m.board.left + m.board.width &&
    cell.y >= m.board.top &&
    cell.y < m.board.top + m.board.height &&
    (m.board.terrain(cell) === "floor" || m.board.terrain(cell) === "stage") &&
    !m.devices.some((device) => device.x === cell.x && device.y === cell.y) &&
    !m.units.some(
      (other) =>
        other !== target &&
        other.key !== target.key &&
        other.hp > 0 &&
        other.x === cell.x &&
        other.y === cell.y,
    )
  );
}

test("T48: vista previa pura distingue Borrar mensaje, Ban temporal y muestra la inmunidad del jefe", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const troll = enemy("e1", "troll", 6, 4);
  const boss = enemy("e2", "banhammer", 8, 4);
  const m = match({
    units: [hero, bot, troll, boss],
    intents: [
      intent("e0", "Oferta flash", [{ x: 1, y: 1 }]),
      intent("e1", "Zasca", [{ x: 1, y: 1 }]),
      intent(
        "e2",
        "Baneo masivo",
        [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
        null,
      ),
    ],
  });
  const before = snapshot(m);

  const orders = moderation(m, hero);
  expect(snapshot(m)).toBe(before);
  expect(hero.action).toBe(true);

  const deletes = orders.filter((order) => order.label.startsWith("Borrar mensaje"));
  const bans = orders.filter((order) => order.label.startsWith("Ban temporal"));
  expect(deletes).toHaveLength(3);
  expect(bans).toHaveLength(3);

  expect(findOrder(orders, "Borrar mensaje: Oferta flash").disabled).not.toBe(true);
  expect(findOrder(orders, "Borrar mensaje: Zasca").disabled).not.toBe(true);
  const bossDelete = findOrder(orders, "Borrar mensaje: Baneo masivo");
  expect(bossDelete.disabled).toBe(true);
  expect(bossDelete.hint).toContain("Inmune");
  expect(bossDelete.hint).toContain("jefe");
  expect(bossDelete.focus).toEqual({ x: 1, y: 1 });

  expect(findOrder(orders, "Ban temporal (spambot)").disabled).not.toBe(true);
  expect(findOrder(orders, "Ban temporal (troll)").disabled).not.toBe(true);
  const bossBan = findOrder(orders, "Ban temporal (banhammer)");
  expect(bossBan.disabled).toBe(true);
  expect(bossBan.hint).toContain("Inmune");
  expect(bossBan.hint).toContain("jefe");
  expect(bossBan.focus).toEqual({ x: 8, y: 4 });
  expect(findOrder(orders, "Ban temporal (spambot)").focus).toEqual({ x: 4, y: 4 });
  expect(findOrder(orders, "Ban temporal (spambot)").hint).toContain("ronda 2");
});

test("T48: Borrar mensaje cancela solo la intención elegida y gasta la acción principal", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const troll = enemy("e1", "troll", 6, 4);
  const keep = intent("e1", "Zasca", [{ x: 1, y: 1 }]);
  const m = match({
    units: [hero, bot, troll],
    intents: [intent("e0", "Oferta flash", [{ x: 1, y: 1 }]), keep],
  });
  const hpBefore = [bot.hp, troll.hp, hero.hp];
  const orderBefore = [...m.order];

  const orders = moderation(m, hero);
  const erase = findOrder(orders, "Borrar mensaje: Oferta flash");
  expect(erase.apply()).toBe(true);

  expect(hero.action).toBe(false);
  expect(hero.bonus).toBe(true);
  expect(hero.reaction).toBe(true);
  expect(hero.steps).toBe(4);
  expect(m.intents).toEqual([keep]);
  expect(m.units).toContain(bot);
  expect(m.order).toEqual(orderBefore);
  expect([bot.hp, troll.hp, hero.hp]).toEqual(hpBefore);
  expect(isBanned(m, bot)).toBe(false);
  expect(outcome(m)).toBeNull();

  // La misma orden ya no se puede volver a aplicar ni gastar otra acción.
  expect(erase.apply()).toBe(false);
  expect(hero.action).toBe(false);
  expect(m.intents).toEqual([keep]);
});

test("T48: Borrar mensaje revalida intención presente, jefe inmune y permiso del actor", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const boss = enemy("e1", "banhammer", 8, 4);
  const m = match({
    units: [hero, bot, boss],
    intents: [intent("e0", "Oferta flash", [{ x: 1, y: 1 }])],
  });
  const orders = moderation(m, hero);
  const erase = findOrder(orders, "Borrar mensaje: Oferta flash");

  // La intención desaparece antes de confirmar: no cobra la acción.
  m.intents = [];
  expect(erase.apply()).toBe(false);
  expect(hero.action).toBe(true);

  // El jefe no se puede moderar aunque se fabrique una orden con su intención.
  m.intents = [intent("e1", "Baneo masivo", [{ x: 1, y: 1 }], null)];
  const bossOrder = findOrder(moderation(m, hero), "Borrar mensaje: Baneo masivo");
  expect(bossOrder.disabled).toBe(true);
  expect(bossOrder.apply()).toBe(false);
  expect(hero.action).toBe(true);
  expect(m.intents).toHaveLength(1);

  // Un borrado válido sigue funcionando tras restaurar manualmente la acción.
  m.intents = [intent("e0", "Oferta flash", [{ x: 1, y: 1 }])];
  const again = findOrder(moderation(m, hero), "Borrar mensaje: Oferta flash");
  hero.action = false;
  expect(again.apply()).toBe(false);
  expect(m.intents).toHaveLength(1);
  hero.action = true;
  m.order = ["e0", "hero", "e1"];
  expect(findOrder(moderation(m, hero), "Borrar mensaje: Oferta flash").disabled).toBe(true);
  m.order = ["hero", "e0", "e1"];
  expect(findOrder(moderation(m, hero), "Borrar mensaje: Oferta flash").apply()).toBe(true);
  expect(hero.action).toBe(false);
  expect(m.intents).toEqual([]);
});

test("T48: Ban temporal aparta al rival sin quitarle PV ni eliminarlo y evita victoria falsa", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const pending = intent("e0", "Oferta flash", [{ x: 1, y: 1 }]);
  const m = match({ units: [hero, bot], intents: [pending] });
  const unitsBefore = m.units.length;
  const hpBefore = bot.hp;

  const ban = findOrder(moderation(m, hero), "Ban temporal (spambot)");
  expect(ban.apply()).toBe(true);
  expect(hero.action).toBe(false);
  expect(hero.bonus).toBe(true);
  expect(hero.reaction).toBe(true);
  expect(hero.steps).toBe(4);
  expect(m.units).toHaveLength(unitsBefore);
  expect(m.units).toContain(bot);
  expect(bot.hp).toBe(hpBefore);
  expect(m.order).not.toContain("e0");
  expect(m.intents).toEqual([]);
  expect(isBanned(m, bot)).toBe(true);
  expect(bannedUntil(m, bot)).toBe(2);
  expect(banCooldownUntil(m, bot)).toBe(3);
  expect(outcome(m)).toBeNull();
  expect(m.flags[banFlag("e0")]).toBe(2);
  expect(m.flags[banCooldownFlag("e0")]).toBe(3);

  // Reaplicar la misma orden caducada falla sin tocar el estado.
  const after = snapshot(m);
  expect(ban.apply()).toBe(false);
  expect(snapshot(m)).toBe(after);

  // Otro aliado no puede encadenar otro ban sobre el mismo rival.
  const ally = party("ally", 2, 2);
  m.units.push(ally);
  m.order = ["ally", "e0"];
  hero.action = false;
  const second = findOrder(moderation(m, ally), "Ban temporal (spambot)");
  expect(second.disabled).toBe(true);
  expect(second.hint).toContain("baneado");
  expect(second.apply()).toBe(false);
  expect(ally.action).toBe(true);
  expect(bot.hp).toBe(hpBefore);
});

test("T48: el rival vuelve al inicio de la ronda en una casilla válida y recupera su turno", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const m = match({ units: [hero, bot] });
  expect(findOrder(moderation(m, hero), "Ban temporal (spambot)").apply()).toBe(true);

  // Al volver, su casilla original ya no es válida: muro, objeto y ocupación.
  m.board = {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => (p.x === 4 && p.y === 4 ? "wall" : "floor"),
  };
  m.devices.push({ id: "caja", kind: "drink", x: 3, y: 4, on: true });
  const ally = party("ally", 5, 4);
  m.units.push(ally);

  // En la misma ronda sigue apartado y fuera del orden.
  restoreBans(m);
  expect(isBanned(m, bot)).toBe(true);
  expect(m.order).not.toContain("e0");

  m.round = 2;
  restoreBans(m);
  expect(isBanned(m, bot)).toBe(false);
  expect(bannedUntil(m, bot)).toBeNull();
  expect(m.units).toContain(bot);
  expect(bot.hp).toBe(30);
  expect(validCell(m, bot, bot)).toBe(true);
  expect(bot.x === 4 && bot.y === 4).toBe(false);
  expect(bot.x === 3 && bot.y === 4).toBe(false);
  expect(bot.x === 5 && bot.y === 4).toBe(false);

  // Idempotente: repetir la restauración no mueve otra vez ni duplica nada.
  const cell = { x: bot.x, y: bot.y };
  restoreBans(m);
  expect({ x: bot.x, y: bot.y }).toEqual(cell);
  expect(m.units).toContain(ally);

  startRound(m);
  expect(m.order).toContain("e0");
  expect(bot.action).toBe(true);
  expect(bot.steps).toBe(4);
  expect(outcome(m)).toBeNull();
});

test("T48: restoreBans conserva la casilla original si sigue libre y elige la más cercana si no", () => {
  const hero = party("hero");
  const keep = enemy("e0", "spambot", 4, 4);
  const move = enemy("e1", "troll", 7, 3);
  const m = match({ units: [hero, keep, move] });
  m.order = ["hero", "e0", "e1"];
  expect(findOrder(moderation(m, hero), "Ban temporal (spambot)").apply()).toBe(true);

  const other = party("ally", 1, 1);
  m.units.push(other);
  m.order = ["ally", "e1"];
  expect(findOrder(moderation(m, other), "Ban temporal (troll)").apply()).toBe(true);

  // Solo quedan transitables unas casillas concretas alrededor de e1.
  const open = new Set(["4,4", "7,4", "6,3", "8,3", "7,2"]);
  m.board = {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => (open.has(`${p.x},${p.y}`) ? "floor" : "wall"),
  };
  m.round = 2;
  const banFlags = Object.keys(m.flags).filter((key) => key.startsWith("mod:ban:")).length;
  expect(banFlags).toBe(2);
  restoreBans(m);

  expect({ x: keep.x, y: keep.y }).toEqual({ x: 4, y: 4 });
  expect({ x: move.x, y: move.y }).toEqual({ x: 7, y: 2 });
  expect(validCell(m, keep, keep)).toBe(true);
  expect(validCell(m, move, move)).toBe(true);
  expect(keep.x === move.x && keep.y === move.y).toBe(false);
  expect(isBanned(m, keep)).toBe(false);
  expect(isBanned(m, move)).toBe(false);
});

test("T48: varios baneados vuelven a casillas distintas y un caído solo limpia su marca", () => {
  const a = party("a");
  const b = party("b", 2, 2);
  const e0 = enemy("e0", "spambot", 4, 4);
  const e1 = enemy("e1", "troll", 5, 4);
  const m = match({ units: [a, b, e0, e1] });
  m.order = ["a", "b", "e0", "e1"];
  expect(findOrder(moderation(m, a), "Ban temporal (spambot)").apply()).toBe(true);
  m.order = ["b", "e0", "e1"];
  expect(findOrder(moderation(m, b), "Ban temporal (troll)").apply()).toBe(true);

  // Solo hay dos casillas libres y ambos rivales comparten la más cercana.
  const open = new Set(["6,4", "7,4"]);
  m.board = {
    left: 0,
    top: 0,
    width: 16,
    height: 9,
    terrain: (p) => (open.has(`${p.x},${p.y}`) ? "floor" : "wall"),
  };
  m.round = 2;
  restoreBans(m);
  expect(isBanned(m, e0)).toBe(false);
  expect(isBanned(m, e1)).toBe(false);
  expect(validCell(m, e0, e0)).toBe(true);
  expect(validCell(m, e1, e1)).toBe(true);
  expect(e0.x === e1.x && e0.y === e1.y).toBe(false);

  // Un rival que cae mientras está baneado no se mueve y limpia su marca.
  const dead = enemy("dead", "clon", 9, 5);
  const hero = party("hero", 1, 1);
  const m2 = match({ units: [hero, dead] });
  expect(findOrder(moderation(m2, hero), "Ban temporal (clon)").apply()).toBe(true);
  dead.hp = 0;
  m2.round = 2;
  restoreBans(m2);
  expect(isBanned(m2, dead)).toBe(false);
  expect(m2.flags[banFlag("dead")]).toBeUndefined();
  expect({ x: dead.x, y: dead.y }).toEqual({ x: 9, y: 5 });
});

test("T48: no se puede encadenar Ban temporal ronda tras ronda", () => {
  const hero = party("hero");
  const bot = enemy("e0", "spambot", 4, 4);
  const m = match({
    units: [hero, bot],
    intents: [intent("e0", "Oferta flash", [{ x: 1, y: 1 }])],
  });

  expect(findOrder(moderation(m, hero), "Ban temporal (spambot)").apply()).toBe(true);
  expect(isBanned(m, bot)).toBe(true);

  // Ronda 2: vuelve, actúa y no se le puede banear de nuevo todavía.
  m.round = 2;
  restoreBans(m);
  m.intents = [intent("e0", "Oferta flash", [{ x: 1, y: 1 }])];
  startRound(m);
  expect(m.order[0]).toBe("hero");
  expect(m.order).toContain("e0");
  expect(isBanned(m, bot)).toBe(false);
  expect(banCooldownUntil(m, bot)).toBe(3);

  const blocked = findOrder(moderation(m, hero), "Ban temporal (spambot)");
  expect(blocked.disabled).toBe(true);
  expect(blocked.hint).toContain("encadenar");
  expect(blocked.apply()).toBe(false);
  expect(hero.action).toBe(true);
  expect(bot.hp).toBe(30);
  expect(m.order).toContain("e0");
  expect(m.intents).toHaveLength(1);

  // Ronda 3: la inmunidad temporal caduca y el ban vuelve a estar disponible.
  m.round = 3;
  restoreBans(m);
  startRound(m);
  expect(banCooldownUntil(m, bot)).toBeNull();
  const again = findOrder(moderation(m, hero), "Ban temporal (spambot)");
  expect(again.disabled).not.toBe(true);
  expect(again.apply()).toBe(true);
  expect(isBanned(m, bot)).toBe(true);
  expect(bot.hp).toBe(30);
  expect(outcome(m)).toBeNull();
});

test("T48: jefes inmunes, actores no válidos y marcadores extraños se resisten sin efectos", () => {
  const hero = party("hero");
  const boss = enemy("e0", "banhammer", 8, 4);
  const dead = enemy("e1", "spambot", 4, 4, { hp: 0, maxHp: 30 });
  const m = match({
    units: [hero, boss, dead],
    intents: [intent("e0", "Baneo masivo", [{ x: 1, y: 1 }], null)],
  });
  const orders = moderation(m, hero);
  expect(orders.filter((order) => order.label.startsWith("Ban temporal"))).toHaveLength(1);
  expect(orders.filter((order) => order.label.startsWith("Borrar mensaje"))).toHaveLength(1);
  for (const order of orders) {
    expect(order.disabled).toBe(true);
    expect(order.hint).toContain("Inmune");
    expect(order.hint).toContain("jefe");
    expect(order.apply()).toBe(false);
  }
  expect(hero.action).toBe(true);
  expect(m.flags).toEqual({});
  expect(boss.hp).toBe(30);
  expect(m.order).toEqual(["hero", "e0", "e1"]);

  // Sin acción, fuera de turno, caído o ajeno las órdenes quedan deshabilitadas.
  const bot = enemy("e2", "spambot", 5, 4);
  const m2 = match({ units: [hero, bot] });
  hero.action = false;
  expect(moderation(m2, hero).every((order) => order.disabled && !order.apply())).toBe(true);
  hero.action = true;
  m2.order = ["e2", "hero"];
  expect(moderation(m2, hero).every((order) => order.disabled && !order.apply())).toBe(true);
  m2.order = ["hero", "e2"];
  hero.hp = 0;
  expect(moderation(m2, hero).every((order) => order.disabled && !order.apply())).toBe(true);
  hero.hp = 40;
  const foreign = party("ajeno");
  expect(moderation(m2, foreign).every((order) => order.disabled && !order.apply())).toBe(true);
  const rival = enemy("e9", "troll", 6, 4);
  expect(moderation(match({ units: [rival, hero] }), rival)).toEqual([]);
  expect(moderation(match({ units: [hero] }), hero)).toEqual([]);

  // Banderas huérfanas o no finitas se limpian sin tocar las ajenas.
  const flags: Record<string, number> = {
    otro: 7,
    [banFlag("fantasma")]: 2,
    [banFlag("hero")]: Number.NaN,
    [banCooldownFlag("fantasma")]: 4,
    [banCooldownFlag("hero")]: 1,
  };
  const m3 = match({ units: [hero], flags });
  restoreBans(m3);
  expect(flags).toEqual({ otro: 7 });
});
