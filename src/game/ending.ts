import { playMusic } from "../audio/audio";
import { memberName, PARTY } from "../data/party";
import { endingReactions, epilogue, timeline } from "../data/timeline";
import { drawText, measureText } from "../engine/gfx";
import { wasPressed } from "../engine/input";
import type { Scene } from "../engine/scene";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { drawTile, TILE, loadTileset, type Tileset } from "../engine/tilemap";
import { game, reducedMotion } from "./game";
import { drawActor } from "./sprites";
import type { GameState } from "./state";
import { drawThread, threadAlly } from "./thread-art";

export type CreditLine = { text: string; color?: string; gap?: number; member?: string };

export type PlacedLine = { text: string; color: string | undefined; y: number; fade: number };

export function creditLines(state: GameState): CreditLine[] {
  const [title, ...lines] = epilogue(state);
  const echoes = new Set(endingReactions(state));
  return [
    { text: "MEDIAVIDA TRIGGER", color: "#f88820", gap: 24 },
    ...(title ? [{ text: title, color: "#f8c060", gap: 18 }] : []),
    ...lines.map((text, i) => ({
      text,
      gap: i === 0 ? 12 : 28,
      ...(echoes.has(text) ? { color: "#c8e8a8" } : {}),
    })),
    { text: "EL GRUPO", color: "#f8c060", gap: 14 },
    ...PARTY.filter((m) => state.members[m.id]).map((m): CreditLine => ({
      text: m.title,
      member: m.id,
      gap: 12,
    })),
    { text: "", gap: 20 },
    { text: "VETERANOS DEL FORO", color: "#f8c060", gap: 14 },
    { text: "ekeix, Zh3RoX, Kabraxis, Jastro, hda, Kaos", gap: 28 },
    { text: "Un homenaje a 27 años de Mediavida,", gap: 12 },
    { text: "1999 a 2026, y a sus foreros.", gap: 28 },
    { text: "Arte hecho con Aseprite.", gap: 12 },
    { text: "Música y sonido sintetizados.", gap: 12 },
    { text: "Juego de fans sin ánimo de lucro.", gap: 36 },
    { text: "Gracias por jugar.", color: "#f88820", gap: 60 },
    { text: "FIN", color: "#f8f8f8", gap: 0 },
  ];
}

// Credits scroll above the walking party and fade at both edges of this band.
const BAND = 184;
const END_Y = 96;

/** Distance scrolled until the last line (FIN) rests at END_Y. */
export function creditScroll(lines: readonly CreditLine[]): number {
  const advance = lines.slice(0, -1).reduce((sum, line) => sum + (line.gap ?? 12), 0);
  return advance + BAND - END_Y;
}

export function creditLayout(lines: readonly CreditLine[], scroll: number): PlacedLine[] {
  let y = BAND - scroll;
  return lines.map((line) => {
    const fade = Math.min(1, (BAND - 12 - y) / 16, (y - 4) / 16);
    const text = line.member ? `${memberName(line.member)}, ${line.text}` : line.text;
    const placed: PlacedLine = { text, color: line.color, y, fade };
    y += line.gap ?? 12;
    return placed;
  });
}

const FAREWELL_SECONDS = 5;
const SEAT_AT = 2.4;
const SEAT_BLEND = 0.3;
const SEAT_STEPS = 4;
const THREAD = "¿Jugamos mañana?";

// The farewell reuses the 2026 Plaza map crop around the K stall (13, 9) and
// the 2x2 fountain (14..15, 7..8), with the awning in the cell above the stall.
const PLAZA_VIEW = { x: 6, y: 6, top: 48 } as const;
const K_CELL = { x: 13, y: 9 } as const;

const PLAZA_INK: Record<string, string> = {
  o: "#182018",
  1: "#88c858",
  2: "#58a038",
  3: "#387828",
  a: "#d8a868",
  b: "#a87840",
  c: "#684020",
  p: "#e0d8c8",
  q: "#a8a090",
  r: "#706858",
  x: "#e86830",
  y: "#a03820",
  g: "#68b0f0",
  h: "#3068b8",
  w: "#f8f8f0",
};

