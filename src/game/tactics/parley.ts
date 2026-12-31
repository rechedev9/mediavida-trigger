import type { ScriptApi } from "../script-api";
import { citeProof, PROOF_FLAG } from "./proof";

export type ParleyOutcome = "fight" | "leave" | "deal";

/**
 * Da al jugador una oportunidad de hablar con el Gran Troll antes del combate.
 * No toca el estado del grupo ni inicia el encuentro: solo devuelve la decisión.
 * Cancelar elige la última opción, que siempre es retirarse.
 */
export async function parley(api: ScriptApi): Promise<ParleyOutcome> {
  const hasProof = Boolean(api.flag(PROOF_FLAG));
  let canCite = hasProof;
  await api.say(
    "gran-troll",
    "¿Os acercáis al escenario? Este hilo es mío. Decidme qué queréis antes de que me enfade.",
  );
  if (!hasProof) {
    await api.say(
      null,
      "El PC de la izquierda guarda el registro del hilo. Podéis presentarlo vosotros o pedir ayuda a Tute o Mystee.",
    );
  }
  for (;;) {
    const choices = ["Luchar ahora"];
    if (canCite) choices.push("Presentar la prueba");
    else if (!hasProof) choices.push("Buscar el registro");
    choices.push("Retirarse");
    const prompt = {
      who: "gran-troll",
      text: "¿Qué vais a hacer?",
      choices,
      preselect: choices.length - 1,
      cancel: "last" as const,
      guard: true,
    };
    const choice = await api.choose(prompt);
    if (choice === 0) return "fight";
    if (canCite && choice === 1) {
      if (await citeProof(api)) return "deal";
      canCite = false;
      continue;
    }
    if (!canCite && !hasProof && choice === 1) {
      await api.say(
        null,
        "El registro está en el PC del fondo a la izquierda de la LAN, frente a su monitor. Examínalo con Z desde abajo y vuelve con la prueba; el Troll os espera.",
      );
      return "leave";
    }
    return "leave";
  }
}
