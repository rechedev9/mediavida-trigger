// Experimento aislado T10: tiempo real con pausa frente a turnos.
// Uso: bun scripts/pausa-tactica.ts [--json]
// No lee ni escribe partidas, almacenamiento ni el estado real de la partida.
// Todo el tiempo del motor es simulado y determinista; el tiempo humano queda pendiente.

import type { Stats } from "../src/data/types";
import type { Board, Cell, Match, Unit } from "../src/game/tactics/types";

export const BOARD_WIDTH = 16;
export const BOARD_HEIGHT = 9;
export const MOVE_STEP_SECONDS = 1;
export const ATTACK_RANGE = 5;
export const ATTACK_DAMAGE = 10;

export type Mode = "turns" | "rt-pause";
export type ComparableScenario = "cell-contest" | "target-falls" | "parallel-orders";
export type ScenarioName = ComparableScenario | "pause-edit-resume";

export type MoveOrder = { id: string; actor: string; kind: "move"; to: Cell };
export type AttackOrder = { id: string; actor: string; kind: "attack"; target: string };
export type Order = MoveOrder | AttackOrder;

export type IssueCode =
  | "unknown-actor"
  | "actor-dead"
  | "duplicate-actor"
  | "outside-board"
  | "wall"
  | "same-cell"
  | "occupied"
  | "unknown-target"
  | "target-dead"
  | "out-of-range"
  | "not-active-actor"
  | "not-paused"
  | "finished";

export type Issue = { orderId: string; code: IssueCode; message: string };

export type EventKind =
  | "confirm"
  | "pause"
  | "resume"
  | "move"
  | "attack"
  | "cancel"
  | "reject"
  | "pass"
  | "round"
  | "finish";

export type SimEvent = {
  at: number;
  kind: EventKind;
  actor: string | null;
  code: string | null;
  text: string;
};

export type ScheduledOrder = {
  order: Order;
  path: Cell[];
  step: number;
  startedAt: number;
  finishAt: number;
};

export type RealTimeRun = {
  kind: "rt-pause";
  scenario: string;
  match: Match;
  phase: "paused" | "running" | "finished";
  clock: number;
  scheduled: ScheduledOrder[];
  rejectedOrders: number;
  cancelledOrders: number;
  events: SimEvent[];
};

export type TurnsRun = {
  kind: "turns";
  scenario: string;
  match: Match;
  phase: "running" | "finished";
  clock: number;
  rejectedOrders: number;
  cancelledOrders: number;
  events: SimEvent[];
};

export type UnitSnapshot = {
  key: string;
  name: string;
  side: "party" | "enemy";
  x: number;
  y: number;
  hp: number;
  alive: boolean;
};

export type SceneSnapshot = {
  clock: number;
  round: number;
  order: string[];
  units: UnitSnapshot[];
  log: string[];
};

export type DraftPreview = {
  ok: boolean;
  issues: Issue[];
  projectedSeconds: number;
  projectedCancelled: number;
  projectedErrors: number;
  finalState: SceneSnapshot;
};

export type ConfirmResult = { ok: boolean; issues: Issue[] };

export type TurnPreview = {
  ok: boolean;
  actor: string | null;
  issues: Issue[];
  seconds: number;
  damage: number;
  destination: Cell | null;
};

export type TurnConfirm = { ok: boolean; issues: Issue[]; seconds: number };

export type ScenarioResult = {
  scenario: ScenarioName;
  mode: Mode;
  simulatedSeconds: number;
  rejectedOrders: number;
  cancelledOrders: number;
  errors: number;
  round: number;
  order: string[];
  units: UnitSnapshot[];
  events: SimEvent[];
  log: string[];
};

export type PauseExperiment = {
  scenario: "pause-edit-resume";
  mode: "rt-pause";
  pausedClock: number;
  pausedFrozen: boolean;
  previewDidNotMutate: boolean;
  editChangedTarget: boolean;
  confirmClockUnchanged: boolean;
  confirmMutatedLog: boolean;
  originalPreview: DraftPreview;
  editedPreview: DraftPreview;
  result: ScenarioResult;
};

export type HumanTime = {
  status: "pending";
  measured: null;
  note: string;
};

export type Report = {
  experiment: "pausa-tactica";
  note: string;
  simulated: ScenarioResult[];
  pause: PauseExperiment;
  humanTime: HumanTime;
  decision: "pending";
  decisionOwner: "Luis";
};

