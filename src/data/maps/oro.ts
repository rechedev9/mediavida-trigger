import type { LegendEntry, MapDef, NpcDef, Script } from "../map-types";
import { timeline } from "../timeline";
import { open, solid } from "./legend";
import type { ScriptApi } from "../../game/script-api";

type OroRoute = "closed" | "open" | "copy" | "trace";
type OroPlacement = readonly [x: number, y: number, symbol: string];

export const ORO_ROUTE_LEGEND: Readonly<Record<string, LegendEntry>> = {
  e: solid("table-empty"),
  f: solid("full-table"),
  c: open("cancelled-sign"),
  q: open("queue-sign"),
};

// V22: la llegada a 2011 distingue quedada y ausencia. Cada adorno sustituye una
// celda de la misma solidez y sin capa superior (seto sólido o hierba abierta),
// de modo que árboles, colisiones y capas `above` del mapa base no cambian.
const ORO_ROUTE_PROPS: Readonly<Record<OroRoute, readonly OroPlacement[]>> = {
  closed: [
    [8, 7, "e"],
    [21, 7, "e"],
    [11, 18, "c"],
    [18, 18, "c"],
  ],
  open: [
    [8, 7, "f"],
    [21, 7, "f"],
    [11, 18, "q"],
    [18, 18, "q"],
  ],
  copy: [],
  trace: [],
};

/** Devuelve una copia del suelo con los adornos de la ruta, sin mutar el mapa base. */
export function placeOroRoute(ground: readonly string[], route: OroRoute): string[] {
  const next = [...ground];
  for (const [x, y, symbol] of ORO_ROUTE_PROPS[route]) {
    const row = next[y];
    if (!row || x < 0 || x >= row.length) continue;
    next[y] = row.slice(0, x) + symbol + row.slice(x + 1);
  }
  return next;
}

export const ORO_OPEN_CROWD: readonly NpcDef[] = [
  {
    id: "oro-open-1",
    sprite: "npc-aldeano-1",
    x: 9,
    y: 16,
    dir: "up",
    talk: (api) =>
      api.say(
        "aldeano",
        "He venido a la quedada. Llevo en la cola desde antes de que abrieran el hilo.",
      ),
  },
  {
    id: "oro-open-2",
    sprite: "npc-aldeano-2",
    x: 10,
    y: 16,
    dir: "left",
    talk: (api) =>
      api.say(
        "aldeano",
        "¿La lista? Voy el ochenta y tres. O el ochenta y cuatro. Perdí la cuenta.",
      ),
  },
  {
    id: "oro-open-3",
    sprite: "npc-aldeano-3",
    x: 8,
    y: 18,
    dir: "left",
    talk: (api) =>
      api.say("aldeano", "La mesa está llena de papeletas y el bolígrafo no para de firmar."),
  },
  {
    id: "oro-open-4",
    sprite: "npc-aldeano-1",
    x: 12,
    y: 18,
    dir: "left",
    talk: (api) =>
      api.say(
        "aldeano",
        "El cartel dice ochenta y tres inscritos. Y todavía no ha llegado ni la mitad.",
      ),
  },
  {
    id: "oro-open-5",
    sprite: "npc-aldeano-2",
    x: 19,
    y: 18,
    dir: "left",
    talk: (api) =>
      api.say("aldeano", "Me apunté tres veces con multicuentas. No se lo digas a Jastro."),
  },
];

const examineCartel: Script = async (api) => {
  const route = timeline(api.state);
  if (route === "closed")
    return api.say(
      null,
      "Cartel: QUEDADA SUSPENDIDA. Ningún asistente. Ni siquiera apareció quien organizó el hilo.",
    );
  if (route === "open")
    return api.say(null, "Cartel: 83 inscritos. La cola empieza aquí y da la vuelta a la plaza.");
  return api.say(null, "Un cartel borrado por la lluvia. No se lee nada.");
};

export const ORO_ROUTE_CARTELS: readonly NpcDef[] = [
  { id: "oro-cartel-1", sprite: null, x: 11, y: 18, talk: examineCartel },
  { id: "oro-cartel-2", sprite: null, x: 18, y: 18, talk: examineCartel },
];

