import { memberName } from "../../data/party";
import type { ScriptApi } from "../script-api";
import type { Match, Unit } from "./types";

export type Specialty = "range" | "power";

const TECHS: Record<string, string> = {
  novato: "Bump",
  stiles: "Crítica Fría",
};

const CHOICES = ["Alcance +1", "Daño +15%", "Perfil original", "Mantener como está"] as const;
const PICK: readonly (Specialty | null | undefined)[] = ["range", "power", null, undefined];

/** Clave de guardado numérico: 1 = alcance, 2 = daño, 0 = perfil original. */
export function specFlag(id: string): string {
  return `spec:${id}`;
}

function readSpec(value: number | undefined): Specialty | null {
  if (value === 1) return "range";
  if (value === 2) return "power";
  return null;
}

function writeSpec(api: ScriptApi, id: string, spec: Specialty | null): void {
  api.setFlag(specFlag(id), spec === "range" ? 1 : spec === "power" ? 2 : 0);
}

/**
 * Punto de guardado: ofrece a Novato y STILES adaptar su técnica básica a alcance o daño.
 * Se puede volver al perfil original sin tocar nivel, PM ni técnicas obtenidas.
 */
export async function specialize(api: ScriptApi): Promise<void> {
  for (const id of Object.keys(TECHS)) {
    if (!api.state.members[id]) continue;
    const tech = TECHS[id] ?? "";
    const current = readSpec(api.flag(specFlag(id)));
    const selected =
      (await api.choose({
        who: id,
        text: `${memberName(id)}: ¿cómo adaptamos ${tech}? Nivel, PM y técnicas se conservan. Puedes cambiarlo aquí al guardar.`,
        choices: [...CHOICES],
        preselect: current === "range" ? 0 : current === "power" ? 1 : 2,
      })) ?? CHOICES.length - 1;
    const choice = PICK[selected];
    if (choice === undefined) continue;
    writeSpec(api, id, choice);
    const state =
      choice === "range"
        ? "+1 de alcance a sus técnicas"
        : choice === "power"
          ? "+15% de daño a sus técnicas"
          : "su perfil original";
    await api.say(
      id,
      `${memberName(id)}: ${choice === null ? `vuelve a ${state}` : `${tech} recibe ${state}`}. Nivel, PM y técnicas se conservan.`,
    );
  }
}

/** Especialización activa de un miembro en el encuentro; null para el resto o el perfil original. */
export function specialty(m: Match, u: Unit): Specialty | null {
  if (u.side !== "party") return null;
  const id = u.id in TECHS ? u.id : u.key in TECHS ? u.key : null;
  if (!id) return null;
  return readSpec(m.flags[specFlag(id)]);
}