const FOUNTAIN_AWNING = [
  "................",
  "................",
  "oooooooooooooooo",
  "oxxwwxxwwxxwwxxo",
  "oxxwwxxwwxxwwxxo",
  "oxxwwxxwwxxwwxxo",
  "oxxwwxxwwxxwwxxo",
  "oxxwwxxwwxxwwxxo",
  "oxxwwxxwwxxwwxxo",
  "oyyppyyppyyppyyo",
  "hhhhhhhhhhhhhhhh",
  "hgggghhhgggghhhh",
  "hgggghhhgggghhhh",
  "ogggohhhogggohhh",
  "ogggohhhogggohhh",
  "ohhhooooohhhoooo",
];

const FOUNTAIN_STALL = [
  "ococococococococ",
  "cooococooocoooco",
  "coxxocoaaoco11oc",
  "cxwxxcawaac1w11c",
  "cxxxycaaabc1113c",
  "cyyyycbbbbc3333c",
  "awwawwawwawwawwa",
  "aaaaaaaaaaaaaaaa",
  "gggggggggggggggg",
  "hghghghghghghghg",
  "hghghghghghghghg",
  "hghghghghghghghg",
  "hghghghghghghghg",
  "ghghghghghghghgh",
  "oooooooooooooooo",
  "oooooooooooooooo",
];

const FOUNTAIN_NW = [
  "qqqrpqqqqqqqrpqq",
  "qrrrrqqqqqqqrrqq",
  "rppprrqqqqqqqrrw",
  "pqqqqrrqqqqqqrpg",
  "qqqqqqrrrrrrgpqg",
  "qqqqqqrpppogooog",
  "qqqqqrpqooqppppg",
  "qqqqqrooqppqooog",
  "qqqqroqppqqoqhhg",
  "rqqqoqppqoooqqhh",
  "rrroqpqqohhhoooo",
  "pppoppqohghggopq",
  "qqoqpqohhhgghopq",
  "qqopqohhhgghhopq",
  "qoqpqohhhghhhopq",
  "qoqpqohhgghhgopq",
];

const FOUNTAIN_NE = [
  "qqqqqqrpqqqqrrrp",
  "wqqqqqrpqqqqqrrq",
  "qqqqqrpqqqqqpqrp",
  "wrrrrrpqqqqqqqrr",
  "wpppprrqqqqqqqrp",
  "wooowwrrqqqqqrpq",
  "wppppqoorrrrrrpq",
  "woooqppqooprprrq",
  "whhqoqqppqorpqrr",
  "hhqqooowppqopqqr",
  "oooohhhoqqpqoqqq",
  "qrogghhhoqpporqq",
  "qrohgghhhoqpqorq",
  "qrohhgghhhoqporq",
  "qrohhhghhhoqpqor",
  "qroghhgghhoqpqor",
];

const FOUNTAIN_SW = [
  "roqpqohhghhhgopq",
  "poqpqohhghhhgopq",
  "qoqpqohhgghhgorr",
  "qoqqqohhhghhhgoo",
  "qqoqqqohhhghhhhh",
  "qqoqqqohhhhgghhh",
  "qqqoqpqohhhhgggg",
  "qqqoqqqqohhhhhhh",
  "qrrpoqqqqooohhhh",
  "rppqqoqqqqqqoooo",
  "rrqqqqooqqqqqqqq",
  "qrpqqqqrooqqqqqq",
  "qrrqqqrrrroooooo",
  "qqrrrrppprrrrrrr",
  "qqrpppqpqrrqqrrr",
  "qrpqqqqqqqrpqqqq",
];

