import { activeAgreements, type ThreadRoute } from "../data/timeline";
import type { GameState } from "./state";
import { tacticalCampaign } from "./tactics/campaign";

const allies = {
  "agreement:lan:boss": "gran-troll",
  "agreement:mafia:boss": "banhammer",
  "agreement:cueva:boss": "ia-suprema",
  "agreement:lan:s3": "troll",
};

export function threadAlly(state: GameState) {
  const agreement = tacticalCampaign() ? activeAgreements(state)[0] : undefined;
  return agreement && allies[agreement.flag];
}

// Nine-bit rows of the four CRT phosphors. v65 checks each pixel against drawNucleo.
const signals = {
  closed: ["#f87858", 56, 68, 68, 254, 238, 238, 254],
  open: ["#68e0b0", 254, 257, 341, 257, 206, 80, 96],
  copy: ["#f8b850", 62, 34, 250, 138, 142, 136, 248],
  trace: ["#68c8f8", 112, 136, 168, 136, 120, 6, 3],
} as const;

/** The terminal on the LAN stage, seen again among the stars. */
export function drawThread(
  ctx: CanvasRenderingContext2D,
  route: ThreadRoute,
  x: number,
  y: number,
) {
  const [light, ...rows] = signals[route];
  const ink = "#101028",
    dark = "#283050",
    steel = "#485878",
    rim = "#6888a0",
    edge = "#a0c0c8";
  function box(color: string, dx: number, dy: number, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, y + dy, w, h);
  }
  // Flared foot, drive bay and keyboard.
  box(ink, -25, 16, 50, 11);
  box(rim, -24, 17, 48, 7);
  box(dark, -23, 18, 46, 5);
  box(ink, 2, 19, 18, 3);
  box(edge, 4, 20, 12);
  box("#f88820", -20, 20, 3);
  box(ink, -22, 24, 44, 5);
  for (let i = 0; i < 3; i++) {
    box(ink, -26 - i, 26 + i * 2, 52 + i * 2, 3);
    box(steel, -25 - i, 26 + i * 2, 50 + i * 2, 2);
    for (let k = 0; k < 12; k++) box(edge, -23 + k * 4 - (i % 2), 26 + i * 2, 3);
  }
  box(rim, -27, 30, 54);
  box(edge, -10, 30, 20);
  // Moulded plastic bezel, recessed glass and power lamp.
  box(ink, -26, -23, 52, 39);
  box(ink, -24, -25, 48, 43);
  box(steel, -25, -22, 50, 37);
  box(rim, -23, -24, 46, 40);
  box(edge, -22, -24, 44, 2);
  box(edge, -25, -22, 2, 35);
  box(dark, -22, -21, 44, 33);
  box(ink, -21, -19, 42, 30);
  box(ink, -19, -20, 38, 32);
  box(edge, -19, 12, 38);
  box(light, 16, 14, 4, 2);
  for (let i = 0; i < 5; i++) box(dark, -20 + i * 3, 14, 2, 2);
  for (let i = 0; i < 4; i++) box(dark, -19, -18 + i * 2, 8 - i * 2);
  rows.forEach((bits, j) => {
    for (let i = 0; i < 9; i++) if (bits & (256 >> i)) box(light, -13 + i * 3, -15 + j * 3, 3, 3);
  });

  // The pending message: severed, multiplied, saved to disk or traced to its source.
  if (route === "copy") {
    box(ink, 8, 17, 21, 18);
    box(steel, 9, 18, 19, 16);
    box(light, 11, 18, 14, 8);
    box(ink, 12, 20, 10);
    box(ink, 12, 22, 6);
    box(edge, 13, 28, 12, 6);
    box(dark, 20, 29, 3, 5);
  } else if (route === "open") {
    for (const [left, top] of [
      [15, -31],
      [23, -20],
    ] as const) {
      box(ink, left, top, 19, 12);
      box(ink, left + 2, top + 10, 5, 5);
      box(light, left + 1, top + 1, 17, 10);
      box(light, left + 3, top + 11, 3, 2);
      for (let i = 0; i < 3; i++) box(ink, left + 4 + i * 5, top + 5, 2, 2);
    }
  } else if (route === "closed") {
    box(ink, 24, 4, 10, 5);
    box(rim, 26, 5, 7);
    for (let i = 0; i < 3; i++) box(light, 34 + (i % 2), 4 + i * 2, 2);
    box(ink, 36, 16, 5, 13);
    box(steel, 37, 17, 2, 11);
    box(ink, 34, 14, 9, 9);
    box(edge, 35, 15, 7, 6);
    for (let i = 0; i < 3; i++) box("#f88820", 36 + i * 2, 13, 1, 4);
  } else {
    for (let i = 0; i < 3; i++) {
      const dx = 27 + i * 6,
        dy = 6 - i * 10;
      if (i < 2) {
        box(ink, dx - 1, dy - 11, 3, 12);
        box(ink, dx, dy - 11, 7, 3);
        box(light, dx, dy - 10, 1, 10);
        box(light, dx, dy - 10, 6);
      }
      box(ink, dx - 3, dy - 3, 7, 7);
      box(light, dx - 2, dy - 2, 5, 5);
      box(dark, dx - 1, dy - 1, 3, 3);
    }
  }
}
