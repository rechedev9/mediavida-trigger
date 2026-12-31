import { ENEMIES } from "../../data/enemies";
import type { Element, Stats, TechDef, TechKind } from "../../data/types";
import { elementFactor } from "../combat";
import type { Unit } from "./types";

type Effect = {
  kind: TechKind;
  power: number;
  element: Element | null;
};

const BASIC: Effect = {
  kind: "physical",
  power: 1,
  element: null,
};

/** Mismas reglas que bestStats de battle.ts: máximos del grupo y +15% por acompañante. */
function comboStats(users: Unit[]): Stats {
  const first = users[0];
  if (!first) throw new Error("Técnica sin usuarios");
  const pick = (k: keyof Stats): number => Math.max(...users.map((u) => u.stats[k]));
  const bonus = 1 + (users.length - 1) * 0.15;
  return {
    fuerza: Math.round(pick("fuerza") * bonus),
    aguante: first.stats.aguante,
    velocidad: first.stats.velocidad,
    magia: Math.round(pick("magia") * bonus),
    precision: pick("precision"),
    evasion: first.stats.evasion,
    defMagica: first.stats.defMagica,
  };
}

function affinity(target: Unit, element: Element | null): number {
  if (!element || target.side !== "enemy") return 1;
  const def = ENEMIES[target.id];
  if (!def) return 1;
  return Math.abs(elementFactor(def, element));
}

function amount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.round(value));
}

/**
 * Magnitud positiva y determinista (sin azar ni mutación) de una acción:
 * daño, curación y revive devuelven PV enteros absolutos; la guardia (buff)
 * devuelve porcentaje de reducción (0..60). `t = null` representa Atacar con
 * la estadística física básica; `partners` alimenta el combo con `comboStats`.
 */
export function effect(u: Unit, target: Unit, t: TechDef | null, partners: Unit[] = []): number {
  const users = [u, ...partners];
  const stats = comboStats(users);
  const level = Math.round(users.reduce((s, x) => s + x.level, 0) / users.length);
  const action: Effect = t ? { kind: t.kind, power: t.power, element: t.element } : BASIC;

  if (action.kind === "physical" || action.kind === "magic") {
    const physical = action.kind === "physical";
    const raw = physical ? stats.fuerza * 2 + level * 1.5 : stats.magia * 2.2 + level * 1.5;
    const def = physical ? target.stats.aguante : target.stats.defMagica;
    const mitigation = 60 / (60 + def * 1.5);
    return amount(raw * action.power * mitigation * affinity(target, action.element));
  }
  if (action.kind === "heal") {
    return amount((stats.magia * 2 + level * 3 + 20) * action.power);
  }
  if (action.kind === "revive") {
    const maxHp = Number.isFinite(target.maxHp) && target.maxHp > 0 ? target.maxHp : 1;
    return amount(maxHp * action.power);
  }
  if (!Number.isFinite(action.power) || action.power <= 0) return 1e-6;
  return Math.min(60, action.power * 100);
}
