import { PARTY } from "../../data/party";
import { comboTechs, techDef } from "../../data/techs";
import type { TechDef } from "../../data/types";
import { techRange } from "./catalog";
import { comboLabel } from "./combo-label";
import { cover } from "./cover";
import { effect } from "./effect";
import { flanked } from "./flank";
import { forecast } from "./forecast";
import { rangeBonus } from "./height";
import { observe, predict } from "./predict";
import { powered } from "./power";
import { remember } from "./quote";
import { inRange } from "./range";
import { comboReady } from "./reserve";
import { resolve } from "./resolve";
import { obscured } from "./smoke";
import { interruptedKey } from "./speaker";
import { specialty } from "./spec";
import type { Match, Order, Unit } from "./types";

type Family = "golpe" | "magia" | "apoyo";

type Entry = {
  t: TechDef | null;
  unlockLevel: number;
  combo: boolean;
};

const BASIC_RANGE = 1;
const POWER_BONUS = 1.15;
const FLANK_BONUS = 0.2;
const RAYO_UNPOWERED_FACTOR = 0.5;
const PREDICT_FACTOR = 0.5;

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function canList(m: Match, u: Unit): boolean {
  if (!m.units.includes(u)) return false;
  if (m.order[0] !== u.key) return false;
  if (!alive(u)) return false;
  return u.action;
}

function partyDef(u: Unit): (typeof PARTY)[number] | null {
  return PARTY.find((p) => p.id === u.id) ?? PARTY.find((p) => p.id === u.key) ?? null;
}

function nameFor(id: string): string {
  return PARTY.find((p) => p.id === id)?.name ?? id;
}

function entriesFor(u: Unit): Entry[] {
  const entries: Entry[] = [{ t: null, unlockLevel: 1, combo: false }];
  const def = partyDef(u);
  if (def) {
    for (const item of def.techs) {
      const t = techDef(item.id);
      if (t) entries.push({ t, unlockLevel: item.level, combo: false });
    }
  }
  const seen = new Set<string>();
  for (const t of comboTechs()) {
    if (!t.users.includes(u.id) && !t.users.includes(u.key)) continue;
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    entries.push({ t, unlockLevel: t.minLevel, combo: true });
  }
  return entries;
}

function isArea(t: TechDef | null): boolean {
  return t !== null && (t.target === "enemies" || t.target === "allies");
}

function isRanged(t: TechDef | null): boolean {
  if (!t) return false;
  const range = techRange(t);
  return Number.isFinite(range) && range > 1;
}

function targetsFor(m: Match, u: Unit, t: TechDef | null): Unit[] {
  if (!t) return m.units.filter((x) => x.side !== u.side && alive(x));
  if (t.target === "enemy" || t.target === "enemies") {
    return m.units.filter((x) => x.side !== u.side && alive(x));
  }
  if (t.kind === "revive") {
    return m.units.filter((x) => x.side === u.side && Number.isFinite(x.hp) && x.hp <= 0);
  }
  return m.units.filter((x) => x.side === u.side && alive(x));
}

function validTarget(m: Match, u: Unit, t: TechDef | null, target: Unit): boolean {
  if (!m.units.includes(target)) return false;
  if (!t) return target.side !== u.side && alive(target);
  if (t.target === "enemy" || t.target === "enemies") {
    return target.side !== u.side && alive(target);
  }
  if (t.kind === "revive") {
    return target.side === u.side && Number.isFinite(target.hp) && target.hp <= 0;
  }
  return target.side === u.side && alive(target);
}

function partnersFor(m: Match, u: Unit, t: TechDef | null): Unit[] {
  const partners: Unit[] = [];
  if (!t || t.users.length < 2) return partners;
  for (const id of t.users) {
    if (id === u.id || id === u.key) continue;
    const other = m.units.find((x) => x.id === id && x.side === u.side && x.key !== u.key);
    if (other) partners.push(other);
  }
  return partners;
}

function baseRange(m: Match, u: Unit, t: TechDef | null): number {
  if (!t) return BASIC_RANGE;
  const raw = techRange(t);
  const base = Number.isFinite(raw) && raw >= 0 ? raw : 1;
  return base + (specialty(m, u) === "range" ? 1 : 0);
}

function reachFor(m: Match, u: Unit, t: TechDef | null, target: Unit): number {
  return baseRange(m, u, t) + rangeBonus(m.board, u, target);
}

function familyFor(t: TechDef | null): Family {
  if (!t) return "golpe";
  if (t.kind === "physical") return "golpe";
  if (t.kind === "magic") return "magia";
  return "apoyo";
}

