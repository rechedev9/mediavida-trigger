import type { MapDef } from "../data/map-types";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { TILE } from "../engine/tilemap";
import { ballots, mansion } from "./mafia-hall";
import { flag, type GameState } from "./state";

// Motivos pixelados de la Mansión de Mafia. Se dibujan sobre las mesas y las velas
// del mapa base; el progreso real es la bandera `oro-boss` (Banhammer derrotado).

type Table = { x: number; y: number; w: number; h: number };

const CARD_MARKS = {
  red: "#c84030",
  black: "#201810",
} as const;

const PIECE = [
  "...ooo...",
  ".o.ggg.o.",
  "..ggggg..",
  "ogggXgggo",
  "..ggggg..",
  ".o.ggg.o.",
  "...ooo...",
] as const;

const PIECE_COLORS: Record<string, string> = {
  o: "#f8f0d8",
  g: "#d09050",
  X: "#201810",
};

function rect(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function onScreen(x: number, y: number, w: number, h: number, cx: number, cy: number) {
  return x + w > cx && x < cx + SCREEN_W && y + h > cy && y < cy + SCREEN_H;
}

/** Agrupa las casillas `t` contiguas del mapa en mesas rectangulares. */
function tables(map: MapDef): Table[] {
  const rows = map.ground;
  const seen = new Set<string>();
  const found: Table[] = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y] ?? "";
    for (let x = 0; x < row.length; x++) {
      const key = `${x},${y}`;
      if (row[x] !== "t" || seen.has(key)) continue;
      seen.add(key);
      const stack: [number, number][] = [[x, y]];
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      while (stack.length) {
        const cell = stack.pop();
        if (!cell) continue;
        const [px, py] = cell;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = px + dx;
          const ny = py + dy;
          if ((rows[ny]?.[nx] ?? "") !== "t") continue;
          const next = `${nx},${ny}`;
          if (seen.has(next)) continue;
          seen.add(next);
          stack.push([nx, ny]);
        }
      }
      found.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    }
  }
  return found;
}

function candles(map: MapDef): { x: number; y: number }[] {
  const found: { x: number; y: number }[] = [];
  map.ground.forEach((row, y) => {
    Array.from(row).forEach((c, x) => {
      if (c === "c") found.push({ x, y });
    });
  });
  return found;
}

/** La vitrina ocupa la mesa más cercana a la puerta de entrada. */
function displayTable(map: MapDef, list: Table[]): Table | null {
  if (!list.length) return null;
  const door = map.warps.find((w) => w.to === "oro");
  const targetX = door
    ? (door.x + (door.w ?? 1) / 2) * TILE
    : ((map.ground[0]?.length ?? 0) * TILE) / 2;
  const targetY = door ? (door.y + 0.5) * TILE : map.ground.length * TILE;
  let best: Table | null = null;
  let bestDist = Infinity;
  for (const table of list) {
    const tx = (table.x + table.w / 2) * TILE;
    const ty = (table.y + table.h / 2) * TILE;
    const dist = Math.hypot(tx - targetX, ty - targetY);
    if (dist < bestDist) {
      best = table;
      bestDist = dist;
    }
  }
  return best;
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, suit: keyof typeof CARD_MARKS) {
  rect(ctx, "#f8f0d8", x, y, 6, 8);
  rect(ctx, "#b89868", x, y, 6, 1);
  rect(ctx, "#b89868", x, y + 7, 6, 1);
  const mark = CARD_MARKS[suit];
  rect(ctx, mark, x + 2, y + 3, 2, 2);
  rect(ctx, mark, x + 1, y + 2, 1, 1);
  rect(ctx, mark, x + 4, y + 2, 1, 1);
}

function chip(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  rect(ctx, color, x, y, 4, 2);
  rect(ctx, "#f8f0d8", x + 1, y, 1, 1);
  rect(ctx, "#201810", x, y + 2, 4, 1);
}

/** Mesa de partida: mantel, cartas y fichas. */
function tableSetup(ctx: CanvasRenderingContext2D, ox: number, oy: number, index: number) {
  rect(ctx, "#802028", ox + 13, oy + 2, 6, 28);
  rect(ctx, "#d09050", ox + 13, oy + 2, 1, 28);
  rect(ctx, "#d09050", ox + 18, oy + 2, 1, 28);
  rect(ctx, "#e8d0a0", ox + 15, oy + 2, 2, 1);
  if (index % 2 === 0) {
    card(ctx, ox + 5, oy + 9, "red");
    card(ctx, ox + 21, oy + 15, "black");
    chip(ctx, ox + 7, oy + 22, "#c84030");
    chip(ctx, ox + 20, oy + 6, "#68a0d0");
  } else {
    card(ctx, ox + 20, oy + 8, "black");
    card(ctx, ox + 5, oy + 17, "red");
    chip(ctx, ox + 19, oy + 21, "#c84030");
    chip(ctx, ox + 6, oy + 6, "#68a0d0");
  }
}

