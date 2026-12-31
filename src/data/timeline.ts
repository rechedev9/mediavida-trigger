import type { ScriptApi } from "../game/script-api";
import { addItem } from "../game/inventory";
import type { GameState } from "../game/state";
import { tacticalCampaign } from "../game/tactics/campaign";
import { LIE_ADMITTED, LIE_DENIED, LIE_FLAG } from "../game/tactics/lie";
import type { MapDef } from "./map-types";
import { futuroLook } from "./maps/futuro";
import { open, solid } from "./maps/legend";
import { ORO_OPEN_CROWD, ORO_ROUTE_CARTELS, ORO_ROUTE_LEGEND, placeOroRoute } from "./maps/oro";

// Version 1 saves store saveId independently of menu order or visibility.
const paths = [
  {
    id: "closed",
    saveId: 1,
    label: "Cerrar el hilo",
    warning: "La cola de respuestas se borrará. Nadie podrá volver a escribir aquí.",
  },
  {
    id: "open",
    saveId: 2,
    label: "Dejarlo abierto",
    warning: "Los clanes podrán seguir hablando. Los bots también.",
  },
  {
    id: "copy",
    saveId: 3,
    label: "Guardar una copia",
    warning: "Quedará una copia privada. El foro perderá el original.",
  },
  {
    id: "trace",
    saveId: 4,
    label: "Investigar con Mystee",
    warning: "Mystee rastreará el primer mensaje. El fallo seguirá activo mientras tanto.",
  },
] as const;

export type ThreadRoute = (typeof paths)[number]["id"];

export function timeline(s: GameState) {
  return paths.find((path) => path.saveId === s.flags.timeline)?.id;
}

export async function decide(
  api: Pick<ScriptApi, "state" | "flag" | "setFlag" | "choose" | "say" | "flash" | "sfx">,
) {
  if (timeline(api.state)) return;
  await api.say(
    "viejo-mod",
    "Queda un mensaje en la cola del servidor. Lleva toda la noche intentando salir.",
  );
  await api.say(null, "Invitado: ¿Hay alguien para jugar mañana?");
  if (!api.flag("mystee"))
    await api.say(
      "stiles@preocupacion",
      "Mystee sigue en la LAN. Si le buscamos, igual sabe de dónde viene.",
    );
  const options = paths.filter((p) => p.id !== "trace" || api.flag("mystee"));
  for (;;) {
    const choice = await api.choose({
      who: "viejo-mod",
      text: "¿Qué hacemos con el hilo?",
      choices: [...options.map((p) => p.label), "Decidir después"],
    });
    const path = options[choice];
    if (!path) {
      api.setFlag("timeline-pending");
      await api.say(
        "viejo-mod",
        "Os espero aquí, junto al escenario. Podéis guardar junto a la puerta.",
      );
      return;
    }
    if (
      (await api.choose({
        who: null,
        text: `¡Atención! ${path.warning} Esta decisión es permanente e irreversible.`,
        threadRoute: path.id,
        choices: ["Confirmar", "Volver"],
        preselect: 1,
      })) !== 0
    )
      continue;
    api.setFlag("timeline", path.saveId);
    if (api.flag("timeline-pending")) api.setFlag("timeline-pending", 0);
    api.sfx("portal");
    await api.flash("#ffe0a0");
    switch (path.id) {
      case "closed":
        await api.say(
          null,
          "Hilo cerrado. Mensajes pendientes: 0. En la última fila se apaga un monitor.",
        );
        break;
      case "open":
        await api.say(
          null,
          "Hay 83 respuestas nuevas. Todas dicen: «Yo me apunto». Las 83 son del mismo usuario.",
        );
        break;
      case "copy":
        await api.say(
          "stiles@preocupacion",
          "El disquete se ha atascado. En 2011 hda tenía un lector de estos. Vamos a preguntarle.",
        );
        break;
      case "trace":
        await api.say(
          "mystee@preocupacion",
          "Sale del PC de al lado. El que está desenchufado. Necesito que hda mire los registros de 2011.",
        );
        break;
    }
    return api.say(
      "viejo-mod",
      "La puerta de abajo ya está abierta. Os espero en El Fin del Hilo.",
    );
  }
}

// Original saves already past the Gran Troll have neither a route nor a deferred choice.
function decisionPending(s: GameState) {
  return s.flags["lan-boss"] && s.flags["timeline-pending"] && !timeline(s);
}

