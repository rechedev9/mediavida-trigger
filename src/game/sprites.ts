import { getImage, getSheet, type Sheet } from "../engine/assets";
import { drawFrame, tagFrame } from "../engine/gfx";
import { drawActorRim, type ActorLight } from "./lan-reflection";
import { faceRow, type FaceExpression } from "./script-api";

export type ActorDraw = {
  sheet: string;
  tag: string;
  t: number;
  /** Pixels travelled; when set, walk tags advance by distance instead of `t`. */
  distance?: number;
  /** Field only: show the second idle frame (brief rest gesture). Absent keeps frame 0. */
  idleGesture?: boolean;
  x: number;
  y: number;
  flip?: boolean;
  alpha?: number;
  /** LAN only: reflejo de los CRT activos sobre el borde que mira a la luz. */
  light?: ActorLight;
  loop?: boolean;
  /** Placeholder color and size while the sprite is missing. */
  color: string;
  size?: [number, number];
};

const FALLBACK_TAG: Record<string, string> = {
  "walk-down": "idle-down",
  "walk-up": "idle-up",
  "walk-side": "idle-side",
  "idle-up": "idle-down",
  "idle-side": "idle-down",
  attack: "idle-side",
  cast: "idle-side",
  hurt: "idle-side",
  weary: "idle-side",
  recover: "idle-side",
  victory: "idle-down",
  ko: "idle-down",
};

/** Match the ATB warning colour. Tactical impacts report damage as positive. */
export function partyPose(
  unit: { hp: number; maxHp: number },
  view: "side" | "down",
  damage = 0,
): string {
  if (unit.hp <= 0) return "ko";
  const suffix = view === "down" ? "-down" : "";
  if (damage > 0) return `hurt${suffix}`;
  if (damage < 0) return `recover${suffix}`;
  if (unit.hp < unit.maxHp / 4) return `weary${suffix}`;
  return `idle-${view}`;
}

/** Pixels covered by one full walk cycle (2.5 tiles): 72 px/s keeps the original 560 ms cadence. */
export const WALK_CYCLE_DISTANCE = 40;

/** Rest gestures: brief idle frame pulses, staggered per party sheet so a group never syncs. */
export const IDLE_GESTURE_PERIOD = 7.2;
export const IDLE_GESTURE_DURATION = 0.8;
export const IDLE_GESTURE_OFFSETS: Readonly<Record<string, number>> = {
  "chars/novato": 0,
  "chars/stiles": 1,
  "chars/tute07011988": 2.05,
  "chars/don_verde": 3.1,
  "chars/cryoned": 4.15,
  "chars/mystee": 5.2,
  "chars/xboss": 6.25,
};

function actorFrame(
  sheet: Sheet,
  tag: string,
  a: { sheet: string; idleGesture?: boolean; loop?: boolean },
  t: number,
): number {
  const range = sheet.tags.get(tag);
  if (range === undefined) return 0;
  // Gesture sheets always rest on their neutral frame unless the field enables the brief pulse;
  // battle/ending poses and reduced motion stay on frame 0.
  if (tag.startsWith("idle-") && IDLE_GESTURE_OFFSETS[a.sheet] !== undefined) {
    if (range.to > range.from && a.idleGesture === true) return range.from + 1;
    return range.from;
  }
  return tagFrame(sheet, tag, t, a.loop ?? true);
}

export type ActorPoseInput = {
  sheet: string;
  tag: string;
  t: number;
  distance?: number;
  idleGesture?: boolean;
  loop?: boolean;
};

/** Resuelve hoja y fotograma con los mismos reemplazos que drawActor. */
export function resolveActorFrame(a: ActorPoseInput): { sheet: Sheet; frame: number } | null {
  const sheet = getSheet(a.sheet);
  if (!sheet) return null;
  let tag = a.tag;
  while (!sheet.tags.has(tag) && FALLBACK_TAG[tag]) tag = FALLBACK_TAG[tag] ?? "idle-down";
  let t = a.t;
  const walk = sheet.tags.get(tag);
  if (a.distance !== undefined && tag.startsWith("walk-") && walk) {
    let cycle = 0;
    for (let i = walk.from; i <= walk.to; i++) cycle += sheet.durations[i] ?? 0.1;
    t = ((a.distance / WALK_CYCLE_DISTANCE) % 1) * cycle;
  }
  const frame = actorFrame(sheet, tag, a, t);
  return { sheet, frame };
}