function listClue(api: ScriptApi) {
  const missing = [];
  if (!api.flag("firma-kaos")) missing.push("Kaos junto a la entrada de la mansión");
  if (!api.flag("firma-hda")) missing.push("hda al este del puente");
  return missing.length
    ? `Busca a ${missing.join(" y a ")}.`
    : "¡Ya están las dos firmas! Vuelve con Jastro al noroeste del puente.";
}

async function signList(api: ScriptApi, who: "kaos" | "hda") {
  if (
    timeline(api.state) !== "open" ||
    !api.flag("lista-jastro") ||
    api.flag("relay") ||
    api.flag(`firma-${who}`)
  )
    return false;
  await api.say(
    who,
    who === "kaos"
      ? "¿La lista de la quedada? Firmo aquí. Ojo, que mi rúbrica parece un ban."
      : "¿A boli? Menos mal que aún me acuerdo de firmar sin GIF.",
  );
  api.setFlag(`firma-${who}`);
  api.sfx("save");
  await api.say(null, listClue(api));
  return true;
}

const openMafia: Script = async (api) => {
  if (!api.flag("don_verde") || !api.flag("cryoned") || api.flag("mafia-open")) return;
  api.setFlag("mafia-open");
  await api.say(
    "don_verde@alegria",
    "Ya estamos todos. La mansión de Mafia abre a quien llega con su grupo completo.",
  );
  await api.say(
    "cryoned",
    "Yo me encargo de la cerradura. Es un modelo de 2011, se abre con pasta térmica y paciencia.",
  );
};

