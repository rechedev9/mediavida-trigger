import type { LegendEntry, MapDef } from "../../data/map-types";
import type { Board, Cell } from "./types";

const BOARD_WIDTH = 16;
const BOARD_HEIGHT = 9;
/** Outer map ring is wall decoration; keep the board inside the playable interior when it fits. */
const MAP_MARGIN = 1;

type Terrain = ReturnType<Board["terrain"]>;

function isTableTile(tile: string): boolean {
  return (
    tile.includes("table") ||
    tile.includes("desk") ||
    tile.startsWith("bar") ||
    tile.includes("counter") ||
    tile.includes("stall")
  );
}

function terrainFor(entry: LegendEntry | undefined): Terrain {
  if (!entry) return "wall";
  if (entry.solid) return isTableTile(entry.tile) ? "table" : "wall";
  if (entry.tile === "stage" || entry.tile === "stage-2") return "stage";
  return "floor";
}

function startFor(center: number, size: number, limit: number): number {
  const ideal = center - Math.floor(size / 2);
  const low = MAP_MARGIN;
  const high = limit - size - MAP_MARGIN;
  if (high >= low) return Math.max(low, Math.min(high, ideal));
  const fallbackHigh = Math.max(0, limit - size);
  return Math.max(0, Math.min(fallbackHigh, ideal));
}

/**
 * Extracts a fixed 16x9 tactical board in world coordinates around `center`.
 * Cells outside the board, outside the map, or without a known legend entry are walls.
 */
export function makeBoard(map: MapDef, center: Cell): Board {
  const mapWidth = map.ground.reduce((max, row) => Math.max(max, Array.from(row).length), 0);
  const left = startFor(center.x, BOARD_WIDTH, mapWidth);
  const top = startFor(center.y, BOARD_HEIGHT, map.ground.length);

  const grid: Terrain[][] = map.ground.map((row) => {
    const chars = Array.from(row);
    return Array.from({ length: mapWidth }, (_, x) => {
      const symbol = chars[x];
      const entry = symbol === undefined ? undefined : map.legend[symbol];
      return terrainFor(entry);
    });
  });

  return {
    left,
    top,
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    terrain(p: Cell): Terrain {
      if (
        !Number.isInteger(p.x) ||
        !Number.isInteger(p.y) ||
        p.x < left ||
        p.y < top ||
        p.x >= left + BOARD_WIDTH ||
        p.y >= top + BOARD_HEIGHT
      ) {
        return "wall";
      }
      return grid[p.y]?.[p.x] ?? "wall";
    },
  };
}
