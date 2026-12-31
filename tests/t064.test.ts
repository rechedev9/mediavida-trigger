import { expect, spyOn, test } from "bun:test";
import { ENEMIES } from "../src/data/enemies";
import { PARTY } from "../src/data/party";
import { comboTechs, techDef } from "../src/data/techs";
import type { Stats, TechDef } from "../src/data/types";
import { measureText } from "../src/engine/gfx";
import { FORECAST_MAX_WIDTH, forecast } from "../src/game/tactics/forecast";
import type { Unit } from "../src/game/tactics/types";

const DUMMY_STATS: Stats = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function unit(id: string, side: "party" | "enemy", hp?: number, maxHp?: number): Unit {
  const name = side === "enemy" ? (ENEMIES[id]?.name ?? id) : id;
  const stats = side === "enemy" ? (ENEMIES[id]?.stats ?? DUMMY_STATS) : DUMMY_STATS;
  const fullHp = maxHp ?? (side === "enemy" ? (ENEMIES[id]?.hp ?? 30) : 80);
  return {
    x: 0,
    y: 0,
    key: id,
    id,
    side,
    name,
    level: 1,
    hp: hp ?? fullHp,
    maxHp: fullHp,
    mp: 10,
    maxMp: 20,
    stats: { ...stats },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
  };
}

function tech(id: string): TechDef {
  const t = techDef(id);
  if (!t) throw new Error(`Técnica desconocida: ${id}`);
  return t;
}

function assertLayout(text: string): string[] {
  const lines = text.split("\n");
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    expect(measureText(line)).toBeLessThanOrEqual(FORECAST_MAX_WIDTH);
    expect(line.length).toBeGreaterThan(0);
  }
  return lines;
}

function assertNoRandomOutcome(text: string): void {
  expect(text).not.toContain("Crítico");
  expect(text).not.toContain("Fallo");
  expect(text.toLowerCase()).not.toContain("crit");
  expect(text.toLowerCase()).not.toContain("fallo");
}

test("T64 daño elemental muestra PV, elemento, coste, rango, daño exacto y afinidad débil", () => {
  const target = unit("spambot", "enemy", 30, 30);
  const text = forecast(target, tech("rayo-quote"), 12, false);
  const [first, second] = assertLayout(text);
  expect(first).toBe("Spambot PV 30/30 Rayo 2PM Rango 3");
  expect(second).toBe("Daño 12 · Débil · Aliados: a salvo");
  assertNoRandomOutcome(text);
});

test("T64 distingue resistencia, absorción y elemento neutro con enemigos reales", () => {
  const resist = forecast(unit("clon", "enemy"), tech("critica-fria"), 9, false);
  expect(resist).toContain("Clon PV 60/60 Hielo 2PM Rango 3");
  expect(resist).toContain("Daño 9 · Resiste · Aliados: a salvo");
  assertLayout(resist);

  const absorb = forecast(unit("flamer", "enemy"), tech("overclock"), 20, false);
  expect(absorb).toContain("Flamer PV 120/120 Fuego 2PM Rango 3");
  expect(absorb).toContain("Daño 20 · Absorbe · Aliados: a salvo");
  assertLayout(absorb);

  const neutral = forecast(unit("troll", "enemy"), tech("rayo-quote"), 7, false);
  expect(neutral).toContain("Troll PV 70/70 Rayo 2PM Rango 3");
  expect(neutral).toContain("Daño 7 · Neutro · Aliados: a salvo");
  assertLayout(neutral);
});

test("T64 el ataque básico sin técnica usa físico, coste 0 y rango 1", () => {
  const target = unit("spambot", "enemy", 30, 30);
  const text = forecast(target, null, 6, false);
  const [first, second] = assertLayout(text);
  expect(first).toBe("Spambot PV 30/30 Físico 0PM Rango 1");
  expect(second).toBe("Daño 6 · Aliados: a salvo");
  expect(second).not.toContain("Débil");
  expect(second).not.toContain("Resiste");
  assertNoRandomOutcome(text);
});

