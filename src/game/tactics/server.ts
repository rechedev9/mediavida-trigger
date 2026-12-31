import { spendAction } from "./budget";
import { nearby } from "./devices";
import { record } from "./history";
import { distance, same, type Cell, type Device, type Match, type Order, type Unit } from "./types";

/** Radio Manhattan de la explosión de un servidor sobrecargado. */
export const SERVER_RADIUS = 2;

/** Fracción de los PV máximos que quita la explosión a cada unidad alcanzada. */
export const SERVER_BLAST_FRACTION = 0.3;

const DUE_PREFIX = "server-due:";
const BLOWN_PREFIX = "server-blown:";

/** Clave de bandera con la ronda en la que estallará el servidor. */
export function overloadKey(id: string): string {
  return `${DUE_PREFIX}${id}`;
}

/** Clave de bandera que marca un servidor que ya ha estallado. */
export function blownKey(id: string): string {
  return `${BLOWN_PREFIX}${id}`;
}

function inside(board: Match["board"], p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function dueRound(m: Match, id: string): number | null {
  const value = m.flags[overloadKey(id)];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.floor(value);
}

function isBlown(m: Match, id: string): boolean {
  const value = m.flags[blownKey(id)];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

/** Casillas del tablero dentro del radio, sin muros y en orden estable. */
function blastCells(board: Match["board"], center: Cell): Cell[] {
  if (!Number.isFinite(center.x) || !Number.isFinite(center.y)) return [];
  const cells: Cell[] = [];
  for (let dy = -SERVER_RADIUS; dy <= SERVER_RADIUS; dy++) {
    for (let dx = -SERVER_RADIUS; dx <= SERVER_RADIUS; dx++) {
      const p = { x: center.x + dx, y: center.y + dy };
      if (distance(center, p) > SERVER_RADIUS) continue;
      if (!inside(board, p)) continue;
      if (board.terrain(p) === "wall") continue;
      cells.push(p);
    }
  }
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

function canUse(m: Match, u: Unit, device: Device): boolean {
  if (!u.action || !Number.isFinite(u.hp) || u.hp <= 0) return false;
  if (m.order[0] !== u.key) return false;
  if (!m.devices.includes(device) || device.kind !== "server") return false;
  return distance(device, u) <= 1;
}

function overload(m: Match, u: Unit, device: Device): boolean {
  if (!canUse(m, u, device)) return false;
  if (!device.on || isBlown(m, device.id) || dueRound(m, device.id) !== null) return false;
  const due = currentRound(m) + 1;
  m.flags[overloadKey(device.id)] = due;
  spendAction(u);
  record(
    m,
    `El servidor (${device.x},${device.y}) se sobrecarga con fuego: explotará al inicio de la ronda ${due} en un radio de ${SERVER_RADIUS} casillas. Desactívalo antes para evitarlo.`,
  );
  return true;
}

function neutralize(m: Match, u: Unit, device: Device): boolean {
  if (!canUse(m, u, device)) return false;
  if (!device.on || isBlown(m, device.id) || dueRound(m, device.id) === null) return false;
  delete m.flags[overloadKey(device.id)];
  device.on = false;
  spendAction(u);
  record(
    m,
    `El servidor (${device.x},${device.y}) se desactiva: la sobrecarga se disipa sin explosión.`,
  );
  return true;
}

/**
 * Órdenes de entorno para los servidores a distancia 1 de `u`. Permiten
 * sobrecargar con fuego un servidor encendido (explota al inicio de la ronda
 * siguiente, con el radio visible en `danger`) o desactivar uno ya sobrecargado
 * para neutralizarlo. Un servidor que ya explotó no vuelve a sobrecargarse.
 */
export function servers(m: Match, u: Unit): Order[] {
  const orders: Order[] = [];
  for (const device of nearby(m, u)) {
    if (device.kind !== "server") continue;
    const cells = blastCells(m.board, device);
    if (isBlown(m, device.id)) {
      orders.push({
        label: "Servidor calcinado",
        hint: "Ya ha explotado; no volverá a estallar.",
        disabled: true,
        focus: device,
        danger: [],
        apply: () => false,
      });
      continue;
    }
    const due = dueRound(m, device.id);
    if (due !== null) {
      if (!device.on) {
        orders.push({
          label: "Servidor desactivado",
          hint: `La sobrecarga de la ronda ${due} se disipará sin explosión.`,
          disabled: true,
          focus: device,
          danger: [],
          apply: () => false,
        });
        continue;
      }
      orders.push({
        label: "Sobrecarga en curso",
        hint: `Explota al inicio de la ronda ${due}, radio ${SERVER_RADIUS}. Desactívalo antes para evitarlo.`,
        disabled: true,
        focus: device,
        danger: cells,
        apply: () => false,
      });
      orders.push({
        label: "Desactivar servidor",
        hint: `Apaga el servidor y evita la explosión de la ronda ${due}.`,
        disabled: !u.action,
        focus: device,
        apply: () => neutralize(m, u, device),
      });
      continue;
    }
    if (!device.on) {
      orders.push({
        label: "Servidor apagado",
        hint: "Está apagado; no puede sobrecargarse con fuego.",
        disabled: true,
        focus: device,
        danger: [],
        apply: () => false,
      });
      continue;
    }
    const next = currentRound(m) + 1;
    orders.push({
      label: "Sobrecargar con fuego",
      hint: `Explota al inicio de la ronda ${next}, radio ${SERVER_RADIUS}. Desactívalo antes para evitarlo.`,
      disabled: !u.action,
      focus: device,
      danger: cells,
      apply: () => overload(m, u, device),
    });
  }
  return orders;
}

/**
 * Peligro actual: casillas que estallarán al inicio de la próxima ronda por
 * servidores sobrecargados que siguen encendidos y no han explotado todavía.
 * Sin mutar la partida y sin duplicados.
 */
export function blast(m: Match): Cell[] {
  const cells = new Map<string, Cell>();
  const round = currentRound(m);
  for (const device of m.devices) {
    if (device.kind !== "server" || !device.on || isBlown(m, device.id)) continue;
    const due = dueRound(m, device.id);
    if (due === null || due < round) continue;
    for (const cell of blastCells(m.board, device)) {
      cells.set(`${cell.x},${cell.y}`, cell);
    }
  }
  return [...cells.values()].toSorted((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Se llama al iniciar cada ronda. Desactiva las sobrecargas cuyo servidor ya
 * está apagado (sin daño) y hace estallar las que vencen en esta ronda: daña
 * una sola vez a las unidades vivas dentro del radio, apaga el servidor y lo
 * marca como explosionado para que no repita el daño al recargar o repetir la
 * llamada. No toca unidades fuera de las casillas de peligro.
 */
export function explode(m: Match): void {
  const round = currentRound(m);
  for (const device of m.devices) {
    if (device.kind !== "server") continue;
    const due = dueRound(m, device.id);
    if (due === null) continue;
    if (isBlown(m, device.id)) {
      delete m.flags[overloadKey(device.id)];
      continue;
    }
    if (due > round) continue;
    if (!device.on) {
      delete m.flags[overloadKey(device.id)];
      record(
        m,
        `El servidor (${device.x},${device.y}) está desactivado: la sobrecarga se disipa sin explosión.`,
      );
      continue;
    }
    const cells = blastCells(m.board, device);
    const hits: string[] = [];
    for (const unit of m.units) {
      if (!Number.isFinite(unit.hp) || unit.hp <= 0) continue;
      if (!cells.some((cell) => same(cell, unit))) continue;
      const max = Number.isFinite(unit.maxHp) && unit.maxHp > 0 ? unit.maxHp : 1;
      const damage = Math.max(1, Math.round(max * SERVER_BLAST_FRACTION));
      unit.hp = Math.max(0, unit.hp - damage);
      hits.push(unit.name);
    }
    delete m.flags[overloadKey(device.id)];
    m.flags[blownKey(device.id)] = 1;
    device.on = false;
    record(
      m,
      hits.length > 0
        ? `¡El servidor (${device.x},${device.y}) explota! Radio ${SERVER_RADIUS}: alcanza a ${hits.join(", ")}.`
        : `¡El servidor (${device.x},${device.y}) explota! Radio ${SERVER_RADIUS}, sin unidades alcanzadas.`,
    );
  }
}