function isInside(cell: Cell): boolean {
  return cell.x >= 0 && cell.x < BOARD_WIDTH && cell.y >= 0 && cell.y < BOARD_HEIGHT;
}

function terrainAt(cell: Cell): "floor" | "wall" {
  return isInside(cell) ? "floor" : "wall";
}

export function createBoard(): Board {
  return {
    left: 0,
    top: 0,
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    terrain: terrainAt,
  };
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

function cloneCell(cell: Cell): Cell {
  return { x: cell.x, y: cell.y };
}

function cellOf(unit: Cell): Cell {
  return { x: unit.x, y: unit.y };
}

function distanceBetween(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function makeUnit(
  key: string,
  name: string,
  side: "party" | "enemy",
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  speed: number,
): Unit {
  const stats: Stats = {
    fuerza: 10,
    aguante: 5,
    velocidad: speed,
    magia: 0,
    precision: 10,
    evasion: 0,
    defMagica: 0,
  };
  return {
    key,
    id: key,
    side,
    name,
    level: 1,
    x,
    y,
    hp,
    maxHp,
    mp: 0,
    maxMp: 0,
    stats,
    steps: 0,
    action: true,
    bonus: false,
    reaction: false,
    reserved: false,
  };
}

export function createScene(): Match {
  return {
    board: createBoard(),
    units: [
      makeUnit("vega", "Vega", "party", 3, 4, 30, 30, 10),
      makeUnit("ivo", "Ivo", "party", 5, 4, 30, 30, 5),
      makeUnit("ogre", "Ogro", "enemy", 4, 2, 10, 10, 5),
    ],
    devices: [],
    intents: [],
    round: 1,
    order: ["vega", "ivo", "ogre"],
    log: [],
    flags: {},
  };
}

export function moveOrder(id: string, actor: string, to: Cell): MoveOrder {
  return { id, actor, kind: "move", to: cloneCell(to) };
}

export function attackOrder(id: string, actor: string, target: string): AttackOrder {
  return { id, actor, kind: "attack", target };
}

function cloneOrder(order: Order): Order {
  if (order.kind === "move") return moveOrder(order.id, order.actor, order.to);
  return attackOrder(order.id, order.actor, order.target);
}

function findUnit(match: Match, key: string): Unit | undefined {
  return match.units.find((unit) => unit.key === key);
}

function isAlive(unit: Unit): boolean {
  return unit.hp > 0;
}

export function attackDelay(unit: Unit): number {
  const steps = Math.floor(unit.stats.velocidad / 5);
  return Math.min(3, 1 + Math.max(0, 2 - steps));
}

export function pathTo(from: Cell, to: Cell): Cell[] {
  const path: Cell[] = [];
  let x = from.x;
  let y = from.y;
  while (x !== to.x) {
    x += to.x > x ? 1 : -1;
    path.push({ x, y });
  }
  while (y !== to.y) {
    y += to.y > y ? 1 : -1;
    path.push({ x, y });
  }
  return path;
}

function pushEvent(
  events: SimEvent[],
  at: number,
  kind: EventKind,
  actor: string | null,
  code: string | null,
  text: string,
): void {
  events.push({ at, kind, actor, code, text });
}

function validateOrder(match: Match, order: Order): Issue[] {
  const issues: Issue[] = [];
  const actor = findUnit(match, order.actor);
  if (!actor) {
    issues.push({
      orderId: order.id,
      code: "unknown-actor",
      message: `No existe la unidad ${order.actor}.`,
    });
    return issues;
  }
  if (!isAlive(actor)) {
    issues.push({
      orderId: order.id,
      code: "actor-dead",
      message: `${actor.name} ya cayó y no puede actuar.`,
    });
  }
  if (order.kind === "move") {
    if (!isInside(order.to)) {
      issues.push({
        orderId: order.id,
        code: "outside-board",
        message: `La casilla (${order.to.x}, ${order.to.y}) está fuera del tablero.`,
      });
    } else if (terrainAt(order.to) === "wall") {
      issues.push({
        orderId: order.id,
        code: "wall",
        message: `La casilla (${order.to.x}, ${order.to.y}) es un muro.`,
      });
    } else if (sameCell(actor, order.to)) {
      issues.push({
        orderId: order.id,
        code: "same-cell",
        message: `${actor.name} ya está en la casilla (${order.to.x}, ${order.to.y}).`,
      });
    }
    return issues;
  }
  const target = findUnit(match, order.target);
  if (!target) {
    issues.push({
      orderId: order.id,
      code: "unknown-target",
      message: `No existe el blanco ${order.target}.`,
    });
  } else if (!isAlive(target)) {
    issues.push({
      orderId: order.id,
      code: "target-dead",
      message: `${target.name} ya cayó antes de actuar.`,
    });
  }
  return issues;
}

export function validateDraft(match: Match, draft: readonly Order[]): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const order of draft) {
    if (seen.has(order.actor)) {
      issues.push({
        orderId: order.id,
        code: "duplicate-actor",
        message: `${order.actor} tiene más de una orden pendiente.`,
      });
    }
    seen.add(order.actor);
    issues.push(...validateOrder(match, order));
  }
  return issues;
}

