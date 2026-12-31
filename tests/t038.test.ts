import { expect, test } from "bun:test";
import { enemyTurn, expectedHit, plan } from "../src/game/tactics/enemies";
import { seedSmoke } from "../src/game/tactics/smoke";
import type { Intent, Match, Unit } from "../src/game/tactics/types";
import { ballotFlag, contest, pendingFlag } from "../src/game/tactics/vote";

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
  id: string,
  side: Unit["side"],
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  return {
    key,
    id,
    side,
    name: id,
    x,
    y,
    level: 5,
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
    ...extra,
  };
}

function match(units: Unit[], overrides: Partial<Match> = {}): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
    ...overrides,
  };
}

function intent(overrides: Partial<Intent> = {}): Intent {
  return {
    actor: "e0",
    name: "Golpe",
    target: "p1",
    cells: [{ x: 5, y: 4 }],
    damage: 10,
    ...overrides,
  };
}

test("la previsión de movimiento anticipa humo y guardia sin mover al personaje", () => {
  const ally = unit("p1", "novato", "party", 5, 4);
  const enemy = unit("e0", "spambot", "enemy", 2, 4);
  const shot = intent();
  const m = match([ally, enemy], { intents: [shot], flags: { "guard:p1": 20 } });
  seedSmoke(m, [{ x: 4, y: 4 }]);
  expect(expectedHit(m, enemy, shot, ally)).toBe(0);
  const predicted = expectedHit(m, enemy, shot, { ...ally, y: 1 });
  expect(predicted).toBe(8);
  expect(ally.y).toBe(4);
  const before = ally.hp;
  ally.y = 1;
  enemyTurn(m, enemy);
  expect(before - ally.hp).toBe(predicted);
});

test("plan reemplaza intents al inicio de ronda con la IA de cada enemigo vivo", () => {
  const ally = unit("p1", "novato", "party", 5, 4);
  const spambot = unit("e0", "spambot", "enemy", 2, 4);
  const granTroll = unit("e1", "gran-troll", "enemy", 15, 3);
  const banhammer = unit("e2", "banhammer", "enemy", 4, 2);
  const lagvos = unit("e3", "lagvos", "enemy", 8, 8);
  const dead = unit("e4", "troll", "enemy", 1, 1, { hp: 0 });
  const stale = intent({ actor: "e0", name: "Intención vieja" });
  const m = match([ally, spambot, granTroll, banhammer, lagvos, dead], {
    intents: [stale],
    order: ["p1", "e0", "e1", "e2", "e3"],
  });
  const orderBefore = [...m.order];
  const unitsBefore = JSON.stringify(m.units);

  plan(m);

  expect(m.intents.map((i) => i.actor)).toEqual(["e0", "e1", "e2", "e3"]);
  expect(m.intents).not.toContainEqual(stale);
  expect(m.intents.find((i) => i.actor === "e0")?.name).toContain("Controlar pasillo");
  expect(m.intents.find((i) => i.actor === "e1")?.name).toBe("Flame masivo");
  expect(m.intents.find((i) => i.actor === "e2")?.name.startsWith("Votos ")).toBe(true);
  expect(m.intents.find((i) => i.actor === "e3")?.name).toBe("Bucle de 2005");
  expect(m.flags[pendingFlag("p1")]).toBe(2);
  expect(m.order).toEqual(orderBefore);
  expect(JSON.stringify(m.units)).toBe(unitsBefore);
});

test("Lagvos intercala el recuerdo de la ruta con fuego mitigable por el vínculo", () => {
  const ally = unit("p1", "novato", "party", 5, 2);
  const boss = unit("e0", "lagvos", "enemy", 5, 4);
  const m = match([ally, boss], { flags: { timeline: 2 } });
  plan(m);
  expect(m.intents[0]?.name).toBe("Hilo abierto");
  m.round = 2;
  plan(m);
  const fire = m.intents[0];
  if (!fire) throw new Error("Falta la segunda intención");
  expect(fire.name).toBe("Error 500");
  const base = expectedHit(m, boss, fire, ally);
  m.flags["fire-shield"] = 1;
  expect(expectedHit(m, boss, fire, ally)).toBe(Math.round(base * 0.7));
  m.round = 4;
  plan(m);
  expect(m.intents[0]?.name).toBe("Hilo abierto");
});

