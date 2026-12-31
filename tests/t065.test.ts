import { expect, test } from "bun:test";
import { memberName } from "../src/data/party";
import { comboTechs, techDef } from "../src/data/techs";
import type { Stats, TechDef } from "../src/data/types";
import { measureText } from "../src/engine/gfx";
import { comboLabel } from "../src/game/tactics/combo-label";
import { comboReady } from "../src/game/tactics/reserve";
import type { Board, Match, Unit } from "../src/game/tactics/types";

const MAX_WIDTH = 232;

const board: Board = { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" };

const stats: Stats = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 5,
  precision: 5,
  evasion: 5,
  defMagica: 5,
};

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: safeName(key),
    level: 10,
    x: 0,
    y: 0,
    hp: 20,
    maxHp: 20,
    mp: 20,
    maxMp: 20,
    stats,
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function safeName(id: string): string {
  try {
    return memberName(id);
  } catch {
    return id;
  }
}

function at(units: Unit[], index: number): Unit {
  const found = units[index];
  if (!found) throw new Error(`Falta la unidad ${index}`);
  return found;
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

function tech(id: string): TechDef {
  const def = techDef(id);
  if (!def) throw new Error(`Falta la técnica ${id}`);
  return def;
}

function comboSetup(id: string): { m: Match; units: Unit[]; tech: TechDef } {
  const def = tech(id);
  const units = def.users.map((userId) => unit(userId));
  for (const partner of units.slice(1)) {
    partner.action = false;
    partner.reserved = true;
  }
  return { m: match(units), units, tech: def };
}

test("T65: un combo listo muestra pareja, coste por participante, total y acciones", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");
  const before = JSON.stringify(m);

  const label = comboLabel(m, at(units, 0), hucha, true);

  expect(label).toContain("Novato+tute07011988");
  expect(label).toContain("3");
  expect(label).toContain("PM");
  expect(label).toContain("c/u");
  expect(label).toContain("6");
  expect(label).toContain("2");
  expect(label).toMatch(/acc/);
  expect(measureText(label)).toBeLessThanOrEqual(MAX_WIDTH);
  expect(JSON.stringify(m)).toBe(before);
});