export async function visitLanMod(api: ScriptApi) {
  const route = timeline(api.state);
  if (decisionPending(api.state)) return decide(api);
  if ((route === "trace" || route === "copy") && !api.flag("repaired")) {
    if (!api.flag("record"))
      return api.say(
        "viejo-mod",
        "Buscad a hda en 2011, al este del puente. Necesito el mensaje original.",
      );
    if ((api.state.items["maquina-bump"] ?? 0) < 1)
      return api.say(
        "viejo-mod",
        "Falta una pieza. El Banhammer de la mansión la lleva en el mango.",
      );
    if (
      (await api.choose({
        who: "viejo-mod",
        text: "¡Atención! Instalar la pieza del Banhammer la gasta y no se puede deshacer. ¿Instalarla en el servidor de la LAN?",
        choices: ["Instalar la pieza", "Esperar"],
        preselect: 1,
      })) !== 0
    )
      return;
    addItem(api.state, "maquina-bump", -1);
    api.setFlag("repaired");
    api.sfx("portal");
    await api.flash("#80ffe0");
    await api.say(
      null,
      "El reloj del servidor retrocede un segundo. Por primera vez, el mensaje aparece firmado.",
    );
    await api.say(
      route === "trace" ? "mystee" : "stiles",
      "Lagvos. Era él quien pedía partida. Y lleva treinta y un años esperando.",
    );
    return api.say(
      "viejo-mod",
      "En el Núcleo, usad la terminal de abajo a la izquierda. Podréis contestarle antes de que ataque.",
    );
  }
  await api.say(
    "viejo-mod",
    api.flag("repaired")
      ? "El mensaje espera en la terminal inferior izquierda del Núcleo."
      : "La puerta de abajo lleva a El Fin del Hilo. Os espero allí.",
  );
}

// Las filas del mapa base se comparten entre partidas. Solo se editan copias de ground.
function place(ground: string[], x: number, y: number, symbol: string) {
  const row = ground[y];
  if (row?.[x]) ground[y] = row.slice(0, x) + symbol + row.slice(x + 1);
}

function futureMap(map: MapDef, s: GameState): MapDef {
  const route = timeline(s);
  if (!route || (map.id !== "oro" && map.id !== "futuro")) return map;
  const oro = map.id === "oro";
  const names = {
    closed: ["2011, La plaza vacía", "2036, Solo lectura"],
    open: ["2011, La gran quedada", "2036, El enjambre"],
    copy: ["2011, El archivo", "2036, La última copia"],
    trace: ["2011, La pista de hda", "2036, La resistencia"],
  } as const;
  const result: MapDef = { ...map, name: names[route][oro ? 0 : 1] };
  if (oro) {
    // Extremos de la valla, a ambos lados del puente. Los registros de hda van junto al lector.
    result.legend = {
      ...map.legend,
      C: solid("stall-closed"),
      A: solid("signup-desk"),
      L: solid("disk-reader"),
      ...ORO_ROUTE_LEGEND,
    };
    const stalls = {
      closed: [
        [9, "C"],
        [20, "C"],
      ],
      open: [[9, "A"]],
      copy: [[20, "L"]],
      trace: [
        [20, "L"],
        [21, "A"],
      ],
    } as const;
    result.ground = [...map.ground];
    for (const [x, symbol] of stalls[route]) {
      if (map.ground[15]?.[x] === "F") place(result.ground, x, 15, symbol);
    }
    if (route === "closed" || route === "open") {
      result.ground = placeOroRoute(result.ground, route);
    }
  } else {
    const look = futuroLook(route, s.flags);
    result.legend = look.legend;
    result.ground = look.ground;
  }
  if (route === "closed") {
    result.npcs = map.npcs.filter((n) => !n.wander && n.id !== "jastro");
    result.spawns = map.spawns.filter((n) => n.id === "s1" || n.id === "s2");
  } else if (route === "open") {
    if (!oro && s.flags.relay)
      result.spawns = map.spawns.filter((n) => n.id !== "s3" && n.id !== "s4");
    else
      result.spawns = [
        ...map.spawns,
        {
          id: "flood",
          x: 12,
          y: 16,
          show: "spambot",
          encounter: { enemies: ["spambot", "spambot", "clon"] },
        },
      ];
  } else if (!oro && s.flags.repaired) {
    result.name = "2036, Señal humana";
    result.spawns = map.spawns.filter((n) => n.show !== "alucinador");
  }
  if (oro && route === "open") result.npcs = [...result.npcs, ...ORO_OPEN_CROWD];
  if (oro && (route === "closed" || route === "open"))
    result.npcs = [...result.npcs, ...ORO_ROUTE_CARTELS];
  return result;
}