function describeOrder(match: Match, order: Order): string {
  const actor = findUnit(match, order.actor);
  const actorName = actor ? actor.name : order.actor;
  if (order.kind === "move") {
    return `${actorName} mueve a (${order.to.x}, ${order.to.y})`;
  }
  const target = findUnit(match, order.target);
  return `${actorName} ataca a ${target ? target.name : order.target}`;
}

export function snapshotUnits(match: Match): UnitSnapshot[] {
  return match.units.map((unit) => ({
    key: unit.key,
    name: unit.name,
    side: unit.side,
    x: unit.x,
    y: unit.y,
    hp: unit.hp,
    alive: isAlive(unit),
  }));
}

export function snapshotMatch(match: Match, clock: number): SceneSnapshot {
  return {
    clock,
    round: match.round,
    order: [...match.order],
    units: snapshotUnits(match),
    log: [...match.log],
  };
}

function cloneMatch(match: Match): Match {
  return {
    board: match.board,
    units: match.units.map((unit) => ({ ...unit, stats: { ...unit.stats } })),
    devices: match.devices.map((device) => ({ ...device })),
    intents: match.intents.map((intent) => ({
      ...intent,
      cells: intent.cells.map(cloneCell),
    })),
    round: match.round,
    order: [...match.order],
    log: [...match.log],
    flags: { ...match.flags },
  };
}

function cloneRealTimeRun(run: RealTimeRun): RealTimeRun {
  return {
    kind: "rt-pause",
    scenario: run.scenario,
    match: cloneMatch(run.match),
    phase: run.phase,
    clock: run.clock,
    scheduled: run.scheduled.map((scheduled) => ({
      order: cloneOrder(scheduled.order),
      path: scheduled.path.map(cloneCell),
      step: scheduled.step,
      startedAt: scheduled.startedAt,
      finishAt: scheduled.finishAt,
    })),
    rejectedOrders: run.rejectedOrders,
    cancelledOrders: run.cancelledOrders,
    events: run.events.map((event) => ({ ...event })),
  };
}

function initiative(match: Match, actor: string): number {
  const index = match.order.indexOf(actor);
  return index === -1 ? match.order.length + 1000 : index;
}

function scheduleOrder(match: Match, order: Order, startAt: number): ScheduledOrder {
  if (order.kind === "move") {
    const actor = findUnit(match, order.actor);
    const from = actor ? cellOf(actor) : { x: 0, y: 0 };
    const path = pathTo(from, order.to);
    return {
      order,
      path,
      step: 0,
      startedAt: startAt,
      finishAt: startAt + path.length * MOVE_STEP_SECONDS,
    };
  }
  const actor = findUnit(match, order.actor);
  const delay = actor ? attackDelay(actor) : 1;
  return {
    order,
    path: [],
    step: 0,
    startedAt: startAt,
    finishAt: startAt + delay,
  };
}

export function startRealTime(scenario = "isolated"): RealTimeRun {
  return {
    kind: "rt-pause",
    scenario,
    match: createScene(),
    phase: "paused",
    clock: 0,
    scheduled: [],
    rejectedOrders: 0,
    cancelledOrders: 0,
    events: [],
  };
}

export function createDraft(run: RealTimeRun): Order[] {
  return run.scheduled.map((scheduled) => cloneOrder(scheduled.order));
}

export function upsertOrder(draft: readonly Order[], order: Order): Order[] {
  const kept = draft
    .filter((item) => item.id !== order.id && item.actor !== order.actor)
    .map(cloneOrder);
  return [...kept, cloneOrder(order)];
}

export function removeOrder(draft: readonly Order[], orderId: string): Order[] {
  return draft.filter((item) => item.id !== orderId).map(cloneOrder);
}

