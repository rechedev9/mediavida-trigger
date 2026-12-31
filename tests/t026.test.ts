import { expect, test } from "bun:test";
import { techDef } from "../src/data/techs";
import type { Stats } from "../src/data/types";
import { effect } from "../src/game/tactics/effect";
import {
  RAYO_TECH_ID,
  SPILL_ROUNDS,
  clearWet,
  spillFlag,
  spills,
  wet,
  wetCells,
} from "../src/game/tactics/water";
import type { Board, Cell, Device, Match, Unit } from "../src/game/tactics/types";

const STATS: Stats = {
  fuerza: 5,
  aguante: 5,
  velocidad: 5,
  magia: 6,
  precision: 5,
  evasion: 5,
  defMagica: 4,
};

function board(terrain: (p: Cell) => "floor" | "wall" | "table" | "stage" = () => "floor"): Board {
  return { left: 0, top: 0, width: 16, height: 9, terrain };
}

function unit(key: string, x: number, y: number, overrides: Partial<Unit> = {}): Unit {
  return {
    key,
    id: key,
    side: "party",
    name: key,
    level: 1,
    hp: 20,
    maxHp: 20,
    mp: 5,
    maxMp: 5,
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

function drink(x: number, y: number): Device {
  return { id: `drink-${x}-${y}`, kind: "drink", x, y, on: true };
}

function match(units: Unit[], devices: Device[] = [], overrides: Partial<Match> = {}): Match {
  return {
    board: board(),
    units,
    devices,
    intents: [],
    round: 1,
    order: units.map((u) => u.key),
    log: [],
    flags: {},
    ...overrides,
  };
}

function hasCell(cells: Cell[] | undefined, p: Cell): boolean {
  return (cells ?? []).some((cell) => cell.x === p.x && cell.y === p.y);
}

function connected(cells: Cell[]): boolean {
  const first = cells[0];
  if (!first) return false;
  const remaining = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
  const queue: Cell[] = [first];
  remaining.delete(`${first.x},${first.y}`);
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = { x: current.x + dx, y: current.y + dy };
      const id = `${next.x},${next.y}`;
      if (!remaining.has(id)) continue;
      remaining.delete(id);
      queue.push(next);
    }
  }
  return remaining.size === 0;
}

test("T26: derramar bebida crea un derrame corto conectado sin mutar hasta confirmar", () => {
  const actor = unit("novato", 8, 5, { mp: 5 });
  const device = drink(8, 4);
  const m = match([actor], [device]);
  const before = JSON.stringify({ units: m.units, devices: m.devices, flags: m.flags });

  const orders = spills(m, actor);
  const spill = orders.find((order) => order.label.includes("Derramar"));
  expect(spill).toBeDefined();
  if (!spill) return;
  expect(spill.disabled).not.toBe(true);
  expect(spill.danger).toEqual([]);
  expect(spill.hint).toContain("hasta la ronda 2");

  // La vista previa no muta unidades, dispositivos ni flags.
  expect(JSON.stringify({ units: m.units, devices: m.devices, flags: m.flags })).toBe(before);
  expect(wetCells(m)).toEqual([]);

  expect(spill.apply()).toBe(true);
  expect(actor.action).toBe(false);
  expect(actor.mp).toBe(5);
  expect(device.on).toBe(true);
  expect(m.log.length).toBe(1);

  const cells = wetCells(m);
  expect(cells.length).toBe(3);
  expect(connected(cells)).toBe(true);
  for (const cell of cells) {
    expect(wet(m, cell)).toBe(true);
    expect(spillableNeighborOfDrink(device, cell)).toBe(true);
    expect(cell.x === actor.x && cell.y === actor.y).toBe(false);
  }
  expect(wet(m, { x: 10, y: 7 })).toBe(false);
  expect(wet(m, { x: 8, y: 4 })).toBe(false);
});

function spillableNeighborOfDrink(device: Device, cell: Cell): boolean {
  return Math.abs(device.x - cell.x) + Math.abs(device.y - cell.y) <= 2;
}