/** Mesa recogida: funda oscura y una carta boca abajo. */
function coveredTable(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  rect(ctx, "#3a3048", ox + 3, oy + 4, 26, 23);
  rect(ctx, "#514468", ox + 3, oy + 4, 26, 2);
  rect(ctx, "#2a2238", ox + 9, oy + 8, 1, 19);
  rect(ctx, "#2a2238", ox + 16, oy + 7, 1, 20);
  rect(ctx, "#2a2238", ox + 23, oy + 8, 1, 19);
  rect(ctx, "#802028", ox + 13, oy + 14, 5, 7);
  rect(ctx, "#d09050", ox + 14, oy + 15, 3, 5);
  rect(ctx, "#802028", ox + 15, oy + 17, 1, 1);
}

function drawPiece(ctx: CanvasRenderingContext2D, x: number, y: number) {
  PIECE.forEach((line, dy) => {
    let dx = 0;
    while (dx < line.length) {
      const color = PIECE_COLORS[line[dx] ?? ""];
      if (!color) {
        dx++;
        continue;
      }
      let run = 1;
      while (PIECE_COLORS[line[dx + run] ?? ""] === color) run++;
      rect(ctx, color, x + dx, y + dy, run, 1);
      dx += run;
    }
  });
}

/** Vitrina con la pieza recuperada de la Máquina del Bump. */
function vitrine(ctx: CanvasRenderingContext2D, ox: number, oy: number, t: number, still: boolean) {
  // Mueble de caoba sobre el tablero.
  rect(ctx, "#201810", ox + 4, oy + 19, 24, 13);
  rect(ctx, "#603018", ox + 5, oy + 20, 22, 11);
  rect(ctx, "#985830", ox + 7, oy + 22, 18, 7);
  rect(ctx, "#d09050", ox + 5, oy + 20, 22, 1);
  rect(ctx, "#201810", ox + 15, oy + 24, 2, 2);
  rect(ctx, "#d09050", ox + 12, oy + 25, 8, 1);
  // urna de cristal.
  rect(ctx, "#f8f0d8", ox + 6, oy + 1, 20, 1);
  rect(ctx, "#d09050", ox + 6, oy + 2, 20, 1);
  rect(ctx, "#d09050", ox + 6, oy + 18, 20, 1);
  rect(ctx, "#305888", ox + 6, oy + 2, 2, 16);
  rect(ctx, "#305888", ox + 24, oy + 2, 2, 16);
  rect(ctx, "#68a0d0", ox + 7, oy + 3, 1, 13);
  rect(ctx, "#68a0d0", ox + 24, oy + 3, 1, 13);
  rect(ctx, "rgba(16,24,40,0.35)", ox + 9, oy + 3, 14, 15);
  rect(ctx, "#f8f0d8", ox + 11, oy + 5, 1, 4);
  rect(ctx, "#e8d0a0", ox + 12, oy + 4, 1, 3);
  rect(ctx, "#68a0d0", ox + 21, oy + 12, 1, 3);
  // cojín de terciopelo y pieza dorada.
  rect(ctx, "#802028", ox + 10, oy + 14, 14, 4);
  rect(ctx, "#c84030", ox + 10, oy + 14, 14, 1);
  rect(ctx, "#603018", ox + 10, oy + 17, 14, 1);
  const bob = still ? 0 : Math.floor(t * 3) % 2 === 0 ? 0 : -1;
  const gx = ox + 12;
  const gy = oy + 6 + bob;
  rect(ctx, "rgba(255,216,120,0.22)", gx - 2, gy - 1, 13, 9);
  drawPiece(ctx, gx, gy);
  // destello del cristal.
  const spark = [
    [ox + 21, oy + 8],
    [ox + 11, oy + 12],
    [ox + 20, oy + 5],
    [ox + 13, oy + 7],
  ] as const;
  const pick = spark[still ? 0 : Math.floor(t * 2) % spark.length] ?? spark[0];
  if (pick) {
    rect(ctx, "#f8f0d8", pick[0] - 1, pick[1], 3, 1);
    rect(ctx, "#f8f0d8", pick[0], pick[1] - 1, 1, 3);
    rect(ctx, "#ffe080", pick[0], pick[1], 1, 1);
  }
}

