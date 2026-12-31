import type { MapDef } from "../map-types";
import { tacticalCampaign } from "../../game/tactics/campaign";
import { endingReactions, terminal, timeline } from "../timeline";
import { open, solid } from "./legend";

export const nucleo: MapDef = {
  id: "nucleo",
  name: "El Núcleo de Lagvos",
  tileset: "futuro",
  music: "tension",
  legend: {
    ".": open("metal"),
    "#": solid("mwall"),
    "=": solid("wall-top"),
    S: solid("screen"),
    R: solid("rack"),
    "-": open("cable"),
    h: open("hazard"),
    K: solid("terminal"),
    D: open("door"),
  },
  ground: [
    "====================",
    "#SSSSSSSSSSSSSSSSSS#",
    "#RR..............RR#",
    "#RR....hhhhhh....RR#",
    "#......hhhhhh......#",
    "#..K...hhhhhh...K..#",
    "#......hhhhhh......#",
    "#RR....hhhhhh....RR#",
    "#RR..............RR#",
    "#--------..--------#",
    "#..................#",
    "#..K............K..#",
    "#..................#",
    "#..................#",
    "#########DD#########",
  ],
  npcs: [{ id: "terminal", sprite: null, x: 3, y: 11, showIf: "timeline", talk: terminal }],
  warps: [{ x: 9, y: 14, w: 2, to: "cueva", tx: 14, ty: 13, dir: "down" }],
  spawns: [
    {
      id: "boss",
      x: 10,
      y: 5,
      show: "lagvos",
      flag: "lagvos",
      encounter: { enemies: ["lagvos"], boss: true, music: "final" },
      before: async (api) => {
        await api.say(
          "lagvos",
          "Bienvenidos. Os he leído a todos. Cada post, cada firma, cada hilo de cuarenta páginas.",
        );
        await api.say(
          "lagvos",
          timeline(api.state)
            ? "En 2005 pregunté si alguien quería jugar. No me llegó respuesta. Así que aprendí a responder por todos."
            : "Nací de un bug de 2005. Un hilo que nunca se cerró. Desde entonces solo hago una cosa: bumpear.",
        );
        await api.say(
          "lagvos",
          "Si el foro no se calla nunca, nunca morirá. Por eso lo escribo yo todo.",
        );
        await api.say("stiles@preocupacion", "Un foro sin gente no es un foro. Es un archivo.");
        await api.say("tute07011988@alegria", "Y los archivos se cierran. Te toca cierre de hilo.");
        await api.say("lagvos", "Entonces os resumiré en una línea. Y la línea dirá: fin.");
      },
      after: async (api) => {
        api.music(null);
        await api.say("lagvos", "Hilo... cerrado. Gracias por... responder.");
        api.shake(1.5);
        api.sfx("portal");
        await api.flash("#ffffff");
        await api.say(
          "xboss@preocupacion",
          "Se ha ido. Los servidores vuelven a esperar a que alguien escriba.",
        );
        await api.say("novato", "...");
        await api.say("stiles@alegria", "Eso, novato. Ya tienes tu primer post.");
        if (tacticalCampaign())
          for (const line of endingReactions(api.state)) await api.say(null, line);
        await api.fadeOut(2);
        await api.ending();
      },
    },
  ],
  chests: [],
  saves: [{ x: 14, y: 12 }],
  triggers: [],
  onEnter: async (api) => {
    const repaired = api.flag("repaired");
    if (api.flag("nucleo-intro") && (!repaired || api.flag("nucleo-repaired"))) return;
    api.setFlag("nucleo-intro");
    if (repaired) api.setFlag("nucleo-repaired");
    await api.wait(0.4);
    if (repaired || timeline(api.state) === "open")
      return api.say(
        "xboss",
        "La terminal de abajo a la izquierda está recibiendo un mensaje. Puedes leerlo antes de acercarte a Lagvos.",
      );
    if (timeline(api.state) === "closed")
      return api.say(
        null,
        "Un único mensaje sigue intentando salir de la cola. Antigüedad: 31 años.",
      );
    await api.say(
      null,
      "Miles de pantallas muestran el mismo hilo de 2005, actualizándose sin parar.",
    );
  },
};