export function drawActor(ctx: CanvasRenderingContext2D, a: ActorDraw): void {
  const pose = resolveActorFrame(a);
  if (!pose) {
    drawPlaceholder(ctx, a);
    return;
  }
  const { sheet, frame } = pose;
  drawFrame(ctx, sheet, {
    x: a.x,
    y: a.y,
    frame,
    ...(a.flip ? { flip: true } : {}),
    ...(a.alpha !== undefined ? { alpha: a.alpha } : {}),
  });
  if (a.light) {
    drawActorRim(ctx, sheet, frame, {
      x: a.x,
      y: a.y,
      ...(a.flip ? { flip: true } : {}),
      ...(a.alpha !== undefined ? { alpha: a.alpha } : {}),
      light: a.light,
    });
  }
}

/** A flat oval under the feet; drawn before every actor so it never covers one. */
export function drawShadow(
  ctx: CanvasRenderingContext2D,
  o: { x: number; y: number; w: number },
): void {
  const x = Math.round(o.x - o.w / 2);
  const y = Math.round(o.y);
  ctx.fillStyle = "rgba(16, 8, 24, 0.3)";
  ctx.fillRect(x + 2, y - 3, o.w - 4, 1);
  ctx.fillRect(x, y - 2, o.w, 2);
  ctx.fillRect(x + 2, y, o.w - 4, 1);
}

function drawPlaceholder(ctx: CanvasRenderingContext2D, a: ActorDraw): void {
  const [w, h] = a.size ?? [12, 26];
  const x = Math.round(a.x - w / 2);
  const ko = a.tag === "ko";
  const y = Math.round(a.y - (ko ? w : h));
  ctx.globalAlpha = a.alpha ?? 1;
  ctx.fillStyle = "#181010";
  if (ko) ctx.fillRect(x - 6, y, h, w);
  else ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = a.color;
  if (ko) ctx.fillRect(x - 5, y + 1, h - 2, w - 2);
  else ctx.fillRect(x, y, w, h);
  if (!ko) {
    ctx.fillStyle = "#f8d8b0";
    ctx.fillRect(x + 2, y + 2, w - 4, Math.min(8, h / 3));
  }
  ctx.globalAlpha = 1;
}

export function drawFace(
  ctx: CanvasRenderingContext2D,
  o: { id: string; x: number; y: number; color: string; h?: number; expression?: FaceExpression },
): void {
  const img = getImage(`faces/${o.id}`);
  const h = o.h ?? 32;
  if (img) {
    // Faces without variants or an unexported atlas fall back to the neutral top frame.
    const rows = Math.max(1, Math.floor(img.height / 32));
    const wanted = faceRow(o.expression);
    const frame = wanted < rows ? wanted : 0;
    // A shorter face keeps the middle rows, so eyes and mouth stay in view.
    const sy = frame * 32 + Math.floor((32 - h) / 2);
    ctx.drawImage(img, 0, sy, 32, h, o.x, o.y, 32, h);
    return;
  }
  ctx.fillStyle = "#181010";
  ctx.fillRect(o.x, o.y, 32, h);
  ctx.fillStyle = o.color;
  ctx.fillRect(o.x + 1, o.y + 1, 30, h - 2);
  ctx.fillStyle = "#f8d8b0";
  ctx.fillRect(o.x + 8, o.y + 6, 16, 16);
}

export type FxDraw = { id: string; t: number; x: number; y: number };

const FX_COLORS: Record<string, string> = {
  slash: "#f8f8f8",
  flame: "#f86020",
  ice: "#88d8f8",
  bolt: "#f8f060",
  shadow: "#9050d0",
  heal: "#80f090",
  buff: "#f8c040",
  portal: "#60a0f8",
  sparkle: "#f8f8c0",
  explosion: "#f89030",
};

/** Draws an effect centered at (x, y); returns false once it has finished. */
export function drawFx(ctx: CanvasRenderingContext2D, f: FxDraw): boolean {
  const sheet = getSheet(`fx/${f.id}`);
  if (sheet) {
    const tag = sheet.tags.get("play");
    const from = tag?.from ?? 0;
    const to = tag?.to ?? sheet.frames.length - 1;
    let total = 0;
    for (let i = from; i <= to; i++) total += sheet.durations[i] ?? 0.1;
    if (f.t >= total) return false;
    const frame = tagFrame(sheet, "play", f.t, false);
    drawFrame(ctx, sheet, { x: f.x, y: f.y + 16, frame });
    return true;
  }
  if (f.t >= 0.5) return false;
  const k = f.t / 0.5;
  ctx.globalAlpha = 1 - k;
  ctx.fillStyle = FX_COLORS[f.id] ?? "#ffffff";
  const r = 4 + k * 12;
  ctx.fillRect(Math.round(f.x - r), Math.round(f.y - r), Math.round(r * 2), Math.round(r * 2));
  ctx.globalAlpha = 1;
  return true;
}
