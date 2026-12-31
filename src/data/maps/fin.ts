import type { MapDef } from "../map-types";
import { timeline } from "../timeline";
import { open, solid } from "./legend";

export const fin: MapDef = {
  id: "fin",
  name: "El Fin del Hilo",
  tileset: "fin",
  music: "fin",
  legend: {
    v: solid("void"),
    _: open("platform"),
    E: solid("edge"),
    I: solid("pillar"),
    o: open("pad"),
    L: solid("lamp"),
    c: solid("cliff"),
  },
  ground: [
    "vvvvvvvvvvvvvvvvvvvv",
    "vvEEEEEEEEEEEEEEEEvv",
    "vvEI_I__I_I___I_IEvv",
    "vvE_o____o_____o_Evv",
    "vvE______________Evv",
    "vvE_L__________L_Evv",
    "vvE______________Evv",
    "vvE______________Evv",
    "vvE______________Evv",
    "vvE______o_______Evv",
    "vvE______________Evv",
    "vvEEEEEEEEEEEEEEEEvv",
    "vvccccccccccccccccvv",
  ],
  npcs: [
    {
      id: "viejo-mod",
      sprite: "npc-viejo-mod",
      x: 12,
      y: 6,
      dir: "down",
      talk: async (api) => {
        api.healParty();
        api.sfx("heal");
        await api.say(
          "viejo-mod",
          "Descansad un poco. Aquí el tiempo no pasa: es el hilo que nadie respondió nunca.",
        );
        const route = timeline(api.state);
        if (route === "closed") {
          if (!api.flag("oro-boss")) {
            await api.say(
              "viejo-mod",
              "El portal de la derecha lleva a 2011, la edad de oro. Alguien ha sacado el Banhammer de su vitrina.",
            );
            await api.say(
              "viejo-mod",
              "Buscad a Don_Verde y a Cryoned. Sin ellos no entraréis en la mansión de Mafia.",
            );
          }
          await api.say(
            "viejo-mod",
            api.flag("oro-boss")
              ? "El portal de abajo ya responde. Lleva a 2036. Allí la guardiana está desconectada: hablad con xBoSS y la trampilla os bajará directos al Núcleo."
              : "Cuando caiga el Banhammer, el portal de abajo se abrirá a 2036. La guardiana está desconectada: la trampilla de xBoSS baja directa al Núcleo.",
          );
          return;
        }
        if (route === "copy" || route === "trace") {
          if (api.flag("repaired")) {
            await api.say(
              "viejo-mod",
              api.flag("ia-boss")
                ? "El servidor de la LAN ya está reparado. Bajad a 2036: la terminal de abajo a la izquierda del Núcleo recibe el mensaje. Podéis volver y guardar antes de entrar."
                : "El servidor de la LAN ya está reparado. Bajad a 2036, abrid paso por la cueva y usad la terminal de abajo a la izquierda del Núcleo. Podéis volver y guardar antes de entrar.",
            );
            if (!api.flag("oro-boss"))
              await api.say(
                "viejo-mod",
                "Eso sí, el portal de abajo seguirá cerrado hasta que caiga el Banhammer en 2011.",
              );
            return;
          }
          if (!api.flag("oro-boss")) {
            await api.say(
              "viejo-mod",
              "El portal de la derecha lleva a 2011, la edad de oro. Alguien ha sacado el Banhammer de su vitrina.",
            );
            await api.say(
              "viejo-mod",
              "Buscad a Don_Verde y a Cryoned. Sin ellos no entraréis en la mansión de Mafia, donde está la pieza.",
            );
          }
          if (!api.flag("record")) {
            await api.say(
              "viejo-mod",
              "Todavía falta el registro de hda. Está en 2011, al este del puente. Traedlo a la LAN y hablad conmigo junto al escenario.",
            );
          } else if (!api.state.items["maquina-bump"]) {
            await api.say(
              "viejo-mod",
              "El registro de hda ya está. Falta la pieza: el Banhammer la lleva en el mango, en la mansión de 2011. Traedla a la LAN.",
            );
          } else {
            await api.say(
              "viejo-mod",
              "Tenéis el registro y la pieza. Id a la LAN y hablad conmigo junto al escenario para instalar la pieza en el servidor.",
            );
          }
          return;
        }
        if (!api.flag("oro-boss")) {
          await api.say(
            "viejo-mod",
            "El portal de la derecha lleva a 2011, la edad de oro. Alguien ha sacado el Banhammer de su vitrina.",
          );
          await api.say(
            "viejo-mod",
            "Buscad a Don_Verde y a Cryoned. Sin ellos no entraréis en la mansión de Mafia.",
          );
        } else if (!api.flag("ia-boss")) {
          await api.say(
            "viejo-mod",
            "El portal de abajo ya responde. Lleva a 2036. Allí la guardiana, la IA Suprema, protege el acceso al Núcleo. Lo que necroposteó el hilo vive tras ella.",
          );
        } else {
          await api.say(
            "viejo-mod",
            "Ya sabéis dónde está Lagvos. Bajad por el futuro, la escalera de la cueva os espera.",
          );
        }
      },
    },
    {
      id: "kabraxis",
      sprite: "npc-kabraxis",
      x: 6,
      y: 8,
      dir: "right",
      talk: async (api) => {
        await api.say(
          "kabraxis",
          "Cada portal es una época del foro. Yo los vi abrirse todos, uno por uno.",
        );
        await api.say("kabraxis", "Cuidad la casa, ¿eh? Que la montamos con mucho cariño.");
      },
    },
    {
      id: "vendedor",
      sprite: "npc-vendedor",
      x: 14,
      y: 8,
      dir: "left",
      talk: async (api) => {
        await api.say(
          "vendedor",
          "Hasta en el fin del hilo hay que comer. Acepto karma de cualquier año.",
        );
        await api.shop(["cafe", "cafe-doble", "cerveza", "desbaneo"]);
      },
    },
  ],
  warps: [
    { x: 4, y: 3, to: "plaza", tx: 14, ty: 5, dir: "down" },
    { x: 9, y: 3, to: "lan", tx: 14, ty: 17, dir: "up" },
    { x: 15, y: 3, to: "oro", tx: 14, ty: 19, dir: "up" },
    {
      x: 9,
      y: 9,
      to: "futuro",
      tx: 14,
      ty: 17,
      dir: "up",
      requires: "oro-boss",
      lockedText: "El portal no responde. Parece que espera a que pase algo en otra época.",
    },
  ],
  spawns: [],
  chests: [{ id: "a", x: 16, y: 10, item: "cafe-doble" }],
  saves: [{ x: 9, y: 7 }],
  triggers: [],
  onEnter: async (api) => {
    if (api.flag("fin-intro")) return;
    api.setFlag("fin-intro");
    await api.wait(0.3);
    await api.say(
      "viejo-mod",
      "Bienvenidos a El Fin del Hilo. Desde aquí se llega a cualquier época del foro.",
    );
    await api.say(
      "viejo-mod",
      "El portal de la izquierda vuelve a 2026. El del centro, a la LAN. El de la derecha, a 2011.",
    );
    await api.say("stiles", "¿Y el de abajo?");
    await api.say("viejo-mod", "Ese todavía no. Hablad conmigo si necesitáis descansar.");
  },
};