export function campaignMap(map: MapDef, s: GameState): MapDef {
  if (map.id === "fin") {
    const ground = [...map.ground];
    for (const w of map.warps) if (w.requires && !s.flags[w.requires]) place(ground, w.x, w.y, "l");
    return {
      ...map,
      ground,
      legend: { ...map.legend, o: open("pad-ready"), l: open("pad-locked") },
    };
  }
  if (map.id === "lan") {
    // FieldScene conserva las celdas al decidir y reparar. El mobiliario variable se
    // dibuja en drawTimeline; aquí solo queda su suelo con la colisión de siempre.
    const ground = [...map.ground];
    place(ground, 10, 13, "H");
    const result = {
      ...map,
      ground,
      legend: { ...map.legend, P: solid("floor"), H: open("floor") },
    };
    if (decisionPending(s))
      result.warps = map.warps.map((w) => ({
        ...w,
        requires: "timeline",
        lockedText: "Habla con el Viejo Mod junto al escenario para decidir el destino del hilo.",
      }));
    return result;
  }
  if (timeline(s) === "closed") {
    if (map.id === "futuro")
      return {
        ...futureMap(map, s),
        warps: map.warps.map((w) =>
          w.to === "cueva" ? { ...w, to: "nucleo", tx: 10, ty: 12, dir: "up" } : w,
        ),
      };
    if (map.id === "nucleo")
      return {
        ...map,
        warps: map.warps.map((w) =>
          w.to === "cueva" ? { ...w, to: "futuro", tx: 14, ty: 11 } : w,
        ),
      };
  }
  return futureMap(map, s);
}

export async function terminal(
  api: Pick<ScriptApi, "state" | "flag" | "setFlag" | "say" | "choose" | "flash" | "ending">,
) {
  const route = timeline(api.state);
  if (route === "open") {
    await api.say(
      "lagvos",
      "Puedo mantener vuestros nombres en portada. Incluso cuando ya no quede nadie para recordarlos.",
    );
    if (
      (await api.choose({
        who: null,
        text: "¿Escuchar la oferta de Lagvos?",
        choices: ["Escuchar", "Desconectar"],
      })) !== 0
    )
      return;
    await api.say("lagvos", "Déjame tu cuenta. A partir de hoy escribiré por ti.");
    // The safe refusal is preselected; cancel still selects the last option.
    const answer = await api.choose({
      who: null,
      text: "¡Atención! Ceder tu cuenta a Lagvos es irreversible y termina la partida.",
      choices: ["Rechazar", "Ceder mi cuenta", "Desconectar"],
      preselect: 0,
    });
    if (answer === 0) {
      // Solo la campaña táctica recuerda el rechazo; la terminal real está en el Núcleo.
      if (tacticalCampaign() && api.state.map === "nucleo") api.setFlag(OFFER_REFUSED_FLAG);
      return api.say("novato", "Si vuelvo a escribir, será con mis palabras.");
    }
    if (answer !== 1) return;
    api.setFlag("eternal");
    await api.say(
      null,
      "Tu cuenta acaba de publicar: «Mañana también me apunto». Ya puedes cerrar el navegador.",
    );
  } else if (api.flag("repaired") && (route === "trace" || route === "copy")) {
    await api.say(null, "2005 · Invitado: ¿Hay alguien para jugar mañana?");
    if (
      (await api.choose({
        who: "novato@preocupacion",
        text: "¡Atención! Responder termina la partida en paz. Si desconectas, puedes luchar contra Lagvos.",
        choices: ["Yo me apunto", "Desconectar"],
        preselect: 1,
      })) !== 0
    )
      return;
    await api.say("lagvos", "¿Cuántas cuentas quieres que cree?");
    await api.say("novato", "Ninguna. Trae tu PC.");
    if (route === "trace")
      await api.say("mystee", "En la última fila hay sitio. Te guardé la silla.");
    api.setFlag("answered");
    await api.flash("#ffe0a0");
    await api.say(
      null,
      route === "trace"
        ? "2005. Se enciende el monitor que no tenía enchufe. Jugadores: 2/10."
        : "2036. El contador de mensajes se detiene. Al cabo de un minuto, alguien escribe a mano.",
    );
  } else {
    return api.say(
      null,
      route === "trace" || route === "copy"
        ? "Sin señal. Buscad a hda en 2011 y llevad la pieza al Viejo Mod de la LAN."
        : "Solo lectura. Último acceso: 2005.",
    );
  }
  await api.ending();
}

