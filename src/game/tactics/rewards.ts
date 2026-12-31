import { enemyDef } from "../../data/enemies";
import { itemDef } from "../../data/items";
import { memberDef, memberName } from "../../data/party";
import { techDef } from "../../data/techs";
import { gainXp, maxHp, maxMp } from "../combat";
import { addItem } from "../inventory";
import type { Encounter } from "../script-api";
import type { GameState } from "../state";

export type EncounterResult = "win" | "deal" | "run" | "paid";

function header(result: Exclude<EncounterResult, "run">, xp: number, karma: number): string {
  if (result === "win")
    return karma > 0 ? `¡Victoria! ${xp} XP y ${karma} de karma.` : "¡Victoria!";
  const title = result === "deal" ? "Acuerdo alcanzado." : "Acuerdo pagado.";
  return karma > 0 ? `${title} ${xp} XP y ${karma} de karma.` : title;
}

/**
 * Aplica una sola vez el progreso y las recompensas del encuentro (XP, karma y
 * objetos, igual que la victoria de battle.ts). La clave queda aislada por mapa.
 * `deal` y `paid` garantizan las piezas obligatorias; `run` no concede nada y
 * deja el encuentro pendiente para poder volver a resolverlo.
 */
export function reward(
  s: GameState,
  encounter: Encounter,
  key: string,
  result: EncounterResult,
): string[] {
  if (result === "run") return [];
  const marker = `reward:${s.map}:${key}`;
  if (s.flags[marker]) return [];
  const enemies = encounter.enemies.map(enemyDef);
  s.flags[marker] = 1;

  const xp = enemies.reduce((sum, e) => sum + e.xp, 0);
  const karma = enemies.reduce((sum, e) => sum + e.karma, 0);
  s.karma += karma;

  const lines: string[] = [];
  for (const id of s.order) {
    const m = s.members[id];
    if (!m) continue;
    const def = memberDef(id);
    const before = m.level;
    const next = gainXp({ level: m.level, xp: m.xp, gained: xp });
    m.xp = next.xp;
    if (next.level === before) continue;
    const hpGain = maxHp(def, next.level) - maxHp(def, before);
    const mpGain = maxMp(def, next.level) - maxMp(def, before);
    m.level = next.level;
    if (m.hp > 0) m.hp += hpGain;
    m.mp += mpGain;
    lines.push(`${memberName(def.id)} sube al nivel ${m.level}.`);
    for (const t of def.techs) {
      const tech = techDef(t.id);
      if (tech && t.level > before && t.level <= m.level)
        lines.push(`${memberName(def.id)} aprende ${tech.name}.`);
    }
  }

  for (const e of enemies) {
    if (!e.drop) continue;
    const item = itemDef(e.drop.item);
    const dropped = Math.random() < e.drop.chance;
    const mandatory = result !== "win" && item?.kind === "key";
    if (!dropped && !mandatory) continue;
    if (!item) continue;
    addItem(s, item.id, 1);
    lines.push(`Obtienes: ${item.name}.`);
  }

  lines.unshift(header(result, xp, karma));
  return lines;
}
