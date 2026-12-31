import { describe, expect, test } from "bun:test";
import type { Stats } from "../src/data/types";
import { techDef } from "../src/data/techs";
import { attacks } from "../src/game/tactics/actions";
import { comboLabel } from "../src/game/tactics/combo-label";
import { effect } from "../src/game/tactics/effect";
import { forecast } from "../src/game/tactics/forecast";
import { observe, predict } from "../src/game/tactics/predict";
import { interruptedKey } from "../src/game/tactics/speaker";
import { clearSmoke, seedSmoke } from "../src/game/tactics/smoke";
import { specFlag } from "../src/game/tactics/spec";
import type { Board, Intent, Match, Order, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 12,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 9,
  evasion: 8,
  defMagica: 8,
};

function board(terrain: Board["terrain"] = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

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
    level: 4,
    hp: 100,
    maxHp: 100,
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

function match(
  units: Unit[],
  over: Partial<Match> = {},
  terrain: Board["terrain"] = () => "floor",
): Match {
  return {
    board: board(terrain),
    units,
    devices: [],
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
    ...over,
  };
}

function tech(id: string) {
  const t = techDef(id);
  if (!t) throw new Error(`Falta la técnica ${id}`);
  return t;
}

function snapshot(m: Match): string {
  return JSON.stringify(m);
}

function findByLabel(orders: Order[], text: string): Order {
  const found = orders.find((o) => o.label.includes(text));
  if (!found)
    throw new Error(`No hay orden con «${text}»: ${orders.map((o) => o.label).join(" | ")}`);
  return found;
}

function coverTerrain(p: { x: number; y: number }): "floor" | "table" {
  return p.x === 3 && p.y === 4 ? "table" : "floor";
}

function huchaSetup() {
  const novato = unit("novato", "novato", "party", 5, 4, {
    name: "Novato",
    level: 4,
    mp: 10,
    action: false,
    reserved: true,
  });
  const tute = unit("tute07011988", "tute07011988", "party", 4, 5, {
    name: "tute07011988",
    level: 4,
    mp: 10,
  });
  const troll = unit("e0", "gran-troll", "enemy", 5, 5, {
    name: "Gran Troll",
    level: 6,
    hp: 500,
    maxHp: 500,
  });
  const m = match([tute, novato, troll], { order: ["tute07011988", "novato", "e0"] });
  return { m, novato, tute, troll };
}

describe("T43 Hucha Eléctrica como técnica coordinada", () => {
  test("previsualiza coste por participante, foco y daño sin mutar el encuentro", () => {
    const { m, tute, troll } = huchaSetup();
    const hucha = tech("hucha-electrica");
    const before = snapshot(m);
    const orders = attacks(m, tute);
    expect(snapshot(m)).toBe(before);

    const enemies = orders.filter(
      (o) =>
        o.label.includes("Hucha Eléctrica") && o.focus?.x === troll.x && o.focus?.y === troll.y,
    );
    expect(enemies).toHaveLength(1);
    const order = enemies[0];
    if (!order) throw new Error("Falta la orden de Hucha Eléctrica");
    expect(order.disabled).toBeFalsy();
    const label = comboLabel(m, tute, hucha, true);
    expect(order.label).toContain("Hucha Eléctrica");
    expect(order.label).toContain(label);
    expect(order.hint).toContain(label);
    expect(order.hint).toMatch(/3\s*PM/i);
    expect(order.hint).toContain("Rango 2");
    expect(order.hint).toMatch(/Daño \d+/);
    expect(order.hint).not.toContain("Riesgo aliado");
    expect(order.focus).toEqual({ x: troll.x, y: troll.y });
    expect(order.focus).not.toBe(troll);
  });

  test("sin reserva del compañero la orden está deshabilitada y apply no muta nada", () => {
    const { m, novato, tute, troll } = huchaSetup();
    novato.reserved = false;
    novato.action = true;
    const orders = attacks(m, tute);
    const order = findByLabel(
      orders.filter((o) => o.focus?.x === troll.x && o.focus?.y === troll.y),
      "Hucha Eléctrica",
    );
    expect(order.disabled).toBe(true);
    expect(order.hint).toMatch(/reservar/i);
    const before = snapshot(m);
    expect(order.apply()).toBe(false);
    expect(snapshot(m)).toBe(before);
  });

  test("la pareja paga una vez por miembro, pierde sus acciones y supera a dos ataques individuales", () => {
    const { m, novato, tute, troll } = huchaSetup();
    const huchaOrder = findByLabel(
      attacks(m, tute).filter((o) => o.focus?.x === troll.x && o.focus?.y === troll.y),
      "Hucha Eléctrica",
    );
    expect(huchaOrder.apply()).toBe(true);
    expect(novato.mp).toBe(7);
    expect(tute.mp).toBe(7);
    expect(novato.action).toBe(false);
    expect(tute.action).toBe(false);
    expect(novato.reserved).toBe(false);
    const huchaDamage = 500 - troll.hp;
    expect(huchaDamage).toBeGreaterThan(0);
    expect(m.flags["quote:round"]).toBeUndefined();

    const novato2 = unit("novato", "novato", "party", 5, 4, { name: "Novato" });
    const tute2 = unit("tute07011988", "tute07011988", "party", 4, 5, {
      name: "tute07011988",
    });
    const troll2 = unit("e0", "gran-troll", "enemy", 5, 5, {
      name: "Gran Troll",
      level: 6,
      hp: 500,
      maxHp: 500,
    });
    const m2 = match([novato2, tute2, troll2], { order: ["novato", "tute07011988", "e0"] });
    const bump = findByLabel(
      attacks(m2, novato2).filter((o) => o.focus?.x === troll2.x && o.focus?.y === troll2.y),
      "Bump",
    );
    expect(bump.apply()).toBe(true);
    m2.order = ["tute07011988", "novato", "e0"];
    const huchazo = findByLabel(
      attacks(m2, tute2).filter((o) => o.focus?.x === troll2.x && o.focus?.y === troll2.y),
      "Huchazo",
    );
    expect(huchazo.apply()).toBe(true);
    const separateDamage = 500 - troll2.hp;
    expect(huchaDamage).toBeGreaterThan(separateDamage);
  });

  test("Hucha Eléctrica interrumpe Flame del objetivo y lo deja visible en el aviso", () => {
    const { m, tute, troll } = huchaSetup();
    const flame: Intent = {
      actor: troll.key,
      name: "Flame masivo",
      target: null,
      cells: [{ x: 5, y: 5 }],
      damage: 40,
    };
    m.intents = [flame];
    const order = findByLabel(attacks(m, tute), "Hucha Eléctrica");
    expect(order.hint).toContain("Interrumpe Flame");
    expect(order.apply()).toBe(true);
    expect(m.intents).toEqual([]);
    expect(m.flags[interruptedKey(troll.key)]).toBe(1);
  });

  test("doble ataque de Rayo se limita sin corriente y vuelve al restaurar la línea", () => {
    const novato = unit("novato", "novato", "party", 3, 4, { name: "Novato" });
    const foe = unit("e0", "spambot", "enemy", 5, 4, {
      name: "Spambot",
      hp: 100,
      maxHp: 100,
    });
    const strip = { id: "regleta", kind: "power" as const, x: 3, y: 4, on: true };
    const m = match([novato, foe], { devices: [strip] });
    const onHint = findByLabel(attacks(m, novato), "Rayo Quote").hint;
    const amountOn = Math.max(1, effect(novato, foe, tech("rayo-quote")));
    expect(onHint).toContain(forecast(foe, tech("rayo-quote"), amountOn, false));
    strip.on = false;
    const offOrder = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Rayo Quote",
    );
    const half = Math.max(1, Math.round(amountOn * 0.5));
    expect(offOrder.hint).toContain(forecast(foe, tech("rayo-quote"), half, false));
    expect(offOrder.apply()).toBe(true);
    expect(foe.hp).toBe(100 - half);
  });

  test("el humo bloquea los ataques a distancia y no deja cobrar la acción", () => {
    const novato = unit("novato", "novato", "party", 2, 4, { name: "Novato" });
    const foe = unit("e0", "gran-troll", "enemy", 5, 4, {
      name: "Gran Troll",
      hp: 500,
      maxHp: 500,
    });
    const m = match([novato, foe]);
    seedSmoke(m, [{ x: 4, y: 4 }]);
    const order = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Rayo Quote",
    );
    expect(order.disabled).toBe(true);
    expect(order.hint).toMatch(/humo/i);
    expect(order.label).toContain("Rayo Quote");
    const before = snapshot(m);
    expect(order.apply()).toBe(false);
    expect(snapshot(m)).toBe(before);
    expect(novato.action).toBe(true);
    expect(novato.mp).toBe(10);
    clearSmoke(m);
    const clearOrder = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Rayo Quote",
    );
    expect(clearOrder.disabled).toBeFalsy();
    expect(clearOrder.apply()).toBe(true);
  });

  test("IA Suprema predicha avisa y reduce daño al 50% en vista previa y resolución", () => {
    const novato = unit("novato", "novato", "party", 4, 4, { name: "Novato" });
    const foe = unit("e0", "troll", "enemy", 5, 4, {
      name: "Troll",
      hp: 200,
      maxHp: 200,
    });
    const ia = unit("e1", "ia-suprema", "enemy", 10, 4, {
      name: "IA Suprema",
      hp: 500,
      maxHp: 500,
    });
    const m = match([novato, foe, ia], { order: ["novato", "e0", "e1"] });
    observe(m, "golpe");
    observe(m, "golpe");
    expect(predict(m)).toBe("golpe");
    const bump = tech("bump");
    const base = effect(novato, foe, bump);
    const halved = Math.max(1, Math.round(base * 0.5));
    const order = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Bump",
    );
    expect(order.hint).toContain("IA Suprema");
    expect(order.hint).toContain("golpe");
    expect(order.hint).toContain("50%");
    expect(order.hint).toContain(forecast(foe, bump, halved, false));
    const history = m.flags["tactics-predict-history"];
    expect(order.apply()).toBe(true);
    expect(foe.hp).toBe(200 - halved);
    expect(m.flags["tactics-predict-history"]).not.toBe(history);
  });

  test("spoof de la ronda anula la contramedida de la IA y el fallo no registra observación", () => {
    const novato = unit("novato", "novato", "party", 4, 4, { name: "Novato" });
    const foe = unit("e0", "troll", "enemy", 5, 4, {
      name: "Troll",
      hp: 200,
      maxHp: 200,
    });
    const ia = unit("e1", "ia-suprema", "enemy", 10, 4, {
      name: "IA Suprema",
      hp: 500,
      maxHp: 500,
    });
    const m = match([novato, foe, ia], {
      order: ["novato", "e0", "e1"],
      flags: { spoof: 1 },
    });
    observe(m, "golpe");
    observe(m, "golpe");
    const bump = tech("bump");
    const full = effect(novato, foe, bump);
    const order = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Bump",
    );
    expect(order.hint).not.toContain("IA Suprema");
    expect(order.hint).toContain(forecast(foe, bump, full, false));
    expect(order.apply()).toBe(true);
    expect(foe.hp).toBe(200 - full);

    const poor = unit("novato", "novato", "party", 4, 4, { name: "Novato", mp: 0 });
    const foe2 = unit("e0", "troll", "enemy", 5, 4, { name: "Troll", hp: 200, maxHp: 200 });
    const ia2 = unit("e1", "ia-suprema", "enemy", 10, 4, {
      name: "IA Suprema",
      hp: 500,
      maxHp: 500,
    });
    const m2 = match([poor, foe2, ia2], { order: ["novato", "e0", "e1"] });
    observe(m2, "golpe");
    observe(m2, "golpe");
    const history = m2.flags["tactics-predict-history"];
    const blocked = findByLabel(
      attacks(m2, poor).filter((o) => o.focus?.x === foe2.x && o.focus?.y === foe2.y),
      "Rayo Quote",
    );
    expect(blocked.disabled).toBe(true);
    expect(blocked.hint).toMatch(/PM/i);
    expect(blocked.apply()).toBe(false);
    expect(m2.flags["tactics-predict-history"]).toBe(history);
  });

  test("ataque individual ofensivo registra cita, pero el combo no", () => {
    const novato = unit("novato", "novato", "party", 3, 4, { name: "Novato" });
    const foe = unit("e0", "spambot", "enemy", 5, 4, {
      name: "Spambot",
      hp: 100,
      maxHp: 100,
    });
    const m = match([novato, foe]);
    const rayo = findByLabel(attacks(m, novato), "Rayo Quote");
    const predicted = Math.max(1, effect(novato, foe, tech("rayo-quote")));
    expect(rayo.apply()).toBe(true);
    expect(m.flags["quote:round"]).toBe(1);
    expect(m.flags["quote:damage"]).toBe(100 - foe.hp);
    expect(m.flags["quote:damage"]).toBe(predicted);
    expect(m.flags["quote:element"]).toBe(3);

    const { m: m2, tute } = huchaSetup();
    const hucha = findByLabel(attacks(m2, tute), "Hucha Eléctrica");
    expect(hucha.apply()).toBe(true);
    expect(m2.flags["quote:round"]).toBeUndefined();
  });

  test("alcance, objetivo y especialización se previsualizan en la orden", () => {
    const novato = unit("novato", "novato", "party", 2, 4, {
      name: "Novato",
      level: 4,
    });
    const far = unit("e0", "troll", "enemy", 6, 4, {
      name: "Troll",
      hp: 200,
      maxHp: 200,
    });
    const m = match([novato, far], { flags: { [specFlag("novato")]: 1 } });
    const rayo = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === far.x && o.focus?.y === far.y),
      "Rayo Quote",
    );
    // Base 3 + especialización de alcance 1 = 4: a distancia 4 llega.
    expect(rayo.disabled).toBeFalsy();
    expect(rayo.hint).toContain("Rango 3");

    far.x = 7;
    const out = findByLabel(
      attacks(m, novato).filter((o) => o.focus?.x === far.x && o.focus?.y === far.y),
      "Rayo Quote",
    );
    expect(out.disabled).toBe(true);
    expect(out.hint).toContain("Fuera de alcance");
    const before = snapshot(m);
    expect(out.apply()).toBe(false);
    expect(snapshot(m)).toBe(before);
  });

  test("la cobertura reduce el ataque directo y el flanqueo la anula con ventaja", () => {
    const novato = unit("novato", "novato", "party", 2, 4, { name: "Novato" });
    const foe = unit("e0", "troll", "enemy", 4, 4, {
      name: "Troll",
      hp: 200,
      maxHp: 200,
    });
    const m = match([novato, foe], {}, coverTerrain);
    const covered = findByLabel(attacks(m, novato), "Rayo Quote");
    const base = effect(novato, foe, tech("rayo-quote"));
    const reduced = Math.round(base * 0.65);
    expect(covered.hint).toContain(forecast(foe, tech("rayo-quote"), reduced, false));

    const ally = unit("stiles", "stiles", "party", 5, 4, { name: "STILES" });
    novato.x = 3;
    const flankMatch = match([novato, foe, ally], { order: ["novato", "e0", "stiles"] });
    const flankOrder = findByLabel(
      attacks(flankMatch, novato).filter((o) => o.focus?.x === foe.x && o.focus?.y === foe.y),
      "Rayo Quote",
    );
    const boosted = Math.round(base * 1.2);
    expect(flankOrder.hint).toContain(forecast(foe, tech("rayo-quote"), boosted, false));
  });
});