test("T26: el derrame caduca según la ronda y las casillas fuera o sólidas no están húmedas", () => {
  const actor = unit("novato", 8, 5);
  const m = match([actor], [drink(8, 4)]);
  const spill = spills(m, actor).find((order) => order.label.includes("Derramar"));
  if (!spill) throw new Error("Falta la orden de derramar");
  expect(spill.apply()).toBe(true);
  const cells = wetCells(m);
  expect(wetCells(m)).toHaveLength(3);

  m.round = 1 + SPILL_ROUNDS - 1;
  expect(wetCells(m)).toHaveLength(3);
  const firstCell = cells[0];
  if (!firstCell) throw new Error("Falta la primera casilla húmeda");
  expect(wet(m, firstCell)).toBe(true);

  m.round = 1 + SPILL_ROUNDS;
  expect(wetCells(m)).toEqual([]);
  for (const cell of cells) expect(wet(m, cell)).toBe(false);
  actor.action = true;
  expect(spills(m, actor).some((order) => order.label.includes("Electrificar"))).toBe(false);

  // Flags huérfanos en muro, mesa o fuera del tablero no cuentan como húmedos.
  const blocked = match([actor], [], {
    board: board((p) =>
      p.x === 2 && p.y === 2 ? "wall" : p.x === 3 && p.y === 2 ? "table" : "floor",
    ),
  });
  blocked.flags[spillFlag({ x: 2, y: 2 })] = 5;
  blocked.flags[spillFlag({ x: 3, y: 2 })] = 5;
  blocked.flags[spillFlag({ x: -1, y: 2 })] = 5;
  blocked.flags[spillFlag({ x: 20, y: 2 })] = 5;
  expect(wet(blocked, { x: 2, y: 2 })).toBe(false);
  expect(wet(blocked, { x: 3, y: 2 })).toBe(false);
  expect(wet(blocked, { x: -1, y: 2 })).toBe(false);
  expect(wet(blocked, { x: 20, y: 2 })).toBe(false);
  expect(wet(blocked, { x: Number.NaN, y: 2 })).toBe(false);
});

test("T26: derramar rechaza actor inactivo, caído, sin acción, lejos o sin suelo libre", () => {
  const device = drink(8, 4);
  const farActor = unit("novato", 1, 1);
  const far = match([farActor], [device]);
  expect(spills(far, farActor).some((o) => o.label.includes("Derramar"))).toBe(false);

  const inactiveActor = unit("novato", 8, 5);
  const inactive = match([inactiveActor, unit("ally", 2, 2)], [device], {
    order: ["ally", "novato"],
  });
  const inactiveOrder = spills(inactive, inactiveActor).find((o) => o.label.includes("Derramar"));
  expect(inactiveOrder?.disabled).toBe(true);
  expect(inactiveOrder?.apply()).toBe(false);
  expect(inactiveActor.action).toBe(true);
  expect(wetCells(inactive)).toEqual([]);

  const spentActor = unit("novato", 8, 5, { action: false });
  const spent = match([spentActor], [device]);
  const spentOrder = spills(spent, spentActor).find((o) => o.label.includes("Derramar"));
  expect(spentOrder?.disabled).toBe(true);
  expect(spentOrder?.apply()).toBe(false);
  expect(wetCells(spent)).toEqual([]);

  const downActor = unit("novato", 8, 5, { hp: 0 });
  const down = match([downActor], [device]);
  const downOrder = spills(down, downActor).find((o) => o.label.includes("Derramar"));
  expect(downOrder?.disabled).toBe(true);
  expect(downOrder?.apply()).toBe(false);
  expect(wetCells(down)).toEqual([]);

  const boxedActor = unit("novato", 5, 5);
  const boxed = match([boxedActor], [drink(5, 4)], {
    board: board(() => "wall"),
  });
  const boxedOrder = spills(boxed, boxedActor).find((o) => o.label.includes("Derramar"));
  expect(boxedOrder?.disabled).toBe(true);
  expect(boxedOrder?.apply()).toBe(false);
  expect(boxedActor.action).toBe(true);
});