function hasSupreme(m: Match): boolean {
  return m.units.some((x) => x.id === "ia-suprema" && alive(x));
}

function aiPenalizes(m: Match, t: TechDef | null): boolean {
  if (!hasSupreme(m)) return false;
  if (m.flags?.spoof === m.round) return false;
  return predict(m) === familyFor(t);
}

function aiWarning(m: Match, t: TechDef | null): string {
  if (!aiPenalizes(m, t)) return "";
  return `La IA Suprema contrarresta ${familyFor(t)}: efecto al 50%.`;
}

function amountFor(m: Match, u: Unit, t: TechDef | null, target: Unit, partners: Unit[]): number {
  let value = effect(u, target, t, partners);
  const offensive = !t || t.kind === "physical" || t.kind === "magic";
  if (offensive) {
    if (t && specialty(m, u) === "power") {
      value = Math.round(value * POWER_BONUS);
    }
    if (!t || t.target === "enemy" || t.target === "ally") {
      if (flanked(m, u, target)) {
        value = Math.round(value * (1 + FLANK_BONUS));
      } else {
        const reduction = cover(m.board, u, target);
        if (reduction > 0) value = Math.round(value * (1 - reduction));
      }
    }
    if (t?.element === "rayo" && (!powered(m, u) || !powered(m, target))) {
      value = Math.round(value * RAYO_UNPOWERED_FACTOR);
    }
    if (!Number.isFinite(value) || value < 1) value = 1;
  }
  if (aiPenalizes(m, t)) {
    value =
      Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value * PREDICT_FACTOR)) : 1;
  }
  return value;
}

function comboBlockReason(m: Match, u: Unit, t: TechDef): string {
  const reasons: string[] = [];
  if (!t.users.includes(u.id)) reasons.push("La unidad no participa en la combinación.");
  if (u.side !== "party") reasons.push("Solo el grupo puede combinar técnicas.");
  if (!alive(u)) reasons.push("La unidad está fuera de combate.");
  if (!u.action) reasons.push("Sin acción disponible.");
  if (!Number.isFinite(u.level) || u.level < t.minLevel) {
    reasons.push(`Se necesita nivel ${t.minLevel}.`);
  }
  if (!Number.isFinite(u.mp) || u.mp < t.mp) {
    reasons.push(`Faltan PM (${t.mp} PM por participante).`);
  }
  for (const id of t.users) {
    if (id === u.id || id === u.key) continue;
    const other = m.units.find((x) => x.id === id && x.side === "party" && x.key !== u.key);
    if (!other) {
      reasons.push(`Falta ${nameFor(id)}.`);
      continue;
    }
    if (!alive(other)) {
      reasons.push(`${other.name} está KO.`);
      continue;
    }
    if (!Number.isFinite(other.level) || other.level < t.minLevel) {
      reasons.push(`${other.name} necesita nivel ${t.minLevel}.`);
    }
    if (!Number.isFinite(other.mp) || other.mp < t.mp) {
      reasons.push(`${other.name}: faltan PM.`);
    }
    if (!other.reserved) reasons.push(`${other.name} debe reservar su acción.`);
  }
  return reasons.length > 0 ? reasons.join(" ") : comboLabel(m, u, t, true);
}

function huchaExtra(m: Match, t: TechDef | null, target: Unit): string {
  if (t?.id !== "hucha-electrica") return "";
  const hasFlame = m.intents.some(
    (intent) => intent.actor === target.key && /flame/i.test(intent.name),
  );
  return hasFlame ? `Interrumpe Flame de ${target.name}.` : "";
}

function interruptFlame(m: Match, target: Unit): void {
  const matches = m.intents.filter(
    (intent) => intent.actor === target.key && /flame/i.test(intent.name),
  );
  if (matches.length === 0) return;
  m.intents = m.intents.filter(
    (intent) => !(intent.actor === target.key && /flame/i.test(intent.name)),
  );
  const round = Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
  m.flags[interruptedKey(target.key)] = round;
}

function individualOffensive(t: TechDef | null, combo: boolean): boolean {
  if (combo) return false;
  if (!t) return true;
  if (t.target !== "enemy") return false;
  return t.kind === "physical" || t.kind === "magic";
}

