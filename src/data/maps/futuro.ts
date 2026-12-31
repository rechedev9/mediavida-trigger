import type { LegendEntry, MapDef } from "../map-types";
import type { ScriptApi } from "../../game/script-api";
import { open, solid } from "./legend";

type FuturoRoute = "closed" | "open" | "copy" | "trace";

// Mismos saveId estables de data/timeline.ts; se lee aquí para evitar un ciclo de imports.
function routeOf(state: { flags: Record<string, number> }): FuturoRoute | undefined {
  const id = state.flags.timeline;
  return id === 1
    ? "closed"
    : id === 2
      ? "open"
      : id === 3
        ? "copy"
        : id === 4
          ? "trace"
          : undefined;
}

// MV-021: Jastro solo activa el relay con las dos firmas, Kaos y hda.
function signedList(api: ScriptApi) {
  return (
    routeOf(api.state) === "open" &&
    Boolean(api.flag("relay") && api.flag("firma-kaos") && api.flag("firma-hda"))
  );
}

export const futuro: MapDef = {
  id: "futuro",
  name: "2036, El Foro Automático",
  tileset: "futuro",
  music: "futuro",
  legend: {
    ".": open("metal"),
    "#": solid("mwall"),
    "=": solid("wall-top"),
    S: solid("screen"),
    R: solid("rack"),
    "-": open("cable"),
    x: solid("rubble"),
    K: solid("terminal"),
    p: solid("pipe"),
    h: open("hazard"),
    b: solid("broken"),
    D: open("door"),
  },
  ground: [
    "==============================",
    "#S#S#S#S#S#S#S#S#S#S#S#S#S#S##",
    "#............................#",
    "#.RR..RR..RR........RR..RR...#",
    "#.RR..RR..RR........RR..RR...#",
    "#............................#",
    "#-----------......-----------#",
    "#....xx......KKKK......xx....#",
    "#............................#",
    "#..pppp................pppp..#",
    "#.............hh.............#",
    "#............................#",
    "#.bb.....................bb..#",
    "#............................#",
    "#-----------......-----------#",
    "#..xx....................xx..#",
    "#............................#",
    "#............................#",
    "#............................#",
    "##############DD##############",
  ],
  npcs: [
    {
      id: "xboss",
      sprite: "xboss",
      x: 14,
      y: 8,
      dir: "up",
      hideIf: "xboss",
      talk: async (api) => {
        const route = routeOf(api.state);
        const relay = signedList(api);
        const repaired = Boolean(api.flag("repaired"));
        await api.say(
          "xboss",
          route === "closed"
            ? "Cerrasteis el hilo. La cola se vació, pero el servidor sigue intentando entregar el último mensaje."
            : route === "open" && relay && repaired
              ? "Reconozco las firmas de Jastro: Kaos y hda pasaron lista en 2011 y despejaron la entrada. Además, alguien ha abierto un canal con la LAN; la terminal inferior izquierda del Núcleo sigue conectada."
              : route === "open" && relay
                ? "Reconozco las firmas de Jastro: Kaos y hda pasaron lista en 2011. Gracias a esa lista, hay gente conectada de verdad y los bots no están en la entrada."
                : repaired
                  ? "Alguien ha abierto un canal con la LAN. La terminal inferior izquierda del Núcleo sigue conectada."
                  : "¿Humanos? ¿Escribiendo a mano? Hace años que aquí todo lo postea una IA.",
        );
        await api.say(
          "xboss",
          "Yo me quedé a vigilar los servidores. Alguien tenía que leer lo que escriben las máquinas.",
        );
        await api.say(
          "stiles@preocupacion",
          "Buscamos al que necroposteó un hilo de 2005 en 2026. Creemos que vino de aquí.",
        );
        await api.say(
          "xboss@preocupacion",
          "Lagvos. Se entrenó con cada post del foro. Y su primer dato fue un bug de 2005.",
        );
        await api.say(
          "xboss@alegria",
          "Su guardiana, la IA Suprema, está bajo la trampilla. Voy con vosotros: conozco sus prompts.",
        );
        api.setFlag("xboss");
        await api.join("xboss");
        if (route === "closed")
          await api.say(
            "xboss",
            "La guardiana está desconectada. La trampilla nos lleva directos al Núcleo. Guardad antes de bajar.",
          );
      },
    },
    {
      id: "futuro-1",
      sprite: "npc-aldeano-1",
      x: 6,
      y: 11,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          signedList(api)
            ? "Kaos y hda firmaron por mí en la lista de Jastro. Si no llega a pasar lista, los bots me habrían borrado la cuenta. Gracias por salvarme."
            : "Mi bot y el bot de mi vecino llevan seis años discutiendo en un hilo. Ninguno cede.",
        ),
    },
    {
      id: "futuro-2",
      sprite: "npc-aldeano-3",
      x: 23,
      y: 16,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          routeOf(api.state) !== "closed" && api.flag("repaired")
            ? "¿Ves parpadear las luces del rack? Alguien está escribiendo desde la LAN; no es un bot."
            : "Antes había karma. Ahora hay métricas de engagement. Echo de menos el karma.",
        ),
    },
    {
      id: "zh3rox",
      sprite: "npc-zh3rox",
      x: 26,
      y: 5,
      dir: "down",
      talk: async (api) => {
        await api.say(
          "zh3rox",
          "Treinta años después sigo con la misma lista de juegos pendientes. Ha crecido un poco.",
        );
        await api.say(
          "zh3rox",
          "Por cierto, el vendedor de El Fin del Hilo tiene café doble. Llevad de sobra.",
        );
      },
    },
  ],
  warps: [
    {
      x: 14,
      y: 10,
      w: 2,
      to: "cueva",
      tx: 14,
      ty: 3,
      dir: "down",
      requires: "xboss",
      lockedText: "Una trampilla sellada. El panel pide credenciales de alguien de este año.",
    },
    { x: 14, y: 19, w: 2, to: "fin", tx: 9, ty: 8, dir: "up" },
  ],
  spawns: [
    { id: "s1", x: 5, y: 5, show: "alucinador", encounter: { enemies: ["alucinador", "clon"] } },
    { id: "s2", x: 24, y: 8, show: "captcha", encounter: { enemies: ["captcha", "captcha"] } },
    {
      id: "s3",
      x: 8,
      y: 13,
      show: "hilo-duplicado",
      encounter: { enemies: ["hilo-duplicado", "alucinador"] },
    },
    {
      id: "s4",
      x: 20,
      y: 16,
      show: "alucinador",
      encounter: { enemies: ["alucinador", "captcha", "hilo-duplicado"] },
    },
    { id: "s5", x: 3, y: 17, show: "clon", encounter: { enemies: ["clon", "clon", "captcha"] } },
  ],
  chests: [
    { id: "a", x: 28, y: 2, item: "cafe-doble", n: 2 },
    { id: "b", x: 1, y: 18, item: "desbaneo" },
  ],
  saves: [{ x: 17, y: 17 }],
  triggers: [],
  onEnter: async (api) => {
    if (api.flag("futuro-intro")) return;
    api.setFlag("futuro-intro");
    await api.wait(0.3);
    const route = routeOf(api.state);
    if (route === "closed")
      return api.say(
        "stiles@preocupacion",
        "Todos los monitores apagados. Solo queda alguien junto a las terminales del norte.",
      );
    if (route === "open")
      return api.say(
        signedList(api) ? "stiles@alegria" : "stiles@preocupacion",
        signedList(api)
          ? api.flag("repaired")
            ? "¡Las firmas de Jastro! Han expulsado a los bots de la entrada y la señal de la LAN sigue viva."
            : "¡Las firmas de Jastro! Han expulsado a los bots de la entrada. Hay usuarios conectados de verdad."
          : "Ochenta y tres respuestas cada segundo. Todas dicen que vienen mañana.",
      );
    if (api.flag("repaired"))
      return api.say(
        "stiles@alegria",
        "La señal de la LAN sigue viva. ¿Ves esas luces? Parpadean al ritmo de un cursor.",
      );
    await api.say(
      "stiles@preocupacion",
      "2036. No hay nadie escribiendo, pero los hilos se actualizan solos.",
    );
    await api.say(
      "tute07011988@preocupacion",
      "Mira el contador de posts. Sube mil por segundo y nadie lo lee.",
    );
  },
};

