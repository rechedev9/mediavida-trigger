import { ENEMIES } from "../../data/enemies";
import { ELEMENT_NAMES, type TechDef } from "../../data/types";
import { measureText } from "../../engine/gfx";
import { elementFactor } from "../combat";
import { techRange } from "./catalog";
import type { Unit } from "./types";

/** Ancho máximo en píxeles de cada línea de la previsión. */
export const FORECAST_MAX_WIDTH = 232;

const ELLIPSIS = "…";

function truncateWidth(text: string, maxWidth: number): string {
  if (measureText(text) <= maxWidth) return text;
  if (maxWidth < measureText(ELLIPSIS)) return "";
  const chars = Array.from(text);
  while (chars.length > 0 && measureText(chars.join("") + ELLIPSIS) > maxWidth) chars.pop();
  return chars.length > 0 ? chars.join("") + ELLIPSIS : "";
}

function clampLine(text: string): string {
  return truncateWidth(text, FORECAST_MAX_WIDTH);
}

function numberText(value: number): string {
  return Number.isFinite(value) ? String(value) : "0";
}

function positiveAmount(amount: number): string {
  const value = Number.isFinite(amount) ? Math.max(1, Math.round(Math.abs(amount))) : 1;
  return String(value);
}

function elementLabel(t: TechDef | null): string {
  if (t?.element) return ELEMENT_NAMES[t.element];
  if (!t || t.kind === "physical") return "Físico";
  return "Sin elem.";
}

function costText(t: TechDef | null): string {
  const cost = t && Number.isFinite(t.mp) ? Math.max(0, Math.round(t.mp)) : 0;
  return `${cost}PM`;
}

function rangeText(t: TechDef | null): string {
  const range = t ? techRange(t) : 1;
  return `Rango ${Number.isFinite(range) && range >= 0 ? range : 1}`;
}

function isDamage(t: TechDef | null): boolean {
  return !t || t.kind === "physical" || t.kind === "magic";
}

function effectText(t: TechDef | null, amount: number): string {
  const value = positiveAmount(amount);
  if (!t || t.kind === "physical" || t.kind === "magic") return `Daño ${value}`;
  if (t.kind === "heal") return `Cura +${value}`;
  if (t.kind === "revive") return `Revive +${value}`;
  return `Guarda +${value}`;
}

function affinityText(target: Unit, t: TechDef | null): string | null {
  if (!t?.element || target.side !== "enemy" || !isDamage(t)) return null;
  const def = ENEMIES[target.id];
  const factor = def ? elementFactor(def, t.element) : 1;
  if (factor < 0) return "Absorbe";
  if (factor > 1) return "Débil";
  if (factor < 1) return "Resiste";
  return "Neutro";
}

function allyRiskText(t: TechDef | null, friendly: boolean): string {
  if (isDamage(t) && (friendly || t?.target === "allies")) return "¡Riesgo aliado!";
  return "Aliados: a salvo";
}

function targetLine(target: Unit, t: TechDef | null): string {
  const suffix = ` PV ${numberText(target.hp)}/${numberText(target.maxHp)} ${elementLabel(t)} ${costText(t)} ${rangeText(t)}`;
  if (measureText(suffix) >= FORECAST_MAX_WIDTH) return clampLine(suffix.trim());
  const nameWidth = FORECAST_MAX_WIDTH - measureText(suffix);
  const name = truncateWidth(target.name, nameWidth);
  return clampLine(`${name}${suffix}`.trim());
}

function effectLine(target: Unit, t: TechDef | null, amount: number, friendly: boolean): string {
  const effect = effectText(t, amount);
  const affinity = affinityText(target, t);
  const risk = allyRiskText(t, friendly);
  const full = [effect, affinity, risk].filter((part): part is string => part !== null).join(" · ");
  if (measureText(full) <= FORECAST_MAX_WIDTH) return full;

  const compactRisk = allyRiskText(t, friendly).startsWith("¡") ? "¡Riesgo!" : "Aliados: OK";
  const compact = [effect, affinity, compactRisk]
    .filter((part): part is string => part !== null)
    .join(" · ");
  if (measureText(compact) <= FORECAST_MAX_WIDTH) return compact;
  return clampLine(compact);
}

/**
 * Previsión determinista para apuntar: PV del blanco, elemento, coste, rango
 * estimado, daño o curación exactos, afinidad y riesgo para aliados en dos
 * líneas de 232 px como máximo. No usa azar, no critica ni falla, y no muta
 * `target` ni la técnica. `t = null` representa el ataque básico; `friendly`
 * indica que el blanco es aliado de quien actúa. `amount` es la magnitud
 * positiva exacta de daño o curación.
 */
export function forecast(
  target: Unit,
  t: TechDef | null,
  amount: number,
  friendly: boolean,
): string {
  return `${targetLine(target, t)}\n${effectLine(target, t, amount, friendly)}`;
}