function preview(m: Match, u: Unit, entry: Entry, targets: Unit[], ready: boolean) {
  const { t, combo, unlockLevel } = entry;
  const future =
    u.level < unlockLevel ||
    (combo &&
      t !== null &&
      t.users.some(
        (id) => !m.units.some((v) => v.side === "party" && v.id === id && v.level >= t.minLevel),
      ));
  const offensive = !t || t.target === "enemy" || t.target === "enemies";
  if (!ready || !offensive) return { combo, future };
  return {
    combo,
    future,
    from: (cell: Pick<Unit, "x" | "y">) => {
      const origin = { ...u, x: cell.x, y: cell.y };
      return targets.some(
        (target) =>
          inRange(m.board, origin, target, reachFor(m, origin, t, target)) &&
          !(isRanged(t) && obscured(m, origin, target)),
      );
    },
  };
}

function singleOrder(m: Match, u: Unit, t: TechDef | null, entry: Entry, target: Unit): Order {
  const partners = partnersFor(m, u, t);
  const amount = amountFor(m, u, t, target, partners);
  const reach = reachFor(m, u, t, target);
  const rangeOk = inRange(m.board, u, target, reach);
  const smoked = isRanged(t) && obscured(m, u, target);
  const inRangeForLabel = rangeOk && !smoked;
  const comboText = t && t.users.length > 1 ? comboLabel(m, u, t, inRangeForLabel) : null;
  const warning = aiWarning(m, t);
  const extra = huchaExtra(m, t, target);

  const reasons: string[] = [];
  if (t) {
    if (entry.combo) {
      if (!comboReady(m, u, t)) reasons.push(comboBlockReason(m, u, t));
    } else {
      if (!Number.isFinite(u.level) || u.level < entry.unlockLevel) {
        reasons.push(`Se aprende al nivel ${entry.unlockLevel}.`);
      }
      if (!t.users.includes(u.id)) reasons.push("La unidad no puede usar esta técnica.");
      if (!Number.isFinite(u.mp) || u.mp < t.mp) {
        reasons.push(`PM insuficientes (${t.mp} PM).`);
      }
    }
  }
  const info = preview(m, u, entry, [target], reasons.length === 0);
  if (!rangeOk)
    reasons.push(`Fuera de alcance (${reach} ${reach === 1 ? "casilla" : "casillas"}).`);
  if (smoked) reasons.push("El humo bloquea los ataques a distancia.");

  const disabled = reasons.length > 0;
  const baseLabel = t ? `${t.name} > ${target.name}` : `Atacar a ${target.name}`;
  const label = comboText ? `${baseLabel} · ${comboText}` : baseLabel;
  const forecastText = forecast(target, t, amount, target.side === u.side);
  const hintParts: string[] = [];
  if (reasons.length > 0) hintParts.push(reasons.join(" "));
  if (comboText) hintParts.push(comboText);
  if (warning) hintParts.push(warning);
  hintParts.push(forecastText);
  if (extra) hintParts.push(extra);

  return {
    ...info,
    label,
    hint: hintParts.join(" "),
    ...(disabled ? { disabled: true } : {}),
    focus: { x: target.x, y: target.y },
    apply: () => {
      if (!canList(m, u)) return false;
      if (!validTarget(m, u, t, target)) return false;
      if (t) {
        if (!t.users.includes(u.id)) return false;
        if (entry.combo) {
          if (!comboReady(m, u, t)) return false;
        } else {
          if (!Number.isFinite(u.level) || u.level < entry.unlockLevel) return false;
          if (!Number.isFinite(u.mp) || u.mp < t.mp) return false;
        }
      }
      const freshReach = reachFor(m, u, t, target);
      if (!inRange(m.board, u, target, freshReach)) return false;
      if (isRanged(t) && obscured(m, u, target)) return false;
      const livePartners = partnersFor(m, u, t);
      const liveAmount = amountFor(m, u, t, target, livePartners);
      if (!Number.isFinite(liveAmount) || liveAmount <= 0) return false;
      const beforeHp = target.hp;
      if (!resolve(m, u, t, [target], [liveAmount])) return false;
      if (t?.id === "hucha-electrica") interruptFlame(m, target);
      if (individualOffensive(t, entry.combo) && target.side !== u.side) {
        const dealt = Math.max(1, Math.round(beforeHp - target.hp));
        remember(m, u, target, dealt, t?.element ?? null);
      }
      if (hasSupreme(m)) observe(m, familyFor(t));
      return true;
    },
  };
}

