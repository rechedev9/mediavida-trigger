import { spendAction } from "./budget";
import { nearby } from "./devices";
import { record } from "./history";
import { predict } from "./predict";
import { distance, type Device, type Match, type Order, type Unit } from "./types";

/** Bandera local que invalida la predicción de la IA durante la ronda indicada. */
export const SPOOF_FLAG = "spoof";

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "No es el turno de esta unidad.";
  if (!(u.hp > 0)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción disponible.";
  if (predict(m) === null) return "La IA no tiene una predicción activa que invalidar.";
  return null;
}

function usableServer(m: Match, u: Unit, server: Device): boolean {
  if (!m.devices.includes(server) || server.kind !== "server") return false;
  return distance(u, server) <= 1;
}

function commit(m: Match, u: Unit, server?: Device): boolean {
  if (readiness(m, u) !== null) return false;
  if (server && !usableServer(m, u, server)) return false;
  const prediction = predict(m);
  if (prediction === null) return false;

  if (!spendAction(u)) return false;
  m.flags[SPOOF_FLAG] = m.round;
  if (server) {
    server.on = !server.on;
    record(
      m,
      `El servidor (${server.x},${server.y}) cambia a ${server.on ? "encendido" : "apagado"}: la predicción «${prediction}» de la IA queda invalidada en la ronda ${m.round}.`,
    );
  } else {
    record(
      m,
      `Pista falsa introducida: la predicción «${prediction}» de la IA queda invalidada en la ronda ${m.round}.`,
    );
  }
  return true;
}

function entry(
  m: Match,
  u: Unit,
  prediction: string | null,
  mode: "server" | "false",
  focus?: Device,
): Order {
  const reason = readiness(m, u);
  const server = mode === "server" ? focus : undefined;
  const label = mode === "server" ? "Cambiar servidor" : "Introducir pista falsa";
  let hint: string;
  if (reason !== null) {
    hint = prediction === null ? reason : `${reason} Invalida la predicción «${prediction}».`;
  } else if (server) {
    const next = server.on ? "apagado" : "encendido";
    hint = `Cambia el servidor (${server.x},${server.y}) a ${next} e invalida la predicción «${prediction}» de la IA; gasta la acción.`;
  } else {
    hint = `Invalida la predicción «${prediction}» de la IA con una pista falsa; gasta la acción.`;
  }
  return {
    label,
    hint,
    disabled: reason !== null,
    focus: focus ?? { x: u.x, y: u.y },
    apply: () => commit(m, u, server),
  };
}

/**
 * Órdenes para alterar desde los servidores la predicción de la IA Suprema:
 * - una por cada servidor cercano (distancia 1) para cambiar su estado;
 * - una pista falsa si hay al menos un servidor cercano.
 * La vista previa muestra la familia que la IA contrarresta ahora mismo y no
 * muta el Match. Al confirmar se gasta solo la acción principal y se marca
 * `m.flags["spoof"] = m.round`, que invalida la predicción durante esta ronda.
 * Sin servidor cercano no hay órdenes, de modo que ignorarlos no bloquea nada.
 */
export function sabotage(m: Match, u: Unit): Order[] {
  const servers = nearby(m, u).filter((device) => device.kind === "server");
  if (servers.length === 0) return [];
  const prediction = predict(m);
  const orders = servers.map((server) => entry(m, u, prediction, "server", server));
  orders.push(entry(m, u, prediction, "false", servers[0]));
  return orders;
}