/** Vela encendida: halo cálido y ascuas que suben. */
function litCandle(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  t: number,
  still: boolean,
  seed: number,
) {
  const frame = still ? 0 : Math.floor(t * 5 + seed) % 3;
  const glow = [
    [1, 4, "#f8c060"],
    [14, 4, "#f8c060"],
    [4, 1, "#f8d878"],
    [11, 1, "#f8d878"],
    [7, 0, "#f8d878"],
  ] as const;
  glow.forEach(([dx, dy, color], i) => {
    const jitter = still || i === 4 ? 0 : ((frame + i) % 3) - 1;
    rect(ctx, color, ox + dx + jitter, oy + dy, 1, 1);
  });
  const rise = still ? 0 : frame;
  rect(ctx, "#f8f0d8", ox + 6 + (still ? 0 : frame), oy - 4 - rise * 2, 1, 2);
  rect(ctx, "#d09050", ox + 9 - (still ? 0 : frame), oy - 3 - ((rise + 1) % 3) * 2, 1, 1);
}

/** Vela apagada: mecha con ceniza y humo que se deshace. */
function snuffedCandle(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  t: number,
  still: boolean,
  seed: number,
) {
  const drift = still ? 0 : Math.floor(t * 4 + seed) % 3;
  rect(ctx, "#201810", ox + 5, oy + 2, 2, 1);
  rect(ctx, "#201810", ox + 11, oy + 2, 2, 1);
  rect(ctx, "#786040", ox + 8, oy + 2, 2, 1);
  const smoke = [
    [5, -1, 2, "#a098c0"],
    [8, -4, 1, "#d8d0e8"],
    [6, -7, 2, "#8878a8"],
    [9, -10, 1, "#d8d0e8"],
    [7, -13, 1, "#a098c0"],
  ] as const;
  smoke.forEach(([dx, dy, w, color], i) => {
    const wiggle = still ? 0 : ((drift + i) % 3) - 1;
    const lift = still ? 0 : drift * 2;
    rect(ctx, color, ox + dx + wiggle, oy + dy - lift, w, 1);
  });
}

/**
 * Dibuja los motivos de la Mansión de Mafia en coordenadas del mundo, bajo los actores.
 * Antes del Banhammer: mesas de partida y velas encendidas. Después: vitrina con la
 * pieza recuperada, mesas recogidas y velas apagadas. Con movimiento reducido no anima.
 */
export function drawMafia(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  s: GameState,
  cx: number,
  cy: number,
  t: number,
) {
  if (map.id !== "mafia") return;
  if (!onScreen(0, 0, 320, 256, cx, cy)) return;
  const cleared = flag(s, "oro-boss") > 0;
  const still = s.settings.reducedMotion;
  const paint = (color: string, x: number, y: number, w: number, h: number) => {
    if (onScreen(x, y, w, h, cx, cy)) rect(ctx, color, x - cx, y - cy, w, h);
  };
  mansion(paint, cleared, still ? 0 : Math.floor(t * 5) % 3);
  const list = tables(map);
  const showcase = cleared ? displayTable(map, list) : null;
  list.forEach((table, i) => {
    const wx = table.x * TILE;
    const wy = table.y * TILE;
    if (!onScreen(wx, wy, table.w * TILE, table.h * TILE, cx, cy)) return;
    const ox = wx - cx;
    const oy = wy - cy;
    if (!cleared) tableSetup(ctx, ox, oy, table.x + table.y + i);
    else if (showcase && table.x === showcase.x && table.y === showcase.y) {
      vitrine(ctx, ox, oy, t, still);
    } else coveredTable(ctx, ox, oy);
  });
  const proof = map.npcs.find((n) => n.id === "papeletas-125");
  if (!cleared && proof) ballots(paint, proof.x * TILE, proof.y * TILE);
  candles(map).forEach((candle, i) => {
    const wx = candle.x * TILE;
    const wy = candle.y * TILE;
    if (!onScreen(wx, wy - 18, TILE, 34, cx, cy)) return;
    const ox = wx - cx;
    const oy = wy - cy;
    const seed = i + candle.x * 3 + candle.y;
    if (cleared) snuffedCandle(ctx, ox, oy, t, still, seed);
    else litCandle(ctx, ox, oy, t, still, seed);
  });
}

/**
 * Presentación de Banhammer en el telón del combate de la Mansión: la sombra del martillo
 * cae desde arriba, la vitrina reacciona con un reflejo granate y una grieta, y las
 * papeletas marcadas caen hacia la urna. `intro` es el reloj de la intro del combate;
 * con movimiento reducido se dibuja directamente el estado final, sin animar.
 */