test("Banhammer alterna votación con plazo y manipula un voto si falta vote-proof", () => {
  const p1 = unit("p1", "novato", "party", 5, 2, { name: "Novato" });
  const p2 = unit("p2", "stiles", "party", 7, 4, { name: "Stiles" });
  const boss = unit("e0", "banhammer", "enemy", 5, 4, { name: "Banhammer" });
  const m = match([p1, p2, boss], { order: ["e0", "p1", "p2"] });

  plan(m);

  const vote = m.intents[0];
  if (!vote) throw new Error("Falta la intención de Banhammer");
  expect(vote.actor).toBe("e0");
  expect(vote.name.startsWith("Votos ")).toBe(true);
  expect(vote.target).toBe("p1");
  expect(vote.name).toContain("plazo ronda 2");
  expect(vote.name).toContain("Votos 2-0");
  expect(m.flags[pendingFlag("p1")]).toBe(2);
  expect(m.flags[ballotFlag("p1", "p2")]).toBe(1);

  m.round = 2;
  plan(m);
  const attack = m.intents[0];
  if (!attack) throw new Error("Falta el ataque de Banhammer");
  expect(attack.actor).toBe("e0");
  expect(attack.name.startsWith("Votos ")).toBe(false);
  expect(attack.damage).toBeGreaterThan(0);
});

test("Banhammer resuelve la sanción en plazo con daño y contest la anula", () => {
  const p1 = unit("p1", "novato", "party", 5, 2, { hp: 80, maxHp: 100, name: "Novato" });
  const p2 = unit("p2", "stiles", "party", 7, 4, { hp: 80, maxHp: 100, name: "Stiles" });
  const boss = unit("e0", "banhammer", "enemy", 5, 4, { hp: 950, maxHp: 950, name: "Banhammer" });
  const m = match([p1, p2, boss], { order: ["e0", "p1", "p2"] });

  plan(m);
  enemyTurn(m, boss);
  expect(p1.hp).toBe(80);
  expect(p2.hp).toBe(80);
  expect(m.flags[pendingFlag("p1")]).toBe(2);

  // En la ronda límite la sanción vence aunque el voto ya no sea la amenaza activa.
  m.round = 2;
  enemyTurn(m, boss);
  expect(p1.hp).toBeLessThan(80);
  expect(p2.hp).toBe(80);
  expect(m.flags[pendingFlag("p1")]).toBeUndefined();
  expect(m.log.at(-1)).toContain("sanción");
  expect(m.log.at(-1)).toContain("Novato");

  // Contest anula la votación pendiente: sin sanción, pero Banhammer sigue atacando.
  const q1 = unit("q1", "novato", "party", 5, 2, { hp: 80, maxHp: 100, name: "Novato" });
  const q2 = unit("q2", "stiles", "party", 7, 4, { hp: 80, maxHp: 100, name: "Stiles" });
  const other = unit("e1", "banhammer", "enemy", 5, 4, { hp: 950, maxHp: 950, name: "Banhammer" });
  const contested = match([q1, q2, other], { order: ["e1", "q1", "q2"] });
  plan(contested);
  expect(contest(contested, q2)).toBe(true);
  expect(contested.flags[pendingFlag("q1")]).toBeUndefined();
  expect(contested.intents).toEqual([]);
  contested.round = 2;
  contested.log = [];
  enemyTurn(contested, other);
  expect(q1.hp).toBe(80);
  expect(q2.hp).toBe(80);
  expect(contested.log).toEqual([]);

  plan(contested);
  const attack = contested.intents[0];
  if (!attack) throw new Error("Falta el ataque tras contestar");
  expect(attack.name.startsWith("Votos ")).toBe(false);
  expect(attack.damage).toBeGreaterThan(0);
  enemyTurn(contested, other);
  expect(q1.hp < 80 || q2.hp < 80).toBe(true);
});

test("con vote-proof no se manipula el voto y el ataque propio mantiene a Banhammer activo", () => {
  const p1 = unit("p1", "novato", "party", 5, 2, { hp: 80, maxHp: 100, name: "Novato" });
  const p2 = unit("p2", "stiles", "party", 7, 4, { hp: 80, maxHp: 100, name: "Stiles" });
  const boss = unit("e0", "banhammer", "enemy", 5, 4, { hp: 950, maxHp: 950, name: "Banhammer" });
  const m = match([p1, p2, boss], {
    flags: { "vote-proof": 1 },
    order: ["e0", "p1", "p2"],
  });

  plan(m);
  const vote = m.intents[0];
  if (!vote) throw new Error("Falta la votación de Banhammer");
  expect(vote.name).toContain("Votos 1-1");
  expect(m.flags[pendingFlag("p1")]).toBe(2);
  expect(m.flags[ballotFlag("p1", "p2")]).toBeUndefined();

  enemyTurn(m, boss);
  m.round = 2;
  enemyTurn(m, boss);
  expect(p1.hp).toBe(80);
  expect(p2.hp).toBe(80);
  expect(m.flags[pendingFlag("p1")]).toBeUndefined();
  expect(m.log.at(-1)).toContain("no prospera");

  m.log = [];
  plan(m);
  const attack = m.intents[0];
  if (!attack) throw new Error("Falta el ataque de Banhammer");
  expect(attack.name.startsWith("Votos ")).toBe(false);
  expect(attack.damage).toBeGreaterThan(0);
  enemyTurn(m, boss);
  expect(p1.hp < 80 || p2.hp < 80).toBe(true);
});

