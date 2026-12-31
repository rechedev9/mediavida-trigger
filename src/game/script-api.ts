import type { MusicId, SfxId } from "../audio/audio";
import type { ThreadRoute } from "../data/timeline";
import type { Dir } from "../data/types";
import type { GameState } from "./state";

export type Encounter = {
  /** Enemy ids; the battle lays them out in a formation. */
  enemies: string[];
  boss?: boolean;
  music?: MusicId;
  /** Boss fights cannot be fled. */
  canRun?: boolean;
};

/** Portrait expressions, in vertical atlas order; `neutral` is always the fallback. */
export const FACE_EXPRESSIONS = ["neutral", "preocupacion", "alegria"] as const;
export type FaceExpression = (typeof FACE_EXPRESSIONS)[number];

export function normalizeExpression(value: string | null | undefined): FaceExpression {
  return value === "preocupacion" || value === "alegria" ? value : "neutral";
}

/** Atlas row for an expression; the neutral portrait is row 0. */
export function faceRow(value: string | null | undefined): number {
  if (value === "preocupacion") return 1;
  if (value === "alegria") return 2;
  return 0;
}

/** Appends the `@expresion` suffix understood by `say` and `choose`. */
export function withFaceExpression(who: string, expression: FaceExpression): string {
  return expression === "neutral" ? who : `${who}@${expression}`;
}

/** A speaker id may carry `@preocupacion` or `@alegria`; anything else points to neutral. */
export function parseSpeakerRef(who: string | null | undefined): {
  id: string | null;
  expression: FaceExpression;
} {
  if (!who) return { id: null, expression: "neutral" };
  const at = who.lastIndexOf("@");
  if (at <= 0) return { id: who, expression: "neutral" };
  return { id: who.slice(0, at), expression: normalizeExpression(who.slice(at + 1)) };
}

/** What a map script can do. Every method that animates returns a promise to await. */
export interface ScriptApi {
  readonly state: GameState;
  /** `who` accepts a speaker id, optionally with `@preocupacion` or `@alegria` (see `withFaceExpression`). */
  say(who: string | null, text: string): Promise<void>;
  choose(o: {
    who: string | null;
    text: string;
    choices: string[];
    /** Preview only: the route is saved after confirmation. */
    threadRoute?: ThreadRoute;
    /** Option focused when the selector opens. */
    preselect?: number;
    /** Only explicit safe exits can resolve a cancelled choice. */
    cancel?: "last" | "ignore" | number;
    guard?: boolean;
    /** Portrait expression; `who` may also carry an `@expresion` suffix. */
    expression?: FaceExpression;
  }): Promise<number>;
  wait(seconds: number): Promise<void>;
  fadeOut(seconds?: number): Promise<void>;
  fadeIn(seconds?: number): Promise<void>;
  flash(color: string): Promise<void>;
  shake(seconds: number): void;
  music(id: MusicId | null): void;
  sfx(id: SfxId): void;
  flag(name: string): number;
  setFlag(name: string, value?: number): void;
  join(id: string): Promise<void>;
  give(item: string, n?: number): Promise<void>;
  battle(e: Encounter): Promise<boolean>;
  warp(o: { map: string; x: number; y: number; dir?: Dir }): Promise<void>;
  npcWalk(id: string, steps: Dir[]): Promise<void>;
  npcFace(id: string, dir: Dir): void;
  npcShow(id: string, visible: boolean): void;
  npcPlace(o: { id: string; x: number; y: number }): void;
  playerWalk(steps: Dir[]): Promise<void>;
  playerFace(dir: Dir): void;
  healParty(): void;
  shop(items: string[]): Promise<void>;
  saveMenu(): Promise<void>;
  ending(): Promise<void>;
}
