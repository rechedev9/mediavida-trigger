import type { MapDef } from "../map-types";
import type { ScriptApi } from "../../game/script-api";
import { tacticalEnabled } from "../../game/tactics/mode";
import { decide, timeline, visitLanMod } from "../timeline";
import { open, solid } from "./legend";

const MYSTEE_CLUE = "Yo estaba en el PC 06. El 07, justo al lado, estaba desenchufado.";
const PROOF_RECORD =
  "El monitor del PC del fondo muestra el registro del hilo #69: lo abrió otro usuario (Invitado) antes de que el Gran Troll escribiera su primer mensaje.";

async function announceMysteeClue(api: ScriptApi) {
  if (timeline(api.state) !== "trace" || api.flag("pista-mystee")) return;
  api.setFlag("pista-mystee");
  await api.say("mystee", MYSTEE_CLUE);
}

async function visitLanModWithClue(api: ScriptApi) {
  await visitLanMod(api);
  if (timeline(api.state) === "trace" && !api.flag("record") && !api.flag("repaired")) {
    api.setFlag("pista-mystee");
    await api.say("mystee", MYSTEE_CLUE);
  }
}

/** Puesto opcional: PC del fondo a la izquierda; se examina desde la casilla de abajo. */
export const LAN_OPTIONAL_PC = {
  id: "registro-lan",
  tileX: 2,
  tileY: 12,
  standX: 2,
  standY: 13,
  label: "PC opcional",
} as const;

// Puesto opcional: PC del fondo a la izquierda, coordenada mundo (2, 12); se examina desde (2, 13).
async function examineLanProof(api: ScriptApi) {
  if (!tacticalEnabled()) return;
  const reread = api.flag("lan-proof") !== 0;
  api.setFlag("lan-proof");
  await api.say(null, reread ? `Vuelves a leer el registro. ${PROOF_RECORD}` : PROOF_RECORD);
}