export function previewDraft(run: RealTimeRun, draft: readonly Order[]): DraftPreview {
  const issues = validateDraft(run.match, draft);
  if (issues.length > 0) {
    return {
      ok: false,
      issues,
      projectedSeconds: 0,
      projectedCancelled: 0,
      projectedErrors: issues.length,
      finalState: snapshotMatch(run.match, run.clock),
    };
  }
  const clone = cloneRealTimeRun(run);
  clone.scheduled = draft.map((order) => scheduleOrder(clone.match, order, clone.clock));
  clone.phase = clone.scheduled.length > 0 ? "running" : "finished";
  const startClock = clone.clock;
  const baseCancelled = clone.cancelledOrders;
  let guard = 0;
  while (clone.phase === "running" && guard < 1000) {
    tickRealTime(clone);
    guard += 1;
  }
  const projectedCancelled = clone.cancelledOrders - baseCancelled;
  return {
    ok: true,
    issues: [],
    projectedSeconds: clone.clock - startClock,
    projectedCancelled,
    projectedErrors: projectedCancelled,
    finalState: snapshotMatch(clone.match, clone.clock),
  };
}

export function confirmDraft(run: RealTimeRun, draft: readonly Order[]): ConfirmResult {
  if (run.phase !== "paused") {
    return {
      ok: false,
      issues: [
        {
          orderId: "*",
          code: "not-paused",
          message: "Solo se pueden confirmar órdenes con la simulación en pausa.",
        },
      ],
    };
  }
  const issues = validateDraft(run.match, draft);
  if (issues.length > 0) return { ok: false, issues };
  run.scheduled = draft.map((order) => scheduleOrder(run.match, order, run.clock));
  const detail =
    draft.length === 0
      ? "Sin órdenes pendientes."
      : `Órdenes confirmadas: ${draft.map((order) => describeOrder(run.match, order)).join("; ")}.`;
  pushEvent(run.events, run.clock, "confirm", null, null, detail);
  run.match.log.push(detail);
  return { ok: true, issues: [] };
}

export function pauseRun(run: RealTimeRun): void {
  if (run.phase !== "running") return;
  run.phase = "paused";
  pushEvent(run.events, run.clock, "pause", null, null, "Pausa.");
}

export function resumeRun(run: RealTimeRun): void {
  if (run.phase !== "paused") return;
  if (run.scheduled.length === 0) {
    run.phase = "finished";
    pushEvent(run.events, run.clock, "finish", null, null, "Fin sin órdenes pendientes.");
    return;
  }
  run.phase = "running";
  pushEvent(run.events, run.clock, "resume", null, null, "Reanudar.");
}

export function advanceRun(run: RealTimeRun, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError("Los segundos simulados deben ser un número no negativo.");
  }
  if (run.phase !== "running") return;
  const ticks = Math.floor(seconds);
  for (let index = 0; index < ticks; index += 1) {
    if (run.phase !== "running") return;
    tickRealTime(run);
  }
}

function cancelScheduled(
  run: RealTimeRun,
  scheduled: ScheduledOrder,
  at: number,
  code: string,
  text: string,
): void {
  run.cancelledOrders += 1;
  pushEvent(run.events, at, "cancel", scheduled.order.actor, code, text);
  run.match.log.push(text);
}

