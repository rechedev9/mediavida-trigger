import type { Button } from "../src/engine/input";
import { memberDef } from "../src/data/party";
import { techDef } from "../src/data/techs";
import type { TechDef } from "../src/data/types";
import { techRange } from "../src/game/tactics/catalog";
import { rangeBonus } from "../src/game/tactics/height";
import { inRange } from "../src/game/tactics/range";
import type { TacticalScene } from "../src/game/tactics/scene";
import { specialty } from "../src/game/tactics/spec";
import {
  distance,
  same,
  type Board,
  type Cell,
  type Intent,
  type Match,
  type Order,
  type Unit,
} from "../src/game/tactics/types";

const ENVIRONMENT_PATTERNS: readonly [RegExp, number][] = [
  [/^Cortar corriente/, 100],
  [/^Interrumpir/, 90],
  [/^Volcar mesa/, 80],
  [/^Congelar /, 70],
  [/^Derramar/, 60],
  [/^Ventilador/, 50],
  [/^Sobrecargar con fuego/, 45],
  [/^Desactivar servidor/, 40],
];

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function inside(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

function livingEnemies(m: Match, actor: Unit): Unit[] {
  return m.units.filter((u) => u.side !== actor.side && alive(u));
}

function livingAllies(m: Match, actor: Unit): Unit[] {
  return m.units.filter((u) => u.side === actor.side && alive(u));
}

function activeEnemyIntents(m: Match): Intent[] {
  return m.intents.filter((intent) => {
    const actor = m.units.find((u) => u.key === intent.actor);
    if (!actor || actor.side === "party" || !alive(actor)) return false;
    return (
      (Number.isFinite(intent.damage) && intent.damage > 0) ||
      intent.target !== null ||
      intent.cells.length > 0
    );
  });
}

function dangerCells(m: Match): Cell[] {
  const seen = new Set<string>();
  const cells: Cell[] = [];
  for (const intent of activeEnemyIntents(m)) {
    if (intent.target !== null) continue;
    for (const cell of intent.cells) {
      const key = cellKey(cell);
      if (seen.has(key)) continue;
      seen.add(key);
      cells.push({ x: cell.x, y: cell.y });
    }
  }
  return cells;
}

function inAreaDanger(m: Match, cell: Cell): boolean {
  return activeEnemyIntents(m).some(
    (intent) => intent.target === null && intent.cells.some((area) => same(area, cell)),
  );
}

function autoReactionActive(m: Match, actor: Unit): boolean {
  const value = m.flags[`reaction-auto:${actor.key}`];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function incomingTo(m: Match, unit: Unit): number {
  let total = 0;
  for (const intent of activeEnemyIntents(m)) {
    if (!Number.isFinite(intent.damage) || intent.damage <= 0) continue;
    if (intent.target === unit.key) total += intent.damage;
    else if (intent.target === null && intent.cells.some((cell) => same(cell, unit)))
      total += intent.damage;
  }
  return total;
}

function threatenedTotal(m: Match): number {
  return activeEnemyIntents(m).reduce(
    (sum, intent) => sum + (Number.isFinite(intent.damage) ? intent.damage : 0),
    0,
  );
}

function needsHeal(m: Match, unit: Unit): boolean {
  if (!alive(unit) || unit.hp >= unit.maxHp) return false;
  const incoming = incomingTo(m, unit);
  return unit.hp / unit.maxHp <= 0.55 || (incoming > 0 && unit.hp <= incoming * 1.25);
}

function learnedTechs(actor: Unit): TechDef[] {
  let def: ReturnType<typeof memberDef> | null = null;
  try {
    def = memberDef(actor.id);
  } catch {
    def = null;
  }
  if (!def) return [];
  const out: TechDef[] = [];
  for (const learned of def.techs) {
    if (learned.level > actor.level) continue;
    const tech = techDef(learned.id);
    if (tech) out.push(tech);
  }
  return out;
}

function reachFor(m: Match, actor: Unit, tech: TechDef | null): number {
  const base = tech ? techRange(tech) : 1;
  const extra = specialty(m, actor) === "range" ? 1 : 0;
  return base + extra;
}

function canHitFrom(m: Match, actor: Unit, tech: TechDef | null, target: Unit): boolean {
  const reach = reachFor(m, actor, tech) + rangeBonus(m.board, actor, target);
  return inRange(m.board, actor, target, reach);
}

function canAttackFrom(m: Match, actor: Unit, from: Cell): boolean {
  const probe: Unit = { ...actor, x: from.x, y: from.y };
  const enemies = livingEnemies(m, actor);
  if (enemies.some((target) => canHitFrom(m, probe, null, target))) return true;

  for (const tech of learnedTechs(actor)) {
    if (actor.mp < tech.mp) continue;
    const accessible = tech.users.length === 1 && tech.users.includes(actor.id);
    if (!accessible) continue;
    if (tech.kind === "physical" || tech.kind === "magic") {
      if (enemies.some((target) => canHitFrom(m, probe, tech, target))) return true;
      continue;
    }
    const allies = m.units.filter((u) => u.side === actor.side);
    if (tech.kind === "revive") {
      if (allies.some((u) => u.hp <= 0 && canHitFrom(m, probe, tech, u))) return true;
      continue;
    }
    if (tech.kind === "heal") {
      if (allies.some((u) => needsHeal(m, u) && canHitFrom(m, probe, tech, u))) return true;
      continue;
    }
    if (tech.kind === "buff" && threatenedTotal(m) > 0) {
      if (
        allies.some(
          (u) =>
            alive(u) && !((m.flags[`guard:${u.key}`] ?? 0) > 0) && canHitFrom(m, probe, tech, u),
        )
      )
        return true;
    }
  }
  return false;
}

function canAttackNow(m: Match, actor: Unit): boolean {
  return actor.action && canAttackFrom(m, actor, actor);
}

function feasibleEnvironment(m: Match, actor: Unit): boolean {
  if (!actor.action || !alive(actor)) return false;
  if (m.devices.some((d) => d.kind === "power" && d.on && distance(actor, d) <= 1)) return true;
  if (
    activeEnemyIntents(m).length > 0 &&
    m.devices.some((d) => d.kind === "speaker" && d.on && distance(actor, d) <= 1)
  )
    return true;
  return false;
}

function environmentUsefulAt(m: Match, cell: Cell): number {
  let score = 0;
  const probe = { x: cell.x, y: cell.y };
  if (m.devices.some((d) => d.kind === "power" && d.on && distance(probe, d) <= 1))
    score = Math.max(score, 300);
  if (
    activeEnemyIntents(m).length > 0 &&
    m.devices.some((d) => d.kind === "speaker" && d.on && distance(probe, d) <= 1)
  )
    score = Math.max(score, 250);
  return score;
}

function passable(m: Match, mover: Unit, cell: Cell): boolean {
  if (!inside(m.board, cell)) return false;
  const terrain = m.board.terrain(cell);
  if (terrain !== "floor" && terrain !== "stage") return false;
  if (m.devices.some((d) => same(d, cell))) return false;
  return !m.units.some((u) => alive(u) && u.key !== mover.key && same(u, cell));
}

function reachableCells(m: Match, actor: Unit): Cell[] {
  const budget = Number.isFinite(actor.steps) ? Math.max(0, Math.floor(actor.steps)) : 0;
  if (budget <= 0) return [];
  const start = cellKey(actor);
  const seen = new Set<string>([start]);
  const queue: { cell: Cell; steps: number }[] = [{ cell: { x: actor.x, y: actor.y }, steps: 0 }];
  const out: Cell[] = [];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current || current.steps >= budget) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = { x: current.cell.x + dx, y: current.cell.y + dy };
      const key = cellKey(next);
      if (seen.has(key) || !passable(m, actor, next)) continue;
      seen.add(key);
      out.push(next);
      queue.push({ cell: next, steps: current.steps + 1 });
    }
  }
  return out;
}

