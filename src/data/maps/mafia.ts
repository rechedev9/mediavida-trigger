import type { MapDef, Script } from "../map-types";
import { timeline } from "../timeline";
import { open, solid } from "./legend";

export const VOTE_PROOF_FLAG = "vote-proof";
export const VOTE_PROOF_LINE =
  "En la mesa hay papeletas manipuladas del voto 125: dos están firmadas por la misma mano. Con esta prueba podéis impugnar ese voto o convencer a un testigo de que diga la verdad.";

function tacticsAll(): boolean {
  try {
    return new URLSearchParams(globalThis.location?.search).get("tactics") === "all";
  } catch {
    return false;
  }
}

const examineBallots: Script = async (api) => {
  if (!tacticsAll()) return;
  if (!api.flag(VOTE_PROOF_FLAG)) api.setFlag(VOTE_PROOF_FLAG);
  await api.say(null, VOTE_PROOF_LINE);
};

export const mafia: MapDef = {
  id: "mafia",
  name: "2011, La Mansión de Mafia",
  tileset: "oro",
  music: "tension",
  legend: {
    ".": open("mfloor"),
    ",": open("carpet"),
    M: solid("mwall"),
    b: solid("books"),
    c: solid("candle"),
    t: solid("table"),
    D: open("mdoor"),
  },
  ground: [
    "MMMMMMMMMMMMMMMMMMMM",
    "MbbMMbbMMMMMMbbMMbbM",
    "M..c............c..M",
    "M......,,,,,,......M",
    "M......,,,,,,......M",
    "M.tt...,,,,,,...tt.M",
    "M.tt...,,,,,,...tt.M",
    "M......,,,,,,......M",
    "M..c...,,,,,,...c..M",
    "M......,,,,,,......M",
    "M.tt...,,,,,,...tt.M",
    "M.tt...,,,,,,...tt.M",
    "M......,,,,,,......M",
    "M..c....,,,,....c..M",
    "M........,,........M",
    "MMMMMMMMMDDMMMMMMMMM",
  ],
  npcs: [
    {
      id: "mafia-1",
      sprite: "npc-aldeano-2",
      x: 4,
      y: 7,
      dir: "up",
      talk: (api) =>
        api.say(
          "aldeano",
          "Llevamos tres días de partida. El Banhammer decide quién muere cada noche. Y siempre decide que yo.",
        ),
    },
    {
      id: "mafia-2",
      sprite: "npc-aldeano-3",
      x: 16,
      y: 9,
      dir: "up",
      talk: (api) =>
        api.say(
          "aldeano",
          "Yo soy del pueblo. Lo juro. Puedes mirar mis mensajes: todos son de pueblo.",
        ),
    },
    {
      id: "papeletas-125",
      sprite: null,
      x: 3,
      y: 10,
      talk: examineBallots,
    },
  ],
  warps: [{ x: 9, y: 15, w: 2, to: "oro", tx: 14, ty: 4, dir: "down" }],
  spawns: [
    { id: "s1", x: 4, y: 12, show: "reporton", encounter: { enemies: ["reporton", "reporton"] } },
    {
      id: "s2",
      x: 15,
      y: 4,
      show: "multicuenta",
      encounter: { enemies: ["multicuenta", "cuenta-rara", "multicuenta"] },
    },
    {
      id: "boss",
      x: 10,
      y: 3,
      show: "banhammer",
      flag: "oro-boss",
      encounter: { enemies: ["banhammer"], boss: true },
      before: async (api) => {
        await api.say(null, "Banhammer: Anochece en el pueblo. Voto por... todos vosotros.");
        await api.say("don_verde", "Un martillo no vota. Y menos con el café sin terminar.");
        await api.say(null, "Banhammer: Motivo del baneo: existir. Duración: permanente.");
      },
      after: async (api) => {
        await api.say(
          null,
          api.flag("agreement:mafia:boss")
            ? "Se retira la acusación. Sin votos que contar, el martillo vuelve a su sitio."
            : "El Banhammer cae al suelo y se queda quieto. Por fin es solo un martillo.",
        );
        api.sfx("portal");
        await api.flash("#ffe0a0");
        await api.say(
          "cryoned@alegria",
          "Mirad, dentro del mango hay una pieza. Lleva grabado un año: 2036.",
        );
        await api.say(
          "stiles@preocupacion",
          "Es una pieza de la Máquina del Bump. Alguien en el futuro la está montando.",
        );
        const route = timeline(api.state);
        if (route === "copy" || route === "trace")
          await api.say(
            "cryoned",
            api.flag("record")
              ? "Ya habéis hablado con hda y tenemos el registro. Volvamos al Viejo Mod de la LAN para reparar el servidor."
              : "Aún no habéis hablado con hda. Está al este del puente; luego volved a la LAN.",
          );
        await api.say(null, "Volved a El Fin del Hilo: el portal de abajo ya responde.");
      },
    },
  ],
  chests: [
    { id: "a", x: 1, y: 13, item: "desbaneo" },
    { id: "b", x: 18, y: 2, item: "cafe-doble", n: 2 },
  ],
  saves: [{ x: 13, y: 13 }],
  triggers: [],
};