function tickRealTime(run: RealTimeRun): void {
  const match = run.match;
  const next = run.clock + 1;
  const removeIds = new Set<string>();

  const movers = run.scheduled
    .filter(
      (scheduled) => scheduled.order.kind === "move" && scheduled.step < scheduled.path.length,
    )
    .toSorted((a, b) => initiative(match, a.order.actor) - initiative(match, b.order.actor));

  const desiredCounts = new Map<string, number>();
  for (const scheduled of movers) {
    const stepCell = scheduled.path[scheduled.step];
    if (stepCell) {
      const key = cellKey(stepCell);
      desiredCounts.set(key, (desiredCounts.get(key) ?? 0) + 1);
    }
  }

  const occupied = new Map<string, string>();
  for (const unit of match.units) {
    if (isAlive(unit)) occupied.set(cellKey(unit), unit.key);
  }
  const claimed = new Map<string, string>();

  for (const scheduled of movers) {
    const actor = findUnit(match, scheduled.order.actor);
    if (!actor || !isAlive(actor)) {
      cancelScheduled(
        run,
        scheduled,
        next,
        "actor-fell",
        `${scheduled.order.actor}: orden cancelada, la unidad ya cayó.`,
      );
      removeIds.add(scheduled.order.id);
      continue;
    }
    const nextCell = scheduled.path[scheduled.step];
    if (!nextCell) {
      removeIds.add(scheduled.order.id);
      continue;
    }
    const key = cellKey(nextCell);
    const claimant = claimed.get(key);
    const occupant = occupied.get(key);
    const blocked = claimant !== undefined || (occupant !== undefined && occupant !== actor.key);
    if (blocked) {
      const disputed = claimant !== undefined || (desiredCounts.get(key) ?? 0) > 1;
      const code = disputed ? "cell-conflict" : "occupied";
      const text = disputed
        ? `${actor.name}: orden cancelada, casilla (${key}) disputada.`
        : `${actor.name}: orden cancelada, casilla (${key}) ocupada.`;
      cancelScheduled(run, scheduled, next, code, text);
      removeIds.add(scheduled.order.id);
      continue;
    }
    claimed.set(key, actor.key);
    occupied.delete(cellKey(actor));
    actor.x = nextCell.x;
    actor.y = nextCell.y;
    occupied.set(key, actor.key);
    scheduled.step += 1;
    if (scheduled.step >= scheduled.path.length) {
      const text = `${actor.name} se mueve a (${actor.x}, ${actor.y}).`;
      pushEvent(run.events, next, "move", actor.key, null, text);
      match.log.push(text);
      removeIds.add(scheduled.order.id);
    }
  }

  if (removeIds.size > 0) {
    run.scheduled = run.scheduled.filter((scheduled) => !removeIds.has(scheduled.order.id));
    removeIds.clear();
  }

  const dueAttacks = run.scheduled
    .filter((scheduled) => scheduled.order.kind === "attack" && scheduled.finishAt <= next)
    .toSorted((a, b) => initiative(match, a.order.actor) - initiative(match, b.order.actor));

  for (const scheduled of dueAttacks) {
    const order = scheduled.order;
    if (order.kind !== "attack") continue;
    const actor = findUnit(match, order.actor);
    if (!actor || !isAlive(actor)) {
      cancelScheduled(
        run,
        scheduled,
        next,
        "actor-fell",
        `${order.actor}: ataque cancelado, la unidad ya cayó.`,
      );
      removeIds.add(order.id);
      continue;
    }
    const target = findUnit(match, order.target);
    if (!target || !isAlive(target)) {
      const name = target ? target.name : order.target;
      cancelScheduled(
        run,
        scheduled,
        next,
        "target-fell",
        `${actor.name}: ataque cancelado, ${name} cayó antes de actuar.`,
      );
      removeIds.add(order.id);
      continue;
    }
    if (distanceBetween(actor, target) > ATTACK_RANGE) {
      cancelScheduled(
        run,
        scheduled,
        next,
        "out-of-range",
        `${actor.name}: ataque cancelado, ${target.name} está fuera de alcance.`,
      );
      removeIds.add(order.id);
      continue;
    }
    target.hp = Math.max(0, target.hp - ATTACK_DAMAGE);
    const text = `${actor.name} ataca a ${target.name} (-${ATTACK_DAMAGE} PV, ${target.hp}/${target.maxHp}).`;
    pushEvent(run.events, next, "attack", actor.key, null, text);
    match.log.push(text);
    if (target.hp <= 0) match.log.push(`${target.name} cae.`);
    removeIds.add(order.id);
  }

  if (removeIds.size > 0) {
    run.scheduled = run.scheduled.filter((scheduled) => !removeIds.has(scheduled.order.id));
  }

  run.clock = next;
  if (run.scheduled.length === 0) {
    run.phase = "finished";
    pushEvent(run.events, run.clock, "finish", null, null, "Fin del experimento.");
  }
}

export function startTurns(scenario = "isolated"): TurnsRun {
  return {
    kind: "turns",
    scenario,
    match: createScene(),
    phase: "running",
    clock: 0,
    rejectedOrders: 0,
    cancelledOrders: 0,
    events: [],
  };
}