export const OFFER_REFUSED_FLAG = "lagvos-offer-refused";

export const AGREEMENT_ECHOES = [
  { flag: "agreement:lan:boss", text: "El Gran Troll edita: «Fin del hilo»." },
  { flag: "agreement:mafia:boss", text: "Banhammer devuelve las papeletas al pueblo." },
  { flag: "agreement:cueva:boss", text: "La IA Suprema cede: «Tasa de error: no cero»." },
  { flag: "agreement:lan:s3", text: "El Troll del escenario ya no bloquea el hilo." },
] as const;

export const LIE_ECHOES = {
  [LIE_ADMITTED]: "Jastro te perdona: admitiste la mentira.",
  [LIE_DENIED]: "Jastro repasa la lista: tu versión no cuadra.",
} as const;

export const REFUSAL_ECHO = "A Lagvos: «Escribiré con mis palabras».";
export const REPAIR_ECHO = "La LAN reparada devolvió la firma de 2005.";

function active(value: number | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function activeAgreements(s: GameState) {
  return AGREEMENT_ECHOES.filter(({ flag }) => active(s.flags[flag]));
}

/** Líneas breves de los acuerdos y decisiones que solo existen en la campaña táctica. */
export function endingReactions(s: GameState): string[] {
  const lines: string[] = activeAgreements(s).map((echo) => echo.text);
  const flags = s.flags;
  const lie = flags[LIE_FLAG];
  if (lie === LIE_ADMITTED || lie === LIE_DENIED) lines.push(LIE_ECHOES[lie]);
  if (active(flags[OFFER_REFUSED_FLAG]) && timeline(s) === "open" && !active(flags.eternal))
    lines.push(REFUSAL_ECHO);
  if (active(flags.repaired)) lines.push(REPAIR_ECHO);
  return lines;
}

function baseEpilogue(s: GameState): string[] {
  const route = timeline(s);
  if (route === "open" && s.flags.eternal)
    return ["Lagvos eterno", "Tu firma sigue en cada hilo.", "Nadie recuerda quién la escribió."];
  if ((route === "copy" || route === "trace") && s.flags.repaired && s.flags.answered)
    return route === "trace"
      ? ["Una silla más", "2005. Lagvos llega tarde a la LAN.", "Mystee le presta un cable de red."]
      : ["Renacimiento", "2036. Hay una respuesta nueva.", "Esta vez ha tardado un minuto."];
  switch (route) {
    case "closed":
      return [
        "El último usuario",
        "Un solo usuario conectado.",
        "Abres un hilo. Esta vez lo dejas abierto.",
      ];
    case "open":
      return s.flags.relay
        ? ["La quedada", "Jastro vuelve a pasar lista.", "Por fin responden personas."]
        : [
            "Después del ruido",
            "Se han borrado millones de respuestas.",
            "Queda una: ¿jugamos mañana?",
          ];
    case "copy":
      return [
        "La última copia",
        "Guardas el disquete en un cajón.",
        "A veces se oye girar el lector.",
      ];
    case "trace":
      return ["La silla vacía", "Mystee espera hasta el amanecer.", "Nadie ocupa el último sitio."];
    default:
      return [
        "",
        "Lagvos ha caído. El foro vuelve a cargar.",
        "Los hilos se bumpean solos otra vez.",
      ];
  }
}

export function epilogue(s: GameState) {
  const base = baseEpilogue(s);
  // Sin ?tactics=all el ATB y sus finales quedan exactamente como antes.
  if (!tacticalCampaign()) return base;
  const echoes = endingReactions(s);
  if (echoes.length === 0) return base;
  // Conserva título, primera línea y cierre; las reacciones van justo antes del cierre.
  return [...base.slice(0, -1), ...echoes, ...base.slice(-1)];
}
