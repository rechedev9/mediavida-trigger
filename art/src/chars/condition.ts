import type { Grid, Point } from "../types";

// Foreground sleeves, drawn over the resting outfit. Coordinates are relative
// to the top of the frame; each companion braces and lifts a different hand.
const brace = [".oooooo.", "oklaabco", "olmabbco", ".ooccco.", "...ooo.."];
const hang = [".ooo.", "oabco", "oabco", "obbco", "occbo", "oklo.", "olmo.", ".oo.."];
const guard = [".oo...", "oklo..", "olmoo.", ".oabco", ".oabco", "..obco", "...oo."];
const lift = [".oo..", "okko.", "olmo.", "oabco", "oabco", ".obco", ".obco", "..ooo"];
const glint = [".w.", "wgw", ".w."];
const drop = [".w.", ".w.", "wgg", ".g."];

type Arm = readonly [Grid, number, number, boolean?];
type Stance = Record<"weary" | "hurt" | "recover", Arm>;
export const STANCES: Readonly<Record<string, Stance>> = {
  novato: { weary: [brace, 4, 21], hurt: [guard, 2, 15], recover: [lift, 0, 13] },
  stiles: { weary: [hang, 9, 20], hurt: [brace, 3, 17], recover: [guard, 3, 12] },
  tute07011988: {
    weary: [brace, 3, 20, true],
    hurt: [guard, 9, 15, true],
    recover: [lift, 11, 12, true],
  },
  don_verde: { weary: [hang, 2, 20, true], hurt: [guard, 4, 14], recover: [brace, 4, 16] },
  cryoned: { weary: [brace, 5, 20], hurt: [brace, 5, 18, true], recover: [guard, 10, 13, true] },
  mystee: { weary: [hang, 8, 19], hurt: [guard, 9, 13, true], recover: [lift, 10, 10, true] },
  xboss: { weary: [brace, 2, 21, true], hurt: [guard, 1, 13], recover: [lift, 1, 11] },
};

// Remove the resting hand before painting its replacement in the foreground.
export function conditionBody(base: Grid, view: "side" | "down", arm: Arm): Grid {
  const torso = [...base];
  if (view === "side") {
    torso.splice(7, 2, "....oabbbbco....", "....occcccco....");
  } else if (arm[1] + (arm[0][0]?.length ?? 0) / 2 < 8) {
    torso.splice(
      4,
      5,
      "....oabbbbcbco..",
      "....oabbbbcbco..",
      "....oabbbbcbco..",
      "....oabbbbcklo..",
      "....occcccclmo..",
    );
  } else {
    torso.splice(
      4,
      5,
      "..oabcbbbbco....",
      "..oabcabbbco....",
      "..oabcbbbbco....",
      "..oklcbbbbco....",
      "..olmcccccco....",
    );
  }
  return torso;
}

export function conditionArt(stance: Stance, state: keyof Stance, shrink: number) {
  const [grid, x, y, mirror] = stance[state];
  const parts: { grid: Grid; at: Point }[] = [
    {
      grid: mirror ? grid.map((row) => row.split("").toReversed().join("")) : grid,
      at: [x, y + shrink],
    },
  ];
  if (state === "weary") parts.push({ grid: drop, at: [13, 11 + shrink] });
  if (state === "recover") parts.push({ grid: glint, at: [x < 7 ? 1 : 12, 6 + shrink] });
  return parts;
}
