import { expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import type { Stats, TechDef } from "../src/data/types";
import { effect } from "../src/game/tactics/effect";
import type { Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 8,
  aguante: 7,
  velocidad: 10,
  magia: 6,
  precision: 9,
  evasion: 8,
  defMagica: 5,
};

function unit(key: string, id: string, side: Unit["side"], over: Partial<Unit> = {}): Unit {
  return {
    key,
    id,
    side,
    name: id,
    level: 1,
    hp: 50,
    maxHp: 100,
    mp: 10,
    maxMp: 10,
    stats: { ...STATS },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    x: 0,
    y: 0,
    ...over,
  };
}

function snapshot(u: Unit): string {
  return JSON.stringify(u);
}

test("T41: Atacar sin técnica devuelve PV enteros según fuerza y defensa", () => {
  const actor = unit("novato", "novato", "party");
  const target = unit("e0", "troll", "enemy", {
    maxHp: 200,
    stats: { ...STATS, aguante: 12 },
  });
  const before = [snapshot(actor), snapshot(target)];
  const expected = Math.max(1, Math.round((8 * 2 + 1 * 1.5) * (60 / (60 + 12 * 1.5))));
  const value = effect(actor, target, null);
  expect(value).toBe(expected);
  expect(Number.isInteger(value)).toBe(true);
  expect(value).toBeGreaterThan(0);
  expect([snapshot(actor), snapshot(target)]).toEqual(before);
});

test("T41: Rayo Quote aplica magia, mitigación mágica y debilidad/resistencia/absorción", () => {
  const actor = unit("novato", "novato", "party");
  const rayo = techDef("rayo-quote");
  if (!rayo) throw new Error("Falta Rayo Quote");
  const weak = unit("e0", "spambot", "enemy", { stats: { ...STATS, defMagica: 9 } });
  const neutral = unit("e1", "troll", "enemy", { stats: { ...STATS, defMagica: 9 } });
  const resist = unit("e2", "captcha", "enemy", { stats: { ...STATS, defMagica: 9 } });
  const absorbed = unit("e3", "flamer", "enemy", { stats: { ...STATS, defMagica: 9 } });

  const raw = (6 * 2.2 + 1 * 1.5) * rayo.power * (60 / (60 + 9 * 1.5));
  const base = Math.max(1, Math.round(raw));
  expect(effect(actor, neutral, rayo)).toBe(base);
  expect(effect(actor, weak, rayo)).toBe(Math.max(1, Math.round(raw * 2)));
  expect(effect(actor, resist, rayo)).toBe(Math.max(1, Math.round(raw * 0.5)));
  const fire: TechDef = { ...rayo, id: "fuego", element: "fuego" };
  expect(effect(actor, absorbed, fire)).toBe(base);
  for (const target of [weak, neutral, resist, absorbed]) {
    expect(effect(actor, target, rayo)).toBeGreaterThan(0);
  }
});

test("T41: los combos usan bestStats (máximo y bonificación por acompañante)", () => {
  const novato = unit("novato", "novato", "party");
  const tute = unit("tute07011988", "tute07011988", "party", {
    stats: { ...STATS, fuerza: 12, magia: 3 },
    level: 3,
  });
  const target = unit("e0", "troll", "enemy", { maxHp: 200 });
  const bump = techDef("bump");
  if (!bump) throw new Error("Falta Bump");
  const solo = effect(novato, target, bump);
  const combo = effect(novato, target, bump, [tute]);
  expect(combo).toBeGreaterThan(solo);
  const expected = Math.round(
    (Math.round(12 * 1.15) * 2 + 2 * 1.5) * bump.power * (60 / (60 + 7 * 1.5)),
  );
  expect(combo).toBe(expected);
});

test("T41: curación y revive devuelven PV enteros; guardia porcentaje positivo", () => {
  const don = unit("don_verde", "don_verde", "party", {
    stats: { ...STATS, magia: 10 },
    maxHp: 70,
  });
  const ally = unit("novato", "novato", "party", { maxHp: 80 });
  const cura = techDef("cafe-para-todos");
  const ahorro = techDef("ahorro");
  const desbaneo = techDef("desbaneo");
  if (!cura || !ahorro || !desbaneo) throw new Error("Faltan técnicas de apoyo");

  const heal = Math.round((10 * 2 + 1 * 3 + 20) * cura.power);
  expect(effect(don, ally, cura)).toBe(heal);
  expect(Number.isInteger(effect(don, ally, cura))).toBe(true);
  expect(effect(don, ally, cura)).toBe(effect(don, ally, cura));
  expect(effect(don, ally, desbaneo)).toBe(Math.round(ally.maxHp * desbaneo.power));
  expect(effect(don, ally, ahorro)).toBeCloseTo(30, 6);

  const huge: TechDef = { ...ahorro, power: 5 };
  expect(effect(don, ally, huge)).toBeLessThanOrEqual(60);
  expect(effect(don, ally, null)).toBeGreaterThan(0);
});
