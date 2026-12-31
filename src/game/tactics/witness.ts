import type { ScriptApi } from "../script-api";

type Companion = {
  id: string;
  present: boolean;
  offer: { who: string; text: string };
  ask: { who: string; text: string; accept: string; refuse: string };
  accept: { who: string; text: string };
};

/**
 * Con la prueba de la LAN, ofrece la corroboración de Mystee si está reclutada
 * o, sin ella, la réplica de Tute si sigue en el grupo. Devuelve true si se
 * acepta el acuerdo. No marca la victoria ni modifica banderas de la partida;
 * sin compañía adecuada devuelve false para dejar el fallback de parley().
 */
export async function witness(api: ScriptApi): Promise<boolean> {
  if (api.flag("lan-proof") === 0) return false;

  const joined = (id: string) => api.state.order.includes(id) || Boolean(api.state.members[id]);
  const companions: Companion[] = [
    {
      id: "mystee",
      present: api.flag("mystee") !== 0 || joined("mystee"),
      offer: {
        who: "mystee@preocupacion",
        text: "Yo estaba en la LAN cuando pasó. Si tienes la prueba, puedo corroborarla delante del troll sin llegar a las manos.",
      },
      ask: {
        who: "mystee",
        text: "¿Confirmo la prueba ante el Gran Troll? Si eliges «Resolverlo sin su testimonio», podrás presentar la prueba personalmente; no hace falta pelear.",
        accept: "Que Mystee corrobore la prueba",
        refuse: "Resolverlo sin su testimonio",
      },
      accept: {
        who: "mystee@alegria",
        text: "Lo confirmo. Que el Gran Troll sostenga lo suyo ahora delante de esto.",
      },
    },
    {
      id: "tute07011988",
      present: api.flag("tute") !== 0 || joined("tute07011988"),
      offer: {
        who: "tute07011988@preocupacion",
        text: "Si tenemos la prueba, el registro de la LAN habla claro: el hilo lo abrió otro usuario antes de que él escribiera. Yo lo pongo delante del troll.",
      },
      ask: {
        who: "tute07011988",
        text: "¿Presento la prueba ante el Gran Troll? Si eliges «Resolverlo sin su réplica», podrás presentar la prueba personalmente; no hace falta pelear.",
        accept: "Que Tute presente el registro",
        refuse: "Resolverlo sin su réplica",
      },
      accept: {
        who: "tute07011988@alegria",
        text: "Ahí está: el registro es anterior a tu primer mensaje. El hilo no es tuyo.",
      },
    },
  ];
  const ally = companions.find((companion) => companion.present);
  if (!ally) return false;

  await api.say(ally.offer.who, ally.offer.text);
  const prompt = {
    who: ally.ask.who,
    text: ally.ask.text,
    choices: [ally.ask.accept, ally.ask.refuse],
    preselect: 1,
    cancel: "last" as const,
  };
  const choice = await api.choose(prompt);
  if (choice !== 0) return false;

  await api.say(ally.accept.who, ally.accept.text);
  return true;
}