const FOUNTAIN_SE = [
  "qroghhhghhoqpqor",
  "qroghhhghhoqpqor",
  "rroghhgghhoqpqor",
  "ooghhhghhhoqqqor",
  "hhhhhghhhoqqqorr",
  "hhhgghhhhoqqqorr",
  "gggghhhhoqpqorrr",
  "hhhhhhhoqqqqorrq",
  "hhhhoooqqqqorrrq",
  "ooooqqqqqqorrrqq",
  "qqqqqqqqoorrrqqp",
  "qqqqqqoorrrrrrqq",
  "oooooorrrrrqprrq",
  "rrrrrrrrrqpqqqrr",
  "rrrrrrqrpqqqqqqr",
  "pqqqqqqrpqqqqqqr",
];

const FOUNTAIN_VIEW = [
  { x: 14, y: 7, grid: FOUNTAIN_NW },
  { x: 15, y: 7, grid: FOUNTAIN_NE },
  { x: 14, y: 8, grid: FOUNTAIN_SW },
  { x: 15, y: 8, grid: FOUNTAIN_SE },
] as const;

function plazaX(x: number): number {
  return (x - PLAZA_VIEW.x) * TILE;
}

function plazaY(y: number): number {
  return PLAZA_VIEW.top + (y - PLAZA_VIEW.y) * TILE;
}

/** Draws one 16x16 Plaza tile with horizontal runs so the map art stays crisp. */
function drawPlazaTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  grid: readonly string[],
) {
  for (let row = 0; row < grid.length; row++) {
    const line = grid[row] ?? "";
    let start = 0;
    for (let col = 1; col <= line.length; col++) {
      if (col < line.length && line[col] === line[start]) continue;
      const color = PLAZA_INK[line[start] ?? ""];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x + start, y + row, col - start, 1);
      }
      start = col;
    }
  }
}

function drawPlazaGround(ctx: CanvasRenderingContext2D) {
  const top = PLAZA_VIEW.top;
  // Packed dirt paths across the band, as in the map rows behind the fountain.
  ctx.fillStyle = "#d8a868";
  ctx.fillRect(0, top, SCREEN_W, 96);
  ctx.fillStyle = "#a87840";
  for (let ty = top; ty < top + 96; ty += TILE) {
    for (let tx = 0; tx < SCREEN_W; tx += TILE) {
      ctx.fillRect(tx + 2, ty + 5, 2, 1);
      ctx.fillRect(tx + 9, ty + 11, 3, 1);
      ctx.fillRect(tx + 13, ty + 2, 1, 1);
    }
  }
  ctx.fillStyle = "#e0d8c8";
  for (let ty = top; ty < top + 96; ty += TILE) {
    for (let tx = 0; tx < SCREEN_W; tx += TILE) ctx.fillRect(tx + 11, ty + 7, 1, 1);
  }

  // Grass verges on both sides of the stone square.
  ctx.fillStyle = "#58a038";
  ctx.fillRect(0, plazaY(7), 4 * TILE, 4 * TILE);
  ctx.fillRect(SCREEN_W - 2 * TILE, plazaY(7), 2 * TILE, 4 * TILE);
  ctx.fillStyle = "#387828";
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillRect(col * TILE + 4 + ((row + col) % 3) * 3, plazaY(7) + row * TILE + 6, 2, 3);
      ctx.fillRect(
        SCREEN_W - 2 * TILE + col * 8 + ((row + col) % 2) * 3,
        plazaY(7) + row * TILE + 10,
        2,
        3,
      );
    }
  }
  ctx.fillStyle = "#88c858";
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillRect(col * TILE + 10, plazaY(7) + row * TILE + 4, 1, 2);
      ctx.fillRect(SCREEN_W - 2 * TILE + col * 8 + 4, plazaY(7) + row * TILE + 5, 1, 2);
    }
  }

  // Stone paving under and around the stall and fountain (map cols 11..18, rows 6..9).
  const sx = plazaX(11);
  const sy = plazaY(6);
  const sw = 8 * TILE;
  const sh = 4 * TILE;
  ctx.fillStyle = "#a8a090";
  ctx.fillRect(sx, sy, sw, sh);
  ctx.fillStyle = "#706858";
  for (let row = 0; row < 4; row++) {
    const y = sy + row * TILE;
    ctx.fillRect(sx, y + TILE - 1, sw, 1);
    for (let col = 0; col < 8; col++) {
      const x = sx + col * TILE + (row % 2 === 0 ? 0 : 8);
      if (x < sx + sw) ctx.fillRect(x, y, 1, TILE - 1);
    }
  }
  ctx.fillStyle = "#e0d8c8";
  for (let row = 0; row < 4; row++) {
    const y = sy + row * TILE;
    for (let col = 0; col < 8; col++) {
      const x = sx + col * TILE;
      ctx.fillRect(x + (row % 2) * 4 + 2, y + 2, 3, 1);
      ctx.fillRect(x + (row % 2) * 4 + 3, y + 11, 1, 1);
    }
  }
}

