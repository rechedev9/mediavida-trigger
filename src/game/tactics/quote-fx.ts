import { techDef } from "../../data/techs";
import type { Cell, Match, Order, Unit } from "./types";

type Hits = readonly { key: string; amount: number }[];
const gold = "#f8d048";
const ice = "#80f8f8";
const ink = "#181028";

// Each animate() owns a fresh impact list, even when another turn starts immediately.
export function quoteEffect(order: Order, actor: Unit, hits: Hits) {
  const tech = techDef("tormenta-de-quotes");
  if (order.combo && tech && order.label.split(/ > | · /)[0] === tech.name)
    return { finisher: actor.key, hits };
  return undefined;
}

function bubble(ctx: CanvasRenderingContext2D, p: Cell, side: number, color: string) {
  const { x, y } = p;
  ctx.fillStyle = ink;
  ctx.fillRect(x - 6, y - 5, 13, 10);
  ctx.fillRect(x - 5 * side - 1, y + 4, 3, 3);
  ctx.fillStyle = color;
  ctx.fillRect(x - 5, y - 4, 11, 8);
  ctx.fillRect(x - 4 * side - 1, y + 4, 2, 1);
  ctx.fillRect(x - 5 * side, y + 5, 1, 1);
  ctx.fillStyle = ink;
  for (const dx of [-3, 1]) {
    ctx.fillRect(x + dx, y - 2, 3, 3);
    ctx.fillRect(x + dx + 1, y + 1, 1, 1);
    ctx.fillRect(x + dx, y + 2, 1, 1);
  }
}

export function drawQuotes(
  ctx: CanvasRenderingContext2D,
  m: Match,
  effect: ReturnType<typeof quoteEffect>,
  impacts: Hits,
  wait: number,
  reduced: boolean,
  moving?: { key: string; position: Cell },
) {
  const active = wait > 0 && effect?.hits === impacts ? effect : undefined;
  const pair = m.units.filter(
    (u) => u.side === "party" && (u.id === "novato" || u.id === "stiles") && u.hp > 0,
  );
  if (pair.length !== 2 || (!active && !pair.some((u) => u.reserved))) return;
  const point = (u: Unit) => {
    const c = moving?.key === u.key ? moving.position : u;
    return {
      x: Math.round((c.x - m.board.left) * 16) + 8,
      y: Math.round((c.y - m.board.top) * 16) + 48,
    };
  };
  const bodies = m.units.map((u) => ({ ...point(u), width: u.side === "party" ? 8 : 16 }));
  const clear = (x: number, y: number, pad: number) =>
    x >= pad &&
    x < 256 - pad &&
    y >= 32 + pad &&
    y < 176 - pad &&
    bodies.every((b) => Math.abs(x - b.x) > b.width + pad || y > b.y + pad || y < b.y - 38 - pad);
  const targets = m.units.filter(
    (v) => v.side === "enemy" && active?.hits.some((h) => h.key === v.key && h.amount > 0),
  );
  const marks: Cell[] = [];
  ctx.save();
  for (const u of pair) {
    const finish = active?.finisher === u.key;
    if (active ? finish && !reduced && wait > 0.33 : !u.reserved) continue;
    const origin = point(u);
    const other = pair.find((v) => v !== u);
    if (!other) continue;
    const dir =
      origin.x > point(other).x || (origin.x === point(other).x && u.id === "novato") ? 1 : -1;
    const color = finish ? ice : gold;
    for (const side of [dir, -dir]) {
      const x = origin.x + side * 16;
      const y = origin.y - 18;
      if (!clear(x, y, 7) || marks.some((p) => Math.abs(p.x - x) < 14 && Math.abs(p.y - y) < 14))
        continue;
      marks.push({ x, y });
      if (reduced || wait <= 0.24) {
        for (const target of targets) {
          const end = point(target);
          const dx = end.x + side * 20 - x;
          const dy = end.y - (finish ? 21 : 10) - y;
          const steps = Math.ceil(Math.hypot(dx, dy) / 5) + 3;
          const progress = reduced ? 1 : Math.min(1, (0.24 - wait) / 0.12);
          for (let i = 1; i <= steps * progress; i++) {
            const t = i / steps;
            const px = x + Math.round(dx * t + side * (finish ? 7 : 20) * Math.sin(Math.PI * t));
            const py = y + Math.round(dy * t);
            if (!clear(px, py, 3)) continue;
            ctx.fillStyle = ink;
            ctx.fillRect(px - 1, py - 1, 4, 4);
            ctx.fillStyle = color;
            ctx.fillRect(px, py, 2, 2);
            if (i === steps) {
              for (let j = 1; j <= 3; j++) {
                ctx.fillRect(px + side * j, py - j, 2, 2);
                ctx.fillRect(px + side * j, py + j, 2, 2);
              }
            }
          }
        }
      }
      bubble(ctx, { x, y }, side, color);
      break;
    }
  }
  ctx.restore();
}