export function previewTurn(run: TurnsRun, order: Order): TurnPreview {
  if (run.phase !== "running") {
    return {
      ok: false,
      actor: null,
      issues: [{ orderId: order.id, code: "finished", message: "El experimento ya terminó." }],
      seconds: 0,
      damage: 0,
      destination: null,
    };
  }
  const activeKey = run.match.order[0];
  if (!activeKey) {
    return {
      ok: false,
      actor: null,
      issues: [{ orderId: order.id, code: "finished", message: "No hay turno activo." }],
      seconds: 0,
      damage: 0,
      destination: null,
    };
  }
  const issues = validateOrder(run.match, order);
  if (order.actor !== activeKey) {
    issues.push({
      orderId: order.id,
      code: "not-active-actor",
      message: `No es el turno de ${order.actor}; ahora actúa ${activeKey}.`,
    });
  }
  const actor = findUnit(run.match, order.actor);
  if (actor && isAlive(actor) && order.kind === "move") {
    const invalidCell = issues.some(
      (issue) =>
        issue.code === "outside-board" ||
        issue.code === "wall" ||
        issue.code === "same-cell" ||
        issue.code === "unknown-actor" ||
        issue.code === "actor-dead",
    );
    if (!invalidCell) {
      const occupant = run.match.units.find(
        (unit) => unit.key !== actor.key && isAlive(unit) && sameCell(unit, order.to),
      );
      if (occupant) {
        issues.push({
          orderId: order.id,
          code: "occupied",
          message: `La casilla (${order.to.x}, ${order.to.y}) está ocupada por ${occupant.name}.`,
        });
      }
    }
  }
  if (actor && isAlive(actor) && order.kind === "attack") {
    const target = findUnit(run.match, order.target);
    if (target && isAlive(target) && distanceBetween(actor, target) > ATTACK_RANGE) {
      issues.push({
        orderId: order.id,
        code: "out-of-range",
        message: `${target.name} está fuera de alcance.`,
      });
    }
  }
  if (issues.length > 0) {
    return {
      ok: false,
      actor: actor ? actor.key : null,
      issues,
      seconds: 0,
      damage: 0,
      destination: null,
    };
  }
  if (!actor) {
    return {
      ok: false,
      actor: null,
      issues: [{ orderId: order.id, code: "unknown-actor", message: `No existe ${order.actor}.` }],
      seconds: 0,
      damage: 0,
      destination: null,
    };
  }
  if (order.kind === "move") {
    return {
      ok: true,
      actor: actor.key,
      issues: [],
      seconds: pathTo(cellOf(actor), order.to).length * MOVE_STEP_SECONDS,
      damage: 0,
      destination: cloneCell(order.to),
    };
  }
  return {
    ok: true,
    actor: actor.key,
    issues: [],
    seconds: attackDelay(actor),
    damage: ATTACK_DAMAGE,
    destination: null,
  };
}

function startNextRound(run: TurnsRun): void {
  run.match.round += 1;
  run.match.order = run.match.units.filter(isAlive).map((unit) => unit.key);
  for (const unit of run.match.units) {
    if (isAlive(unit)) unit.action = true;
  }
  pushEvent(run.events, run.clock, "round", null, null, `Ronda ${run.match.round}.`);
}

function endTurn(run: TurnsRun): void {
  const activeKey = run.match.order[0];
  if (activeKey) {
    const activeUnit = findUnit(run.match, activeKey);
    if (activeUnit) activeUnit.action = false;
  }
  run.match.order.shift();
  if (run.match.order.length === 0) startNextRound(run);
}

export function confirmTurn(run: TurnsRun, order: Order): TurnConfirm {
  const preview = previewTurn(run, order);
  if (!preview.ok) {
    run.rejectedOrders += 1;
    const first = preview.issues[0];
    const text = first
      ? `Orden rechazada (${order.actor}): ${first.message}`
      : `Orden rechazada (${order.actor}).`;
    pushEvent(run.events, run.clock, "reject", order.actor, first ? first.code : null, text);
    run.match.log.push(text);
    return { ok: false, issues: preview.issues, seconds: 0 };
  }
  const actor = findUnit(run.match, order.actor);
  if (!actor) {
    return {
      ok: false,
      issues: [{ orderId: order.id, code: "unknown-actor", message: `No existe ${order.actor}.` }],
      seconds: 0,
    };
  }
  const at = run.clock + preview.seconds;
  if (order.kind === "move") {
    actor.x = order.to.x;
    actor.y = order.to.y;
    const text = `${actor.name} se mueve a (${actor.x}, ${actor.y}).`;
    pushEvent(run.events, at, "move", actor.key, null, text);
    run.match.log.push(text);
  } else {
    const target = findUnit(run.match, order.target);
    if (target) {
      target.hp = Math.max(0, target.hp - preview.damage);
      const text = `${actor.name} ataca a ${target.name} (-${preview.damage} PV, ${target.hp}/${target.maxHp}).`;
      pushEvent(run.events, at, "attack", actor.key, null, text);
      run.match.log.push(text);
      if (target.hp <= 0) run.match.log.push(`${target.name} cae.`);
    }
  }
  run.clock = at;
  endTurn(run);
  return { ok: true, issues: [], seconds: preview.seconds };
}

