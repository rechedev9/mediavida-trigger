import type { ScriptApi } from "../script-api";
import { RELAY_FLAG } from "./relay";

type Proof = {
  label: string;
  challenge: string;
  concession: string;
};

const RECORD_FLAG = "record";
const AGREEMENT_FLAG = "agreement:cueva:boss";
const FIGHT = "Luchar";

/**
 * Pre-battle dialogue with IA Suprema in the cave. A record from 2011 or the
 * tactical relay from 2036 can expose a contradiction in its claim of infallibility.
 * Returns true only when the player reaches an agreement; rewards, `ia-boss` and
 * the original aftermath belong to the encounter integration. Without proof it
 * returns false without side effects so the fight remains available.
 */
export async function logic(api: ScriptApi): Promise<boolean> {
  if (api.flag(AGREEMENT_FLAG)) return true;

  const proofs: Proof[] = [];
  if (api.flag(RECORD_FLAG) > 0)
    proofs.push({
      label: "Presentar el registro de hda (2011)",
      challenge:
        "El registro que hda recuperó en 2011 demuestra que tu mensaje ya viajaba en 2005: llegó al PC de Mystee treinta y un años antes de que lo enviaras. No puedes proclamarte exacta si tu primera voz salió de una máquina humana desenchufada.",
      concession:
        "Contradicción detectada. Si mi mensaje precede a mi origen, mi confianza no es exactitud. Tasa de error propia: no cero. Cedo el paso al Núcleo.",
    });
  if (api.flag(RELAY_FLAG) > 0)
    proofs.push({
      label: "Usar el repetidor (2005-2036)",
      challenge:
        "Enlacé el repetidor de 2036 con la LAN de 2005 siguiendo la secuencia de sus CRT. Tu señal depende de un orden humano que ya existía hace treinta y un años; tu predicción no es autónoma ni infalible.",
      concession:
        "Contradicción detectada. El enlace antecede a mi cálculo: la amenaza nunca fue independiente. Dependencia humana: confirmada. Cedo el paso al Núcleo.",
    });
  if (proofs.length === 0) return false;

  await api.say(
    "ia",
    "Tasa de erratas humana: inaceptable. ¿Algún argumento antes de proceder a corregiros?",
  );
  const prompt = {
    who: "ia",
    text: "¿Qué oponéis a mi diagnóstico?",
    choices: [...proofs.map((proof) => proof.label), FIGHT],
    preselect: 0,
    cancel: "ignore" as const,
  };
  const choice = await api.choose(prompt);
  const proof = proofs[choice];
  if (!proof) return false;

  await api.say("novato", proof.challenge);
  await api.say("ia", proof.concession);
  return true;
}
