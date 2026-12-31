import type { ScriptApi } from "../script-api";
import { citeProof, PROOF_FLAG } from "./proof";

export type ParleyOutcome = "fight" | "leave" | "deal";

/**
 * Da al jugador una oportunidad de hablar con el Gran Troll antes del combate.
 * No toca el estado del grupo ni inicia el encuentro: solo devuelve la decisión.
 * Cancelar elige la última opción, que siempre es retirarse.
 */
export async function parley(api: ScriptApi): Promise<ParleyOutcome> {
  let canCite = Boolean(api.flag(PROOF_FLAG));
  await api.say(
    "gran-troll",
    "¿Os acercáis al escenario? Este hilo es mío. Decidme qué queréis antes de que me enfade.",
  );
  for (;;) {
    const choices = ["Luchar ahora"];
    if (canCite) choices.push("Presentar la prueba");
    choices.push("Retirarse");
    const choice = await api.choose({
      who: "gran-troll",
      text: "¿Qué vais a hacer?",
      choices,
      preselect: choices.length - 1,
    });
    if (choice === 0) return "fight";
    if (canCite && choice === 1) {
      if (await citeProof(api)) return "deal";
      canCite = false;
      continue;
    }
    return "leave";
  }
}