function drawPlazaReply(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const bob = still ? 0 : Math.round(Math.sin(time * 5));
  const x = 149;
  const y = 104 + bob;
  ctx.fillStyle = "#182018";
  ctx.fillRect(x - 1, y - 1, 25, 15);
  ctx.fillRect(x - 3, y + 6, 3, 3);
  ctx.fillRect(x - 4, y + 9, 2, 2);
  ctx.fillStyle = "#f8f8f0";
  ctx.fillRect(x, y, 23, 13);
  ctx.fillRect(x - 2, y + 7, 2, 2);
  ctx.fillStyle = "#f88820";
  ctx.fillRect(x + 4, y + 5, 2, 3);
  ctx.fillRect(x + 10, y + 5, 2, 3);
  ctx.fillRect(x + 16, y + 5, 2, 3);
}

function drawPlaza(ctx: CanvasRenderingContext2D, time: number, message: string) {
  const center = { x: SCREEN_W / 2, align: "center" } as const;
  const still = reducedMotion();
  const t = still ? 0 : time;
  drawText(ctx, "MEDIAVIDA TRIGGER", { ...center, y: 8, color: "#f88820" });
  drawText(ctx, "La Plaza del Pueblo / 2026", { ...center, y: 24 });

  drawPlazaGround(ctx);

  // K stall (13, 9): orange/white awning, blue-striped counter, next to the fountain.
  const kx = plazaX(K_CELL.x);
  const ky = plazaY(K_CELL.y);
  drawPlazaTile(ctx, kx, ky - TILE, FOUNTAIN_AWNING);
  drawPlazaTile(ctx, kx, ky, FOUNTAIN_STALL);
  for (const part of FOUNTAIN_VIEW) {
    drawPlazaTile(ctx, plazaX(part.x), plazaY(part.y), part.grid);
  }

  // Two glass droplets fall into the basin, frozen when reduced motion is on.
  const drop = Math.floor((t * 32) % 18);
  ctx.fillStyle = "#68b0f0";
  ctx.fillRect(plazaX(14) + 9, plazaY(7) + 4 + drop, 2, 4);
  ctx.fillRect(plazaX(15) + 4, plazaY(7) + 6 + ((drop + 7) % 18), 2, 4);

  drawActor(ctx, {
    sheet: "chars/novato",
    tag: message ? "victory" : "idle-up",
    t,
    x: center.x,
    y: 139,
    color: "#f88820",
  });
  if (message) drawPlazaReply(ctx, time, still);

  drawText(ctx, "Nuevo hilo / 1 usuario conectado", { ...center, y: 152, color: "#f8c060" });
  drawText(ctx, message, { x: 32, y: 174 });
  if (still || time % 1 < 0.6) {
    ctx.fillStyle = "#f88820";
    ctx.fillRect(33 + measureText(message), 174, 2, 11);
  }
  drawText(ctx, message ? "Z: Dejar abierto    X: Omitir" : "Z: Escribir    X: Omitir", {
    ...center,
    y: 202,
    color: "#a8a8c8",
  });
}

