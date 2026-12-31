import type { MapDef } from "../data/map-types";
import { getData, getImage } from "../engine/assets";
import { isRecord, num } from "../engine/guards";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";

// Las coordenadas son de mesas P. Los huecos conservan el CRT de cada ruta.
const benches = [
  { x: 7, y: 6, props: ["clan-lead", "clan-cans", "clan-hda", "clan-cans"] },
  { x: 2, y: 9, props: ["clan-lead", "clan-hda", "clan-cans", "clan-lead"] },
  { x: 7, y: 12, props: ["clan-cans", "clan-lead"] },
  { x: 20, y: 6, props: ["tech-fan", "tech-ports", null, "tech-fan"] },
  { x: 20, y: 12, props: ["tech-ports", null, "tech-fan", "tech-fan"] },
  { x: 20, y: 9, props: ["pizza-open", "pizza-side"] },
  { x: 4, y: 12, props: ["pizza-side", "pizza-open"] },
] as const;

export function abandonedSeat(x: number, y: number): boolean {
  return benches.some(
    (bench) => y === bench.y + 1 && bench.props[x - bench.x]?.startsWith("pizza-"),
  );
}

/** Atrezzo estático bajo los actores, sin sustituir el terreno ni las colisiones. */
export function drawLanDesks(ctx: CanvasRenderingContext2D, map: MapDef, cx: number, cy: number) {
  const image = getImage("tiles/lan");
  const data = getData("tiles/lan.tiles.json");
  if (!image || !isRecord(data) || !isRecord(data.tiles)) return;
  const columns = num(data.columns, 16);
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * 0.78;
  for (const { x, y, props } of benches) {
    const py = Math.round(y * TILE - cy);
    if (py + TILE <= 0 || py >= SCREEN_H) continue;
    for (const [i, name] of props.entries()) {
      if (!name || map.ground[y]?.[x + i] !== "P") continue;
      const px = Math.round((x + i) * TILE - cx);
      if (px + TILE <= 0 || px >= SCREEN_W) continue;
      const tile = data.tiles[name];
      if (!isRecord(tile)) continue;
      const index = num(tile.index, -1);
      if (index < 0) continue;
      const sx = (index % columns) * TILE;
      const sy = Math.floor(index / columns) * TILE;
      ctx.drawImage(image, sx, sy, TILE, TILE, px, py, TILE, TILE);
    }
  }
  ctx.globalAlpha = alpha;
}