export const oro: MapDef = {
  id: "oro",
  name: "2011, La Edad de Oro",
  tileset: "oro",
  music: "oro",
  legend: {
    ".": open("grass"),
    ",": open("grass"),
    ":": open("path"),
    _: open("cobble"),
    "#": solid("wall"),
    "^": solid("roof"),
    r: solid("roof-edge"),
    D: open("door"),
    d: solid("door-top"),
    W: solid("window"),
    T: solid("tree", "tree-top"),
    H: solid("hedge"),
    F: solid("fence"),
    w: solid("water"),
  },
  ground: [
    "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT",
    "T.^^^^^...^^^^^^^^^^...^^^^^.T",
    "T.rrdrr...rrrrddrrrr...rrdrr.T",
    "T.#WDW#...#W#WDDW#W#...#WDW#.T",
    "T...:.....____::____.....:...T",
    "T,..:.....____::____.....:..,T",
    "T...::::::____::____::::::...T",
    "THHH:HHHHH....::....HHHHH:HHHT",
    "T...:.........::.........:...T",
    "T...:.........::.........:...T",
    "T...:.........::.........:...T",
    "T...::::::::::::::::::::::...T",
    "T...:.......ww::ww.......:...T",
    "T.T.:.......ww::ww.......:.T.T",
    "T...:.........::.........:...T",
    "TFFF:FFFFF....::....FFFFF:FFFT",
    "T...:.........::.........:...T",
    "T.T.::::::::::::::::::::::.T.T",
    "T......T......::......T......T",
    "T.............::.............T",
    "T.............::.............T",
    "TTTTTTTTTTTTTT::TTTTTTTTTTTTTT",
  ],
  npcs: [
    {
      id: "don_verde",
      sprite: "don_verde",
      x: 5,
      y: 10,
      dir: "down",
      hideIf: "don_verde",
      talk: async (api) => {
        await api.say(
          "don_verde",
          "¿Viajeros del tiempo? Aquí en 2011 eso no sorprende a nadie. Hay un hilo para todo.",
        );
        await api.say(
          "don_verde@preocupacion",
          "Lo que sí sorprende es que alguien se haya llevado el Banhammer. Banea a quien pasa por la puerta de la mansión.",
        );
        await api.say(
          "tute07011988@preocupacion",
          "Necesitamos entrar. El hilo que nos persigue empezó a torcerse aquí.",
        );
        await api.say(
          "don_verde@alegria",
          "Pues invito yo al café y vamos. Pero sin Cryoned no abrimos esa cerradura.",
        );
        api.setFlag("don_verde");
        await api.join("don_verde");
        await openMafia(api);
      },
    },
    {
      id: "cryoned",
      sprite: "cryoned",
      x: 24,
      y: 10,
      dir: "down",
      hideIf: "cryoned",
      talk: async (api) => {
        await api.say(
          "cryoned@preocupacion",
          "No me distraigáis, que tengo un procesador a cinco gigas y huele un poco a quemado.",
        );
        await api.say(
          "stiles@alegria",
          "Vamos a la mansión de Mafia a recuperar el Banhammer. ¿Te apuntas?",
        );
        await api.say("cryoned@alegria", "¿Hay enchufes? Entonces sí. Me traigo el soldador.");
        api.setFlag("cryoned");
        await api.join("cryoned");
        await openMafia(api);
      },
    },
    {
      id: "kaos",
      sprite: "npc-kaos",
      x: 18,
      y: 5,
      dir: "down",
      talk: async (api) => {
        if (await signList(api, "kaos")) return;
        if (api.flag("oro-boss")) {
          await api.say("kaos", "El Banhammer vuelve a su vitrina. Y esta vez con candado.");
          return;
        }
        await api.say(
          "kaos",
          "La puerta de la mansión está sellada. Dentro alguien juega a Mafia con el Banhammer de verdad.",
        );
        await api.say(
          "kaos",
          "Solo abre a grupos completos. Buscad a Don_Verde, al oeste, y a Cryoned, al este.",
        );
      },
    },
    {
      id: "jastro",
      sprite: "npc-jastro",
      x: 11,
      y: 8,
      dir: "down",
      talk: async (api) => {
        if (timeline(api.state) === "open") {
          if (api.flag("relay"))
            return api.say(
              "jastro",
              "La lista está a salvo. Si te preguntan, la contraseña sigue siendo «patata».",
            );
          if (!api.flag("lista-jastro")) {
            const choice = await api.choose({
              who: "jastro",
              text: "Ochenta y tres inscritos y solo uno se ha pasado por la mesa. ¿Me consigues dos firmas a mano?",
              choices: ["Pasar lista", "Otro día"],
            });
            if (choice !== 0) return;
            api.setFlag("lista-jastro");
          }
          if (!api.flag("firma-kaos") || !api.flag("firma-hda"))
            return api.say("jastro", listClue(api));
          api.setFlag("relay");
          api.sfx("save");
          return api.say(
            "jastro",
            "Kaos y hda, de su puño y letra. Si algún bot se hace pasar por ellos, podremos cortarle el acceso.",
          );
        }
        await api.say(
          "jastro",
          "Este año el foro va como un tiro. Los servidores aguantan, los hilos vuelan.",
        );
        await api.say(
          "jastro",
          "Si algo se rompe, ya sabéis: reiniciar, esperar y no abrir hilo de quejas. Bueno, abridlo.",
        );
      },
    },
    {
      id: "hda",
      sprite: "npc-hda",
      x: 20,
      y: 14,
      dir: "left",
      talk: async (api) => {
        if (await signList(api, "hda")) return;
        const route = timeline(api.state);
        if (route === "trace" || route === "copy") {
          if (!api.flag("record")) {
            if (route === "trace") {
              // MV-018 (Mystee en la LAN): «Yo estaba en el PC 06. El 07, justo al lado, estaba desenchufado».
              await api.say(
                "mystee",
                "Busquemos el PC desenchufado de la LAN. De ahí salió el mensaje.",
              );
              for (;;) {
                const pc = await api.choose({
                  who: "hda",
                  text: "¿Qué registro examino?",
                  choices: ["PC 06", "PC 07", "PC 08", "Volver"],
                });
                if (pc === 1) break;
                if (pc !== 0 && pc !== 2) return;
                await api.say(
                  "mystee",
                  pc === 0
                    ? "El 06 era el mío. Prueba con el número siguiente."
                    : "El 08 estaba descargando mapas. Busca el que había entre el 06 y el 08.",
                );
              }
              await api.say("mystee", "¡El 07! Sin corriente y enviando mensajes a mi PC.");
            }
            await api.say(
              "hda",
              route === "copy"
                ? "¡Un disquete! Lo he leído. Aquí hay un mensaje con fecha de mañana. De todos los mañanas."
                : "Mirad la dirección de origen. El PC de Mystee recibió el mensaje treinta y un años antes de que se enviara.",
            );
            api.setFlag("record");
            api.sfx("save");
          }
          return api.say(
            "hda",
            api.flag("repaired")
              ? "Ya llega la señal. A ver quién contesta."
              : "Llevad este registro y la pieza del Banhammer al Viejo Mod de la LAN de 2005.",
          );
        }
        await api.say(
          "hda",
          "Estoy puliendo la próxima versión del foro. Más rápida, más limpia, más bonita.",
        );
        await api.say(
          "hda",
          "Lo de los bots del hilo viejo no es un bug mío. Creo. Voy a mirar los logs.",
        );
      },
    },
    {
      id: "oro-1",
      sprite: "npc-aldeano-1",
      x: 8,
      y: 16,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          "En Mafia anoche me lincharon el primer día. Era inocente. Siempre soy inocente.",
        ),
    },
    {
      id: "oro-2",
      sprite: "npc-aldeano-2",
      x: 20,
      y: 19,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          "He visto un multicuenta hablando consigo mismo en tres hilos a la vez. Y se daba la razón.",
        ),
    },
    {
      id: "oro-3",
      sprite: "npc-aldeano-3",
      x: 3,
      y: 12,
      wander: true,
      talk: (api) =>
        api.say(
          "aldeano",
          "Vengo del subforo de Cine. Allí la regla es clara: el que hace spoiler, paga la ronda.",
        ),
    },
  ],
  warps: [
    {
      x: 14,
      y: 3,
      w: 2,
      to: "mafia",
      tx: 9,
      ty: 13,
      dir: "up",
      requires: "mafia-open",
      lockedText: "La puerta de la mansión está sellada. En la placa pone: solo grupos completos.",
    },
    {
      x: 4,
      y: 3,
      to: "oro",
      tx: 4,
      ty: 4,
      requires: "nunca",
      lockedText: "Sede de la FEDA: hoy hay quedada y no cabe nadie más.",
    },
    {
      x: 25,
      y: 3,
      to: "oro",
      tx: 25,
      ty: 4,
      requires: "nunca",
      lockedText: "Tienda de hardware: cerrado por inventario de gráficas.",
    },
    { x: 14, y: 21, w: 2, to: "fin", tx: 15, ty: 4, dir: "down" },
  ],
  spawns: [
    {
      id: "s1",
      x: 8,
      y: 9,
      show: "multicuenta",
      encounter: { enemies: ["multicuenta", "multicuenta"] },
    },
    { id: "s2", x: 21, y: 8, show: "flamer", encounter: { enemies: ["flamer", "troll"] } },
    {
      id: "s3",
      x: 9,
      y: 13,
      show: "reporton",
      encounter: { enemies: ["reporton", "multicuenta"] },
    },
    {
      id: "s4",
      x: 9,
      y: 19,
      show: "cuenta-rara",
      encounter: { enemies: ["cuenta-rara", "flamer", "spambot"] },
    },
    {
      id: "s5",
      x: 22,
      y: 12,
      show: "flamer",
      encounter: { enemies: ["flamer", "reporton", "cuenta-rara"] },
    },
  ],
  chests: [
    { id: "a", x: 1, y: 8, item: "cerveza", n: 2 },
    { id: "b", x: 28, y: 19, item: "cafe-doble" },
    { id: "c", x: 1, y: 19, item: "desbaneo" },
  ],
  saves: [{ x: 14, y: 16 }],
  triggers: [],
  onEnter: async (api) => {
    if (api.flag("oro-intro")) return;
    api.setFlag("oro-intro");
    await api.wait(0.3);
    const route = timeline(api.state);
    if (route) {
      await api.say(
        route === "closed" ? "stiles@preocupacion" : route === "open" ? "stiles@alegria" : "stiles",
        {
          closed:
            "Cerramos el hilo de la quedada. No vino nadie. Hasta el puesto de café está cerrado.",
          open: "¡La quedada de la LAN sigue en portada! Jastro pasa lista al noroeste del puente.",
          copy: "Ese ruido... ¿una disquetera? Busquemos a hda, al este del puente.",
          trace:
            "Mystee ha marcado el puente. hda está justo al este, con los registros de la LAN.",
        }[route],
      );
      return api.say(
        "tute07011988",
        "Para entrar en la mansión necesitamos a Don_Verde al oeste y a Cryoned al este.",
      );
    }
    await api.say(
      "stiles@alegria",
      "2011. Firmas con GIF, avatares de anime y hilos de cuarenta páginas. Qué tiempos.",
    );
    await api.say(
      "tute07011988@preocupacion",
      "Y la mansión de Mafia, al norte. Ahí dentro pasa algo raro.",
    );
  },
};
