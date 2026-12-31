import { same, type Intent, type Match, type Order, type Unit } from "./types";

const ARM_PREFIX = "reaction-arm:";
const AUTO_PREFIX = "reaction-auto:";
const REACTION_FACTOR = 0.5;

function armKey(key: string): string {
  return `${ARM_PREFIX}${key}`;
}

function autoKey(key: string): string {
  return `${AUTO_PREFIX}${key}`;
}

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function autoActive(m: Match, key: string): boolean {
  const value = m.flags[autoKey(key)];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function armedForRound(m: Match, u: Unit): boolean {
  if (autoActive(m, u.key)) return true;
  return m.flags[armKey(u.key)] === currentRound(m);
}

function canChoose(m: Match, u: Unit): boolean {
  return (
    m.units.includes(u) && u.side === "party" && alive(u) && u.reaction && m.order[0] === u.key
  );
}

/**
 * Ofrece la reacción propia durante el turno de `u`, antes de atacar:
 * preparar una reacción anticipada para esta ronda o automatizarla en las
 * siguientes. No elegir ninguna equivale a pasar. La vista previa no muta el
 * encuentro; al aplicar se revalida el turno, la vida y la reacción disponible.
 */
export function reactions(m: Match, u: Unit): Order[] {
  if (!canChoose(m, u)) return [];
  const round = currentRound(m);
  const auto = autoActive(m, u.key);
  const armed = m.flags[armKey(u.key)] === round;
  const covered = auto || armed;

  return [
    {
      label: covered ? "Reacción anticipada (ya cubierta)" : "Reacción anticipada",
      hint: auto
        ? "La reacción automática ya cubre esta ronda y las siguientes."
        : armed
          ? "Ya reducirá a la mitad el próximo golpe enemigo de esta ronda."
          : "Reduce a la mitad el próximo golpe enemigo de esta ronda y gasta la reacción al usarla.",
      ...(covered ? { disabled: true } : {}),
      focus: u,
      apply: () => {
        if (!canChoose(m, u) || autoActive(m, u.key) || m.flags[armKey(u.key)] === currentRound(m))
          return false;
        m.flags[armKey(u.key)] = currentRound(m);
        return true;
      },
    },
    {
      label: auto ? "Desactivar reacción automática" : "Automatizar reacción",
      hint: auto
        ? "Dejará de reaccionar sola cada ronda; podrás volver a prepararla a mano."
        : "Reaccionará sola cada ronda ante el próximo golpe enemigo, sin pedir confirmación.",
      focus: u,
      apply: () => {
        if (!canChoose(m, u)) return false;
        if (autoActive(m, u.key)) {
          delete m.flags[autoKey(u.key)];
          delete m.flags[armKey(u.key)];
          return true;
        }
        delete m.flags[autoKey(u.key)];
        delete m.flags[armKey(u.key)];
        m.flags[autoKey(u.key)] = 1;
        return true;
      },
    },
  ];
}

function threatened(i: Intent, u: Unit): boolean {
  if (i.target !== null) return i.target === u.key;
  return Array.isArray(i.cells) && i.cells.some((cell) => same(cell, u));
}

function initiativeRank(m: Match, u: Unit): number {
  return m.units.indexOf(u);
}

/**
 * Resuelve las reacciones armadas antes de ejecutar `enemyTurn`: ordena las
 * simultáneas por iniciativa (velocidad descendente, empate por orden original
 * de `m.units`), gasta la reacción una sola vez por unidad y reduce a la mitad
 * el daño restante de la intención. Sin reacción armada o automática no toca
 * nada; el daño nulo o agotado no consume reacciones.
 */
export function react(m: Match, i: Intent): void {
  if (!Number.isFinite(i.damage) || i.damage <= 0) return;
  const round = currentRound(m);
  const reactors = m.units
    .filter(
      (u) =>
        u.side === "party" && alive(u) && u.reaction && armedForRound(m, u) && threatened(i, u),
    )
    .toSorted(
      (a, b) =>
        b.stats.velocidad - a.stats.velocidad || initiativeRank(m, a) - initiativeRank(m, b),
    );

  for (const u of reactors) {
    if (i.damage <= 0) break;
    if (!u.reaction || !alive(u)) continue;
    u.reaction = false;
    if (m.flags[armKey(u.key)] === round) delete m.flags[armKey(u.key)];
    i.damage = Math.max(0, Math.floor(i.damage * REACTION_FACTOR));
  }
}