function mark(ground: string[], x: number, y: number, symbol: string) {
  const row = ground[y];
  if (row === undefined || x < 0 || x >= row.length)
    throw new Error(`Celda fuera de futuro: ${x},${y}`);
  ground[y] = row.slice(0, x) + symbol + row.slice(x + 1);
}

/**
 * Variante visual de 2036 por ruta. Motivos persistentes en la sala de servidores (filas 0-13)
 * y en la entrada (filas 6-19): pantallas, racks, terminales y dos paneles delante de la puerta.
 * No cambia colisiones ni mobiliario interactivo.
 */
export function futuroLook(
  route: FuturoRoute | undefined,
  flags: Readonly<Record<string, number | undefined>> = {},
): Pick<MapDef, "ground" | "legend"> {
  if (!route) return { ground: [...futuro.ground], legend: { ...futuro.legend } };
  const ground = [...futuro.ground];
  const legend: Record<string, LegendEntry> = {
    ...futuro.legend,
    A: solid("rack-archive"),
    H: solid("rack-human"),
    C: solid("screen-bot"),
    E: solid("screen-archive"),
    F: solid("screen-human"),
    J: solid("terminal-archive"),
    T: solid("terminal-human"),
    O: open("light-off"),
    P: open("light-bot"),
    M: open("light-archive"),
    N: open("light-human"),
  };
  if (route === "closed") {
    legend.s = solid("screen-off");
    legend.r = solid("rack-off");
    legend.K = solid("terminal-off");
    for (let y = 0; y < ground.length; y++) {
      const row = ground[y];
      if (row !== undefined) ground[y] = row.replaceAll("S", "s").replaceAll("R", "r");
    }
    mark(ground, 12, 18, "O");
    mark(ground, 17, 18, "O");
    return { ground, legend };
  }
  if (route === "open") {
    legend.S = solid("screen-bot");
    legend.R = solid("rack-bot");
    legend.K = solid("terminal-bot");
    mark(ground, 12, 18, "P");
    if (flags.relay || flags.repaired) {
      for (const y of [3, 4]) for (const x of [10, 11]) mark(ground, x, y, "H");
      for (const x of [13, 14]) mark(ground, x, 7, "T");
      mark(ground, 17, 18, "N");
    } else {
      mark(ground, 17, 18, "P");
    }
    return { ground, legend };
  }
  if (route === "copy") {
    legend.S = solid("screen-archive");
    legend.R = solid("rack-bot");
    legend.K = solid("terminal-archive");
    for (const y of [3, 4])
      for (const [x0, x1] of [
        [2, 3],
        [6, 7],
        [20, 21],
        [24, 25],
      ] as const) {
        mark(ground, x0, y, "A");
        mark(ground, x1, y, "A");
      }
    mark(ground, 12, 18, "M");
    if (flags.repaired) {
      for (const y of [3, 4]) for (const x of [10, 11]) mark(ground, x, y, "H");
      for (const x of [15, 16]) mark(ground, x, 7, "T");
      mark(ground, 17, 18, "N");
    } else {
      mark(ground, 17, 18, "M");
    }
    return { ground, legend };
  }
  if (!flags.repaired) {
    legend.S = solid("screen-2");
    legend.R = solid("rack-bot");
    legend.K = solid("terminal");
    return { ground, legend };
  }
  legend.S = solid("screen-human");
  legend.R = solid("rack-human");
  legend.K = solid("terminal-human");
  mark(ground, 12, 18, "N");
  mark(ground, 17, 18, "N");
  return { ground, legend };
}