test("T26: Rayo electrifica solo las unidades sobre el componente húmedo conectado", () => {
  const actor = unit("novato", 8, 5, { mp: 5 });
  const wetEnemy = unit("e1", 8, 3, { id: "e1", side: "enemy", hp: 30, maxHp: 30 });
  const wetAlly = unit("ally", 8, 2, { hp: 30, maxHp: 30 });
  const dryEnemy = unit("e2", 9, 4, { id: "e2", side: "enemy", hp: 30, maxHp: 30 });
  const m = match([actor, wetEnemy, wetAlly, dryEnemy], [drink(8, 4)]);

  const spill = spills(m, actor).find((o) => o.label.includes("Derramar"));
  if (!spill) throw new Error("Falta la orden de derramar");
  expect(spill.apply()).toBe(true);
  actor.action = true;

  const wetCellsNow = wetCells(m);
  expect(wetCellsNow).toHaveLength(3);
  expect(hasCell(wetCellsNow, wetEnemy)).toBe(true);
  expect(hasCell(wetCellsNow, wetAlly)).toBe(true);
  expect(hasCell(wetCellsNow, dryEnemy)).toBe(false);

  const orders = spills(m, actor);
  const electro = orders.find((order) => order.label.includes("Rayo"));
  expect(electro).toBeDefined();
  if (!electro) return;
  expect(electro.disabled).not.toBe(true);
  expect(electro.hint).toContain("2 PM");
  expect(electro.danger).toHaveLength(3);
  for (const cell of wetCellsNow) expect(hasCell(electro.danger, cell)).toBe(true);
  expect(hasCell(electro.danger, dryEnemy)).toBe(false);

  const before = {
    mp: actor.mp,
    action: actor.action,
    hp: [wetEnemy.hp, wetAlly.hp, dryEnemy.hp],
  };
  expect(actor.mp).toBe(before.mp);
  expect([wetEnemy.hp, wetAlly.hp, dryEnemy.hp]).toEqual(before.hp);

  expect(electro.apply()).toBe(true);
  const tech = techDef(RAYO_TECH_ID);
  if (!tech) throw new Error("Falta Rayo Quote");
  expect(actor.mp).toBe(before.mp - tech.mp);
  expect(actor.action).toBe(false);
  const wetEnemyBefore = before.hp[0] ?? 0;
  const wetAllyBefore = before.hp[1] ?? 0;
  expect(wetEnemy.hp).toBe(wetEnemyBefore - effect(actor, wetEnemy, tech));
  expect(wetAlly.hp).toBe(wetAllyBefore - effect(actor, wetAlly, tech));
  expect(dryEnemy.hp).toBe(before.hp[2] ?? 0);
  expect(wetCells(m)).toHaveLength(3);
});

test("T26: una casilla seca corta la propagación entre derrames separados", () => {
  const actor = unit("novato", 7, 4, { mp: 5 });
  const leftEnemy = unit("e1", 6, 5, { id: "e1", side: "enemy", hp: 30, maxHp: 30 });
  const rightEnemy = unit("e2", 8, 5, { id: "e2", side: "enemy", hp: 30, maxHp: 30 });
  const m = match([actor, leftEnemy, rightEnemy]);
  const expiry = 5;
  for (const cell of [
    { x: 5, y: 5 },
    { x: 6, y: 5 },
    { x: 8, y: 5 },
  ]) {
    m.flags[spillFlag(cell)] = expiry;
  }
  expect(wet(m, { x: 7, y: 5 })).toBe(false);

  let orders = spills(m, actor);
  const electroOrders = orders.filter((order) => order.label.includes("Rayo"));
  expect(electroOrders).toHaveLength(2);
  expect(electroOrders.map((order) => order.danger?.length)).toEqual([2, 1]);

  const first = electroOrders.find((order) => hasCell(order.danger, { x: 6, y: 5 }));
  if (!first) throw new Error("Falta electrificar el derrame izquierdo");
  expect(hasCell(first.danger, { x: 8, y: 5 })).toBe(false);
  expect(first.apply()).toBe(true);
  expect(leftEnemy.hp).toBeLessThan(30);
  expect(rightEnemy.hp).toBe(30);
  expect(wet(m, { x: 8, y: 5 })).toBe(true);

  actor.action = true;
  actor.mp = 5;
  orders = spills(m, actor);
  const second = orders.find((order) => hasCell(order.danger, { x: 8, y: 5 }));
  if (!second) throw new Error("Falta electrificar el derrame derecho");
  expect(hasCell(second.danger, { x: 6, y: 5 })).toBe(false);
  expect(second.apply()).toBe(true);
  expect(rightEnemy.hp).toBeLessThan(30);
  const leftoverLeft = leftEnemy.hp;
  expect(leftEnemy.hp).toBe(leftoverLeft);
});