export function drawBanhammerBackdrop(ctx: CanvasRenderingContext2D, s: GameState, intro: number) {
  const still = s.settings.reducedMotion;
  const k = still ? 1 : Math.max(0, Math.min(1, intro / 0.5));
  const drop = 1 - (1 - k) * (1 - k);
  const shadow = "rgba(16,10,6,0.62)";
  const rimColor = "rgba(128,32,40,0.72)";

  // Sombra del martillo: filo granate y silueta oscura descendiendo sobre la sala.
  const hammerY = still ? 0 : -Math.round((1 - drop) * 34);
  rect(ctx, rimColor, 12, 36 + hammerY, 12, 34);
  rect(ctx, rimColor, 76, 36 + hammerY, 12, 34);
  rect(ctx, rimColor, 18, 40 + hammerY, 64, 26);
  rect(ctx, rimColor, 42, 62 + hammerY, 16, 72);
  rect(ctx, rimColor, 38, 126 + hammerY, 24, 12);
  rect(ctx, shadow, 14, 38 + hammerY, 8, 30);
  rect(ctx, shadow, 78, 38 + hammerY, 8, 30);
  rect(ctx, shadow, 20, 42 + hammerY, 60, 22);
  rect(ctx, shadow, 44, 64 + hammerY, 12, 68);
  rect(ctx, shadow, 40, 128 + hammerY, 20, 8);
  rect(ctx, rimColor, 26, 50 + hammerY, 48, 2);
  rect(ctx, rimColor, 44, 82 + hammerY, 12, 2);
  rect(ctx, rimColor, 44, 104 + hammerY, 12, 2);

  // Vitrina: el cristal devuelve el reflejo del martillo y se agrieta con su caída.
  rect(ctx, "#201810", 128, 86, 36, 10);
  rect(ctx, "#603018", 129, 87, 34, 8);
  rect(ctx, "#985830", 131, 89, 30, 4);
  rect(ctx, "#d09050", 128, 86, 36, 1);
  rect(ctx, "#f8f0d8", 132, 38, 28, 1);
  rect(ctx, "#d09050", 132, 39, 28, 1);
  rect(ctx, "#d09050", 131, 40, 30, 2);
  rect(ctx, "#d09050", 131, 82, 30, 2);
  rect(ctx, "#305888", 131, 42, 2, 40);
  rect(ctx, "#305888", 159, 42, 2, 40);
  rect(ctx, "rgba(16,24,40,0.35)", 133, 42, 26, 40);
  rect(ctx, "#68a0d0", 134, 44, 1, 10);
  rect(ctx, "#68a0d0", 157, 64, 1, 10);
  rect(ctx, "#802028", 137, 76, 18, 6);
  rect(ctx, "#c84030", 137, 76, 18, 1);
  rect(ctx, "#603018", 137, 81, 18, 1);
  const bob = still || k >= 1 ? 0 : Math.floor(k * 16) % 2 === 0 ? 0 : -1;
  const gx = 142;
  const gy = 56 + bob;
  rect(ctx, "rgba(255,216,120,0.22)", gx - 2, gy - 1, 13, 9);
  drawPiece(ctx, gx, gy);
  const glintY = 45 + Math.round((still ? 1 : k) * 20);
  rect(ctx, "#f8f0d8", 135, glintY, 1, 4);
  rect(ctx, "#c84030", 136, glintY + 1, 1, 2);
  if (still || k >= 0.55) {
    rect(ctx, "#f8f0d8", 152, 45, 1, 5);
    rect(ctx, "#f8f0d8", 150, 49, 3, 1);
    rect(ctx, "#68a0d0", 153, 50, 3, 1);
    rect(ctx, "#f8f0d8", 155, 51, 2, 1);
  }

  // Votación: papeletas marcadas cayendo hacia la urna de caoba.
  const cardFall = still ? 0 : -Math.round((1 - drop) * 8);
  const sway = still ? 0 : Math.floor(k * 12) % 2 === 0 ? 0 : 1;
  card(ctx, 184 + sway, 42 + cardFall, "red");
  card(ctx, 193 - sway, 46 + cardFall, "black");
  card(ctx, 201 + sway, 38 + cardFall, "red");
  rect(ctx, "#201810", 208, 54, 36, 20);
  rect(ctx, "#603018", 209, 55, 34, 18);
  rect(ctx, "#985830", 209, 55, 34, 3);
  rect(ctx, "#d09050", 209, 58, 34, 1);
  rect(ctx, "#201810", 215, 60, 16, 2);
  rect(ctx, "#f8f0d8", 219, 61, 8, 6);
  rect(ctx, "#c84030", 221, 62, 4, 1);
  rect(ctx, "#c84030", 222, 61, 2, 4);
  rect(ctx, "#201810", 208, 72, 36, 2);
}
