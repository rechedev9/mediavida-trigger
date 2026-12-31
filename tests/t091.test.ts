import { describe, expect, spyOn, test } from "bun:test";
import type { Stats, TechDef } from "../src/data/types";
import { finishTurn, spendAction, spendSteps } from "../src/game/tactics/budget";
import { ROUND_STEPS, startRound } from "../src/game/tactics/initiative";
import { pathTo, paths } from "../src/game/tactics/path";
import { resolve } from "../src/game/tactics/resolve";
import {
  type Board,
  type Cell,
  type Device,
  type Match,
  type Unit,
  distance,
  same,
} from "../src/game/tactics/types";
import { Walk } from "../src/game/tactics/walk";

const WIDTH = 16;
const HEIGHT = 9;

const BASE_STATS: Stats = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

type Rng = {
  next: () => number;
  int: (max: number) => number;
  pick: <T>(items: readonly T[]) => T;
  chance: (probability: number) => boolean;
};

function makeRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const int = (max: number): number => Math.floor(next() * max);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[int(items.length)];
    if (item === undefined) throw new Error("Lista vacía en el generador sembrado");
    return item;
  };
  const chance = (probability: number): boolean => next() < probability;
  return { next, int, pick, chance };
}

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

function inside(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function makeUnit(spec: {
  key: string;
  side: "party" | "enemy";
  x: number;
  y: number;
  speed: number;
  hp?: number;
  mp?: number;
  steps?: number;
  action?: boolean;
  bonus?: boolean;
  reaction?: boolean;
  reserved?: boolean;
}): Unit {
  const hp = spec.hp ?? 10;
  return {
    key: spec.key,
    id: spec.key,
    side: spec.side,
    name: spec.key,
    level: 1,
    x: spec.x,
    y: spec.y,
    hp,
    maxHp: hp,
    mp: spec.mp ?? 6,
    maxMp: 6,
    stats: { ...BASE_STATS, velocidad: spec.speed },
    steps: spec.steps ?? 4,
    action: spec.action ?? true,
    bonus: spec.bonus ?? true,
    reaction: spec.reaction ?? true,
    reserved: spec.reserved ?? false,
  };
}

function makeBoard(
  obstacles: { walls?: readonly string[]; tables?: readonly string[] } = {},
): Board {
  const wallSet = new Set(obstacles.walls ?? []);
  const tableSet = new Set(obstacles.tables ?? []);
  return {
    left: 0,
    top: 0,
    width: WIDTH,
    height: HEIGHT,
    terrain(p: Cell) {
      if (p.x < 0 || p.x >= WIDTH || p.y < 0 || p.y >= HEIGHT) return "wall";
      const key = cellKey(p);
      if (wallSet.has(key)) return "wall";
      if (tableSet.has(key)) return "table";
      return "floor";
    },
  };
}

function collectCells(m: Match, predicate: (cell: Cell) => boolean): Cell[] {
  const cells: Cell[] = [];
  for (let y = m.board.top; y < m.board.top + m.board.height; y++) {
    for (let x = m.board.left; x < m.board.left + m.board.width; x++) {
      const cell = { x, y };
      if (predicate(cell)) cells.push(cell);
    }
  }
  return cells;
}

function fingerprint(m: Match): string {
  const terrain: string[] = [];
  for (let y = m.board.top; y < m.board.top + m.board.height; y++) {
    for (let x = m.board.left; x < m.board.left + m.board.width; x++) {
      terrain.push(m.board.terrain({ x, y }));
    }
  }
  return JSON.stringify({
    board: {
      left: m.board.left,
      top: m.board.top,
      width: m.board.width,
      height: m.board.height,
      terrain,
    },
    units: m.units,
    devices: m.devices,
    intents: m.intents,
    round: m.round,
    order: m.order,
    log: m.log,
    flags: m.flags,
  });
}

function expectedOrder(m: Match): string[] {
  const seen = new Set<string>();
  const entries: { unit: Unit; index: number }[] = [];
  m.units.forEach((unit, index) => {
    if (!alive(unit) || seen.has(unit.key)) return;
    seen.add(unit.key);
    entries.push({ unit, index });
  });
  return entries
    .toSorted(
      (a, b) =>
        b.unit.stats.velocidad - a.unit.stats.velocidad ||
        (a.unit.side === "party" ? 0 : 1) - (b.unit.side === "party" ? 0 : 1) ||
        a.index - b.index,
    )
    .map(({ unit }) => unit.key);
}

function sameRoute(a: readonly Cell[], b: readonly Cell[]): boolean {
  return (
    a.length === b.length &&
    a.every((cell, index) => {
      const other = b[index];
      return other !== undefined && same(cell, other);
    })
  );
}

function failureReport(seed: number, sequence: readonly string[], message: string): string {
  return `Semilla ${seed} (0x${(seed >>> 0).toString(16)}): ${message}\nSecuencia: ${JSON.stringify(sequence)}`;
}

function activeUnit(m: Match): Unit | undefined {
  const key = m.order[0];
  if (key === undefined) return undefined;
  return m.units.find((unit) => unit.key === key);
}

function singleTech(actorId: string, mp: number): TechDef {
  return {
    id: "t091",
    name: "Prueba",
    desc: "Prueba",
    mp,
    kind: "magic",
    element: null,
    power: 1,
    target: "enemy",
    users: [actorId],
    minLevel: 1,
    fx: "slash",
    sfx: "hit",
  };
}

function buildScenario(seed: number): { match: Match; rng: Rng } {
  const rng = makeRng(seed);
  const walls: string[] = [];
  const tablesList: string[] = [];
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const roll = rng.next();
      if (roll < 0.08) walls.push(cellKey({ x, y }));
      else if (roll < 0.11) tablesList.push(cellKey({ x, y }));
    }
  }
  const board = makeBoard({ walls, tables: tablesList });
  const floor = collectCells(
    { board, units: [], devices: [], intents: [], round: 1, order: [], log: [], flags: {} },
    (cell) => board.terrain(cell) === "floor",
  );
  const count = 4 + rng.int(2);
  if (floor.length < count + 2) throw new Error("El escenario sembrado se quedó sin suelo libre");
  const units: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const cell = floor.splice(rng.int(floor.length), 1)[0];
    if (!cell) throw new Error("No hay casilla para una unidad");
    units.push(
      makeUnit({
        key: `u${i}`,
        side: i % 2 === 0 ? "party" : "enemy",
        x: cell.x,
        y: cell.y,
        speed: 3 + rng.int(8),
        hp: 8 + rng.int(7),
        mp: rng.int(7),
        steps: rng.int(ROUND_STEPS + 1),
        action: rng.chance(0.5),
        bonus: rng.chance(0.5),
        reaction: rng.chance(0.5),
        reserved: rng.chance(0.25),
      }),
    );
  }
  const devices: Device[] = [];
  for (let i = 0; i < 2; i++) {
    const cell = floor.splice(rng.int(floor.length), 1)[0];
    if (!cell) throw new Error("No hay casilla para un dispositivo");
    devices.push({
      id: `d${i}`,
      kind: i === 0 ? "power" : "server",
      on: true,
      x: cell.x,
      y: cell.y,
    });
  }
  return {
    match: {
      board,
      units,
      devices,
      intents: [],
      round: 1,
      order: [],
      log: [],
      flags: {},
    },
    rng,
  };
}

