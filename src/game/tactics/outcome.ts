import type { GameState } from "../state";
import type { Match } from "./types";

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

/**
 * Resultado de un encuentro táctico: `win` cuando no queda ningún rival en pie,
 * `lose` cuando ha caído todo el grupo y `null` mientras ambos bandos sigan vivos.
 * No modifica el estado del encuentro.
 */
export function outcome(m: Match): "win" | "lose" | null {
  const partyAlive = m.units.some((u) => u.side === "party" && u.hp > 0);
  const enemyAlive = m.units.some((u) => u.side === "enemy" && u.hp > 0);
  if (!enemyAlive) return "win";
  if (!partyAlive) return "lose";
  return null;
}

/**
 * Vuelca al guardado solo los PV y PM de las unidades aliadas, con los mismos
 * límites que el combate ATB. No toca nivel, experiencia, objetos, karma ni
 * banderas, y se puede repetir sin acumular cambios.
 */
export function writeBack(s: GameState, m: Match): void {
  for (const u of m.units) {
    if (u.side !== "party") continue;
    const member = s.members[u.id] ?? s.members[u.key];
    if (!member) continue;
    member.hp = clamp(u.hp, u.maxHp);
    member.mp = clamp(u.mp, u.maxMp);
  }
}