test("plan aplica la conducta de Troll normal y es determinista", () => {
  const ally = unit("p1", "novato", "party", 5, 4, { hp: 50 });
  const buddy = unit("p2", "stiles", "party", 6, 4, { hp: 50 });
  const lonely = unit("p3", "tute07011988", "party", 12, 4, { hp: 50 });
  const troll = unit("e0", "troll", "enemy", 2, 4);
  const m = match([ally, buddy, lonely, troll]);

  plan(m);
  const first = m.intents;
  plan(m);

  expect(m.intents).toEqual(first);
  expect(m.intents).toHaveLength(1);
  expect(m.intents[0]?.name.startsWith("Aislar: ")).toBe(true);
  expect(m.intents[0]?.target).toBe("p3");
  expect(m.intents[0]?.cells).toEqual([{ x: 12, y: 4 }]);
});

test("enemyTurn resuelve un golpe dirigido, retira la amenaza y no toca order", () => {
  const enemy = unit("e0", "troll", "enemy", 2, 4);
  const target = unit("p1", "novato", "party", 5, 4, { hp: 50 });
  const other = unit("p2", "stiles", "party", 6, 4, { hp: 50 });
  const otherIntent = intent({
    actor: "e9",
    name: "Otra",
    target: "p2",
    cells: [{ x: 6, y: 4 }],
    damage: 3,
  });
  const hit = intent({ target: "p1", cells: [{ x: 5, y: 4 }], damage: 12 });
  const m = match([enemy, target, other], {
    intents: [hit, otherIntent],
    order: ["e0", "p1", "p2"],
  });
  const orderBefore = [...m.order];

  enemyTurn(m, enemy);

  expect(target.hp).toBe(38);
  expect(other.hp).toBe(50);
  expect(m.intents).toEqual([otherIntent]);
  expect(m.order).toEqual(orderBefore);
  expect(m.order[0]).toBe("e0");
  expect(m.log).toHaveLength(1);
  expect(m.log[0]).toContain("troll");
  expect(m.log[0]).toContain("Golpe");
  expect(m.log[0]).toContain("novato");
  expect(m.log[0]).toContain("12");
});

test("enemyTurn respeta área fija, objetivo caído y esquiva al salir de la zona", () => {
  const enemy = unit("e0", "spambot", "enemy", 2, 4);
  const inside = unit("p1", "novato", "party", 8, 4);
  const outside = unit("p2", "stiles", "party", 11, 4);
  const zone: Intent = {
    actor: "e0",
    name: "Controlar pasillo: Enlace raro",
    target: null,
    cells: [
      { x: 8, y: 4 },
      { x: 9, y: 4 },
    ],
    damage: 9,
  };
  const m = match([enemy, inside, outside], { intents: [zone], order: ["e0", "p1"] });

  enemyTurn(m, enemy);

  expect(inside.hp).toBe(91);
  expect(outside.hp).toBe(100);
  expect(m.intents).toEqual([]);
  expect(m.order).toEqual(["e0", "p1"]);

  // Un dirigido cuyo blanco ya cayó no busca otro objetivo.
  const direct = intent({ target: "p1", cells: [{ x: 8, y: 4 }], damage: 20 });
  const fallen = match([enemy, inside, outside], {
    intents: [{ ...direct, target: "p2", cells: [{ x: 11, y: 4 }] }],
    order: ["e0", "p1", "p2"],
  });
  outside.hp = 0;
  enemyTurn(fallen, enemy);
  expect(inside.hp).toBe(91);
  expect(fallen.intents).toEqual([]);
  expect(fallen.log.at(-1)).toContain("sin objetivos");
});