test("T26: Rayo exige PM, alcance, acción y usuario válido; rechaza sin mutar", () => {
  const setup = () => {
    const actor = unit("novato", 7, 4, { mp: 5 });
    const m = match([actor]);
    m.flags[spillFlag({ x: 5, y: 5 })] = 5;
    m.flags[spillFlag({ x: 6, y: 5 })] = 5;
    return { m, actor };
  };

  const poor = setup();
  poor.actor.mp = 1;
  const poorOrder = spills(poor.m, poor.actor).find((o) => o.label.includes("Rayo"));
  expect(poorOrder?.disabled).toBe(true);
  expect(poorOrder?.hint).toContain("PM");
  expect(poorOrder?.apply()).toBe(false);
  expect(poor.actor.mp).toBe(1);
  expect(poor.actor.action).toBe(true);
  expect(wetCells(poor.m)).toHaveLength(2);

  const far = setup();
  far.actor.x = 14;
  far.actor.y = 8;
  const farOrder = spills(far.m, far.actor).find((o) => o.label.includes("Rayo"));
  expect(farOrder?.disabled).toBe(true);
  expect(farOrder?.hint).toContain("alcance");
  expect(farOrder?.apply()).toBe(false);
  expect(far.actor.mp).toBe(5);
  expect(far.actor.action).toBe(true);

  const spent = setup();
  spent.actor.action = false;
  const spentOrder = spills(spent.m, spent.actor).find((o) => o.label.includes("Rayo"));
  expect(spentOrder?.disabled).toBe(true);
  expect(spentOrder?.apply()).toBe(false);
  expect(spent.actor.mp).toBe(5);

  const wrongUser = unit("stiles", 7, 4, { mp: 5 });
  const mWrong = match([wrongUser]);
  mWrong.flags[spillFlag({ x: 5, y: 5 })] = 5;
  expect(spills(mWrong, wrongUser)).toEqual([]);

  // Confirmar dos veces la misma orden no vuelve a cobrar ni a dañar.
  const ok = setup();
  const target = unit("e1", 6, 5, { id: "e1", side: "enemy", hp: 30, maxHp: 30 });
  ok.m.units.push(target);
  const order = spills(ok.m, ok.actor).find((o) => o.label.includes("Rayo"));
  if (!order) throw new Error("Falta la orden de Rayo");
  expect(order.apply()).toBe(true);
  const after = { mp: ok.actor.mp, hp: target.hp, action: ok.actor.action };
  expect(order.apply()).toBe(false);
  expect({ mp: ok.actor.mp, hp: target.hp, action: ok.actor.action }).toEqual(after);
});

test("T26: clearWet retira solo los flags de derrame", () => {
  const m = match([unit("novato", 1, 1)]);
  m.flags[spillFlag({ x: 2, y: 2 })] = 5;
  m.flags["guard:novato"] = 30;
  expect(wet(m, { x: 2, y: 2 })).toBe(true);
  clearWet(m);
  expect(wet(m, { x: 2, y: 2 })).toBe(false);
  expect(wetCells(m)).toEqual([]);
  expect(m.flags["guard:novato"]).toBe(30);
});
