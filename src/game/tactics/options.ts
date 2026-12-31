import type { Match, Unit, Order } from "./types";
import { consumables } from "./bonus";
import { pushes } from "./push";
import { tables } from "./table";
import { spills } from "./water";
import { freeze } from "./ice";
import { fans } from "./smoke";
import { servers } from "./server";
import { speakers } from "./speaker";
import { protect } from "./protect";
import { reactions } from "./reactions";
import { withdraw } from "./opportunity";
import { quotes } from "./quote";
import { bumps } from "./bump";
import { edits } from "./edit";
import { reports } from "./report";
import { moderation } from "./moderation";
import { traps } from "./trap";
import { tension } from "./tension";
import { audience } from "./audience";
import { sabotage } from "./sabotage";
import { roles } from "./roles";
import { rest } from "./rest";
import { contest, pendingFlag, voteIntent } from "./vote";
import { reserve } from "./reserve";
import { nearby } from "./devices";
import { togglePower } from "./power";
import { reservationHint, partyRisk } from "./guidance";

type Group = (label: string, hint: string, entries: Order[]) => void;
export function extraOrders(m: Match, u: Unit, items: Record<string, number>, group: Group) {
  const objects: Order[] = nearby(m, u)
    .filter((d) => d.kind === "power" && u.action)
    .map((d) => ({
      label: d.on ? "Cortar corriente" : "Dar corriente",
      hint: `${d.on ? "Flame y Rayo al 50% en esta media fila." : "Reactiva Flame y Rayo."}\n${partyRisk({ ...m, devices: m.devices.map((v) => (v === d ? { ...d, on: !d.on } : v)) })}`,
      focus: d,
      apply: () => togglePower(m, u, d),
    }));
  const assists: Order[] = [];
  if (
    u.action &&
    m.order
      .slice(1)
      .some((key) => m.units.some((v) => v.key === key && v.side === "party" && v.hp > 0))
  ) {
    assists.push({
      label: "Reservar",
      hint: reservationHint(m, u),
      apply: () => reserve(m, u),
    });
  }
  if (u.action) {
    objects.push(
      ...tables(m, u),
      ...spills(m, u),
      ...freeze(m, u),
      ...fans(m, u),
      ...servers(m, u),
      ...speakers(m, u),
    );
    assists.push(...roles(m, u), ...rest(m, u), ...withdraw(m, u));
  }
  group("Entorno", "Usa un objeto cercano.", objects);
  group("Cooperar", "Reserva una acción o ayuda al grupo.", assists);
  if (u.bonus)
    group("Adicional", "Empuja o usa un objeto.", [...pushes(m, u), ...consumables(m, u, items)]);
  if (u.reaction)
    group("Reacción", "Una respuesta por ronda.", [
      ...protect(m, u),
      ...reactions(m, u),
      ...edits(m, u),
    ]);
  if (!u.action) return;
  const forum: Order[] = [];
  const judge = m.units.find((v) => v.id === "banhammer" && v.hp > 0);
  if (judge && m.units.some((v) => (m.flags[pendingFlag(v.key)] ?? 0) >= m.round))
    forum.push({
      label: "Impugnar",
      hint: `Anula la sanción. Gasta la acción.\n${voteIntent(m, judge).name}`,
      apply: () => contest(m, u),
    });
  if (m.units.some((v) => v.id === "ia-suprema")) forum.push(...sabotage(m, u));
  if (m.units.some((v) => v.id === "gran-troll")) forum.push(...audience(m, u));
  if (m.flags["optional-thread"]) forum.push(...tension(m, u));
  forum.push(
    ...quotes(m, u),
    ...bumps(m, u),
    ...reports(m, u),
    ...moderation(m, u),
    ...traps(m, u),
  );
  group("Foro", "Intervén en el hilo.", forum);
}