export function passTurn(run: TurnsRun): void {
  if (run.phase !== "running") return;
  const activeKey = run.match.order[0];
  if (!activeKey) return;
  const unit = findUnit(run.match, activeKey);
  pushEvent(
    run.events,
    run.clock,
    "pass",
    activeKey,
    null,
    `${unit ? unit.name : activeKey} pasa.`,
  );
  endTurn(run);
}

export function scriptFor(scenario: ComparableScenario): Order[] {
  if (scenario === "cell-contest") {
    return [
      moveOrder("vega-move", "vega", { x: 4, y: 4 }),
      moveOrder("ivo-move", "ivo", { x: 4, y: 4 }),
    ];
  }
  if (scenario === "target-falls") {
    return [attackOrder("vega-hit", "vega", "ogre"), attackOrder("ivo-hit", "ivo", "ogre")];
  }
  return [
    moveOrder("vega-move", "vega", { x: 3, y: 6 }),
    moveOrder("ivo-move", "ivo", { x: 5, y: 6 }),
  ];
}

function toResult(run: RealTimeRun | TurnsRun, scenario: ScenarioName, mode: Mode): ScenarioResult {
  return {
    scenario,
    mode,
    simulatedSeconds: run.clock,
    rejectedOrders: run.rejectedOrders,
    cancelledOrders: run.cancelledOrders,
    errors: run.rejectedOrders + run.cancelledOrders,
    round: run.match.round,
    order: [...run.match.order],
    units: snapshotUnits(run.match),
    events: run.events.map((event) => ({ ...event })),
    log: [...run.match.log],
  };
}

export function runRealTimeScenario(name: ComparableScenario): ScenarioResult {
  const run = startRealTime(name);
  const draft = scriptFor(name).reduce<Order[]>((acc, order) => upsertOrder(acc, order), []);
  const confirmed = confirmDraft(run, draft);
  if (!confirmed.ok) throw new Error("El guion del experimento no es una orden válida.");
  resumeRun(run);
  let guard = 0;
  while (run.phase === "running" && guard < 1000) {
    advanceRun(run, 1);
    guard += 1;
  }
  if (run.phase !== "finished") throw new Error("El experimento en tiempo real no terminó.");
  return toResult(run, name, "rt-pause");
}

export function runTurnsScenario(name: ComparableScenario): ScenarioResult {
  const run = startTurns(name);
  const scripted = scriptFor(name).map(cloneOrder);
  let guard = 0;
  while (scripted.length > 0 && guard < 1000) {
    guard += 1;
    const activeKey = run.match.order[0];
    if (!activeKey) break;
    const index = scripted.findIndex((order) => order.actor === activeKey);
    if (index === -1) {
      passTurn(run);
      continue;
    }
    const order = scripted[index];
    if (!order) break;
    scripted.splice(index, 1);
    const confirmed = confirmTurn(run, order);
    if (!confirmed.ok) passTurn(run);
  }
  const roundAtEnd = run.match.round;
  let finishGuard = 0;
  while (run.match.round === roundAtEnd && finishGuard < 100) {
    finishGuard += 1;
    passTurn(run);
  }
  run.phase = "finished";
  pushEvent(run.events, run.clock, "finish", null, null, "Fin del experimento.");
  return toResult(run, name, "turns");
}

function unitHp(state: SceneSnapshot, key: string): number {
  const unit = state.units.find((item) => item.key === key);
  return unit ? unit.hp : -1;
}