function moveTarget(m: Match, actor: Unit, environment: boolean): Cell | null {
  const cells = reachableCells(m, actor);
  if (cells.length === 0) return null;
  const danger = dangerCells(m);
  const inDanger = (cell: Cell) => danger.some((d) => same(d, cell));
  const enemies = livingEnemies(m, actor);
  let best: { cell: Cell; score: number } | null = null;

  if (environment && !inAreaDanger(m, actor)) {
    for (const cell of cells) {
      const useful = environmentUsefulAt(m, cell);
      if (useful <= 0) continue;
      const score = useful * 100 + (inDanger(cell) ? 0 : 1000);
      if (!best || score > best.score) best = { cell, score };
    }
  }

  if (!best) {
    if (enemies.length === 0) return null;
    for (const cell of cells) {
      const canHit = canAttackFrom(m, actor, cell);
      const nearest = Math.min(...enemies.map((enemy) => distance(cell, enemy)));
      const score =
        (inDanger(cell) ? 0 : 100000) +
        (canHit ? 20000 : 0) -
        nearest * 100 -
        distance(cell, actor);
      if (!best || score > best.score) best = { cell, score };
    }
  }
  if (!best) return null;
  if (same(best.cell, actor)) return null;
  return best.cell;
}

function navigate(index: number, target: number, length: number): Button {
  if (length <= 1 || index === target) return "confirm";
  const down = (target - index + length) % length;
  const up = (index - target + length) % length;
  return down <= up ? "down" : "up";
}

