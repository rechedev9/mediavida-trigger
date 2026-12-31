import type { FaceExpression } from "./script-api";
import type { GameState } from "./state";
import { LIE_FLAG, LIE_TOLD } from "./tactics/lie";

export type StageActor = {
  sheet: string;
  id: string;
  x: number;
  y: number;
  t: number;
  moving: boolean;
};
type Cue = { face: string | null; expression: FaceExpression };

// The terminal only gives Mystee a line on the repaired trace route, after accepting.
export function farewell(state: GameState, face: string | null): boolean {
  return (
    face === "mystee" &&
    state.map === "nucleo" &&
    state.flags.timeline === 4 &&
    !!state.flags.repaired
  );
}

/** Work exclusively on the field's throwaway draw list. The last entry is the player. */
export function stageSpeaker<T extends StageActor>(actors: T[], state: GameState, cue: Cue) {
  const player = actors.at(-1);
  if (!player || !cue.face) return null;
  const sheet = `chars/${cue.face}`;
  const index = actors.findIndex((a) => a.sheet === sheet);
  const original = actors[index];
  const happy = cue.expression === "alegria";
  let tag: string;
  let mark: { x: number; y: number } | undefined;
  if (state.map === "plaza" && cue.face === "tute07011988" && cue.expression !== "neutral") {
    if (!original || original.moving || state.flags.tute) return null;
    tag = happy ? "victory" : "weary-down";
  } else if (
    state.map === "oro" &&
    cue.face === "npc-jastro" &&
    (state.flags[LIE_FLAG] === LIE_TOLD || cue.expression !== "neutral")
  ) {
    // At the southern entrance the desk is offscreen. The closed route even removes it.
    if (state.y >= 16 || !original) mark = { x: 14 * 16 + 8, y: 14 * 16 };
    tag = happy ? "victory" : cue.expression === "preocupacion" ? "cast" : "idle-down";
  } else if (farewell(state, cue.face) && happy) {
    // Step out from the party onto the aisle above the terminal, including from reserve.
    mark = { x: 4 * 16 + 8, y: 8 * 16 };
    tag = "victory";
  } else return null;
  const actor = { ...(original ?? player), ...mark, id: cue.face, sheet, moving: false, t: 0 };
  if (index < 0) actors.push(actor);
  else actors[index] = actor;
  return { actor, tag, flip: false };
}

// Jastro has a single 32×32 NPC portrait. Leave the frames of his glasses untouched.
export function drawJastro(
  ctx: CanvasRenderingContext2D,
  expression: FaceExpression,
  x: number,
  y: number,
) {
  if (expression === "neutral") return;
  const smile = expression === "alegria";
  ctx.fillStyle = "#f8d0b0";
  ctx.fillRect(x + 12, y + 22, 8, 3);
  ctx.fillStyle = "#101020";
  for (const left of [8, 18]) {
    if (smile) {
      ctx.fillStyle = "#f8f8f8";
      ctx.fillRect(x + left, y + 16, 6, 3);
      ctx.fillStyle = "#101020";
      ctx.fillRect(x + left + 1, y + 17, 3, 1);
      ctx.fillRect(x + left, y + 18, 1, 1);
      ctx.fillRect(x + left + 4, y + 18, 1, 1);
    } else {
      ctx.fillRect(x + left, y + 15, 6, 1);
      ctx.fillRect(x + left + (left === 8 ? 4 : 0), y + 14, 2, 1);
    }
  }
  ctx.fillRect(x + 13, y + (smile ? 24 : 22), 6, 1);
  for (const edge of [12, 19]) ctx.fillRect(x + edge, y + (smile ? 22 : 23), 1, 2);
}