// Armrests stay on both states and the backrest edges frame the seated player,
// so the chair reads as the same piece while it changes over the tile art.
function drawSeatFrame(ctx: CanvasRenderingContext2D, occupied: boolean) {
  ctx.fillStyle = "#100818";
  ctx.fillRect(2, 6, 1, 1);
  ctx.fillRect(13, 6, 1, 1);
  ctx.fillStyle = "#f88820";
  ctx.fillRect(3, 6, 1, 1);
  ctx.fillRect(2, 7, 2, 1);
  ctx.fillStyle = "#a84810";
  ctx.fillRect(12, 6, 1, 1);
  ctx.fillRect(12, 7, 2, 1);
  if (!occupied) return;
  ctx.fillStyle = "#f0f0f8";
  ctx.fillRect(5, 2, 1, 1);
  ctx.fillStyle = "#58e8a8";
  ctx.fillRect(5, 3, 1, 4);
  ctx.fillStyle = "#208860";
  ctx.fillRect(10, 2, 1, 5);
}

/** Stepped reveal of the seated state over the empty chair, or 1 when settled. */
function seatBlend(time: number, still: boolean): number {
  if (still) return 1;
  const progress = (time - SEAT_AT) / SEAT_BLEND;
  if (progress >= 1) return 1;
  return Math.min(1, Math.floor(progress * SEAT_STEPS + 1) / SEAT_STEPS);
}

function drawFallbackChair(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#484868";
  ctx.fillRect(4, 17, 8, 10);
  ctx.fillRect(7, 27, 2, 3);
  ctx.fillRect(3, 30, 10, 1);
}

function drawHeadphones(ctx: CanvasRenderingContext2D) {
  // Headphones over the original chair on older exports.
  ctx.fillStyle = "#281830";
  ctx.fillRect(4, 16, 8, 7);
  ctx.fillStyle = "#f8c060";
  ctx.fillRect(5, 16, 6, 1);
  ctx.fillRect(3, 17, 2, 5);
  ctx.fillRect(11, 17, 2, 5);
}

