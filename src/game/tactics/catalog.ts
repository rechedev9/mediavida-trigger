import { techDef } from "../../data/techs";
import type { Element, TechDef, TechKind, TechTarget } from "../../data/types";

/**
 * Utilidad de una técnica en el modo táctico. Se deriva de `TechKind` para no
 * duplicar categorías entre el catálogo, el ATB y la interfaz.
 */
export type TechUtility = "damage" | "guard" | "heal" | "revive";

/**
 * Regla táctica específica de una técnica.
 *
 * `range` es la distancia Manhattan máxima en casillas desde quien usa la
 * técnica hasta cada unidad afectada. Las técnicas de área (`enemies`/`allies`)
 * alcanzan a todas las unidades válidas dentro de ese radio; las de objetivo
 * único eligen una unidad dentro del radio.
 */
export type TechRule = {
  readonly range: number;
  readonly note?: string;
};

export type TechCatalogEntry = {
  readonly id: string;
  readonly name: string;
  readonly kind: TechKind;
  readonly users: string[];
  readonly minLevel: number;
  readonly range: number;
  readonly target: TechTarget;
  readonly element: Element | null;
  /** Coste en PM por participante (en combos, cada usuario paga `cost`). */
  readonly cost: number;
  readonly power: number;
  readonly utility: TechUtility;
  /** `true` si afecta a todas las unidades válidas dentro del alcance. */
  readonly area: boolean;
  /** `true` para técnicas duales o triples. */
  readonly combo: boolean;
  readonly note: string | null;
};

/**
 * Catálogo táctico completo. Las categorías comunes (usuarios, objetivo,
 * elemento, coste y utilidad) se reutilizan de `src/data/techs.ts`; aquí solo
 * se añaden el alcance y las excepciones propias del tablero.
 *
 * Excepciones documentadas:
 * - `spoiler` es magia sin elemento; no aplica afinidad elemental.
 * - `soldadura` es física con elemento fuego, pero sigue siendo cuerpo a cuerpo.
 * - `headshot`, `awp`, `rafaga`, `ace` y `camping` son físicas a distancia.
 * - `hucha-electrica` es un combo físico de rayo con alcance 2.
 * - `ahorro` y `pasta-termica` son utilidad de guarda, no curas.
 * - `desbaneo` es la única resurrección de objetivo único; `rescate` es la
 *   única resurrección de grupo y exige dos usuarios.
 * - Las técnicas de área (`enemies`/`allies`) usan el alcance como radio desde
 *   el usuario activo y no eligen un único blanco.
 * - Los combos exigen todos sus usuarios vivos, con PM y con acción; el coste
 *   indicado se paga por participante.
 */
const TECH_RULES: Record<string, TechRule> = {
  bump: { range: 1 },
  "rayo-quote": { range: 3 },
  "hilo-cortado": {
    range: 1,
    note: "Barrido físico de área: alcanza a los enemigos a distancia 1 o menos del lanzador.",
  },
  chispazo: { range: 3 },
  "luz-del-foro": { range: 4 },

  "critica-fria": { range: 3 },
  "cita-multiple": { range: 3 },
  spoiler: { range: 4, note: "Magia sin elemento: no aplica afinidad elemental." },
  "creditos-finales": { range: 4 },

  huchazo: { range: 1 },
  ahorro: { range: 3, note: "Utilidad de guarda: reduce el daño del grupo, no cura." },
  "hilo-nuevo": {
    range: 1,
    note: "Barrido físico de área: alcanza a los enemigos a distancia 1 o menos del lanzador.",
  },
  intereses: { range: 1 },

  "cafe-para-todos": {
    range: 3,
    note: "Cura de grupo: alcanza a los aliados vivos dentro de alcance 3.",
  },
  "chat-helado": { range: 3 },
  desbaneo: {
    range: 3,
    note: "Única resurrección de objetivo único; exige un aliado caído dentro de alcance.",
  },
  fedachat: { range: 4, note: "Cura de grupo: alcanza a los aliados vivos dentro de alcance 4." },

  overclock: { range: 3 },
  soldadura: {
    range: 1,
    note: "Física con elemento fuego: sigue siendo cuerpo a cuerpo (alcance 1).",
  },
  "pasta-termica": { range: 3, note: "Utilidad de guarda: reduce el daño del grupo, no cura." },
  "fuente-quemada": { range: 4 },

  headshot: { range: 4, note: "Física a distancia: no es cuerpo a cuerpo." },
  rafaga: {
    range: 3,
    note: "Física de área a distancia: afecta a los enemigos dentro de alcance 3.",
  },
  awp: { range: 5, note: "Física a distancia: no es cuerpo a cuerpo." },
  ace: {
    range: 4,
    note: "Física de área a distancia: afecta a los enemigos dentro de alcance 4.",
  },

  "prompt-oscuro": { range: 3 },
  alucinacion: { range: 4 },
  "red-neuronal": {
    range: 4,
    note: "Cura de grupo: alcanza a los aliados vivos dentro de alcance 4.",
  },
  singularidad: { range: 5 },

  "tormenta-de-quotes": { range: 4 },
  "hucha-electrica": {
    range: 2,
    note: "Combo de dos usuarios: física de rayo a alcance 2, no cuerpo a cuerpo; ambos pagan PM y pierden su acción.",
  },
  "cafe-con-hielo": {
    range: 4,
    note: "Cura de grupo en combo de dos usuarios; alcanza a los aliados vivos dentro de alcance 4.",
  },
  soplete: { range: 3 },
  camping: {
    range: 5,
    note: "Combo de dos usuarios: física a distancia (alcance 5), no es cuerpo a cuerpo.",
  },
  flashbang: { range: 4 },
  rescate: {
    range: 4,
    note: "Única resurrección de grupo: combo de dos usuarios; solo afecta a aliados caídos dentro de alcance 4.",
  },
  "baneo-sombrio": { range: 4 },
  "critica-oscura": { range: 4 },
  "delta-mv": {
    range: 5,
    note: "Combo triple: exige los tres usuarios; alcance 5 y 8 PM por participante.",
  },
  "lan-party": {
    range: 5,
    note: "Combo triple: exige los tres usuarios; alcance 5 y 8 PM por participante.",
  },
  "fin-del-hilo": {
    range: 5,
    note: "Combo triple: exige los tres usuarios; alcance 5 y 10 PM por participante.",
  },
};