function groupIndex(options: readonly Order[], prefix: string): number {
  return options.findIndex((order) => order.label === prefix || order.label.startsWith(prefix));
}

function shouldUseConsumable(m: Match, actor: Unit, items: Record<string, number>): boolean {
  const count = (id: string) => {
    const value = items[id];
    return typeof value === "number" && value > 0 ? value : 0;
  };
  const hurt = actor.hp < actor.maxHp - 40 || needsHeal(m, actor);
  if (hurt && (count("cafe") > 0 || count("cafe-doble") > 0)) return true;
  if (actor.mp <= actor.maxMp * 0.5 && count("cerveza") > 0) return true;
  return false;
}

function orderScore(order: Order, m: Match, actor: Unit): number {
  const label = order.label;
  const hint = order.hint ?? "";
  const focus = order.focus;
  const target = focus ? m.units.find((u) => same(u, focus)) : undefined;
  const values = (pattern: RegExp): number[] =>
    [...hint.matchAll(pattern)].map((match) => Number(match[1] ?? "0"));

  const revive = values(/Revive \+(\d+)/g);
  if (revive.length > 0) {
    const dead = m.units.some((u) => u.side === actor.side && u.hp <= 0);
    if (dead || !target || target.side === actor.side) {
      return 100000 + revive.reduce((a, b) => a + b, 0);
    }
  }

  const heals = values(/Cura \+(\d+)/g);
  if (heals.length > 0) {
    const urgent = livingAllies(m, actor)
      .filter((ally) => needsHeal(m, ally))
      .toSorted((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    const worst = urgent[0];
    if (!worst) return 0;
    return 90000 + (worst.maxHp - worst.hp) * 10 + heals.reduce((a, b) => a + b, 0);
  }

  const damages = values(/Daño (\d+)/g);
  if (damages.length > 0) {
    if (target && target.side === actor.side) return 0;
    const total = damages.reduce((a, b) => a + b, 0);
    if (total <= 0) return 0;
    const lethal = target && alive(target) && target.hp <= total ? 1000 : 0;
    const low = target ? Math.max(0, 200 - target.hp) / 10 : 0;
    return total + lethal + low;
  }

  const guards = values(/Guarda \+(\d+)/g);
  if (guards.length > 0) {
    const threatened = activeEnemyIntents(m).some(
      (intent) => Number.isFinite(intent.damage) && intent.damage > 0,
    );
    const unguarded = livingAllies(m, actor).some(
      (ally) =>
        !((m.flags[`guard:${ally.key}`] ?? 0) > 0) &&
        (hint.includes(ally.name) || !hint.includes(" PV ")),
    );
    if (!threatened || !unguarded) return 0;
    const lowHp = livingAllies(m, actor).some((ally) => ally.hp < ally.maxHp * 0.5);
    return lowHp ? 25000 : 8000;
  }

  if (label.startsWith("Usar Café") || label.startsWith("Usar Cerveza")) {
    if (label.startsWith("Usar Café")) {
      const missing = Math.max(0, actor.maxHp - actor.hp);
      if (missing <= 0) return 0;
      if (label.startsWith("Usar Café Doble")) return 40000 + Math.min(200, missing) * 10;
      if (missing <= 60) return 45000 + missing * 10;
      return 39000 + 60 * 10;
    }
    const missing = Math.max(0, actor.maxMp - actor.mp);
    if (missing <= 0) return 0;
    return 35000 + Math.min(20, missing) * 10;
  }

  if (label.startsWith("Automatizar reacci")) return 200000;
  if (label.startsWith("Reacci") || label.startsWith("Desactivar reacci")) return 0;

  return 0;
}

function environmentOrderScore(label: string): number {
  for (const [pattern, value] of ENVIRONMENT_PATTERNS) {
    if (pattern.test(label)) return value;
  }
  return 0;
}

function chooseOrder(
  options: readonly Order[],
  m: Match,
  actor: Unit,
  environment: boolean,
): number | null {
  let bestIndex: number | null = null;
  let bestScore = -1;
  for (let i = 0; i < options.length; i++) {
    const order = options[i];
    if (!order || order.disabled) continue;
    const score = environment
      ? environmentOrderScore(order.label) || orderScore(order, m, actor)
      : orderScore(order, m, actor);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  if (bestIndex === null || bestScore <= 0) {
    const fallback = options.findIndex((order) => order && !order.disabled);
    return fallback >= 0 ? fallback : null;
  }
  return bestIndex;
}

function chooseMenu(
  options: readonly Order[],
  m: Match,
  actor: Unit,
  environment: boolean,
  items: Record<string, number>,
): number | null {
  const attack = groupIndex(options, "Atacar");
  const move = groupIndex(options, "Mover");
  const env = groupIndex(options, "Entorno");
  const extra = groupIndex(options, "Adicional");
  const reaction = groupIndex(options, "Reacci");
  const end = groupIndex(options, "Fin de turno");

  const consumable = actor.bonus && shouldUseConsumable(m, actor, items) && extra >= 0;

  if (actor.reaction && !autoReactionActive(m, actor) && reaction >= 0) return reaction;

  if (actor.action) {
    if (environment && env >= 0 && feasibleEnvironment(m, actor)) return env;
    if (inAreaDanger(m, actor) && move >= 0) {
      const escape = moveTarget(m, actor, false);
      if (escape && !inAreaDanger(m, escape)) return move;
    }
    if (consumable && !canAttackNow(m, actor) && move < 0) return extra;
    if (attack >= 0 && canAttackNow(m, actor)) return attack;
    if (consumable) return extra;
    if (move >= 0 && moveTarget(m, actor, environment) !== null) return move;
    if (env >= 0 && feasibleEnvironment(m, actor)) return env;
    if (extra >= 0 && consumable) return extra;
  } else if (consumable) {
    return extra;
  }

  if (end >= 0) return end;
  return null;
}

function chooseMove(b: TacticalScene, m: Match, actor: Unit, environment: boolean): Button {
  const target = moveTarget(m, actor, environment);
  if (!target) return "cancel";
  const cursor: Cell = b["cursor"];
  if (!cursor) return "cancel";
  if (cursor.x !== target.x) return cursor.x < target.x ? "right" : "left";
  if (cursor.y !== target.y) return cursor.y < target.y ? "down" : "up";
  return "confirm";
}

/**
 * Piloto determinista para TacticalScene. Lee panel, opciones, índice, cursor y
 * Match reales de la escena y devuelve solo una entrada simulada; no muta la
 * escena, no inyecta órdenes ni marcas y no consulta azar. Con `environment`
 * activo prioriza manipular objetos del tablero antes de atacar.
 */
export function tacticalCommand(b: TacticalScene, environment = false): Button | undefined {
  const wait = b["wait"];
  if (typeof wait === "number" && wait > 0) return undefined;
  if (b["walk"]) return undefined;

  const m = b.match;
  const actor = m.units.find((unit) => unit.key === m.order[0]);
  if (!actor || actor.side !== "party" || !alive(actor)) return undefined;

  const panel = b["panel"];
  const options: readonly Order[] = b["options"] ?? [];
  const index = typeof b["index"] === "number" ? b["index"] : 0;

  if (panel === "history" || panel === "help") return "cancel";

  if (panel === "confirm") {
    const order = options[index];
    if (!order) return "cancel";
    const danger = order.danger ?? [];
    const allyAtRisk = livingAllies(m, actor).some((ally) =>
      danger.some((cell) => same(cell, ally)),
    );
    return allyAtRisk ? "cancel" : "confirm";
  }

  if (panel === "orders") {
    const target = chooseOrder(options, m, actor, environment);
    if (target === null) return "cancel";
    return navigate(index, target, options.length);
  }

  if (panel === "menu") {
    const items: Record<string, number> = b["items"] ?? {};
    const target = chooseMenu(options, m, actor, environment, items);
    if (target === null) return undefined;
    return navigate(index, target, options.length);
  }

  if (panel === "move") return chooseMove(b, m, actor, environment);

  return undefined;
}