type SimulationResult = {
  trace: string[];
  final: string;
  rounds: number;
};

function simulate(seed: number, operations = 120): SimulationResult {
  const trace: string[] = [];
  try {
    const { match: m, rng } = buildScenario(seed);
    const check = (condition: boolean, message: string): void => {
      if (!condition) throw new Error(failureReport(seed, trace, message));
    };

    const checkInvariants = (label: string): void => {
      check(Number.isInteger(m.round) && m.round >= 1, `${label}: ronda inválida ${m.round}`);
      const keys = new Set(m.units.map((unit) => unit.key));
      const orderSeen = new Set<string>();
      for (const key of m.order) {
        check(keys.has(key), `${label}: el orden contiene una clave inexistente (${key})`);
        check(!orderSeen.has(key), `${label}: el orden duplica la clave ${key}`);
        orderSeen.add(key);
        const unit = m.units.find((candidate) => candidate.key === key);
        check(
          unit !== undefined && alive(unit),
          `${label}: el orden contiene una unidad caída (${key})`,
        );
      }
      if (m.order.length > 0) {
        const head = activeUnit(m);
        check(head !== undefined && alive(head), `${label}: order[0] no es una unidad viva`);
      }
      const livingCells = new Map<string, string>();
      for (const unit of m.units) {
        check(
          Number.isFinite(unit.steps) &&
            Number.isInteger(unit.steps) &&
            unit.steps >= 0 &&
            unit.steps <= ROUND_STEPS,
          `${label}: ${unit.key} tiene un presupuesto de pasos inválido (${unit.steps})`,
        );
        check(
          Number.isFinite(unit.mp) && unit.mp >= 0 && unit.mp <= unit.maxMp,
          `${label}: ${unit.key} tiene PM inválidos (${unit.mp})`,
        );
        check(
          Number.isFinite(unit.hp) && unit.hp >= 0 && unit.hp <= unit.maxHp,
          `${label}: ${unit.key} tiene PV inválidos (${unit.hp})`,
        );
        check(inside(m.board, unit), `${label}: ${unit.key} ocupa una casilla fuera del tablero`);
        check(m.board.terrain(unit) !== "wall", `${label}: ${unit.key} ocupa una pared`);
        check(
          !m.devices.some((device) => same(device, unit)),
          `${label}: ${unit.key} ocupa un dispositivo`,
        );
        if (alive(unit)) {
          check(m.board.terrain(unit) !== "table", `${label}: ${unit.key} ocupa una mesa`);
          const key = cellKey(unit);
          const other = livingCells.get(key);
          check(other === undefined, `${label}: ${unit.key} comparte casilla con ${other ?? "?"}`);
          livingCells.set(key, unit.key);
        }
      }
    };

    const startNewRoundChecked = (label: string): void => {
      const roundBefore = m.round;
      const reservedBefore = new Map<string, boolean>();
      for (const unit of m.units) reservedBefore.set(unit.key, unit.reserved);
      const deadBefore = m.units
        .filter((unit) => !alive(unit))
        .map((unit) => ({
          key: unit.key,
          steps: unit.steps,
          action: unit.action,
          bonus: unit.bonus,
          reaction: unit.reaction,
        }));
      startRound(m);
      check(m.round === roundBefore, `${label}: startRound no debe cambiar la ronda`);
      const expected = expectedOrder(m);
      check(
        m.order.length === expected.length &&
          m.order.every((key, index) => key === expected[index]),
        `${label}: orden incorrecto ${JSON.stringify(m.order)} != ${JSON.stringify(expected)}`,
      );
      for (const unit of m.units) {
        check(
          unit.reserved === reservedBefore.get(unit.key),
          `${label}: reserved cambió en ${unit.key}`,
        );
        if (alive(unit)) {
          check(
            unit.steps === ROUND_STEPS && unit.action && unit.bonus && unit.reaction,
            `${label}: ${unit.key} no recibió los presupuestos frescos de ronda`,
          );
        }
      }
      for (const before of deadBefore) {
        const unit = m.units.find((candidate) => candidate.key === before.key);
        check(
          unit !== undefined &&
            unit.steps === before.steps &&
            unit.action === before.action &&
            unit.bonus === before.bonus &&
            unit.reaction === before.reaction,
          `${label}: una unidad caída cambió su presupuesto (${before.key})`,
        );
      }
    };

    const doLegalMove = (): void => {
      const actor = activeUnit(m);
      if (!actor) {
        trace.push(`r${m.round} mover:sin-activo`);
        return;
      }
      if (!alive(actor) || actor.steps <= 0) {
        trace.push(`r${m.round} mover:${actor.key} sin-pasos`);
        const snapshot = fingerprint(m);
        check(paths(m, actor).length === 0, "sin pasos paths debe quedar vacío");
        const probe = { x: actor.x + 1, y: actor.y };
        if (inside(m.board, probe) && !same(probe, actor)) {
          check(pathTo(m, actor, probe) === null, "sin pasos pathTo debe ser null");
        }
        check(!spendSteps(actor, 1), "spendSteps no debe permitir sobregiro");
        check(actor.steps >= 0, "los pasos nunca deben quedar negativos");
        check(fingerprint(m) === snapshot, "previsualizar sin pasos no debe mutar");
        return;
      }
      const atOrigin = pathTo(m, actor, { x: actor.x, y: actor.y });
      check(atOrigin !== null && atOrigin.length === 0, "pathTo al origen debe ser una ruta vacía");
      const options = paths(m, actor);
      if (options.length === 0) {
        trace.push(`r${m.round} mover:${actor.key} sin-ruta`);
        return;
      }
      const route = rng.pick(options);
      const destination = route[route.length - 1];
      if (!destination) throw new Error("paths devolvió una ruta vacía");
      trace.push(
        `r${m.round} mover:${actor.key}->${destination.x},${destination.y} coste=${route.length}`,
      );
      const before = fingerprint(m);
      check(
        route.length > 0 && route.length <= actor.steps,
        "la ruta excede el presupuesto de pasos",
      );
      let previous: Cell = { x: actor.x, y: actor.y };
      const seenCells = new Set<string>();
      for (const step of route) {
        check(distance(previous, step) === 1, "la ruta no avanza en ortogonal");
        check(inside(m.board, step), "la ruta sale del tablero");
        check(m.board.terrain(step) !== "wall", "la ruta cruza una pared");
        check(m.board.terrain(step) !== "table", "la ruta cruza una mesa");
        check(!m.devices.some((device) => same(device, step)), "la ruta cruza un dispositivo");
        check(
          !m.units.some(
            (other) =>
              other !== actor && other.key !== actor.key && alive(other) && same(other, step),
          ),
          "la ruta cruza una unidad viva",
        );
        const key = cellKey(step);
        check(!seenCells.has(key), "la ruta repite una casilla");
        seenCells.add(key);
        previous = step;
      }
      const viaPathTo = pathTo(m, actor, destination);
      check(viaPathTo !== null, "pathTo debe encontrar el destino que ofrece paths");
      if (viaPathTo !== null) {
        check(sameRoute(viaPathTo, route), "pathTo no coincide con la ruta de paths");
      }
      check(fingerprint(m) === before, "previsualizar la ruta no debe mutar el encuentro");
      const stepsBefore = actor.steps;
      const othersBefore = m.units
        .filter((unit) => unit !== actor)
        .map((unit) => ({
          key: unit.key,
          x: unit.x,
          y: unit.y,
          steps: unit.steps,
          action: unit.action,
          hp: unit.hp,
          mp: unit.mp,
        }));
      const walk = new Walk(actor, route, true);
      check(
        walk.position.x === destination.x && walk.position.y === destination.y,
        "Walk no termina en la casilla destino",
      );
      check(
        actor.x === destination.x && actor.y === destination.y,
        "la unidad no queda en la casilla destino",
      );
      check(
        actor.steps === stepsBefore - route.length,
        `coste de movimiento incorrecto: ${actor.steps} != ${stepsBefore - route.length}`,
      );
      check(walk.update(0), "una ruta reducida debe terminar de inmediato");
      for (const snapshot of othersBefore) {
        const unit = m.units.find((candidate) => candidate.key === snapshot.key);
        check(
          unit !== undefined &&
            unit.x === snapshot.x &&
            unit.y === snapshot.y &&
            unit.steps === snapshot.steps &&
            unit.action === snapshot.action &&
            unit.hp === snapshot.hp &&
            unit.mp === snapshot.mp,
          "mover una unidad no debe alterar a las demás",
        );
      }
    };

    const doInvalidMove = (): void => {
      const actor = activeUnit(m);
      if (!actor) {
        trace.push(`r${m.round} mover-invalido:sin-activo`);
        return;
      }
      const before = fingerprint(m);
      const sub = rng.int(7);
      if (sub === 0) {
        const outside = rng.pick([
          { x: m.board.left - 1, y: actor.y },
          { x: m.board.left + m.board.width, y: actor.y },
          { x: actor.x, y: m.board.top - 1 },
          { x: actor.x, y: m.board.top + m.board.height },
          { x: Number.NaN, y: actor.y },
        ]);
        trace.push(`r${m.round} mover-invalido:${actor.key} fuera=${outside.x},${outside.y}`);
        check(pathTo(m, actor, outside) === null, "fuera del tablero debe ser inalcanzable");
        check(fingerprint(m) === before, "pathTo no debe mutar el encuentro");
        return;
      }
      if (sub === 1) {
        const walls = collectCells(m, (cell) => m.board.terrain(cell) === "wall");
        if (walls.length === 0) {
          trace.push(`r${m.round} mover-invalido:${actor.key} sin-muros`);
          return;
        }
        const target = rng.pick(walls);
        trace.push(`r${m.round} mover-invalido:${actor.key} muro=${cellKey(target)}`);
        check(pathTo(m, actor, target) === null, "una pared debe bloquear pathTo");
        check(fingerprint(m) === before, "pathTo a pared no debe mutar");
        return;
      }
      if (sub === 2) {
        const tables = collectCells(m, (cell) => m.board.terrain(cell) === "table");
        if (tables.length === 0) {
          trace.push(`r${m.round} mover-invalido:${actor.key} sin-mesas`);
          return;
        }
        const target = rng.pick(tables);
        trace.push(`r${m.round} mover-invalido:${actor.key} mesa=${cellKey(target)}`);
        check(pathTo(m, actor, target) === null, "una mesa debe bloquear pathTo");
        check(fingerprint(m) === before, "pathTo a mesa no debe mutar");
        return;
      }
      if (sub === 3) {
        if (m.devices.length === 0) {
          trace.push(`r${m.round} mover-invalido:${actor.key} sin-dispositivos`);
          return;
        }
        const device = rng.pick(m.devices);
        trace.push(`r${m.round} mover-invalido:${actor.key} dispositivo=${device.x},${device.y}`);
        check(
          pathTo(m, actor, { x: device.x, y: device.y }) === null,
          "un dispositivo debe bloquear pathTo",
        );
        check(fingerprint(m) === before, "pathTo a dispositivo no debe mutar");
        return;
      }
      if (sub === 4) {
        const other = m.units.find((unit) => unit !== actor && alive(unit));
        if (!other) {
          trace.push(`r${m.round} mover-invalido:${actor.key} sin-rival`);
          return;
        }
        trace.push(`r${m.round} mover-invalido:${actor.key} ocupada=${other.x},${other.y}`);
        check(
          pathTo(m, actor, { x: other.x, y: other.y }) === null,
          "una casilla ocupada por un ser vivo debe bloquear pathTo",
        );
        check(fingerprint(m) === before, "pathTo a casilla ocupada no debe mutar");
        return;
      }
      if (sub === 5) {
        const far = collectCells(
          m,
          (cell) =>
            m.board.terrain(cell) === "floor" &&
            !m.devices.some((device) => same(device, cell)) &&
            !m.units.some((unit) => alive(unit) && same(unit, cell)) &&
            distance(actor, cell) > actor.steps,
        );
        if (far.length === 0) {
          trace.push(`r${m.round} mover-invalido:${actor.key} sin-lejanos`);
          return;
        }
        const target = rng.pick(far);
        trace.push(`r${m.round} mover-invalido:${actor.key} lejos=${cellKey(target)}`);
        check(
          pathTo(m, actor, target) === null,
          "un destino más allá del presupuesto debe ser inalcanzable",
        );
        check(fingerprint(m) === before, "pathTo fuera de presupuesto no debe mutar");
        return;
      }
      trace.push(`r${m.round} presupuesto-invalido:${actor.key} pasos=${actor.steps}`);
      const stepsBefore = actor.steps;
      for (const amount of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, stepsBefore + 1]) {
        check(!spendSteps(actor, amount), `spendSteps(${String(amount)}) debe rechazarse`);
        check(actor.steps === stepsBefore, "un gasto rechazado no debe cambiar los pasos");
      }
      check(spendSteps(actor, 0), "spendSteps(0) debe aceptarse sin coste");
      check(actor.steps === stepsBefore, "spendSteps(0) no debe cambiar los pasos");
      check(fingerprint(m) === before, "los rechazos de presupuesto no deben mutar");
    };

    const doLegalAction = (): void => {
      const actor = activeUnit(m);
      const target = actor
        ? m.units.find((unit) => unit !== actor && alive(unit) && unit.side !== actor.side)
        : undefined;
      if (!actor || !alive(actor) || !actor.action || !target) {
        if (actor) {
          trace.push(`r${m.round} accion:${actor.key} no-disponible`);
          const snapshot = fingerprint(m);
          if (!alive(actor) || !actor.action) {
            if (target) {
              check(
                !resolve(m, actor, null, [target], [1]),
                "un actor sin acción no puede volver a actuar",
              );
            }
            if (!actor.action) {
              check(!spendAction(actor), "spendAction no debe gastar dos veces");
            }
            check(fingerprint(m) === snapshot, "la acción rechazada no debe mutar");
          }
        }
        return;
      }
      const useTech = actor.mp >= 2 && rng.chance(0.5);
      const technique = useTech ? singleTech(actor.id, 2) : null;
      const cost = technique ? technique.mp : 0;
      trace.push(
        `r${m.round} accion:${actor.key}->${target.key} ${useTech ? "tecnica" : "basico"} coste=${cost}`,
      );
      const mpBefore = actor.mp;
      const hpBefore = target.hp;
      const orderBefore = [...m.order];
      check(resolve(m, actor, technique, [target], [1]), "una acción legal debe resolverse");
      const actionAfter: boolean = actor.action;
      check(!actionAfter, "la acción legal debe consumir la acción");
      check(
        actor.mp === mpBefore - cost && actor.mp >= 0,
        `coste de PM incorrecto: ${actor.mp} != ${mpBefore - cost}`,
      );
      check(target.hp === Math.max(0, hpBefore - 1), "el daño de la acción legal no coincide");
      const livingKeys = new Set(m.units.filter(alive).map((unit) => unit.key));
      const expectedAfter = orderBefore.filter((key) => livingKeys.has(key));
      check(
        m.order.length === expectedAfter.length &&
          m.order.every((key, index) => key === expectedAfter[index]),
        "resolve debe retirar del orden a los caídos",
      );
      const retryTarget = m.units.find(
        (unit) => unit !== actor && alive(unit) && unit.side !== actor.side,
      );
      const after = fingerprint(m);
      if (retryTarget) {
        check(
          !resolve(m, actor, null, [retryTarget], [1]),
          "el actor no puede actuar dos veces sin permiso",
        );
      }
      check(!spendAction(actor), "spendAction no puede consumirse dos veces");
      check(fingerprint(m) === after, "el segundo intento rechazado no debe mutar");
    };

    const doInvalidAction = (): void => {
      const sub = rng.int(5);
      const actor = activeUnit(m);
      if (sub === 0) {
        trace.push(`r${m.round} accion-invalida:inactivo`);
        const inactive = m.units.find((unit) => alive(unit) && unit !== actor);
        if (!inactive) return;
        const target = m.units.find((unit) => alive(unit) && unit.side !== inactive.side);
        if (!target) return;
        const snapshot = fingerprint(m);
        check(!resolve(m, inactive, null, [target], [1]), "un actor inactivo no puede actuar");
        check(
          !resolve(m, inactive, singleTech(inactive.id, 0), [target], [1]),
          "un actor inactivo no puede usar una técnica",
        );
        check(fingerprint(m) === snapshot, "el rechazo por inactividad no debe mutar");
        return;
      }
      if (sub === 1) {
        trace.push(`r${m.round} accion-invalida:sin-accion`);
        const spent = m.units.find((unit) => alive(unit) && !unit.action);
        if (!spent) return;
        const target = m.units.find(
          (unit) => unit !== spent && alive(unit) && unit.side !== spent.side,
        );
        const snapshot = fingerprint(m);
        if (target) {
          check(
            !resolve(m, spent, null, [target], [1]),
            "un actor sin acción no puede actuar dos veces",
          );
        }
        check(!spendAction(spent), "spendAction no debe consumir dos veces");
        check(fingerprint(m) === snapshot, "el rechazo por falta de acción no debe mutar");
        return;
      }
      if (sub === 2) {
        trace.push(`r${m.round} accion-invalida:pm-insuficiente`);
        if (!actor || !alive(actor) || !actor.action) return;
        const target = m.units.find(
          (unit) => unit !== actor && alive(unit) && unit.side !== actor.side,
        );
        if (!target) return;
        const snapshot = fingerprint(m);
        const expensive = singleTech(actor.id, actor.mp + 2);
        check(
          !resolve(m, actor, expensive, [target], [1]),
          "sin PM suficientes la técnica debe rechazarse",
        );
        check(fingerprint(m) === snapshot, "el rechazo por PM no debe mutar");
        return;
      }
      if (sub === 3) {
        trace.push(`r${m.round} accion-invalida:blanco-o-magnitud`);
        if (!actor || !alive(actor) || !actor.action) return;
        const target = m.units.find(
          (unit) => unit !== actor && alive(unit) && unit.side !== actor.side,
        );
        const fallen = m.units.find((unit) => !alive(unit) && unit.side !== actor.side);
        const snapshot = fingerprint(m);
        if (fallen) {
          check(!resolve(m, actor, null, [fallen], [1]), "no se puede atacar a una unidad caída");
        }
        if (target) {
          check(!resolve(m, actor, null, [target], [0]), "magnitud cero inválida");
          check(!resolve(m, actor, null, [target], [Number.NaN]), "magnitud NaN inválida");
        }
        check(fingerprint(m) === snapshot, "el rechazo por blanco o magnitud no debe mutar");
        return;
      }
      trace.push(`r${m.round} accion-invalida:ajeno`);
      if (!actor || !alive(actor)) return;
      const target = m.units.find(
        (unit) => unit !== actor && alive(unit) && unit.side !== actor.side,
      );
      if (!target) return;
      const outsider = makeUnit({
        key: "ajeno",
        side: "party",
        x: actor.x,
        y: actor.y,
        speed: 1,
        hp: 10,
        mp: 6,
        action: true,
      });
      const snapshot = fingerprint(m);
      check(!resolve(m, outsider, null, [target], [1]), "una unidad ajena no puede actuar");
      check(fingerprint(m) === snapshot, "el rechazo por unidad ajena no debe mutar");
    };

    const doFinishTurn = (): void => {
      const orderBefore = [...m.order];
      const roundBefore = m.round;
      const unitsBefore = m.units.map((unit) => ({
        key: unit.key,
        x: unit.x,
        y: unit.y,
        hp: unit.hp,
        mp: unit.mp,
        steps: unit.steps,
        action: unit.action,
        bonus: unit.bonus,
        reaction: unit.reaction,
        reserved: unit.reserved,
      }));
      trace.push(`r${m.round} fin-turno:${orderBefore[0] ?? "vacio"} orden=${orderBefore.length}`);
      finishTurn(m);
      const livingKeys = new Set(m.units.filter(alive).map((unit) => unit.key));
      const expected = orderBefore.slice(1).filter((key) => livingKeys.has(key));
      check(
        m.order.length === expected.length &&
          m.order.every((key, index) => key === expected[index]),
        "finishTurn debe quitar la cabeza y los caídos sin tocar el resto",
      );
      check(m.round === roundBefore, "finishTurn no debe avanzar la ronda");
      for (const snapshot of unitsBefore) {
        const unit = m.units.find((candidate) => candidate.key === snapshot.key);
        check(
          unit !== undefined &&
            unit.x === snapshot.x &&
            unit.y === snapshot.y &&
            unit.hp === snapshot.hp &&
            unit.mp === snapshot.mp &&
            unit.steps === snapshot.steps &&
            unit.action === snapshot.action &&
            unit.bonus === snapshot.bonus &&
            unit.reaction === snapshot.reaction &&
            unit.reserved === snapshot.reserved,
          "finishTurn no debe alterar las unidades",
        );
      }
      if (m.order.length === 0) {
        trace.push(`r${m.round} fin-turno:vacio`);
        const emptyBefore = fingerprint(m);
        finishTurn(m);
        check(m.order.length === 0, "finishTurn con el orden vacío debe dejarlo vacío");
        check(m.round === roundBefore, "finishTurn con el orden vacío no debe avanzar la ronda");
        check(fingerprint(m) === emptyBefore, "finishTurn con el orden vacío no debe mutar");
        if (m.units.some(alive)) {
          m.round += 1;
          trace.push(`r${m.round} nueva-ronda`);
          startNewRoundChecked("nueva ronda");
        }
      }
    };

    check(m.round === 1, "la ronda inicial debe ser 1");
    trace.push(`r${m.round} inicio`);
    startNewRoundChecked("inicio");
    checkInvariants("inicio");

    for (let index = 0; index < operations; index++) {
      if (!m.units.some(alive)) {
        trace.push(`r${m.round} pausa:sin-vivos`);
        break;
      }
      const roll = rng.next();
      if (roll < 0.32) doLegalMove();
      else if (roll < 0.54) doInvalidMove();
      else if (roll < 0.76) doLegalAction();
      else if (roll < 0.9) doInvalidAction();
      else doFinishTurn();
      checkInvariants(`paso ${index + 1}`);
    }
    checkInvariants("final");
    return { trace, final: fingerprint(m), rounds: m.round };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`Semilla ${seed}`)) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(failureReport(seed, trace, `error inesperado: ${detail}`), { cause: error });
  }
}