export const lan: MapDef = {
  id: "lan",
  name: "2005, Media-Vida: Era de los Clanes",
  tileset: "lan",
  music: "lan",
  legend: {
    ".": open("floor"),
    ",": open("carpet"),
    "#": solid("wall"),
    "=": solid("wall-top"),
    P: solid("desk-pc"),
    h: open("chair"),
    "-": open("cable"),
    p: solid("poster"),
    D: open("door"),
    K: solid("crt"),
    R: solid("server"),
    X: solid("crate"),
    Q: solid("bar"),
    s: open("stage"),
    f: open("floor-pc"),
    b: open("bar-floor"),
    e: open("stage-step"),
    u: open("stage-step-runner"),
    d: open("cable-drop"),
    c: open("cable-hub"),
    m: open("mochila"),
  },
  ground: [
    "==============================",
    "#p###p####pp######pp####p###p#",
    "#......ssssssssssssssss......#",
    "#.XX...ssssssssssssssss...RR.#",
    "#......ssssssssssssssss...RR.#",
    "#......eeeeeeuuuueeeeee..bbbb#",
    "#fPPPPfPPPPf.,,,,..fPPPPfQQQb#",
    "#fhhhhfhhhhf.,,,,..fhhhhfbbbb#",
    "#fffffffffff,,,,,,.ffffffbbQb#",
    "#fPPPPfPPPPf,,,,,,.fPPPPfbKQb#",
    "#fhhhhfhhhhf,,,,,,.fhhhhfbbQb#",
    "#fffffffffff,,,,,,.ffffffbbbb#",
    "#fPPPPfPPPPm,,,,,,.fPPPPf....#",
    "#fhhhhfhhhhd,,,,,,.fhhhhf.X..#",
    "#----------c,,,,,,-----------#",
    "#...........,,,,,,...........#",
    "#.XX........,,,,,,........XX.#",
    "#...........,,,,,,...........#",
    "#...........,,,,,,...........#",
    "##############DD##############",
  ],
  npcs: [
    {
      id: "mystee",
      sprite: "mystee",
      x: 8,
      y: 10,
      dir: "up",
      hideIf: "mystee",
      talk: async (api) => {
        if (api.flag("lan-boss")) {
          await api.say(
            "mystee@alegria",
            "¡Por fin se ha callado el troll! ¿Hay sitio en vuestro equipo?",
          );
        } else {
          await api.say(
            "mystee@preocupacion",
            "¿Gente nueva? Llevamos tres horas sin jugar. El troll del escenario ha tumbado el servidor.",
          );
          await api.say(
            "mystee@preocupacion",
            "Dice que es el dueño del hilo y que nadie juega hasta que le den la razón.",
          );
          await api.say(
            "stiles@preocupacion",
            "Ese hilo es el que alguien ha necroposteado en 2026. Si lo cerramos aquí, a lo mejor se arregla todo.",
          );
          if (tacticalEnabled() && !api.flag("lan-proof")) {
            await api.say(
              "stiles@preocupacion",
              "Si dice que el hilo #69 es suyo, en el PC del fondo a la izquierda tiene que quedar el registro de quién lo abrió.",
            );
          }
        }
        await api.say(
          "mystee@alegria",
          "Pues os acompaño. Con el AWP no fallo ni con doscientos de ping.",
        );
        api.setFlag("mystee");
        await api.join("mystee");
        await api.say(null, "Consejo: en el menú (C), Formación, puedes elegir quién lucha.");
      },
    },
    {
      id: "zh3rox",
      sprite: "npc-zh3rox",
      x: 21,
      y: 13,
      dir: "up",
      talk: async (api) => {
        await api.say(
          "zh3rox",
          "Estoy probando un juego nuevo que ha salido este año. Bueno, intentándolo, que el servidor no va.",
        );
        await api.say(
          "zh3rox",
          "Cuando acabe la LAN abro hilo con mi opinión. Tres páginas, mínimo.",
        );
      },
    },
    {
      id: "vendedor",
      sprite: "npc-vendedor",
      x: 26,
      y: 7,
      dir: "down",
      talk: async (api) => {
        await api.say(
          "vendedor",
          "Bienvenido a la barra. Aquí se habla por IRC aunque estemos a dos metros.",
        );
        await api.shop(["cafe", "cerveza", "desbaneo"]);
      },
    },
    {
      id: "lan-1",
      sprite: "npc-aldeano-1",
      x: 3,
      y: 7,
      dir: "up",
      talk: (api) => api.say("aldeano", "Que nadie baje nada, que va lento. ¡Que nadie baje nada!"),
    },
    {
      id: "lan-2",
      sprite: "npc-aldeano-2",
      x: 9,
      y: 13,
      dir: "up",
      talk: (api) =>
        api.say(
          "aldeano",
          "Nuestro clan tiene web propia, foro propio y canal de IRC. Somos cuatro.",
        ),
    },
    {
      id: "lan-3",
      sprite: "npc-aldeano-3",
      x: 22,
      y: 7,
      dir: "up",
      talk: (api) =>
        api.say(
          "aldeano",
          "Esto se llama Media-Vida, con guion. Dicen que algún día le quitarán el guion. Imposible.",
        ),
    },
    {
      id: "lan-4",
      sprite: "npc-aldeano-1",
      x: 5,
      y: 15,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          "He traído la torre, el CRT de diecinueve pulgadas y el bocadillo. Lo básico.",
        ),
    },
    {
      id: LAN_OPTIONAL_PC.id,
      sprite: null,
      x: LAN_OPTIONAL_PC.tileX,
      y: LAN_OPTIONAL_PC.tileY,
      talk: examineLanProof,
    },
    {
      id: "viejo-mod",
      sprite: "npc-viejo-mod",
      x: 15,
      y: 6,
      dir: "down",
      showIf: "lan-boss",
      talk: visitLanModWithClue,
    },
  ],
  warps: [
    {
      x: 14,
      y: 19,
      w: 2,
      to: "fin",
      tx: 9,
      ty: 6,
      dir: "up",
      requires: "lan-boss",
      lockedText: "La puerta está cerrada. Nadie sale de la LAN hasta que acabe la partida.",
    },
  ],
  spawns: [
    { id: "s1", x: 5, y: 5, show: "spambot", encounter: { enemies: ["spambot", "troll"] } },
    { id: "s2", x: 15, y: 9, show: "clon", encounter: { enemies: ["clon", "spambot"] } },
    { id: "s3", x: 22, y: 11, show: "troll", encounter: { enemies: ["troll", "clon", "spambot"] } },
    { id: "s4", x: 4, y: 17, show: "troll", encounter: { enemies: ["troll", "troll"] } },
    {
      id: "s5",
      x: 24,
      y: 17,
      show: "spambot",
      encounter: { enemies: ["spambot", "spambot", "spambot"] },
    },
    {
      id: "boss",
      x: 15,
      y: 3,
      show: "gran-troll",
      flag: "lan-boss",
      encounter: { enemies: ["gran-troll"], boss: true },
      before: async (api) => {
        api.shake(0.2);
        await api.wait(0.25);
        await api.say(
          null,
          "Un pisotón sacude el escenario. Los CRT parpadean en verde: en todos aparece el mismo hilo.",
        );
        await api.say(
          "gran-troll",
          "¿Venís a darme la razón? Este hilo es MÍO. Lo abrí yo, lo bumpeo yo.",
        );
        if (tacticalEnabled()) {
          if (api.flag("lan-proof")) {
            await api.say(
              "tute07011988",
              "El registro del PC del fondo dice otra cosa: el hilo #69 lo abrió otro usuario, Invitado, antes que tú. No es tuyo.",
            );
            await api.say(
              "gran-troll@preocupacion",
              "¡Ese registro está manipulado! ¡Lo borro, lo borro, lo borro!",
            );
          } else {
            await api.say(
              "stiles@preocupacion",
              "En los PC de la LAN tiene que quedar el registro del hilo #69. Mirad el del fondo a la izquierda.",
            );
          }
        }
        await api.say("tute07011988", "Venimos a cerrarlo, que en 2026 nos está lloviendo spam.");
        await api.say("gran-troll", "¡Pues que llueva! ¡Zasca!");
      },
      after: async (api) => {
        await api.say(
          null,
          api.flag("agreement:lan:boss")
            ? "El Gran Troll edita su mensaje. Por primera vez, le da las gracias al autor del hilo."
            : "El Gran Troll se deshace en mensajes borrados.",
        );
        api.sfx("portal");
        await api.flash("#c0d0ff");
        api.setFlag("lan-boss");
        await api.say(
          "viejo-mod",
          "Bien hecho. Modero desde 1999 y nunca había visto un necroposteo así.",
        );
        await decide(api);
        await announceMysteeClue(api);
      },
    },
  ],
  chests: [
    { id: "a", x: 1, y: 5, item: "cafe", n: 2 },
    { id: "b", x: 28, y: 11, item: "desbaneo" },
    { id: "c", x: 28, y: 2, item: "cerveza" },
  ],
  saves: [{ x: 16, y: 16 }],
  triggers: [],
  onEnter: async (api) => {
    if (api.flag("lan-intro")) return;
    api.setFlag("lan-intro");
    await api.wait(0.3);
    await api.say("stiles@alegria", "¿Esto es... una LAN? Huele a CRT y a bocadillo de chorizo.");
    await api.say(
      "tute07011988@alegria",
      "Mira las pantallas: IRC por todas partes. ¡Estamos en 2005!",
    );
    await api.say(
      "stiles@preocupacion",
      "Y en el escenario hay un troll enorme. Seguro que tiene algo que ver con el hilo.",
    );
  },
};