function drawFarewell(
  ctx: CanvasRenderingContext2D,
  lan: Tileset | undefined,
  time: number,
  still: boolean,
) {
  const occupied = time >= SEAT_AT;
  const center = { x: SCREEN_W / 2, align: "center" } as const;
  const alpha = Math.min(1, (FAREWELL_SECONDS - time) / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  drawText(ctx, "LAN 2005 / PC 07", { ...center, y: 16, color: "#f8c060" });
  drawText(ctx, occupied ? "Mystee: Justo a tiempo." : "Lagvos: ¿Llego tarde?", {
    ...center,
    y: 176,
  });
  drawText(ctx, "Z / X: Omitir", { ...center, y: 204, color: "#a8a8c8" });

  // Close-up of the last seat. Keep the same framing while the LAN sheet loads.
  ctx.translate(center.x - 2 * TILE, 40);
  ctx.scale(4, 4);
  const tile = (name: string, y: number) => {
    if (!lan?.image || !lan.tiles.has(name)) return false;
    drawTile(ctx, lan, { name, x: 0, y, time, solid: false });
    return true;
  };
  if (!tile("desk-pc-linked", 0) && !tile("desk-pc", 0)) {
    ctx.fillStyle = "#484868";
    ctx.fillRect(2, 0, 12, 9);
    ctx.fillRect(0, 10, 16, 5);
    ctx.fillStyle = "#80ffd0";
    ctx.fillRect(3, 1, 10, 6);
  }
  const hasLast = !!lan?.image && lan.tiles.has("chair-last");
  const hasOccupied = !!lan?.image && lan.tiles.has("chair-occupied");
  const drawEmptyChair = () => {
    if (hasLast) {
      tile("chair-last", TILE);
      drawSeatFrame(ctx, false);
    } else if (!tile("chair", TILE)) drawFallbackChair(ctx);
  };
  if (!occupied) {
    drawEmptyChair();
  } else if (!hasOccupied) {
    drawEmptyChair();
    drawHeadphones(ctx);
  } else {
    // Redraw the empty chair under a short stepped blend drawn over its tile.
    const blend = seatBlend(time, still);
    if (blend < 1) {
      if (hasLast) tile("chair-last", TILE);
      else if (!tile("chair", TILE)) drawFallbackChair(ctx);
      ctx.globalAlpha = alpha * blend;
      tile("chair-occupied", TILE);
      ctx.globalAlpha = alpha;
    } else {
      tile("chair-occupied", TILE);
    }
    drawSeatFrame(ctx, true);
  }
  ctx.restore();
}

export class EndingScene implements Scene {
  readonly transparent = false;
  private t = 0;
  private plazaUntil = 0;
  private message = "";
  private lan?: Tileset;
  private party = PARTY.filter((m) => game.state.members[m.id]);
  private lines = creditLines(game.state);
  private route = timeline(game.state);
  private ally = threadAlly(game.state);
  private endScroll = creditScroll(this.lines);

  onEnter(): void {
    playMusic("ending");
    const ending = epilogue(game.state)[0];
    if (ending === "El último usuario") this.plazaUntil = FAREWELL_SECONDS;
    if (ending !== "Una silla más") return;
    // The credits clock starts at zero, even when skipping the farewell.
    this.t = -FAREWELL_SECONDS;
    void loadTileset("lan").then(
      (lan) => {
        this.lan = lan;
      },
      () => {
        /* Keep the fallback if the LAN cannot be loaded from the Core. */
      },
    );
  }

  update(dt: number): void {
    if (this.plazaUntil && this.t < this.plazaUntil) {
      const confirm = wasPressed("confirm");
      if (wasPressed("cancel") || (this.message && confirm)) {
        this.plazaUntil = this.t;
        return;
      }
      if (confirm || this.t + dt >= 3) this.message = THREAD;
    }
    if (this.t < 0 && (wasPressed("confirm") || wasPressed("cancel"))) {
      this.t = 0;
      return;
    }
    this.t += dt;
    if (this.t < 0) return;
    const done = this.scroll() >= this.endScroll;
    if ((done && wasPressed("confirm")) || this.t > 120) game.hooks.title();
  }

  private scroll(): number {
    // Keep FIN on schedule and the timeout measured from entering the Plaza.
    const duration = this.endScroll / 14 - this.plazaUntil;
    return Math.min(1, (this.t - this.plazaUntil) / duration) * this.endScroll;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#080818";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (this.t < 0) return drawFarewell(ctx, this.lan, this.t + FAREWELL_SECONDS, reducedMotion());
    if (this.t < this.plazaUntil) return drawPlaza(ctx, this.t, this.message);
    for (let i = 0; i < 40; i++) {
      const x = (i * 73) % SCREEN_W;
      const y = (i * 41 + this.t * (4 + (i % 3) * 3)) % SCREEN_H;
      ctx.fillStyle = i % 4 === 0 ? "#f88820" : "#484868";
      ctx.fillRect(x, y, 1, 1);
    }
    const scroll = this.scroll();
    // Leave the stage before the first line reaches the tallest ally (80 px).
    if (this.route && scroll < BAND - 88) {
      ctx.globalAlpha = reducedMotion() ? 1 : Math.min(1, (BAND - 88 - scroll) / 16);
      drawThread(ctx, this.route, this.ally ? 82 : 128, 48);
      if (this.ally)
        drawActor(ctx, {
          sheet: `enemies/${this.ally}`,
          tag: "idle",
          t: reducedMotion() ? 0 : this.t,
          x: 174,
          y: 84,
          color: "#c8e8a8",
        });
      ctx.globalAlpha = 1;
    }
    for (const line of creditLayout(this.lines, scroll)) {
      if (line.fade <= 0) continue;
      ctx.globalAlpha = line.fade;
      drawText(ctx, line.text, {
        x: SCREEN_W / 2,
        y: line.y,
        align: "center",
        color: line.color ?? "#d8d0e0",
      });
      ctx.globalAlpha = 1;
    }
    this.party.forEach((m, i) => {
      const x = SCREEN_W / 2 + (i - (this.party.length - 1) / 2) * 32;
      drawActor(ctx, {
        sheet: `chars/${m.id}`,
        tag: "walk-side",
        t: this.t + i * 0.1,
        x,
        y: SCREEN_H - 6,
        flip: true,
        color: m.color,
      });
    });
  }
}
