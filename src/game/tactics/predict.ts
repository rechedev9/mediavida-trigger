import type { Match } from "./types";

/** Familias de acciones que la IA Suprema distingue y puede contrarrestar. */
export const ACTION_FAMILIES = ["golpe", "magia", "apoyo"] as const;

type ActionFamily = (typeof ACTION_FAMILIES)[number];

/** Repeticiones consecutivas de una familia que anuncian la contramedida. */
const PREDICT_REPEATS = 2;

/** Familias recientes que recuerda el jefe antes de olvidar el patrón. */
const PREDICT_MEMORY = 4;

/** Flag local del Match con el historial empaquetado en bits (2 por familia). */
export const PREDICT_HISTORY_FLAG = "tactics-predict-history";

const CODE: Record<ActionFamily, number> = { golpe: 1, magia: 2, apoyo: 3 };
const FAMILY: Record<number, ActionFamily> = { 1: "golpe", 2: "magia", 3: "apoyo" };
const MAX_CODE = (1 << (2 * PREDICT_MEMORY)) - 1;

function isFamily(value: string): value is ActionFamily {
  return value === "golpe" || value === "magia" || value === "apoyo";
}

/** Historial del más reciente al más antiguo; ignora valores corruptos o ajenos. */
function readHistory(m: Match): number[] {
  const raw = m.flags[PREDICT_HISTORY_FLAG];
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw <= 0) return [];
  const history: number[] = [];
  let bits = raw & MAX_CODE;
  while (bits > 0 && history.length < PREDICT_MEMORY) {
    const code = bits & 3;
    if (!(code in FAMILY)) break;
    history.push(code);
    bits >>>= 2;
  }
  return history;
}

function writeHistory(m: Match, history: number[]): void {
  let bits = 0;
  // El más reciente ocupa los bits bajos para leerlo primero y descartar lo viejo.
  for (const code of history.slice(0, PREDICT_MEMORY).toReversed()) {
    bits = (bits << 2) | code;
  }
  m.flags[PREDICT_HISTORY_FLAG] = bits;
}

/**
 * Registra la familia de la última acción en el historial local del encuentro.
 * Ignora familias desconocidas sin tocar el estado. Orienta la contramedida
 * hacia la familia repetida consecutivamente; alternar la retira.
 */
export function observe(m: Match, family: string): void {
  if (!isFamily(family)) return;
  const history = readHistory(m);
  history.unshift(CODE[family]);
  writeHistory(m, history);
}

/**
 * Familia que la IA Suprema contrarresta ahora mismo, o null si no hay patrón.
 * Solo hay una familia contrarrestada a la vez y el resto sigue disponible.
 * No muta el Match ni consulta azar.
 */
export function predict(m: Match): string | null {
  const history = readHistory(m);
  if (history.length < PREDICT_REPEATS) return null;
  const latest = history[0];
  for (let i = 1; i < PREDICT_REPEATS; i++) {
    if (history[i] !== latest) return null;
  }
  return latest === undefined ? null : (FAMILY[latest] ?? null);
}
