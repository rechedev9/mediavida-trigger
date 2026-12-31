import { memberName } from "../../data/party";
import type { TechDef } from "../../data/types";
import { measureText } from "../../engine/gfx";
import type { Match, Unit } from "./types";

/** Ancho máximo de la etiqueta en la interfaz nativa (256 px menos márgenes). */
const MAX_WIDTH = 232;

type Issue = {
  full: string;
  short: string;
  tag: string;
};

function safeMemberName(id: string): string {
  try {
    return memberName(id);
  } catch {
    return id;
  }
}

function displayName(unit: Unit): string {
  return unit.name || safeMemberName(unit.id);
}

function participantIds(t: TechDef, u: Unit): string[] {
  const ids = t.users.length > 0 ? t.users : [u.id];
  const out: string[] = [];
  for (const id of ids) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function partnerUnit(m: Match, id: string): Unit | undefined {
  return m.units.find((x) => x.id === id && x.side === "party");
}

function fitWidth(text: string, maxWidth: number): string {
  if (measureText(text) <= maxWidth) return text;
  if (maxWidth <= 0) return "";
  let out = "";
  for (const c of text) {
    if (measureText(out + c) > maxWidth) break;
    out += c;
  }
  return out;
}

/** Une pareja y estado si caben; si no, acorta la pareja con puntos suspensivos. */
function forceCompose(prefix: string, status: string): string {
  const fittedStatus = fitWidth(status, MAX_WIDTH);
  for (const sep of [": ", " "]) {
    const room = MAX_WIDTH - measureText(fittedStatus) - measureText(sep);
    if (room <= 0) continue;
    if (measureText(prefix) <= room) return `${prefix}${sep}${fittedStatus}`;
    const dots = "…";
    const limit = room - measureText(dots);
    let cut = "";
    if (limit > 0) {
      for (const c of prefix) {
        if (measureText(cut + c) > limit) break;
        cut += c;
      }
    }
    const trimmed = cut.trimEnd();
    if (trimmed) return `${trimmed}${dots}${sep}${fittedStatus}`;
    const raw = fitWidth(prefix, room);
    if (raw) return `${raw}${sep}${fittedStatus}`;
  }
  return fittedStatus;
}

function compose(prefix: string, status: string): string | null {
  for (const sep of [": ", " "]) {
    const full = `${prefix}${sep}${status}`;
    if (measureText(full) <= MAX_WIDTH) return full;
  }
  return null;
}

function costCandidates(mp: number, total: number, n: number): string[] {
  const word = n === 1 ? "acción" : "acciones";
  const abbr = "acc";
  if (n === 1) {
    return [
      `${mp} PM (${total} total), 1 ${word}`,
      `${mp} PM, 1 ${word}`,
      `${mp}PM, 1 ${word}`,
      `${mp} PM, 1 ${abbr}`,
      `${mp}PM, 1 ${abbr}`,
      `${mp}PM 1 ${abbr}`,
      `${mp}PM/1${abbr}`,
    ];
  }
  return [
    `${mp} PM c/u (${total} total), ${n} ${word}`,
    `${mp} PM c/u (${total}), ${n} ${word}`,
    `${mp}PM c/u (${total}), ${n} ${word}`,
    `${mp} PM c/u (${total}), ${n} ${abbr}`,
    `${mp}PM c/u (${total}), ${n} ${abbr}`,
    `${mp}PM c/u (${total}) ${n} ${abbr}`,
    `${mp}PM c/u=${total}, ${n} ${word}`,
    `${mp}PM c/u=${total} ${n} ${word}`,
    `${mp}PM c/u=${total} ${n} ${abbr}`,
    `${mp}PM c/u=${total} ${n}${abbr}`,
    `${total} PM total, ${n} ${word}`,
    `${total} PM, ${n} ${word}`,
    `${total}PM ${n} ${word}`,
    `${total} PM, ${n} ${abbr}`,
    `${total}PM ${n} ${abbr}`,
    `${total}PM/${n}${abbr}`,
  ];
}

function collectIssues(
  m: Match,
  u: Unit,
  t: TechDef,
  ids: string[],
  isParticipant: boolean,
  mp: number,
  inRange: boolean,
): Issue[] {
  const issues: Issue[] = [];
  const add = (full: string, short = full, tag = short): void => {
    if (!issues.some((i) => i.full === full)) issues.push({ full, short, tag });
  };

  if (u.side !== "party") add("no disponible", "no válido", "no válido");
  else if (u.hp <= 0) add("KO");
  if (!u.action) add("sin acción", "sin acción", "acción");
  if (!isParticipant) add("no participa");
  if (u.level < t.minLevel) add(`nivel ${t.minLevel}`);

  for (const id of ids) {
    if (id === u.id) continue;
    const other = partnerUnit(m, id);
    if (!other) {
      add(`falta ${safeMemberName(id)}`, "incompleto", "falta");
      continue;
    }
    if (other.hp <= 0) {
      add("compañero KO", "KO", "KO");
      continue;
    }
    if (!other.reserved) {
      if (other.action) add("sin reserva");
      else add("sin reserva/acción", "sin reserva", "reserva");
    }
    if (other.level < t.minLevel) add(`nivel ${t.minLevel}`);
    if (other.mp < mp) add("faltan PM", "sin PM", "PM");
  }

  if (u.mp < mp) add("faltan PM", "sin PM", "PM");
  if (!inRange) add("fuera de alcance", "sin alcance", "alcance");
  return issues;
}

function blockedLabel(prefix: string, issues: Issue[]): string {
  const statuses: string[] = [];
  const addStatus = (text: string): void => {
    if (text && !statuses.includes(text)) statuses.push(text);
  };

  for (const sep of ["; ", ", ", "/"]) {
    addStatus(issues.map((i) => i.full).join(sep));
  }
  for (const sep of ["/", ",", ";"]) {
    addStatus(issues.map((i) => i.short).join(sep));
  }
  if (issues.length > 1) addStatus(issues.map((i) => i.tag).join("/"));
  for (const issue of issues) {
    addStatus(issue.full);
    addStatus(issue.short);
    addStatus(issue.tag);
  }

  for (const status of statuses) {
    const label = compose(prefix, status);
    if (label) return label;
  }
  const fallback = issues[0];
  return forceCompose(prefix, fallback ? fallback.short : "no disponible");
}

/**
 * Etiqueta de una técnica combinada para la interfaz nativa: identifica a todos
 * los participantes y muestra el coste conjunto o el motivo que la bloquea.
 * No depende del color ni modifica el encuentro. Cabe en 232 px con la fuente gfx.
 */
export function comboLabel(m: Match, u: Unit, t: TechDef, inRange: boolean): string {
  const ids = participantIds(t, u);
  const isParticipant = ids.includes(u.id);
  const prefix = ids
    .map((id) => {
      if (id === u.id) return displayName(u);
      const other = partnerUnit(m, id);
      return other ? displayName(other) : safeMemberName(id);
    })
    .join("+");

  const mp = Number.isFinite(t.mp) && t.mp > 0 ? Math.trunc(t.mp) : 0;
  const total = mp * ids.length;

  const issues = collectIssues(m, u, t, ids, isParticipant, mp, inRange);
  if (issues.length > 0) return blockedLabel(prefix, issues);

  for (const cost of costCandidates(mp, total, ids.length)) {
    const label = compose(prefix, cost);
    if (label) return label;
  }
  const shortest = costCandidates(mp, total, ids.length).at(-1) ?? `${total}PM`;
  return forceCompose(prefix, shortest);
}