export function techUtility(kind: TechKind): TechUtility {
  if (kind === "heal") return "heal";
  if (kind === "revive") return "revive";
  if (kind === "buff") return "guard";
  return "damage";
}

function buildEntry(id: string): TechCatalogEntry {
  const tech = techDef(id);
  if (!tech) throw new Error(`Técnica del catálogo ausente en los datos: ${id}`);
  const rule = TECH_RULES[id];
  if (!rule) throw new Error(`Técnica sin regla táctica: ${id}`);
  return {
    id: tech.id,
    name: tech.name,
    kind: tech.kind,
    users: [...tech.users],
    minLevel: tech.minLevel,
    range: rule.range,
    target: tech.target,
    element: tech.element,
    cost: tech.mp,
    power: tech.power,
    utility: techUtility(tech.kind),
    area: tech.target === "enemies" || tech.target === "allies",
    combo: tech.users.length > 1,
    note: rule.note ?? null,
  };
}

export const TECH_CATALOG: readonly TechCatalogEntry[] = Object.keys(TECH_RULES).map(buildEntry);

const CATALOG_BY_ID = new Map(TECH_CATALOG.map((entry) => [entry.id, entry]));

export function techCatalog(id: string): TechCatalogEntry | null {
  return CATALOG_BY_ID.get(id) ?? null;
}

export function techRule(id: string): TechRule | null {
  return TECH_RULES[id] ?? null;
}

function fallbackRange(t: TechDef): number {
  if (t.kind === "physical") return 1;
  if (t.target === "enemies" || t.target === "allies") return 3;
  return 3;
}

/**
 * Alcance táctico en casillas (distancia Manhattan). Para las técnicas del
 * catálogo usa su regla explícita; si llegara una técnica nueva sin catálogo,
 * devuelve un alcance conservador según su tipo y objetivo. La auditoría
 * `auditTechCatalog` señala esa técnica como falta de regla.
 */
export function techRange(t: TechDef): number {
  const rule = TECH_RULES[t.id];
  if (rule) return rule.range;
  return fallbackRange(t);
}

export type CatalogIssue =
  | { readonly kind: "missing-rule"; readonly tech: string }
  | { readonly kind: "orphan-rule"; readonly tech: string }
  | { readonly kind: "no-users"; readonly tech: string }
  | { readonly kind: "invalid-user"; readonly tech: string; readonly user: string }
  | { readonly kind: "duplicate-user"; readonly tech: string; readonly user: string }
  | { readonly kind: "invalid-range"; readonly tech: string; readonly range: number };

/**
 * Audita una lista de técnicas contra el catálogo táctico y los miembros
 * válidos del grupo. Detecta técnicas sin regla, reglas huérfanas, técnicas
 * sin usuarios, usuarios desconocidos o repetidos y alcances no válidos.
 */
export function auditTechCatalog(
  techs: readonly TechDef[],
  memberIds: readonly string[],
): CatalogIssue[] {
  const members = new Set(memberIds);
  const seen = new Set<string>();
  const issues: CatalogIssue[] = [];
  for (const tech of techs) {
    seen.add(tech.id);
    const rule = TECH_RULES[tech.id];
    if (!rule) {
      issues.push({ kind: "missing-rule", tech: tech.id });
    } else if (!Number.isInteger(rule.range) || rule.range < 1) {
      issues.push({ kind: "invalid-range", tech: tech.id, range: rule.range });
    }
    if (tech.users.length === 0) issues.push({ kind: "no-users", tech: tech.id });
    const users = new Set<string>();
    for (const user of tech.users) {
      if (users.has(user)) issues.push({ kind: "duplicate-user", tech: tech.id, user });
      else if (!members.has(user)) issues.push({ kind: "invalid-user", tech: tech.id, user });
      users.add(user);
    }
  }
  for (const id of Object.keys(TECH_RULES)) {
    if (!seen.has(id)) issues.push({ kind: "orphan-rule", tech: id });
  }
  return issues;
}
