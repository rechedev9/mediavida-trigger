import { expect, test } from "bun:test";
import { finishTurn, spendAction, spendSteps } from "../src/game/tactics/budget";
import type { Match, Unit } from "../src/game/tactics/types";

function unit(key: string, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 1,
    x: 0,
    y: 0,
    hp: 10,
    maxHp: 10,
    mp: 5,
    maxMp: 5,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
    steps: 4,
    action: true,
    bonus: true,
    reaction: true,
    reserved: false,
    ...overrides,
  };
}

function match(units: Unit[], order = units.map((u) => u.key)): Match {
  return {
    board: { left: 0, top: 0, width: 16, height: 9, terrain: () => "floor" },
    units,
    devices: [],
    intents: [],
    round: 1,
    order,
    log: [],
    flags: {},
  };
}

test("T5: cuatro casillas, atacar entre medias y solo dos pasos después", () => {
  const actor = unit("actor");
  expect(spendSteps(actor, 2)).toBe(true);
  expect(actor.steps).toBe(2);
  expect(spendAction(actor)).toBe(true);
  expect(actor.action).toBe(false);
  expect(spendSteps(actor, 2)).toBe(true);
  expect(actor.steps).toBe(0);
  expect(actor.bonus).toBe(true);
  expect(actor.reaction).toBe(true);
});

test("T5: ni un quinto paso ni un segundo ataque; un rechazo no gasta", () => {
  const actor = unit("actor");
  expect(spendSteps(actor, 4)).toBe(true);
  expect(actor.steps).toBe(0);
  expect(spendSteps(actor, 1)).toBe(false);
  expect(actor.steps).toBe(0);
  expect(spendSteps(actor, 2)).toBe(false);
  expect(actor.steps).toBe(0);

  expect(spendAction(actor)).toBe(true);
  expect(spendAction(actor)).toBe(false);
  expect(actor.action).toBe(false);
});

test("T5: presupuestos inválidos no alteran la unidad", () => {
  const actor = unit("actor");
  for (const n of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(spendSteps(actor, n)).toBe(false);
    expect(actor.steps).toBe(4);
  }
  expect(spendSteps(actor, 3)).toBe(true);
  expect(spendSteps(actor, 2)).toBe(false);
  expect(actor.steps).toBe(1);
  expect(spendSteps(actor, 0)).toBe(true);
  expect(actor.steps).toBe(1);
});

test("T5: sin acción disponible no se consume dos veces", () => {
  const actor = unit("actor", { action: false });
  expect(spendAction(actor)).toBe(false);
  expect(actor.action).toBe(false);
});

test("T5: finishTurn quita la cabeza y los KO sin iniciar ronda y conserva reservas", () => {
  const active = unit("activo", { reserved: true });
  const ally = unit("aliado", { reserved: true });
  const fallen = unit("caido", { hp: 0 });
  const other = unit("otro", { reserved: true });
  const m = match([active, ally, fallen, other], ["activo", "caido", "aliado", "otro"]);

  finishTurn(m);

  expect(m.order).toEqual(["aliado", "otro"]);
  expect(m.round).toBe(1);
  expect(active.reserved).toBe(true);
  expect(ally.reserved).toBe(true);
  expect(other.reserved).toBe(true);
  expect(ally.steps).toBe(4);
  expect(ally.action).toBe(true);
});

test("T5: fin del orden no reinicia ronda ni cupos y una unidad KO ya ausente no altera el orden", () => {
  const last = unit("ultimo", { steps: 1, action: false });
  const m = match([last], ["ultimo"]);
  finishTurn(m);
  expect(m.order).toEqual([]);
  expect(m.round).toBe(1);
  expect(last.steps).toBe(1);
  expect(last.action).toBe(false);

  const alive = unit("vivo", { hp: 0 });
  const m2 = match([alive], ["vivo", "fantasma"]);
  finishTurn(m2);
  expect(m2.order).toEqual([]);
  expect(m2.round).toBe(1);
});

test("T5: una reserva viva sobrevive aunque no sea la cabeza y el KO de cabeza desaparece", () => {
  const deadHead = unit("cabeza", { hp: 0 });
  const reserved = unit("reserva", { reserved: true });
  const m = match([deadHead, reserved], ["cabeza", "reserva"]);
  finishTurn(m);
  expect(m.order).toEqual(["reserva"]);
  expect(reserved.reserved).toBe(true);
  expect(m.round).toBe(1);
});
