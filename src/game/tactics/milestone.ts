import { memberDef, memberName } from "../../data/party";
import { techDef } from "../../data/techs";
import { gainXp, maxHp, maxMp } from "../combat";
import type { GameState } from "../state";

/** Prefijo de las banderas que marcan un hito ya cobrado. */
export const MILESTONE_FLAG_PREFIX = "milestone:";
/** Prefijo de las banderas de acuerdo que escribe el encuentro táctico. */
export const AGREEMENT_FLAG_PREFIX = "agreement:";
/** XP de un acuerdo resuelto sin combate; se paga una vez por bandera. */
export const AGREEMENT_XP = 25;

export type Milestone = {
  id: string;
  /** Bandera existente de la partida que completa el hito. */
  flag: string;
  xp: number;
  title: string;
};

/**
 * Hitos de exploración, objetivos y acuerdos, ligados a banderas que ya
 * existen en la partida. La base común antes del Banhammer suma 350 XP y los
 * objetivos de ruta la superan; los recorridos principales con exploración
 * llegan a Lagvos con 750 XP o más de bonus. Cada hito se cobra una sola vez
 * mediante `milestone:<id>`.
 */
export const MILESTONES: readonly Milestone[] = [
  { id: "stiles", flag: "stiles", xp: 20, title: "STILES se une al grupo" },
  { id: "tute", flag: "tute", xp: 20, title: "tute07011988 se une al grupo" },
  { id: "portal1", flag: "portal1", xp: 60, title: "Portal del hilo abierto" },
  { id: "lan-intro", flag: "lan-intro", xp: 20, title: "Llegada a la LAN de 2005" },
  { id: "lan-proof", flag: "lan-proof", xp: 50, title: "Pista del registro de la LAN" },
  { id: "mystee", flag: "mystee", xp: 25, title: "Mystee reclutada" },
  { id: "pista-mystee", flag: "pista-mystee", xp: 25, title: "Pista del PC desenchufado" },
  { id: "timeline", flag: "timeline", xp: 60, title: "Decisión sobre el hilo" },
  { id: "fin-intro", flag: "fin-intro", xp: 50, title: "El Fin del Hilo descubierto" },
  { id: "oro-intro", flag: "oro-intro", xp: 20, title: "Llegada a la Edad de Oro" },
  { id: "don_verde", flag: "don_verde", xp: 25, title: "Don_Verde reclutado" },
  { id: "cryoned", flag: "cryoned", xp: 25, title: "Cryoned reclutado" },
  { id: "mafia-open", flag: "mafia-open", xp: 25, title: "Mansión de Mafia abierta" },
  { id: "fire-shield", flag: "fire-shield", xp: 25, title: "Protección compartida" },
  { id: "vote-proof", flag: "vote-proof", xp: 50, title: "Pista de las papeletas" },
  { id: "lista-jastro", flag: "lista-jastro", xp: 25, title: "Lista de Jastro iniciada" },
  { id: "firma-kaos", flag: "firma-kaos", xp: 25, title: "Firma de Kaos" },
  { id: "firma-hda", flag: "firma-hda", xp: 25, title: "Firma de hda" },
  { id: "relay", flag: "relay", xp: 50, title: "Lista de Jastro verificada" },
  { id: "record", flag: "record", xp: 75, title: "Registro de hda recuperado" },
  { id: "futuro-intro", flag: "futuro-intro", xp: 60, title: "Llegada a 2036" },
  { id: "xboss", flag: "xboss", xp: 40, title: "xBoSS reclutado" },
  { id: "cueva-intro", flag: "cueva-intro", xp: 25, title: "Descenso a las alcantarillas" },
  { id: "repaired", flag: "repaired", xp: 150, title: "Servidor de la LAN reparado" },
  { id: "nucleo-intro", flag: "nucleo-intro", xp: 60, title: "Llegada al Núcleo" },
  { id: "nucleo-repaired", flag: "nucleo-repaired", xp: 50, title: "Señal de la LAN recibida" },
  { id: "tactical-relay", flag: "tactical-relay", xp: 50, title: "Repetidor enlazado" },
  { id: "answered", flag: "answered", xp: 25, title: "Respuesta pacífica a Lagvos" },
] as const;

export const AGREEMENT_TITLES: Readonly<Record<string, string>> = {
  "lan:boss": "Acuerdo con el Gran Troll",
  "lan:s3": "Acuerdo con el Troll del escenario",
  "mafia:boss": "Acuerdo con el Banhammer",
  "cueva:boss": "Acuerdo con la IA Suprema",
};

function active(value: number | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function marker(flag: string): string {
  return `${MILESTONE_FLAG_PREFIX}${flag}`;
}

function awardXp(s: GameState, gained: number): string[] {
  const lines: string[] = [];
  for (const id of s.order) {
    const m = s.members[id];
    if (!m) continue;
    const def = memberDef(id);
    const before = m.level;
    const next = gainXp({ level: m.level, xp: m.xp, gained });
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
  return lines;
}

/**
 * Cobra una sola vez los hitos de exploración, objetivos y acuerdos cuyas
 * banderas ya estén activas, y reparte la XP acumulada entre todo el grupo.
 * Devuelve las líneas para mostrar o `[]` si no hay nada pendiente. No usa
 * azar ni lee la URL: el llamador decide cuándo aplicarlo (`?tactics=all`).
 */
export function milestones(s: GameState): string[] {
  const earned: { flag: string; xp: number; title: string }[] = [];

  for (const milestone of MILESTONES) {
    if (!active(s.flags[milestone.flag])) continue;
    const done = marker(milestone.id);
    if (active(s.flags[done])) continue;
    s.flags[done] = 1;
    earned.push({ flag: milestone.id, xp: milestone.xp, title: milestone.title });
  }

  const agreements = Object.keys(s.flags)
    .filter((key) => key.startsWith(AGREEMENT_FLAG_PREFIX) && active(s.flags[key]))
    .toSorted();
  for (const key of agreements) {
    const done = marker(key);
    if (active(s.flags[done])) continue;
    s.flags[done] = 1;
    const name = key.slice(AGREEMENT_FLAG_PREFIX.length);
    earned.push({
      flag: key,
      xp: AGREEMENT_XP,
      title: AGREEMENT_TITLES[name] ?? "Acuerdo alcanzado",
    });
  }

  if (earned.length === 0) return [];

  const total = earned.reduce((sum, milestone) => sum + milestone.xp, 0);
  const lines = earned.map((milestone) => `Hito: ${milestone.title} (+${milestone.xp} XP).`);
  lines.push(...awardXp(s, total));
  return lines;
}
