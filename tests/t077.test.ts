import { describe, expect, test } from "bun:test";
import {
  ACTION_FAMILIES,
  observe,
  PREDICT_HISTORY_FLAG,
  predict,
} from "../src/game/tactics/predict";
import type { Match } from "../src/game/tactics/types";

function match(flags: Record<string, number> = {}): Match {
  return {
    board: {
      left: 0,
      top: 0,
      width: 16,
      height: 9,
      terrain: () => "floor",
    },
    units: [],
    devices: [],
    intents: [],
    round: 1,
    order: [],
    log: ["inicio"],
    flags: { ...flags },
  };
}

function snapshot(m: Match) {
  return {
    board: { ...m.board },
    units: m.units,
    devices: m.devices,
    intents: m.intents,
    round: m.round,
    order: [...m.order],
    log: [...m.log],
    flags: { ...m.flags },
  };
}

describe("T77 predicción de repeticiones de la IA Suprema", () => {
  test("sin historial o con una sola acción no anuncia contramedida", () => {
    const m = match();
    expect(predict(m)).toBeNull();
    for (const family of ACTION_FAMILIES) {
      const one = match();
      observe(one, family);
      expect(predict(one)).toBeNull();
    }
  });

  test("repetir la misma familia anuncia su contramedida temporal", () => {
    for (const family of ACTION_FAMILIES) {
      const m = match();
      observe(m, "apoyo");
      observe(m, family);
      observe(m, family);
      expect(predict(m)).toBe(family);
    }
  });

  test("alternar familias evita la respuesta aunque se repita el ciclo", () => {
    const m = match();
    for (const family of ["golpe", "magia", "apoyo", "golpe", "magia", "apoyo", "golpe"]) {
      observe(m, family);
      expect(predict(m)).toBeNull();
    }
    // También al revés y con dos familias alternas.
    const pair = match();
    for (const family of ["magia", "golpe", "magia", "golpe", "magia"]) {
      observe(pair, family);
      expect(predict(pair)).toBeNull();
    }
  });

  test("cambiar de técnica retira la contramedida y solo queda una familia a la vez", () => {
    const m = match();
    observe(m, "golpe");
    observe(m, "golpe");
    expect(predict(m)).toBe("golpe");

    observe(m, "magia");
    expect(predict(m)).toBeNull();

    observe(m, "magia");
    expect(predict(m)).toBe("magia");
    expect(ACTION_FAMILIES.filter((family) => family === predict(m))).toHaveLength(1);
  });

  test("el jefe olvida el patrón viejo tras acciones distintas", () => {
    const m = match();
    observe(m, "golpe");
    observe(m, "golpe");
    expect(predict(m)).toBe("golpe");
    for (const family of ["magia", "apoyo", "magia", "apoyo", "magia"]) {
      observe(m, family);
      expect(predict(m)).toBeNull();
    }
    // Una sola acción final no reactiva el patrón antiguo.
    observe(m, "golpe");
    expect(predict(m)).toBeNull();
  });

  test("familias desconocidas no ensucian el historial ni las banderas", () => {
    const m = match({ otro: 7 });
    observe(m, "golpe");
    observe(m, "inventada");
    observe(m, "golpe");
    expect(predict(m)).toBe("golpe");
    expect(m.flags.otro).toBe(7);

    const clean = match();
    observe(clean, "inventada");
    expect(predict(clean)).toBeNull();
    expect(clean.flags).toEqual({});
  });

  test("prever no muta el Match, usa solo flags locales y tolera banderas raras", () => {
    const m = match();
    observe(m, "apoyo");
    observe(m, "apoyo");
    const before = snapshot(m);
    expect(predict(m)).toBe("apoyo");
    expect(snapshot(m)).toEqual(before);
    expect(Object.keys(m.flags)).toEqual([PREDICT_HISTORY_FLAG]);
    expect(typeof m.flags[PREDICT_HISTORY_FLAG]).toBe("number");

    for (const weird of [-3, 0.5, Number.NaN, 3.4, 999999]) {
      const strange = match({ [PREDICT_HISTORY_FLAG]: weird });
      expect(() => predict(strange)).not.toThrow();
    }
    const zeroCode = match({ [PREDICT_HISTORY_FLAG]: 0b11111100 });
    expect(predict(zeroCode)).toBeNull();
    observe(zeroCode, "golpe");
    expect(Number.isInteger(zeroCode.flags[PREDICT_HISTORY_FLAG])).toBe(true);
  });

  test("mismo resultado con la misma secuencia y sin tocar rondas ni orden", () => {
    const sequence = ["golpe", "golpe", "apoyo", "apoyo", "apoyo", "magia", "magia"];
    const a = match();
    a.round = 3;
    a.order = ["e0", "novato"];
    const clone = snapshot(a);
    for (const family of sequence) observe(a, family);
    expect(predict(a)).toBe("magia");
    expect(a.round).toBe(3);
    expect(a.order).toEqual(["e0", "novato"]);
    expect(a.log).toEqual(["inicio"]);
    expect(a.board).toEqual(clone.board);
    expect(a.units).toEqual(clone.units);

    const b = match();
    for (const family of sequence) observe(b, family);
    expect(predict(b)).toBe(predict(a));
  });
});