test("T65: un combo triple cuenta tres participantes y conserva el ancho máximo", () => {
  const { m, units, tech: delta } = comboSetup("delta-mv");

  const label = comboLabel(m, at(units, 0), delta, true);

  expect(label).toContain("Novato+STILES+tute07011988");
  expect(label).toContain("24PM");
  expect(label).toContain("3");
  expect(label).toContain("PM");
  expect(measureText(label)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: todos los combos caben a 232 px y los bloqueos también", () => {
  for (const def of comboTechs()) {
    const { m, units } = comboSetup(def.id);
    const actor = at(units, 0);
    expect(measureText(comboLabel(m, actor, def, true))).toBeLessThanOrEqual(MAX_WIDTH);
    expect(measureText(comboLabel(m, actor, def, false))).toBeLessThanOrEqual(MAX_WIDTH);

    actor.mp = 0;
    actor.action = false;
    expect(measureText(comboLabel(m, actor, def, false))).toBeLessThanOrEqual(MAX_WIDTH);
  }
});

test("T65: faltan PM propios o del compañero reservado", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");
  const actor = at(units, 0);
  const partner = at(units, 1);

  actor.mp = hucha.mp - 1;
  const mine = comboLabel(m, actor, hucha, true);
  expect(mine).toContain("PM");
  expect(mine).toMatch(/faltan|sin/);
  expect(mine).not.toContain("c/u");
  expect(measureText(mine)).toBeLessThanOrEqual(MAX_WIDTH);

  actor.mp = 20;
  partner.mp = hucha.mp - 1;
  const partnerLabel = comboLabel(m, actor, hucha, true);
  expect(partnerLabel).toContain("PM");
  expect(partnerLabel).toMatch(/faltan|sin/);
  expect(measureText(partnerLabel)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: sin acción disponible se indica con texto y la reserva no se confunde con gasto", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");
  const actor = at(units, 0);
  const partner = at(units, 1);

  expect(partner.action).toBe(false);
  expect(partner.reserved).toBe(true);
  const ready = comboLabel(m, actor, hucha, true);
  expect(ready).toContain("PM");
  expect(ready).not.toContain("acción");

  actor.action = false;
  const actorSpent = comboLabel(m, actor, hucha, true);
  expect(actorSpent).toContain("acción");
  expect(measureText(actorSpent)).toBeLessThanOrEqual(MAX_WIDTH);

  const free = comboSetup("hucha-electrica");
  const freeActor = at(free.units, 0);
  const freePartner = at(free.units, 1);
  freeActor.action = true;
  freePartner.action = false;
  freePartner.reserved = false;
  const partnerSpent = comboLabel(free.m, freeActor, free.tech, true);
  expect(partnerSpent).toContain("acción");
  expect(measureText(partnerSpent)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: fuera de alcance se indica sin depender del color", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");

  const label = comboLabel(m, at(units, 0), hucha, false);

  expect(label).toContain("alcance");
  expect(label).toContain("Novato+tute07011988");
  expect(measureText(label)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: varios bloqueos juntos caben y mencionan PM, alcance y acción", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");
  const actor = at(units, 0);
  actor.mp = 0;
  actor.action = false;

  const label = comboLabel(m, actor, hucha, false);

  expect(label).toContain("PM");
  expect(label).toContain("alcance");
  expect(label).toContain("acción");
  expect(measureText(label)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: compañero caído o ausente bloquea el combo y respeta el ancho", () => {
  const fallen = comboSetup("hucha-electrica");
  const fallenActor = at(fallen.units, 0);
  const fallenPartner = at(fallen.units, 1);
  fallenPartner.hp = 0;
  const fallenLabel = comboLabel(fallen.m, fallenActor, fallen.tech, true);
  expect(fallenLabel).toContain("KO");
  expect(measureText(fallenLabel)).toBeLessThanOrEqual(MAX_WIDTH);

  const absent = comboSetup("hucha-electrica");
  const absentActor = at(absent.units, 0);
  absent.m.units = [absentActor];
  const absentLabel = comboLabel(absent.m, absentActor, absent.tech, true);
  expect(absentLabel).toMatch(/falta|incompleto/);
  expect(measureText(absentLabel)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: usa el nombre actual del héroe y admite nombres largos sin pasar de 232 px", () => {
  const custom = comboSetup("hucha-electrica");
  const customActor = { ...at(custom.units, 0), name: "NombreLargo12" };
  custom.units[0] = customActor;
  custom.m.units = custom.units;
  const customLabel = comboLabel(custom.m, customActor, custom.tech, true);
  expect(customLabel).toContain("NombreLargo12");
  expect(customLabel).toContain("tute07011988");
  expect(customLabel).toContain("PM");
  expect(measureText(customLabel)).toBeLessThanOrEqual(MAX_WIDTH);

  const long = comboSetup("hucha-electrica");
  const longActor = { ...at(long.units, 0), name: "NombreLargo12" };
  const longPartner = { ...at(long.units, 1), name: "CompañeroExtraLargo" };
  long.units[0] = longActor;
  long.units[1] = longPartner;
  long.m.units = long.units;
  const longLabel = comboLabel(long.m, longActor, long.tech, true);
  expect(longLabel).toContain("NombreLargo12");
  expect(longLabel).toContain("PM");
  expect(measureText(longLabel)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: sin reserva bloquea el combo aunque el compañero conserve la acción", () => {
  const { m, units, tech: hucha } = comboSetup("hucha-electrica");
  const actor = at(units, 0);
  const partner = at(units, 1);

  partner.action = true;
  partner.reserved = false;
  const free = comboLabel(m, actor, hucha, true);
  expect(free).toContain("reserva");
  expect(free).not.toMatch(/\d+\s*PM/);
  expect(measureText(free)).toBeLessThanOrEqual(MAX_WIDTH);

  partner.action = false;
  const spent = comboLabel(m, actor, hucha, true);
  expect(spent).toContain("reserva");
  expect(spent).toContain("acción");
  expect(spent).not.toMatch(/\d+\s*PM/);
  expect(measureText(spent)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: nivel insuficiente del actor o del compañero bloquea el coste", () => {
  const actorLow = comboSetup("hucha-electrica");
  const actorLowUnit = at(actorLow.units, 0);
  actorLowUnit.level = actorLow.tech.minLevel - 1;
  const actorLowLabel = comboLabel(actorLow.m, actorLowUnit, actorLow.tech, true);
  expect(actorLowLabel).toContain(`nivel ${actorLow.tech.minLevel}`);
  expect(actorLowLabel).not.toMatch(/\d+\s*PM/);
  expect(measureText(actorLowLabel)).toBeLessThanOrEqual(MAX_WIDTH);

  const partnerLow = comboSetup("delta-mv");
  const partnerLowActor = at(partnerLow.units, 0);
  const partnerLowUnit = at(partnerLow.units, 1);
  partnerLowUnit.level = partnerLow.tech.minLevel - 1;
  const partnerLowLabel = comboLabel(partnerLow.m, partnerLowActor, partnerLow.tech, true);
  expect(partnerLowLabel).toContain(`nivel ${partnerLow.tech.minLevel}`);
  expect(partnerLowLabel).not.toMatch(/\d+\s*PM/);
  expect(measureText(partnerLowLabel)).toBeLessThanOrEqual(MAX_WIDTH);
});

test("T65: la etiqueta solo muestra coste cuando comboReady permite lanzarlo", () => {
  for (const def of comboTechs()) {
    const { m, units } = comboSetup(def.id);
    const actor = at(units, 0);
    const partner = at(units, 1);

    expect(comboReady(m, actor, def)).toBe(true);
    expect(comboLabel(m, actor, def, true)).toMatch(/\d+\s*PM/);

    partner.reserved = false;
    partner.action = true;
    expect(comboReady(m, actor, def)).toBe(false);
    const unreserved = comboLabel(m, actor, def, true);
    expect(unreserved).toContain("reserva");
    expect(unreserved).not.toMatch(/\d+\s*PM/);
    expect(measureText(unreserved)).toBeLessThanOrEqual(MAX_WIDTH);

    partner.reserved = true;
    partner.level = def.minLevel - 1;
    expect(comboReady(m, actor, def)).toBe(false);
    const lowLevel = comboLabel(m, actor, def, true);
    expect(lowLevel).toContain(`nivel ${def.minLevel}`);
    expect(lowLevel).not.toMatch(/\d+\s*PM/);
    expect(measureText(lowLevel)).toBeLessThanOrEqual(MAX_WIDTH);
  }
});
