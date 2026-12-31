import type { ScriptApi } from "../script-api";

/** Bandera de la prueba encontrada en la LAN: el hilo lo abrió otro usuario antes del Troll. */
export const PROOF_FLAG = "lan-proof";

/**
 * Escena de la disputa con el Gran Troll: presenta la prueba del registro y
 * permite desmontar su contradicción sin combatir. Devuelve true al acuerdo.
 * No quita PV, no inicia el combate, no concede recompensas ni toca banderas:
 * la integración con la victoria y la decisión posterior sobre el hilo queda en el padre.
 */
export async function citeProof(api: ScriptApi): Promise<boolean> {
  if (!api.flag(PROOF_FLAG)) return false;

  await api.say(
    "gran-troll",
    "¿Venís a darme la razón? Este hilo es MÍO. Lo abrí yo, lo bumpeo yo.",
  );
  await api.say(
    "tute07011988",
    "Aquí tienes la prueba. El registro de la LAN guarda quién abrió el hilo y cuándo.",
  );
  await api.say(
    "gran-troll@preocupacion",
    "¡Ese registro no demuestra nada! Cualquiera pudo copiar un mensaje mío.",
  );

  const prompt = {
    who: "gran-troll",
    text: "¿Cómo desmontas la contradicción?",
    choices: [
      "Citar el registro: lo abrió otro",
      "Decir que solo prueba un bumpeo",
      "Dejarlo estar y luchar",
    ],
    preselect: 2,
    cancel: "ignore" as const,
    guard: true,
  };
  const choice = await api.choose(prompt);
  if (choice !== 0) {
    await api.say(
      "gran-troll@alegria",
      "¡Pues no tienes nada! El hilo es mío hasta que alguien demuestre lo contrario.",
    );
    return false;
  }

  await api.say(
    "tute07011988",
    "El registro es anterior a tu primer mensaje y firma otro usuario. Si lo hubieras abierto tú, tu nombre estaría el primero.",
  );
  await api.say(
    "gran-troll@preocupacion",
    "Yo solo lo bumpé... cuando ya estaba abierto. Está bien: el hilo no es mío.",
  );
  await api.say(
    "gran-troll",
    "Haced con él lo que queráis. Yo me aparto y no pienso escribir una línea más.",
  );
  await api.say(null, "El Gran Troll se aparta del escenario sin pelear.");
  return true;
}