const SEEDS: readonly number[] = [0, 1, 80, 91, 2026, 0x5eed2036, 0xdeadbeef, 0xffffffff];

describe("T91: invariantes de turno y movimiento", () => {
  test("la ronda inicial es 1, el orden activo se respeta y se reinicia solo al acabar", () => {
    const hero = makeUnit({
      key: "p1",
      side: "party",
      x: 1,
      y: 1,
      speed: 9,
      mp: 4,
      steps: 2,
      action: false,
      bonus: false,
      reaction: false,
      reserved: true,
    });
    const foe = makeUnit({
      key: "e0",
      side: "enemy",
      x: 8,
      y: 4,
      speed: 9,
      steps: 0,
      action: false,
    });
    const slow = makeUnit({
      key: "p2",
      side: "party",
      x: 2,
      y: 2,
      speed: 5,
      steps: 0,
      action: false,
    });
    const fallen = makeUnit({
      key: "caido",
      side: "party",
      x: 3,
      y: 3,
      speed: 99,
      hp: 0,
      steps: 1,
      action: false,
    });
    const m: Match = {
      board: makeBoard(),
      units: [hero, foe, slow, fallen],
      devices: [],
      intents: [],
      round: 1,
      order: ["viejo", "caido"],
      log: [],
      flags: {},
    };

    startRound(m);
    expect(m.round).toBe(1);
    expect(m.order).toEqual(["p1", "e0", "p2"]);
    expect(hero).toMatchObject({
      steps: ROUND_STEPS,
      action: true,
      bonus: true,
      reaction: true,
      reserved: true,
    });
    expect(foe.steps).toBe(ROUND_STEPS);
    expect(slow.action).toBe(true);
    expect(fallen).toMatchObject({ steps: 1, action: false });

    expect(resolve(m, hero, null, [foe], [1])).toBe(true);
    expect(foe.hp).toBe(9);
    expect(hero.action).toBe(false);
    const afterAction = fingerprint(m);
    expect(resolve(m, hero, null, [foe], [1])).toBe(false);
    expect(spendAction(hero)).toBe(false);
    expect(resolve(m, slow, null, [foe], [1])).toBe(false);
    expect(fingerprint(m)).toBe(afterAction);

    slow.steps = 2;
    slow.action = false;
    slow.bonus = false;
    slow.reaction = false;
    slow.hp = 0;
    finishTurn(m);
    expect(m.order).toEqual(["e0"]);
    expect(m.round).toBe(1);
    expect(slow).toMatchObject({
      steps: 2,
      action: false,
      bonus: false,
      reaction: false,
    });

    finishTurn(m);
    expect(m.order).toEqual([]);
    expect(m.round).toBe(1);
    const empty = fingerprint(m);
    finishTurn(m);
    expect(m.order).toEqual([]);
    expect(m.round).toBe(1);
    expect(fingerprint(m)).toBe(empty);

    hero.reserved = true;
    m.round += 1;
    startRound(m);
    expect(m.order).toEqual(["p1", "e0"]);
    expect(hero).toMatchObject({
      steps: ROUND_STEPS,
      action: true,
      bonus: true,
      reaction: true,
      reserved: true,
    });
    expect(foe.action).toBe(true);
    expect(slow).toMatchObject({
      hp: 0,
      steps: 2,
      action: false,
      bonus: false,
      reaction: false,
    });
  });

  test("paths y pathTo respetan muros, mesas, ocupación, presupuesto y no mutan ni usan azar", () => {
    const hero = makeUnit({ key: "hero", side: "party", x: 4, y: 4, speed: 8, steps: 3 });
    const rival = makeUnit({ key: "rival", side: "enemy", x: 5, y: 4, speed: 7, steps: 4 });
    const ally = makeUnit({ key: "ally", side: "party", x: 4, y: 5, speed: 6, steps: 4 });
    const fallen = makeUnit({
      key: "fallen",
      side: "enemy",
      x: 3,
      y: 4,
      speed: 5,
      hp: 0,
      steps: 0,
    });
    const device: Device = { id: "d", kind: "power", on: true, x: 4, y: 3 };
    const m: Match = {
      board: makeBoard({ walls: ["6,3", "6,4", "6,5"], tables: ["4,6"] }),
      units: [hero, rival, ally, fallen],
      devices: [device],
      intents: [],
      round: 1,
      order: ["hero", "rival", "ally"],
      log: [],
      flags: {},
    };
    const spy = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("pathTo y paths no deben usar azar");
    });
    try {
      const before = fingerprint(m);
      const routes = paths(m, hero);
      expect(paths(m, hero)).toEqual(routes);
      expect(routes.length).toBeGreaterThan(0);
      const blocked = new Set(["6,3", "6,4", "6,5", "4,6", "4,3", "5,4", "4,5"]);
      const destinations = new Set<string>();
      for (const route of routes) {
        expect(route.length).toBeGreaterThan(0);
        expect(route.length).toBeLessThanOrEqual(hero.steps);
        let previous: Cell = { x: hero.x, y: hero.y };
        const seen = new Set<string>();
        for (const step of route) {
          expect(distance(previous, step)).toBe(1);
          expect(inside(m.board, step)).toBe(true);
          expect(m.board.terrain(step)).not.toBe("wall");
          expect(m.board.terrain(step)).not.toBe("table");
          expect(blocked.has(cellKey(step))).toBe(false);
          expect(seen.has(cellKey(step))).toBe(false);
          seen.add(cellKey(step));
          previous = step;
        }
        expect(same(previous, { x: hero.x, y: hero.y })).toBe(false);
        const destination = route[route.length - 1];
        expect(destination).toBeDefined();
        if (!destination) continue;
        const token = cellKey(destination);
        expect(destinations.has(token)).toBe(false);
        destinations.add(token);
        expect(pathTo(m, hero, destination)).toEqual(route);
      }

      expect(pathTo(m, hero, { x: 6, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 4, y: 6 })).toBeNull();
      expect(pathTo(m, hero, { x: 5, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 4, y: 3 })).toBeNull();
      expect(pathTo(m, hero, { x: -1, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 16, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 4, y: -1 })).toBeNull();
      expect(pathTo(m, hero, { x: 4, y: 9 })).toBeNull();
      expect(pathTo(m, hero, { x: Number.NaN, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 0, y: 4 })).toBeNull();
      expect(pathTo(m, hero, { x: 3, y: 4 })).toEqual([{ x: 3, y: 4 }]);
      expect(pathTo(m, hero, { x: 4, y: 4 })).toEqual([]);
      expect(fingerprint(m)).toBe(before);
      expect(paths(m, hero)).toEqual(routes);

      const route = pathTo(m, hero, { x: 1, y: 4 });
      expect(route).toEqual([
        { x: 3, y: 4 },
        { x: 2, y: 4 },
        { x: 1, y: 4 },
      ]);
      if (!route) return;
      const walk = new Walk(hero, route, false);
      let frames = 0;
      while (!walk.update(0.25) && frames < 20) frames++;
      expect(frames).toBeLessThan(20);
      expect(hero).toMatchObject({ x: 1, y: 4, steps: 0 });
      expect(walk.update(1)).toBe(true);
      expect(hero.steps).toBe(0);
      expect(spendSteps(hero, 1)).toBe(false);
      expect(hero.steps).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  test("secuencias sembradas legales e inválidas conservan orden, límites, ocupación y costes", () => {
    const spy = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("los módulos tácticos no deben usar azar");
    });
    try {
      for (const seed of SEEDS) {
        const result = simulate(seed);
        expect(result.trace.length).toBeGreaterThan(0);
        expect(result.rounds).toBeGreaterThanOrEqual(1);
      }
    } finally {
      spy.mockRestore();
    }
  });

  test("la misma semilla reproduce la misma secuencia y el mismo estado final", () => {
    for (const seed of [80, 91, 0x5eed2036]) {
      const first = simulate(seed);
      const second = simulate(seed);
      expect(second.trace).toEqual(first.trace);
      expect(second.final).toBe(first.final);
      expect(second.rounds).toBe(first.rounds);
    }
    expect(simulate(80).trace).not.toEqual(simulate(91).trace);
  });

  test("un fallo imprime la semilla y la secuencia completa", () => {
    const seed = 80;
    const sequence = ["r1 mover:u0->5,4 coste=2", "r1 fin-turno:u0 orden=4"];
    const report = failureReport(seed, sequence, "el actor ocupa una pared");
    expect(report).toContain(`Semilla ${seed}`);
    expect(report).toContain(`0x${(seed >>> 0).toString(16)}`);
    expect(report).toContain("el actor ocupa una pared");
    expect(report).toContain(JSON.stringify(sequence));
  });
});
