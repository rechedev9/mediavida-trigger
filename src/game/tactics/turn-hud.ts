import { drawText, measureText } from "../../engine/gfx";
import { exposure } from "./guidance";
import { displayName } from "./ribbon";
import type { Device, Match, Order } from "./types";

const WIDTH = 240;
const gold = "#ffe090";
const white = "#f8f8f8";

export function orderKeys(
  panel: string,
  order: Order | undefined,
  guided: boolean,
  selection: string,
) {
  if (panel === "confirm") return "Z: sí  X: no";
  if (guided) return "Z: posición";
  if (order?.future) return "Z: requisitos";
  if (order?.disabled) return "C: detalles";
  if (panel === "menu") {
    if (order?.label === "Fin de turno") return "Z: terminar";
    return order?.label === "Mover" ? "Z: mover" : "Z: elegir";
  }
  if (order?.submenu) return "Z: ver";
  const keys = "Z: usar  C: detalles";
  return measureText(selection + keys) <= WIDTH - 14 ? keys : "Z: usar";
}

function fitLabel(text: string, width: number) {
  if (measureText(text) <= width) return text;
  let label = "";
  for (const c of text) {
    if (measureText(label + c + "…") > width) break;
    label += c;
  }
  return label + "…";
}

/** La columna derecha (recursos o teclas) nunca depende del largo del nombre. */
export function hudRow(
  ctx: CanvasRenderingContext2D,
  y: 182 | 194 | 206,
  text: string,
  right = "",
  spoken = text,
  risk = false,
) {
  const selected = y === 194;
  const color = selected ? gold : risk ? "#ffb890" : white;
  const x = selected || risk ? 16 : 8;
  if (selected || risk) {
    ctx.fillStyle = color;
    if (selected) {
      for (let i = 0; i < 4; i++) ctx.fillRect(9 + i, y + 3 + i, 1, 7 - i * 2);
    } else {
      ctx.fillRect(10, y + 2, 2, 5);
      ctx.fillRect(10, y + 8, 2, 2);
    }
  }
  const limit = 248 - x - (right ? measureText(right) + 6 : 0);
  // Si basta con estrechar el separador del contador, conservar el objetivo entero.
  const compact =
    selected && measureText(text) > limit ? text.replace(/^(\d+\/\d+)  /, "$1 ") : text;
  const label = measureText(compact) <= limit ? compact : fitLabel(text, limit);
  drawText(ctx, label, { x, y, color, spoken });
  if (right)
    drawText(ctx, right, { x: 248, y, align: "right", color: selected ? white : "#b8e0f8" });
}

/** Previsión tras conmutar la regleta o al terminar el turno. Reservar cada cifra antes de ajustar nombres. */
export function incomingRow(m: Match, power?: Device) {
  const preview = power
    ? { ...m, devices: m.devices.map((d) => (d === power ? { ...d, on: !d.on } : d)) }
    : m;
  const hits = m.units
    .filter((u) => u.side === "party" && u.hp > 0)
    .map((unit) => ({ unit, damage: exposure(preview, unit) }))
    .filter((h) => h.damage > 0);
  if (!hits.length) return { text: "Sin daño previsto", spoken: "Sin daño previsto", risk: false };
  const prefix = "Previsto: ";
  const gap = "  ";
  const suffix = hits.map((h) => ` -${h.damage}`);
  let room = WIDTH - 8 - measureText(prefix + suffix.join(gap));
  const names = hits.map((h) => displayName(h.unit));
  const sorted = names
    .map((name, i) => ({ name, i }))
    .toSorted((a, b) => measureText(a.name) - measureText(b.name));
  sorted.forEach(({ name, i }, index) => {
    const label = fitLabel(name, room / (hits.length - index));
    names[i] = label;
    room -= measureText(label);
  });
  return {
    text: prefix + names.map((name, i) => name + suffix[i]).join(gap),
    spoken: "Daño previsto: " + hits.map((h) => `${h.unit.name} -${h.damage} PV`).join(", "),
    risk: true,
  };
}