test("enemyTurn aplica trollDamage, protección contra fuego y guardia porcentual", () => {
  const boss = unit("e0", "gran-troll", "enemy", 15, 3, { steps: 4 });
  const ally = unit("p1", "novato", "party", 15, 7, { hp: 100 });
  const power = { id: "power", kind: "power" as const, x: 12, y: 7, on: true };
  const flame: Intent = {
    actor: "e0",
    name: "Flame masivo",
    target: null,
    cells: [{ x: 15, y: 7 }],
    damage: 20,
  };
  const m = match([boss, ally], {
    devices: [power],
    intents: [flame],
    flags: { "fire-shield": 1, "guard:p1": 50 },
    order: ["e0", "p1"],
  });

  enemyTurn(m, boss);

  // 20 con corriente, -30% de escudo de fuego y -50% de guardia = 7.
  expect(ally.hp).toBe(93);
  expect(m.intents).toEqual([]);
  expect(m.order).toEqual(["e0", "p1"]);
  expect(m.log[0]).toContain("Flame masivo");

  // Con la fila apagada, trollDamage reduce a la mitad antes de las demás defensas.
  ally.hp = 100;
  power.on = false;
  m.intents = [{ ...flame }];
  m.flags = {};
  enemyTurn(m, boss);
  expect(ally.hp).toBe(90);

  // El escudo de fuego no reduce un golpe físico ni un ataque de otro elemento.
  ally.hp = 100;
  m.flags = { "fire-shield": 1 };
  m.intents = [
    intent({ name: "Zasca gigante", target: "p1", cells: [{ x: 15, y: 7 }], damage: 20 }),
  ];
  enemyTurn(m, boss);
  expect(ally.hp).toBe(80);

  // Un ataque de fuego de un enemigo normal sí se reduce con el escudo.
  const flamer = unit("e1", "flamer", "enemy", 2, 4, { steps: 4 });
  const target = unit("p2", "stiles", "party", 10, 4, { hp: 100 });
  const fire = match([flamer, target], {
    flags: { "fire-shield": 1 },
    intents: [
      intent({
        actor: "e1",
        name: "Hilo en llamas",
        target: "p2",
        cells: [{ x: 10, y: 4 }],
        damage: 20,
      }),
    ],
    order: ["e1", "p2"],
  });
  enemyTurn(fire, flamer);
  expect(target.hp).toBe(86);
});

test("enemyTurn hace perseguir a los no jefes y deja quietos a los jefes", () => {
  const ally = unit("p1", "novato", "party", 5, 4);
  const melee = unit("e0", "clon", "enemy", 2, 4);
  const m = match([ally, melee], {
    intents: [intent({ name: "Copia y pega", target: "p1", cells: [{ x: 5, y: 4 }], damage: 1 })],
    order: ["e0", "p1"],
  });

  enemyTurn(m, melee);

  expect(melee.x).toBeGreaterThan(2);
  expect(melee.x).toBeLessThan(5);
  expect(melee.steps).toBeLessThan(4);
  expect(m.order).toEqual(["e0", "p1"]);

  const boss = unit("e1", "gran-troll", "enemy", 15, 3, { steps: 4 });
  const far = unit("p2", "stiles", "party", 12, 3, { hp: 100 });
  const bossMatch = match([boss, far], {
    intents: [
      intent({
        actor: "e1",
        name: "Zasca gigante",
        target: "p2",
        cells: [{ x: 12, y: 3 }],
        damage: 5,
      }),
    ],
    order: ["e1", "p2"],
  });
  enemyTurn(bossMatch, boss);
  expect(boss.x).toBe(15);
  expect(boss.y).toBe(3);
  expect(boss.steps).toBe(4);
  expect(far.hp).toBe(95);
});

test("un rival rodeado o sin amenaza termina su turno sin bloquear ni tocar order", () => {
  const enemy = unit("e0", "clon", "enemy", 4, 4, { steps: 4 });
  const around = [
    unit("p1", "novato", "party", 3, 4),
    unit("p2", "stiles", "party", 5, 4),
    unit("p3", "tute07011988", "party", 4, 3),
    unit("p4", "mystee", "party", 4, 5),
  ];
  const m = match([enemy, ...around], { order: ["e0", "p1", "p2", "p3", "p4"] });
  const before = JSON.stringify({ units: m.units, intents: m.intents, order: m.order });

  enemyTurn(m, enemy);

  expect(enemy.x).toBe(4);
  expect(enemy.y).toBe(4);
  expect(enemy.steps).toBe(4);
  expect(JSON.stringify({ units: m.units, intents: m.intents, order: m.order })).toBe(before);
  expect(m.log).toEqual([]);

  m.intents = [intent({ actor: "e0", target: "p9", cells: [], damage: 8 })];
  const orderBefore = [...m.order];
  enemyTurn(m, enemy);
  expect(m.intents).toEqual([]);
  expect(m.order).toEqual(orderBefore);
  expect(m.log).toHaveLength(1);
});