function areaOrder(m: Match, u: Unit, t: TechDef | null, entry: Entry): Order {
  if (!t) throw new Error("Técnica de área sin definición");
  const evaluated = targetsFor(m, u, t).map((target) => {
    const reach = reachFor(m, u, t, target);
    const rangeOk = inRange(m.board, u, target, reach);
    const smoked = isRanged(t) && obscured(m, u, target);
    return { target, rangeOk, smoked };
  });
  const affected = evaluated.filter((x) => x.rangeOk && !x.smoked).map((x) => x.target);
  const blockedBySmoke = evaluated.some((x) => x.rangeOk && x.smoked);
  const partners = partnersFor(m, u, t);
  const amounts = affected.map((target) => amountFor(m, u, t, target, partners));
  const inRangeForLabel = affected.length > 0;
  const comboText = t.users.length > 1 ? comboLabel(m, u, t, inRangeForLabel) : null;
  const warning = aiWarning(m, t);

  const reasons: string[] = [];
  if (entry.combo) {
    if (!comboReady(m, u, t)) reasons.push(comboBlockReason(m, u, t));
  } else {
    if (!Number.isFinite(u.level) || u.level < entry.unlockLevel) {
      reasons.push(`Se aprende al nivel ${entry.unlockLevel}.`);
    }
    if (!t.users.includes(u.id)) reasons.push("La unidad no puede usar esta técnica.");
    if (!Number.isFinite(u.mp) || u.mp < t.mp) {
      reasons.push(`PM insuficientes (${t.mp} PM).`);
    }
  }
  const info = preview(
    m,
    u,
    entry,
    evaluated.map((x) => x.target),
    reasons.length === 0,
  );
  if (affected.length === 0) {
    reasons.push(
      blockedBySmoke ? "El humo bloquea los ataques a distancia." : "Sin objetivos en alcance.",
    );
  }
  const disabled = reasons.length > 0;
  const focus = affected[0] ?? evaluated[0]?.target ?? u;
  const baseLabel = `${t.name}${affected.length === 1 ? ` > ${affected[0]?.name ?? ""}` : ""}`;
  const label = comboText ? `${baseLabel} · ${comboText}` : baseLabel;
  const forecasts = affected
    .map((target, index) => forecast(target, t, amounts[index] ?? 1, target.side === u.side))
    .join("\n");
  const hintParts: string[] = [];
  if (reasons.length > 0) hintParts.push(reasons.join(" "));
  if (comboText) hintParts.push(comboText);
  if (warning) hintParts.push(warning);
  if (forecasts) hintParts.push(forecasts);

  return {
    ...info,
    label,
    hint: hintParts.join(" "),
    ...(disabled ? { disabled: true } : {}),
    focus: { x: focus.x, y: focus.y },
    danger: [],
    apply: () => {
      if (!canList(m, u)) return false;
      if (!t.users.includes(u.id)) return false;
      if (entry.combo) {
        if (!comboReady(m, u, t)) return false;
      } else {
        if (!Number.isFinite(u.level) || u.level < entry.unlockLevel) return false;
        if (!Number.isFinite(u.mp) || u.mp < t.mp) return false;
      }
      const freshTargets = targetsFor(m, u, t).filter((target) => {
        const reach = reachFor(m, u, t, target);
        if (!inRange(m.board, u, target, reach)) return false;
        if (isRanged(t) && obscured(m, u, target)) return false;
        return true;
      });
      if (freshTargets.length === 0) return false;
      const livePartners = partnersFor(m, u, t);
      const liveAmounts = freshTargets.map((target) => amountFor(m, u, t, target, livePartners));
      if (!resolve(m, u, t, freshTargets, liveAmounts)) return false;
      if (hasSupreme(m)) observe(m, familyFor(t));
      return true;
    },
  };
}

/**
 * Órdenes de ataque y técnicas para la unidad activa `u`:
 * - una orden de Atacar por rival vivo;
 * - una orden por técnica individual y objetivo válido (para técnicas de
 *   área, una sola orden que reúne a todos los blancos alcanzados);
 * - una orden por combo del que participe `u`, con el coste conjunto visible.
 *
 * La vista previa es pura: aplica alcance, altura, especialización, cobertura,
 * flanqueo, corriente para Rayo, humo, predicción de la IA Suprema y previsión
 * de PV sin mutar el encuentro. `apply` revalida todo, resuelve con `resolve`
 * y registra la observación de la IA y la cita de ataques individuales.
 */
export function attacks(m: Match, u: Unit): Order[] {
  if (!canList(m, u)) return [];
  const orders: Order[] = [];
  for (const entry of entriesFor(u)) {
    const t = entry.t;
    if (isArea(t)) {
      orders.push(areaOrder(m, u, t, entry));
      continue;
    }
    for (const target of targetsFor(m, u, t)) {
      orders.push(singleOrder(m, u, t, entry, target));
    }
  }
  return orders;
}