test("T64 curación aliada muestra PV, coste, rango y cantidad positiva exacta", () => {
  const target = unit("Novato", "party", 50, 80);
  const text = forecast(target, tech("cafe-para-todos"), 25, true);
  const [first, second] = assertLayout(text);
  expect(first).toBe("Novato PV 50/80 Sin elem. 3PM Rango 3");
  expect(second).toBe("Cura +25 · Aliados: a salvo");
  expect(text).not.toContain("Daño");
  assertNoRandomOutcome(text);
});

test("T64 avisa del riesgo aliado al apuntar un daño a un aliado y no al apuntar a un enemigo", () => {
  const ally = unit("Novato", "party", 50, 80);
  const risky = forecast(ally, tech("bump"), 11, true);
  expect(risky).toContain("Daño 11");
  expect(risky).toContain("¡Riesgo aliado!");
  expect(risky).toContain("Físico 2PM Rango 1");
  assertLayout(risky);

  const safe = forecast(unit("spambot", "enemy"), tech("bump"), 11, false);
  expect(safe).toContain("Daño 11");
  expect(safe).toContain("Aliados: a salvo");
  expect(safe).not.toContain("Riesgo aliado");
  assertLayout(safe);
});

test("T64 normaliza la magnitud a un entero positivo sin signo negativo", () => {
  const target = unit("spambot", "enemy", 30, 30);
  const positive = forecast(target, tech("rayo-quote"), 12, false);
  expect(forecast(target, tech("rayo-quote"), -12, false)).toBe(positive);
  expect(positive).not.toContain("-12");
  expect(forecast(target, tech("rayo-quote"), 0, false)).toContain("Daño 1");
  expect(forecast(target, tech("rayo-quote"), Number.NaN, false)).toContain("Daño 1");
  assertNoRandomOutcome(positive);
});

test("T64 es determinista: no consume azar, repite salida y no muta sus entradas", () => {
  const target = unit("flamer", "enemy", 44, 44);
  const t = tech("overclock");
  const beforeTarget = JSON.stringify(target);
  const beforeTech = JSON.stringify(t);
  const random = spyOn(Math, "random").mockImplementation(() => {
    throw new Error("forecast no debe consumir azar");
  });
  try {
    const first = forecast(target, t, 19, false);
    const second = forecast(target, t, 19, false);
    expect(second).toBe(first);
    assertLayout(first);
  } finally {
    random.mockRestore();
  }
  expect(JSON.stringify(target)).toBe(beforeTarget);
  expect(JSON.stringify(t)).toBe(beforeTech);
});

test("T64 nombres largos y cifras grandes siguen cabiendo en dos líneas de 232 px", () => {
  const target = unit("spambot", "enemy", 1234, 9999);
  target.name = "Nombre de blanco extraordinariamente largo para la interfaz";
  const text = forecast(target, tech("rayo-quote"), 9999, false);
  const [first, second] = assertLayout(text);
  expect(first).toContain("…");
  expect(first).toContain("PV 1234/9999");
  expect(first).toContain("Rayo 2PM Rango 3");
  expect(second).toContain("Daño 9999");
  expect(second).toContain("Débil");
  expect(second).toContain("Aliados");
});

test("T64 todas las técnicas del juego caben en el límite gfx con cualquier enemigo", () => {
  const ids = new Set<string>();
  for (const member of PARTY) for (const entry of member.techs) ids.add(entry.id);
  for (const combo of comboTechs()) ids.add(combo.id);
  expect(ids.size).toBeGreaterThan(20);

  for (const id of ids) {
    const t = tech(id);
    for (const enemyId of Object.keys(ENEMIES)) {
      const target = unit(enemyId, "enemy");
      const text = forecast(target, t, 9999, false);
      assertLayout(text);
      expect(text).toContain("PV");
      expect(text).toContain(`${t.mp}PM`);
      // El daño/curación exacto no depende de la afinidad ni introduce signos negativos.
      expect(text).not.toMatch(/-\d/);
    }
  }
});
