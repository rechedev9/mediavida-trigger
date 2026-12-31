import type { ScriptApi } from "../script-api";

/** Flag de partida que consume el padre para aplicar el retraso de la amenaza. */
export const RELAY_FLAG = "tactical-relay";

/**
 * Tres formas distintas, legibles sin color y con glifos ASCII disponibles en la fuente del juego.
 * Se exportan para que la integración pueda pintarlas también en los CRT.
 */
export const RELAY_SYMBOLS = [
  { id: "triangle", glyph: "/\\", name: "Triángulo" },
  { id: "square", glyph: "[]", name: "Cuadrado" },
  { id: "circle", glyph: "O", name: "Círculo" },
] as const;

export type RelaySymbolId = (typeof RELAY_SYMBOLS)[number]["id"];

/** Orden fijo que muestran los CRT de 2005 y que hay que repetir en los servidores de 2036. */
export const RELAY_ORDER = [
  "square",
  "triangle",
  "circle",
] as const satisfies readonly RelaySymbolId[];

const CLUE_OPTION = "Consultar la pista de los CRT";
const SKIP_OPTION = "Omitir el repetidor";

function symbolOf(id: RelaySymbolId): (typeof RELAY_SYMBOLS)[number] {
  const symbol = RELAY_SYMBOLS.find((candidate) => candidate.id === id);
  if (!symbol) throw new Error(`Símbolo de repetidor desconocido: ${id}`);
  return symbol;
}

/** Etiqueta textual y con forma propia; nunca depende del color. */
export function relaySymbolLabel(id: RelaySymbolId): string {
  const symbol = symbolOf(id);
  return `${symbol.name} ${symbol.glyph}`;
}

/** Pista estática de los CRT, en texto plano y sin animación. */
export function relayClueText(): string {
  const ordered = RELAY_ORDER.map((id, index) => `${index + 1}) ${relaySymbolLabel(id)}`).join(
    ", ",
  );
  return `Los tres CRT de la LAN muestran siempre las mismas formas, en orden: ${ordered}.`;
}

/** Muestra la pista de los CRT cuando el jugador la consulta. No cambia el estado. */
async function relayClue(api: ScriptApi): Promise<void> {
  await api.say(null, relayClueText());
}

async function solveRelay(api: ScriptApi): Promise<void> {
  await api.say(
    null,
    "Los servidores de 2036 piden tres pulsaciones seguidas. Repite el orden de los CRT para retrasar la amenaza.",
  );

  let step = 0;
  while (step < RELAY_ORDER.length) {
    const choices = [
      ...RELAY_SYMBOLS.map((symbol) => relaySymbolLabel(symbol.id)),
      CLUE_OPTION,
      SKIP_OPTION,
    ];
    const answer = await api.choose({
      who: null,
      text: `Servidores del futuro (${step + 1}/${RELAY_ORDER.length}). Elige la forma que toca:`,
      choices,
      preselect: 0,
    });

    // Cancelar el selector devuelve la última opción: omitir deja la ruta abierta sin bloquear.
    if (answer === choices.length - 1) {
      await api.say(
        null,
        "Dejas el repetidor sin configurar. Habrá otra forma de seguir adelante.",
      );
      return;
    }
    if (answer === choices.length - 2) {
      await relayClue(api);
      continue;
    }

    const picked = RELAY_SYMBOLS[answer]?.id;
    if (picked === RELAY_ORDER[step]) {
      step++;
      continue;
    }

    step = 0;
    await api.say(
      null,
      "El servidor rechaza esa forma y reinicia la secuencia. Puedes volver a intentarlo.",
    );
  }

  api.setFlag(RELAY_FLAG);
  await api.say(
    null,
    "El repetidor queda enlazado entre 2005 y 2036. La amenaza tarda más en despertar.",
  );
}

/**
 * Script de los puntos de guardado de la LAN y del futuro.
 * En la LAN muestra la pista consultable de los CRT; en 2036 propone el orden, permite
 * consultar la pista, reintentar tras fallar u omitir el puzle sin bloquear la partida.
 * Al acertar activa `tactical-relay`; el padre se encarga de aplicar el retraso.
 */
export async function relay(api: ScriptApi): Promise<void> {
  if (api.state.map === "lan") {
    await relayClue(api);
    return;
  }
  if (api.state.map !== "futuro") return;
  if (api.flag(RELAY_FLAG)) return;
  await solveRelay(api);
}
