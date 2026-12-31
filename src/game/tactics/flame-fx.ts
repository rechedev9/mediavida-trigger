import { powered } from "./power";
import { FLAME_AREA } from "./troll";
import { same, type Intent, type Match, type Unit } from "./types";

type Hits = readonly { key: string; amount: number }[];

// La intención ya se retiró del tablero. Los impactos identifican esta pausa
// incluso si el siguiente turno empieza con otro ataque sin objetivos.
export function flameEffect(m: Match, boss: Unit, intent: Intent | undefined, hits: Hits) {
  if (boss.id !== "gran-troll" || intent?.name !== "Flame masivo" || !intent.cells.length)
    return undefined;
  const { left, top } = m.board;
  const tiles = intent.cells.map((p) => {
    const neighbor = (dx: number, dy: number) =>
      intent.cells.some((q) => q.x === p.x + dx && q.y === p.y + dy);
    const victim = m.units.find((u) => u.side === "party" && same(u, p));
    const hit = hits.find((h) => h.key === victim?.key && h.amount > 0);
    return {
      x: (p.x - left) * 16,
      y: (p.y - top) * 16 + 32,
      row: p.y - FLAME_AREA.top,
      hot: powered(m, p),
      hit,
      north: !neighbor(0, -1),
      south: !neighbor(0, 1),
      west: !neighbor(-1, 0),
      east: !neighbor(1, 0),
    };
  });
  return { boss, hits, tiles, cx: (boss.x - left) * 16 + 8, cy: (boss.y - top) * 16 + 32 };
}

export function drawFlame(
  ctx: Pick<CanvasRenderingContext2D, "fillRect" | "fillStyle" | "save" | "restore">,
  effect: ReturnType<typeof flameEffect>,
  impacts: Hits,
  wait: number,
  reduced: boolean,
) {
  if (!effect || effect.hits !== impacts || wait <= 0) return undefined;
  const { boss, tiles, cx, cy } = effect;
  // 120 ms de inspiración, 60 ms por fila y 90 ms de rescoldos.
  const front = (0.33 - wait) / 0.06;
  const charging = !reduced && front < 0;
  ctx.save();
  if (charging) {
    const gap = Math.round(16 - front * 6);
    for (const sign of [-1, 1]) {
      const x = cx + sign * gap;
      ctx.fillStyle = "#f88820";
      ctx.fillRect(x + sign * 4, cy - 6, 2, 1);
      ctx.fillRect(x + sign * 2, cy + 2, 4, 1);
      ctx.fillStyle = "#f8e890";
      ctx.fillRect(x, cy - 5, 4, 1);
      ctx.fillRect(x - sign * 2, cy + 1, 2, 2);
    }
  }
  for (const tile of tiles) {
    const { x, y, row, hot, hit } = tile;
    const age = front - row;
    ctx.fillStyle = reduced
      ? "#d88048"
      : charging && front > -1
        ? "#f8e890"
        : front >= 4
          ? "#a84828"
          : "#f88820";
    if (tile.north) ctx.fillRect(x, y, 16, 1);
    if (tile.south) ctx.fillRect(x, y + 15, 16, 1);
    if (tile.west) ctx.fillRect(x, y, 1, 16);
    if (tile.east) ctx.fillRect(x + 15, y, 1, 16);
    if (!reduced && age < 0) continue;
    if (!reduced && age < 1.6) {
      const base = y + Math.min(14, 7 + Math.floor(age * 8));
      ctx.fillStyle = hot ? "#c83818" : "#904030";
      ctx.fillRect(x, base - 3, 16, 4);
      for (let i = 0; i < 4; i++) {
        const seed = x / 4 + i + row * 7 + Math.floor(age * 4);
        const h = (hot ? 5 : 2) + ((seed * seed + 3 * seed) % 7);
        const px = x + i * 4;
        const tip = Math.max(y + 1, base - h);
        ctx.fillStyle = hot ? "#f88820" : "#d86838";
        ctx.fillRect(px, tip, 3, base - tip);
        ctx.fillRect(px + (seed % 2 ? 2 : 0), tip - 1, 1, 2);
        ctx.fillStyle = hot ? "#f8e890" : "#f8a858";
        ctx.fillRect(px + 1, base - Math.ceil(h / 3), 2, Math.ceil(h / 3));
      }
    } else if (!reduced && age < 4) {
      ctx.fillStyle = hot ? "#f88820" : "#b85838";
      ctx.fillRect(x + 3 + ((x / 16 + row) % 8), y + 14 - Math.floor(age * 3), 2, 2);
    }
    if (hit && (reduced || age < 2)) {
      ctx.fillStyle = reduced ? "#f8b858" : "#f8f0b0";
      for (const dx of [0, 13]) {
        ctx.fillRect(x + dx, y + 13, 3, 2);
        ctx.fillRect(x + (dx ? 14 : 0), y + 8, 2, 5);
      }
    }
  }
  ctx.restore();
  const hits = reduced
    ? impacts
    : impacts.filter((h) => !tiles.some((t) => t.hit === h && front < t.row));
  const pose =
    !reduced && front < 4
      ? {
          key: boss.key,
          position: { x: boss.x, y: boss.y - (charging ? Math.round(front + 2) / 16 : 0) },
          anim: charging ? "idle" : "attack",
        }
      : undefined;
  return { hits, pose };
}
