import type { ScriptApi } from "../script-api";

/**
 * Con la prueba de las papeletas manipuladas (`vote-proof`), un testigo plantea
 * retirar el apoyo del pueblo al Banhammer antes del combate. Devuelve true si
 * se acepta el acuerdo. No marca la victoria, no entrega la pieza ni ejecuta
 * la escena posterior: eso queda en manos de quien integra el encuentro.
 */
export async function trial(api: ScriptApi): Promise<boolean> {
  if (!api.flag("vote-proof")) return false;
  if (api.flag("s3-bargain-pressure")) {
    await api.say(
      "aldeano@preocupacion",
      "Me contaron cómo conseguisteis pasar en la LAN. No pienso declarar por miedo. Dejadme ver las papeletas.",
    );
  }

  await api.say(
    "aldeano@preocupacion",
    "Con estas papeletas a la vista, nadie cree que el Banhammer vote en nombre del pueblo. Si se lo pedimos, la comunidad le retirará su apoyo.",
  );
  const prompt = {
    who: "aldeano",
    text: "¿Le retiramos el apoyo al Banhammer?",
    choices: ["Retirar el apoyo al Banhammer", "Resolverlo en combate"],
    preselect: 1,
    cancel: "ignore" as const,
    guard: true,
  };
  const choice = await api.choose(prompt);
  if (choice !== 0) return false;

  await api.say(
    "aldeano@alegria",
    "El pueblo ya no respalda al Banhammer. Que se aparte y entregue lo que no es suyo.",
  );
  return true;
}