export function runPauseExperiment(): PauseExperiment {
  const run = startRealTime("pause-edit-resume");
  const initial = [
    moveOrder("vega-move", "vega", { x: 3, y: 7 }),
    moveOrder("ivo-move", "ivo", { x: 5, y: 7 }),
  ].reduce<Order[]>((acc, order) => upsertOrder(acc, order), []);
  const firstConfirm = confirmDraft(run, initial);
  if (!firstConfirm.ok) throw new Error("Las órdenes iniciales de la pausa no son válidas.");
  resumeRun(run);
  advanceRun(run, 1);
  pauseRun(run);
  const beforeWait = snapshotMatch(run.match, run.clock);
  const scheduledBeforeWait = run.scheduled.map((item) => item.step).join(",");
  advanceRun(run, 60);
  const afterWait = snapshotMatch(run.match, run.clock);
  const pausedFrozen =
    run.clock === 1 &&
    run.phase === "paused" &&
    JSON.stringify(beforeWait) === JSON.stringify(afterWait) &&
    scheduledBeforeWait === run.scheduled.map((item) => item.step).join(",");

  const baseDraft = createDraft(run);
  const editedDraft = upsertOrder(baseDraft, attackOrder("ivo-hit", "ivo", "ogre"));
  const beforePreview = snapshotMatch(run.match, run.clock);
  const originalPreview = previewDraft(run, baseDraft);
  const editedPreview = previewDraft(run, editedDraft);
  const afterPreview = snapshotMatch(run.match, run.clock);
  const previewDidNotMutate =
    JSON.stringify(beforePreview) === JSON.stringify(afterPreview) &&
    run.scheduled.length === 2 &&
    run.phase === "paused";
  const editChangedTarget =
    unitHp(originalPreview.finalState, "ogre") === 10 &&
    unitHp(editedPreview.finalState, "ogre") === 0;

  const beforeConfirm = snapshotMatch(run.match, run.clock);
  const confirmed = confirmDraft(run, editedDraft);
  if (!confirmed.ok) throw new Error("La edición en pausa no se pudo confirmar.");
  const afterConfirm = snapshotMatch(run.match, run.clock);
  const confirmClockUnchanged = run.clock === beforeConfirm.clock && run.clock === 1;
  const confirmMutatedLog = afterConfirm.log.length > beforeConfirm.log.length;

  resumeRun(run);
  let guard = 0;
  while (run.phase === "running" && guard < 1000) {
    advanceRun(run, 1);
    guard += 1;
  }
  if (run.phase !== "finished") throw new Error("La pausa editada no terminó.");
  return {
    scenario: "pause-edit-resume",
    mode: "rt-pause",
    pausedClock: 1,
    pausedFrozen,
    previewDidNotMutate,
    editChangedTarget,
    confirmClockUnchanged,
    confirmMutatedLog,
    originalPreview,
    editedPreview,
    result: toResult(run, "pause-edit-resume", "rt-pause"),
  };
}

export function buildReport(): Report {
  const scenarios: ComparableScenario[] = ["cell-contest", "target-falls", "parallel-orders"];
  const simulated: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    simulated.push(runRealTimeScenario(scenario));
    simulated.push(runTurnsScenario(scenario));
  }
  return {
    experiment: "pausa-tactica",
    note: "Escena aislada y determinista. Los tiempos son simulados; el tiempo humano está pendiente de medir con personas.",
    simulated,
    pause: runPauseExperiment(),
    humanTime: {
      status: "pending",
      measured: null,
      note: "Pendiente de cronometrar con participantes; el bot no lo estima ni lo rellena.",
    },
    decision: "pending",
    decisionOwner: "Luis",
  };
}

export function formatReport(report: Report): string {
  const lines: string[] = [];
  lines.push("Pausa táctica · experimento aislado (sin partidas ni ATB)");
  lines.push("");
  lines.push("Tiempo simulado (determinista, 1 celda = 1 s):");
  lines.push("Escenario         Modo       Segundos  Rechazadas  Canceladas  Errores");
  for (const item of report.simulated) {
    lines.push(
      `${item.scenario.padEnd(17)} ${item.mode.padEnd(10)} ${String(item.simulatedSeconds).padStart(8)} ${String(item.rejectedOrders).padStart(11)} ${String(item.cancelledOrders).padStart(11)} ${String(item.errors).padStart(8)}`,
    );
  }
  const pause = report.pause;
  lines.push("");
  lines.push(
    `Pausa, edición y reanudación: congelada a los ${pause.pausedClock} s = ${pause.pausedFrozen ? "sí" : "no"}; vista previa sin mutar = ${pause.previewDidNotMutate ? "sí" : "no"}; la edición cambia el resultado = ${pause.editChangedTarget ? "sí" : "no"}; confirmar no avanza el reloj = ${pause.confirmClockUnchanged ? "sí" : "no"}; duración simulada = ${pause.result.simulatedSeconds} s; errores = ${pause.result.errors}.`,
  );
  lines.push("");
  lines.push(
    `Tiempo humano: ${report.humanTime.status === "pending" ? "pendiente" : report.humanTime.status}. ${report.humanTime.note}`,
  );
  lines.push(
    "Decisión: pendiente de Luis. Este experimento no elige entre mantener, ampliar o descartar.",
  );
  return lines.join("\n");
}

if (import.meta.main) {
  const report = buildReport();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatReport(report));
  }
}
