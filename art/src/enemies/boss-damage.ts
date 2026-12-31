import type { EnemyDef, Grid } from "../types";
import { BANHAMMER } from "./banhammer";
import { GRAN_TROLL } from "./gran-troll";
import { HUNCHED_IDLE, TACTICAL_TROLL } from "./gran-troll-pose";
import { IA_SUPREMA } from "./ia-suprema";
import { LAGVOS } from "./lagvos";

function shift(row: string, dx: number) {
  return dx < 0 ? row.slice(-dx) + ".".repeat(-dx) : ".".repeat(dx) + row.slice(dx);
}

// Hombros vencidos y mirada encendida. Los pies y las poses de acción no se desplazan.
function stoop(grid: Grid): Grid {
  return grid.map((row, y) => {
    const source = y < 40 ? y - 7 : y < 55 ? 33 + Math.floor((y - 40) * 1.5) : y;
    const line = grid[source] ?? ".".repeat(row.length);
    const eyes =
      source >= 17 && source <= 23 ? line.replace(/66+/g, (s) => "f".repeat(s.length)) : line;
    return shift(eyes, Math.min(0, Math.max(-4, Math.floor((y - 53) / 4))));
  });
}

// Corte escalonado a través del aro dorado; sigue la inclinación del mazo.
function split(grid: Grid, x: number, top: number, slope: number): Grid {
  return grid.map((row, y) => {
    const i = y - top;
    if (i < 0 || i > 26) return row;
    const seam =
      x +
      Math.round(i * slope) +
      (i < 10 ? -Math.floor(i / 2) : i < 15 ? 0 : 3 - Math.floor((i - 15) / 2));
    const bridge = i === 10 || i === 15;
    const cut = bridge ? "111111166" : "211166";
    const start = seam - (bridge ? 6 : 3);
    const branch = x - 1 - (i - 18) * 2 + Math.round(i * slope);
    return Array.from(row, (p, j) => {
      if (p === ".") return p;
      const chip = i >= 18 && i <= 25 ? "1166"[j - branch] : undefined;
      return cut[j - start] ?? chip ?? p;
    }).join("");
  });
}

function glitch(grid: Grid, dx: number): Grid {
  return grid.map((row, y) => {
    if (y < 21 || y > 65) return row;
    if (y === 26 || y === 45 || y === 61) return ".".repeat(row.length);
    if (y < 26 || (y >= 41 && y < 45) || (y > 56 && y < 61))
      return shift(row, y < 26 ? dx : -dx)
        .replace(/4/g, "a")
        .replace(/3/g, "b");
    if (y === 27 || y === 46 || y === 62) return row.replace(/[^.]/g, "4");
    return row;
  });
}

// El forro iluminado queda a la vista a ambos lados de la abertura.
function tear(grid: Grid, dx: number): Grid {
  return grid.map((row, y) => {
    if (y < 48) return row;
    const i = y - 48;
    const seam =
      46 + dx + (i < 14 ? -Math.floor(i / 2) : i < 23 ? 2 : 8 - Math.floor((i - 23) * 0.8));
    const gap = Math.max(0, Math.floor((i - 18) / 4));
    const bridge = i === 14 || i === 23;
    const edge = bridge ? "677777777788776" : "6781" + ".".repeat(gap) + "126";
    const start = seam - (bridge ? 10 : 3);
    return Array.from(row, (p, x) => (p === "." ? p : (edge[x - start] ?? p))).join("");
  });
}

export const DAMAGED_BOSSES: readonly EnemyDef[] = [
  { ...GRAN_TROLL, idle: [stoop(GRAN_TROLL.idle[0]), stoop(GRAN_TROLL.idle[1])] },
  { ...TACTICAL_TROLL, idle: HUNCHED_IDLE },
  {
    ...BANHAMMER,
    idle: [split(BANHAMMER.idle[0], 32, 5, 0), split(BANHAMMER.idle[1], 34, 7, 0)],
    attack: [split(BANHAMMER.attack[0], 15, 7, 0.35), split(BANHAMMER.attack[1], 51, 8, -0.4)],
    hurt: split(BANHAMMER.hurt, 24, 5, 0.1),
  },
  {
    ...IA_SUPREMA,
    idle: [glitch(IA_SUPREMA.idle[0], 6), glitch(IA_SUPREMA.idle[1], -5)],
    attack: [glitch(IA_SUPREMA.attack[0], 6), glitch(IA_SUPREMA.attack[1], -5)],
    hurt: glitch(IA_SUPREMA.hurt, 6),
  },
  {
    ...LAGVOS,
    idle: [tear(LAGVOS.idle[0], 0), tear(LAGVOS.idle[1], -1)],
    attack: [tear(LAGVOS.attack[0], -2), tear(LAGVOS.attack[1], 3)],
    hurt: tear(LAGVOS.hurt, -3),
  },
];
