import type { ScriptApi } from "../script-api";

/** Bandera propia de esta táctica; el número guarda qué dijo y cómo quedó la mentira. */
export const LIE_FLAG = "tactics-lie";
/** La afirmación quedó registrada en 2005 y aún no se ha afrontado. */
export const LIE_TOLD = 1;
/** En 2011 se admitió la mentira y se reparó por diálogo. */
export const LIE_ADMITTED = 2;
/** En 2011 se mantuvo la versión pese a la contradicción. */
export const LIE_DENIED = 3;
/** En 2005 se eligió no mentir; no hay nada que afrontar después. */
export const LIE_DECLINED = 4;

/** Afirmación comprobable que queda registrada en la LAN de 2005. */
export async function tellLie(api: ScriptApi): Promise<void> {
  if (api.flag(LIE_FLAG) !== 0) return;
  await api.say("zh3rox", "¿Y tú, novato? ¿Ya habías pisado una LAN como esta antes de 2005?");
  const prompt = {
    who: "zh3rox",
    text: "¿Qué le respondes?",
    choices: ["Mentir: «Ya jugué en la LAN de 2005»", "Decir la verdad: «Es mi primera LAN»"],
    preselect: 1,
    cancel: "ignore" as const,
  };
  const choice = await api.choose(prompt);
  if (choice === 0) {
    api.setFlag(LIE_FLAG, LIE_TOLD);
    await api.say(
      "zh3rox",
      "¿En serio? Entonces Jastro te tendrá apuntado en la lista de aquel año. ¡No sabía que eras de los veteranos!",
    );
    return;
  }
  api.setFlag(LIE_FLAG, LIE_DECLINED);
  await api.say("zh3rox", "Pues ya era hora. Aquí se juega bien; te guardamos sitio.");
}

/** En 2011 un testigo cuestiona la afirmación de 2005 y ofrece arreglarlo hablando. */
export async function confrontLie(api: ScriptApi): Promise<void> {
  if (api.flag(LIE_FLAG) !== LIE_TOLD) return;
  await api.say("jastro", "Novato, he revisado la lista de la LAN de 2005.");
  await api.say(
    "jastro@preocupacion",
    "Dijiste que ya jugaste allí, pero tu nombre no aparece por ninguna parte. Si fue una mentira, admítela y lo arreglamos hablando.",
  );
  const prompt = {
    who: "jastro",
    text: "¿Cómo respondes a la contradicción?",
    choices: ["Admitir la mentira", "Mantener la versión"],
    preselect: 0,
    cancel: "ignore" as const,
  };
  const answer = await api.choose(prompt);
  if (answer === 0) {
    api.setFlag(LIE_FLAG, LIE_ADMITTED);
    await api.say(
      "jastro@alegria",
      "Se agradece la sinceridad. No todo el mundo repara una mentira así; aquí sigues teniendo sitio.",
    );
    await api.say(null, "Jastro te perdona y vuelve a su lista. La historia sigue su curso.");
    return;
  }
  api.setFlag(LIE_FLAG, LIE_DENIED);
  await api.say(
    "jastro@preocupacion",
    "La lista dice otra cosa, pero no voy a liarme con esto ahora. Allá tú.",
  );
  await api.say(
    null,
    "Jastro deja el asunto zanjado sin cerrarte ninguna puerta. La historia sigue su curso.",
  );
}
