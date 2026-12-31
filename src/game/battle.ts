import { playMusic, playSfx } from "../audio/audio";
import { enemyDef } from "../data/enemies";
import { itemDef } from "../data/items";
import { heroText, memberDef, memberName } from "../data/party";
import { comboTechs, techDef } from "../data/techs";
import type { EnemyAttack, EnemyDef, FxId, ItemDef, Stats, TechDef } from "../data/types";
import { drawBar, drawText, drawWindow, LINE_H, measureText, wrapText } from "../engine/gfx";
import { isHeld, wasPressed, wasRepeated } from "../engine/input";
import type { Scene } from "../engine/scene";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import { easeOut } from "../engine/tween";
import {
  elementFactor,
  gainXp,
  healAmount,
  maxHp,
  maxMp,
  memberStats,
  pickWeighted,
  strike,
  tickAtb,
} from "./combat";
import { say } from "./dialogue";
import { game, reducedMotion } from "./game";
import { drawBossIntro } from "./boss-intro";
import { bossSheet } from "./boss-damage";
import { drawBanhammerBackdrop } from "./mafia-art";
import type { Encounter } from "./script-api";
import { drawActor, drawFx, partyPose } from "./sprites";
import { addItem } from "./inventory";
import { activeIds, type MemberState } from "./state";
import { drawCursor, ListMenu } from "./ui";

type Fighter = {
  key: string;
  side: "party" | "enemy";
  id: string;
  name: string;
  level: number;
  stats: Stats;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atb: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  sheet: string;
  anim: string;
  animT: number;
  loop: boolean;
  alpha: number;
  guard: number;
  color: string;
  size: [number, number];
  enemy: EnemyDef | null;
  member: MemberState | null;
  acting: boolean;
  hurtT: number;
};

type Action =
  | { kind: "attack"; actor: Fighter; target: Fighter }
  | { kind: "tech"; actor: Fighter; tech: TechDef; partners: Fighter[]; targets: Fighter[] }
  | { kind: "item"; actor: Fighter; item: ItemDef; target: Fighter }
  | { kind: "enemy"; actor: Fighter; attack: EnemyAttack };

type TechOption = {
  tech: TechDef;
  partners: Fighter[];
  readonly enabled: boolean;
  readonly reason: string;
};

type Pending =
  | { kind: "attack" }
  | { kind: "tech"; option: TechOption }
  | { kind: "item"; item: ItemDef };

type Ui = "idle" | "command" | "techs" | "items" | "target";

const POPUP_RISE = 10;
const POPUP_TOP = 30 + POPUP_RISE;
const POPUP_BOTTOM = 164 - LINE_H - 1;
const POPUP_GAP = 1;
const POPUP_HEIGHT = POPUP_RISE + LINE_H + 2;
const DEFEAT_WAIT = 1.2;
const DEFEAT_FADE_START = 0.7;
type Popup = { x: number; y: number; width: number; text: string; color: string; t: number };
type Fx = { id: FxId; x: number; y: number; t: number };
type Box = { left: number; right: number; top: number; bottom: number };

function spriteBox(f: Fighter): Box {
  const [w, h] = f.side === "enemy" ? f.size : [16, 32];
  return { left: f.x - w / 2, right: f.x + w / 2, top: f.y - h, bottom: f.y };
}

function boxGap(a: Box, b: Box): number {
  return (
    Math.max(b.left - a.right, a.left - b.right, 0) +
    Math.max(b.top - a.bottom, a.top - b.bottom, 0)
  );
}

function popupTexts(text: string): string[] {
  const short = text.replace(/^Crítico /, "Crit. ");
  return short === text ? [text] : [text, short];
}

/** Light enough to stand out from PV, PM and ATB in every window theme. */
export const GUARD_COLOR = "#88e8c0";

/** Pixel shield: a shape cue in addition to colour, never drawn over a value. */
function drawGuardBadge(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = GUARD_COLOR;
  ctx.fillRect(x + 1, y, 3, 1);
  ctx.fillRect(x, y + 1, 5, 3);
  ctx.fillRect(x + 1, y + 4, 3, 1);
  ctx.fillRect(x + 2, y + 5, 1, 1);
}

export const HUCHA_FX_COLOR = "#f8e858";
export const DELTA_FX_COLOR = "#78e0f8";

type ComboKind = "hucha" | "delta";
type Point = { x: number; y: number };
type ComboCue = {
  kind: ComboKind;
  t: number;
  total: number;
  users: Fighter[];
  targets: Fighter[];
  points: Point[];
  strike: Point[];
  moved: boolean;
};

const COMBO_PREP = 0.35;
const COMBO_STEP = 0.08;
const COMBO_RETURN = 0.3;
const COMBO_PREP_MOVE = 0.22;
const COMBO_STRIKE_MOVE = 0.08;
const FIELD_LEFT = 10;
const FIELD_RIGHT = SCREEN_W - 10;
const FIELD_TOP = 56;
const FIELD_BOTTOM = 158;
const FX_DARK = "#181020";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampPoint(p: Point): Point {
  return { x: clamp(p.x, FIELD_LEFT, FIELD_RIGHT), y: clamp(p.y, FIELD_TOP, FIELD_BOTTOM) };
}

function handPoint(p: Point): Point {
  return { x: clamp(p.x, 6, SCREEN_W - 6), y: clamp(p.y - 13, 24, FIELD_BOTTOM) };
}

/** Keeps a shaped burst inside the canvas with a radius + 1 margin on both axes. */
function limitEffectPoint(p: Point, radius: number): Point {
  const margin = radius + 1;
  return {
    x: clamp(p.x, margin, SCREEN_W - 1 - margin),
    y: clamp(p.y, margin, SCREEN_H - 1 - margin),
  };
}

function fighterCenter(f: Fighter): Point {
  return {
    x: clamp(f.homeX, 8, SCREEN_W - 8),
    y: clamp(f.homeY - f.size[1] / 2, 34, FIELD_BOTTOM),
  };
}

/** Hucha Eléctrica flanks the target left/right; at a screen edge the flank closes in above/below. */
function flankPoint(target: Fighter, side: -1 | 1): Point {
  const halfW = target.size[0] / 2;
  const x = target.homeX + side * (halfW + 9);
  const y = target.homeY;
  if (x >= FIELD_LEFT && x <= FIELD_RIGHT) return clampPoint({ x, y });
  const altX = clamp(x, FIELD_LEFT, FIELD_RIGHT);
  const altY = target.homeY + side * (target.size[1] / 2 + 6);
  const safeY = altY >= FIELD_TOP && altY <= FIELD_BOTTOM ? altY : y;
  return clampPoint({ x: altX, y: safeY });
}

/** Delta MV forms an upright triangle on the party side, anchored on their real slots. */
function deltaPoints(users: Fighter[]): Point[] {
  const n = Math.max(1, users.length);
  const meanX = users.reduce((s, u) => s + u.homeX, 0) / n;
  const meanY = users.reduce((s, u) => s + u.homeY, 0) / n;
  const cx = clamp(meanX, FIELD_LEFT + 34, FIELD_RIGHT - 34);
  const cy = clamp(meanY, FIELD_TOP + 36, FIELD_BOTTOM - 20);
  const apex = { x: cx, y: cy - 36 };
  const left = { x: cx - 34, y: cy + 20 };
  const right = { x: cx + 34, y: cy + 20 };
  return users.map((u) => {
    if (u.id === "stiles") return apex;
    if (u.id === "tute07011988") return right;
    return left;
  });
}

function pixelLine(ctx: CanvasRenderingContext2D, a: Point, b: Point, size: number): void {
  let x = Math.round(a.x);
  let y = Math.round(a.y);
  const x1 = Math.round(b.x);
  const y1 = Math.round(b.y);
  const dx = Math.abs(x1 - x);
  const dy = -Math.abs(y1 - y);
  const sx = x < x1 ? 1 : -1;
  const sy = y < y1 ? 1 : -1;
  let err = dx + dy;
  const steps = Math.abs(x1 - Math.round(a.x)) + Math.abs(y1 - Math.round(a.y)) + 1;
  const half = Math.floor(size / 2);
  for (let i = 0; i < steps; i++) {
    ctx.fillRect(x - half, y - half, size, size);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

function pixelBolt(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  o: { phase: number; amp: number; color: string; width: number },
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const segments = Math.max(2, Math.min(6, Math.round(len / 26)));
  const pts: Point[] = [a];
  for (let i = 1; i < segments; i++) {
    const k = i / segments;
    const wobble = (i % 2 === 0 ? -1 : 1) * o.amp * (0.65 + 0.35 * Math.sin(i * 1.7 + o.phase));
    pts.push({ x: a.x + dx * k + nx * wobble, y: a.y + dy * k + ny * wobble });
  }
  pts.push(b);
  for (const [i, p] of pts.entries()) {
    const prev = pts[i - 1];
    if (!prev) continue;
    ctx.fillStyle = FX_DARK;
    pixelLine(ctx, prev, p, o.width + 2);
  }
  for (const [i, p] of pts.entries()) {
    const prev = pts[i - 1];
    if (!prev) continue;
    ctx.fillStyle = o.color;
    pixelLine(ctx, prev, p, o.width);
  }
}

function drawNode(ctx: CanvasRenderingContext2D, p: Point, radius: number, color: string): void {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const r = Math.max(1, Math.round(radius));
  ctx.fillStyle = FX_DARK;
  ctx.fillRect(x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3);
  ctx.fillStyle = color;
  ctx.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1);
  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(x, y, 1, 1);
}

function drawChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: -1 | 1,
  size: number,
  color: string,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const a = { x: px, y: py - size };
  const tip = { x: px + dir * size, y: py };
  const b = { x: px, y: py + size };
  ctx.fillStyle = FX_DARK;
  pixelLine(ctx, a, tip, 3);
  pixelLine(ctx, tip, b, 3);
  ctx.fillStyle = color;
  pixelLine(ctx, a, tip, 1);
  pixelLine(ctx, tip, b, 1);
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  p: Point,
  r: number,
  color: string,
  vertical = 1,
): void {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const h = Math.max(1, Math.round(r * vertical));
  ctx.fillStyle = FX_DARK;
  ctx.fillRect(x - r - 1, y - 1, r * 2 + 3, 3);
  ctx.fillRect(x - 1, y - h - 1, 3, h * 2 + 3);
  ctx.fillStyle = color;
  ctx.fillRect(x - r, y, r * 2 + 1, 1);
  ctx.fillRect(x, y - h, 1, h * 2 + 1);
  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(x, y, 1, 1);
}

function triangleEdges(verts: Point[]): [Point, Point][] {
  const out: [Point, Point][] = [];
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    if (a && b) out.push([a, b]);
  }
  return out;
}

function partialTriangle(verts: Point[], p: number): [Point, Point][] {
  const edges = triangleEdges(verts);
  let total = 0;
  for (const [a, b] of edges) total += Math.hypot(b.x - a.x, b.y - a.y);
  let left = total * clamp(p, 0, 1);
  const out: [Point, Point][] = [];
  for (const [a, b] of edges) {
    if (left <= 0) break;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const k = Math.min(1, left / len);
    out.push([a, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }]);
    left -= len;
  }
  return out;
}

function drawTriangleMark(ctx: CanvasRenderingContext2D, p: Point, r: number, color: string): void {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const pts = [
    { x, y: y - r },
    { x: x - r, y: y + r },
    { x: x + r, y: y + r },
  ];
  for (const [a, b] of triangleEdges(pts)) {
    ctx.fillStyle = FX_DARK;
    pixelLine(ctx, a, b, 3);
  }
  for (const [a, b] of triangleEdges(pts)) {
    ctx.fillStyle = color;
    pixelLine(ctx, a, b, 1);
  }
}

const PARTY_SLOTS: [number, number][] = [
  [196, 112],
  [222, 136],
  [190, 156],
];

function formation(n: number, boss: boolean): [number, number][] {
  if (boss) return [[78, 140]];
  const layouts: [number, number][][] = [
    [[76, 128]],
    [
      [60, 108],
      [100, 140],
    ],
    [
      [52, 100],
      [104, 116],
      [60, 152],
    ],
    [
      [44, 100],
      [100, 100],
      [52, 150],
      [108, 150],
    ],
  ];
  const fixed = layouts[n - 1];
  if (fixed) return fixed;
  return Array.from({ length: n }, (_, i): [number, number] => [
    36 + (i % 3) * 40,
    96 + Math.floor(i / 3) * 44,
  ]);
}

export class BattleScene implements Scene {
  readonly transparent = false;
  private fighters: Fighter[] = [];
  private queue: Action[] = [];
  private ready: Fighter[] = [];
  private busy = false;
  private phase: "intro" | "run" | "end" = "intro";
  private phaseT = 0;
  private defeated = false;
  private defeatFade = 0;
  private ui: Ui = "idle";
  private actor: Fighter | null = null;
  private command = new ListMenu([{ label: "Atacar" }, { label: "Técnica" }, { label: "Objeto" }], {
    rows: 3,
  });
  private list = new ListMenu([], { rows: 4 });
  private techOptions: TechOption[] = [];
  private itemIds: string[] = [];
  private pending: Pending | null = null;
  private targets: Fighter[] = [];
  private targetAll = false;
  private targetIndex = 0;
  private caption = "";
  private popups: Popup[] = [];
  private effects: Fx[] = [];
  private comboFx: ComboCue | null = null;
  private escapeT = 0;
  private t = 0;
  private readonly encounter: Encounter;
  private readonly backdrop: (ctx: CanvasRenderingContext2D) => void;

  constructor(o: { encounter: Encounter; backdrop: (ctx: CanvasRenderingContext2D) => void }) {
    this.encounter = o.encounter;
    this.backdrop = o.backdrop;
    const s = game.state;
    activeIds(s).forEach((id, i) => {
      const m = s.members[id];
      const slot = PARTY_SLOTS[i];
      if (!m || !slot) return;
      const def = memberDef(id);
      this.fighters.push({
        key: `p${i}`,
        side: "party",
        id,
        name: memberName(id),
        level: m.level,
        stats: memberStats(def, m.level),
        hp: m.hp,
        maxHp: maxHp(def, m.level),
        mp: m.mp,
        maxMp: maxMp(def, m.level),
        atb: Math.random() * 0.5,
        homeX: slot[0],
        homeY: slot[1],
        x: slot[0] + 80,
        y: slot[1],
        sheet: `chars/${id}`,
        anim: m.hp > 0 ? "idle-side" : "ko",
        animT: 0,
        loop: true,
        alpha: 1,
        guard: 0,
        color: def.color,
        size: [12, 26],
        enemy: null,
        member: m,
        acting: false,
        hurtT: 0,
      });
    });
    const spots = formation(o.encounter.enemies.length, o.encounter.boss ?? false);
    o.encounter.enemies.forEach((id, i) => {
      const def = enemyDef(id);
      const [x, y] = spots[i] ?? [60, 120];
      this.fighters.push({
        key: `e${i}`,
        side: "enemy",
        id,
        name: def.name,
        level: def.level,
        stats: def.stats,
        hp: def.hp,
        maxHp: def.hp,
        mp: 0,
        maxMp: 0,
        atb: Math.random() * 0.4,
        homeX: x,
        homeY: y,
        x: x - 80,
        y,
        sheet: `enemies/${id}`,
        anim: "idle",
        animT: Math.random(),
        loop: true,
        alpha: 0,
        guard: 0,
        color: def.color,
        size: def.size,
        enemy: def,
        member: null,
        acting: false,
        hurtT: 0,
      });
    });
  }

  onEnter(): void {
    playMusic(this.encounter.music ?? (this.encounter.boss ? "boss" : "battle"));
    for (const f of this.fighters) {
      const sx = f.x;
      void game.timers.tween(
        0.45,
        (k) => {
          f.x = sx + (f.homeX - sx) * k;
          if (f.side === "enemy") f.alpha = k;
        },
        easeOut,
      );
    }
  }

  private get party(): Fighter[] {
    return this.fighters.filter((f) => f.side === "party");
  }

  private get foes(): Fighter[] {
    return this.fighters.filter((f) => f.side === "enemy" && f.hp > 0);
  }

  private alive(f: Fighter): boolean {
    return f.hp > 0;
  }

  private setAnim(f: Fighter, anim: string, loop = true): void {
    f.anim = anim;
    f.animT = 0;
    f.loop = loop;
  }

  private restAnim(f: Fighter): string {
    if (f.side === "enemy") return "idle";
    if (f.hp <= 0) return "ko";
    return "idle-side";
  }

  // ---- update ----

  update(dt: number): void {
    this.t += dt;
    for (const f of this.fighters) {
      f.animT += dt;
      // The healing effect lasts 460 ms; hold the pose briefly after it clears.
      if (f.anim === "recover" && f.animT >= 0.65) this.setAnim(f, this.restAnim(f));
      f.hurtT = Math.max(0, f.hurtT - dt);
    }
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 0.9);
    for (const e of this.effects) e.t += dt;

    if (this.phase === "intro") {
      this.phaseT += dt;
      if (this.phaseT > 0.5) this.phase = "run";
      return;
    }
    if (this.phase !== "run") return;

    this.updateEscape(dt);
    if (this.phase !== "run") return;

    // Wait mode is fully turn based: gauges stop while a party member is choosing.
    const choosing = this.ui !== "idle";
    const paused = this.busy || (game.state.settings.battleMode === "wait" && choosing);
    if (!paused) this.tickGauges(dt);

    if (this.ui === "idle") this.openNextCommand();
    this.updateUi(dt);

    if (!this.busy) {
      const next = this.queue.shift();
      if (next) {
        this.busy = true;
        void this.execute(next).then(() => {
          this.busy = false;
          this.checkEnd();
        });
      }
    }
  }

  private updateEscape(dt: number): void {
    const canRun = this.encounter.canRun ?? !this.encounter.boss;
    if (!canRun || !isHeld("run")) {
      this.escapeT = 0;
      return;
    }
    this.escapeT += dt;
    if (this.escapeT < 1.2 || this.busy) return;
    this.phase = "end";
    playSfx("run");
    void this.leave("run");
  }

  private tickGauges(dt: number): void {
    for (const f of this.fighters) {
      if (!this.alive(f) || f.acting || f.atb >= 1) continue;
      f.atb = tickAtb({ gauge: f.atb, velocidad: f.stats.velocidad, dt });
      if (f.atb < 1) continue;
      if (f.side === "party") {
        this.ready.push(f);
      } else {
        const attack = f.enemy ? pickWeighted(f.enemy.attacks, Math.random) : null;
        if (attack) {
          f.acting = true;
          this.queue.push({ kind: "enemy", actor: f, attack });
        }
      }
    }
  }

  private openNextCommand(): void {
    this.ready = this.ready.filter((f) => this.alive(f) && !f.acting);
    const next = this.ready[0];
    if (!next) return;
    this.actor = next;
    this.ui = "command";
    this.command.index = 0;
  }

  private updateUi(dt: number): void {
    const actor = this.actor;
    if (this.ui === "idle" || !actor) return;
    if (!this.alive(actor)) {
      this.closeUi();
      return;
    }
    if (this.ui === "command") {
      const r = this.command.update(dt);
      if (r === "cancel" && this.ready.length > 1) {
        this.ready.push(this.ready.shift() ?? actor);
        this.closeUi();
      }
      if (r !== "confirm") return;
      if (this.command.index === 0) this.beginTarget({ kind: "attack" });
      if (this.command.index === 1) this.openTechs(actor);
      if (this.command.index === 2) this.openItems();
      return;
    }
    if (this.ui === "techs" || this.ui === "items") {
      const r = this.list.update(dt);
      if (r === "cancel") this.ui = "command";
      if (r !== "confirm") return;
      if (this.ui === "techs") {
        const option = this.techOptions[this.list.index];
        if (option) this.beginTarget({ kind: "tech", option });
      } else {
        const item = itemDef(this.itemIds[this.list.index] ?? "");
        if (item) this.beginTarget({ kind: "item", item });
      }
      return;
    }
    if (this.ui === "target") this.updateTarget(actor);
  }

  private closeUi(): void {
    this.ui = "idle";
    this.actor = null;
    this.pending = null;
  }

  private openTechs(actor: Fighter): void {
    this.techOptions = this.techsFor(actor);
    if (this.techOptions.length === 0) {
      playSfx("buzz");
      return;
    }
    this.list = new ListMenu(
      this.techOptions.map((o) => ({
        label: o.tech.users.length > 1 ? `${o.tech.name}*` : o.tech.name,
        right: String(o.tech.mp),
        get enabled() {
          return o.enabled;
        },
      })),
      { rows: 4 },
    );
    this.ui = "techs";
  }

  private techsFor(actor: Fighter): TechOption[] {
    const options: TechOption[] = [];
    const party = this.party;
    function add(tech: TechDef, level: number) {
      const users = tech.users.map((id) => party.find((f) => f.id === id));
      const missing = tech.users[users.indexOf(undefined)];
      const partners = users.filter((f): f is Fighter => !!f && f !== actor);
      // En modo activo, el ATB y el estado de los aliados cambian con el menú abierto.
      options.push({
        tech,
        partners,
        get enabled() {
          return !this.reason;
        },
        get reason() {
          if (missing) return `Falta ${memberName(missing)}.`;
          if (actor.hp <= 0) return `${actor.name} está KO.`;
          if (actor.level < level)
            return partners.length
              ? `${actor.name} necesita nivel ${level}.`
              : `Se aprende al nivel ${level}.`;
          for (const f of partners) {
            if (f.level < level) return `${f.name} necesita nivel ${level}.`;
            if (f.hp <= 0) return `${f.name} está KO.`;
          }
          if (actor.mp < tech.mp) return "PM insuficientes.";
          for (const f of partners) {
            if (f.mp < tech.mp) return `${f.name}: PM insuficientes.`;
            if (f.acting) return `${f.name} está actuando.`;
            if (f.atb < 1) return `${f.name}: ATB incompleto.`;
          }
          return "";
        },
      });
    }
    for (const t of memberDef(actor.id).techs) {
      const tech = techDef(t.id);
      if (tech) add(tech, t.level);
    }
    for (const tech of comboTechs()) {
      if (tech.users.includes(actor.id)) add(tech, tech.minLevel);
    }
    return options;
  }

  private openItems(): void {
    this.itemIds = Object.keys(game.state.items).filter((id) => {
      const d = itemDef(id);
      return d !== null && d.kind !== "key";
    });
    if (this.itemIds.length === 0) {
      playSfx("buzz");
      return;
    }
    this.list = new ListMenu(
      this.itemIds.map((id) => ({
        label: itemDef(id)?.name ?? id,
        right: `x${game.state.items[id] ?? 0}`,
      })),
      { rows: 4 },
    );
    this.ui = "items";
  }

  private beginTarget(p: Pending): void {
    let candidates: Fighter[];
    let all = false;
    if (p.kind === "attack") {
      candidates = this.foes;
    } else if (p.kind === "tech") {
      const t = p.option.tech;
      const allies =
        t.kind === "revive"
          ? this.party.filter((f) => !this.alive(f))
          : this.party.filter((f) => this.alive(f));
      candidates = t.target === "enemy" || t.target === "enemies" ? this.foes : allies;
      all = t.target === "enemies" || t.target === "allies";
      if (t.kind === "revive" && t.target === "allies") all = true;
    } else {
      candidates =
        p.item.kind === "revive"
          ? this.party.filter((f) => !this.alive(f))
          : this.party.filter((f) => this.alive(f));
    }
    if (candidates.length === 0) {
      playSfx("buzz");
      return;
    }
    this.pending = p;
    this.targets = candidates.toSorted((a, b) => a.homeY - b.homeY || a.homeX - b.homeX);
    this.targetAll = all;
    this.targetIndex = 0;
    this.ui = "target";
  }

  private updateTarget(actor: Fighter): void {
    const n = this.targets.length;
    if (!this.targetAll) {
      const prev = this.targetIndex;
      if (wasRepeated("down") || wasRepeated("right"))
        this.targetIndex = (this.targetIndex + 1) % n;
      if (wasRepeated("up") || wasRepeated("left"))
        this.targetIndex = (this.targetIndex - 1 + n) % n;
      if (prev !== this.targetIndex) playSfx("cursor");
    }
    if (wasPressed("cancel")) {
      playSfx("cancel");
      this.ui =
        this.pending?.kind === "tech"
          ? "techs"
          : this.pending?.kind === "item"
            ? "items"
            : "command";
      return;
    }
    if (!wasPressed("confirm") || !this.pending) return;
    playSfx("confirm");
    const target = this.targets[this.targetIndex];
    const chosen = this.targetAll ? this.targets : target ? [target] : [];
    const p = this.pending;
    if (p.kind === "attack" && target) {
      this.enqueue({ kind: "attack", actor, target });
    } else if (p.kind === "tech") {
      for (const partner of p.option.partners) partner.acting = true;
      this.ready = this.ready.filter((f) => !p.option.partners.includes(f));
      this.enqueue({
        kind: "tech",
        actor,
        tech: p.option.tech,
        partners: p.option.partners,
        targets: chosen,
      });
    } else if (p.kind === "item" && target) {
      addItem(game.state, p.item.id, -1);
      this.enqueue({ kind: "item", actor, item: p.item, target });
    }
  }

  private enqueue(a: Action): void {
    a.actor.acting = true;
    this.ready = this.ready.filter((f) => f !== a.actor);
    this.queue.push(a);
    this.closeUi();
  }

  // ---- actions ----

  private async execute(a: Action): Promise<void> {
    if (!this.alive(a.actor)) {
      a.actor.acting = false;
      return;
    }
    if (a.kind === "attack") await this.doAttack(a.actor, a.target);
    if (a.kind === "tech") await this.doTech(a);
    if (a.kind === "item") await this.doItem(a.actor, a.item, a.target);
    if (a.kind === "enemy") await this.doEnemy(a.actor, a.attack);
    this.caption = "";
    for (const f of [a.actor, ...(a.kind === "tech" ? a.partners : [])]) {
      f.atb = 0;
      f.acting = false;
      if (f.anim !== "recover" && (this.alive(f) || f.side === "party"))
        this.setAnim(f, this.restAnim(f));
    }
  }

  private retarget(target: Fighter): Fighter | null {
    if (this.alive(target)) return target;
    const pool = target.side === "enemy" ? this.foes : this.party.filter((f) => this.alive(f));
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }

  private async moveTo(f: Fighter, o: { x: number; y: number; seconds: number }): Promise<void> {
    const sx = f.x;
    const sy = f.y;
    await game.timers.tween(o.seconds, (k) => {
      f.x = sx + (o.x - sx) * k;
      f.y = sy + (o.y - sy) * k;
    });
  }

  private async lunge(actor: Fighter, target: Fighter): Promise<void> {
    const side = actor.side === "party" ? 1 : -1;
    await this.moveTo(actor, { x: target.homeX + side * 22, y: target.homeY + 1, seconds: 0.18 });
  }

  private async goHome(f: Fighter): Promise<void> {
    await this.moveTo(f, { x: f.homeX, y: f.homeY, seconds: 0.18 });
  }

  private async doAttack(actor: Fighter, chosen: Fighter): Promise<void> {
    const target = this.retarget(chosen);
    if (!target) return;
    await this.lunge(actor, target);
    this.setAnim(actor, "attack", false);
    await game.timers.wait(0.12);
    this.spawnFx({ id: "slash", target });
    this.hitWith({ actor, target, kind: "physical", power: 1, element: null });
    await game.timers.wait(0.25);
    await this.goHome(actor);
  }

  private async doTech(a: Extract<Action, { kind: "tech" }>): Promise<void> {
    const users = [a.actor, ...a.partners].filter((u) => this.alive(u));
    if (users.length !== 1 + a.partners.length) return;
    const t = a.tech;
    if (users.some((u) => u.mp < t.mp)) return;
    for (const u of users) u.mp -= t.mp;
    this.caption = t.name;
    let targets: Fighter[];
    if (t.kind === "revive") targets = a.targets.filter((f) => !this.alive(f));
    else if (t.target === "enemies") targets = this.foes;
    else if (t.target === "allies") targets = this.party.filter((f) => this.alive(f));
    else targets = a.targets.map((f) => this.retarget(f)).filter((f): f is Fighter => f !== null);
    if (targets.length === 0) return;
    const level = Math.round(users.reduce((s, u) => s + u.level, 0) / users.length);
    const stats = bestStats(users);
    const physicalSingle = t.kind === "physical" && t.target === "enemy";
    const first = targets[0];
    const comboKind: ComboKind | null =
      t.id === "hucha-electrica" && users.length === 2
        ? "hucha"
        : t.id === "delta-mv" && users.length === 3
          ? "delta"
          : null;
    let cue: ComboCue | null = null;
    if (physicalSingle && first && users.length === 1) {
      await this.lunge(a.actor, first);
      this.setAnim(a.actor, "attack", false);
    } else {
      for (const u of users) this.setAnim(u, "cast", false);
      playSfx(t.sfx);
      if (comboKind) cue = this.beginCombo(comboKind, users, targets);
    }
    await game.timers.wait(COMBO_PREP);
    if (cue) this.startComboContact(cue);
    for (const target of targets) {
      this.spawnFx({ id: t.fx, target });
      if (t.kind === "physical" || t.kind === "magic") {
        this.hitWith({
          actor: a.actor,
          target,
          kind: t.kind,
          power: t.power,
          element: t.element,
          stats,
          level,
        });
      } else if (t.kind === "heal") {
        this.heal(
          target,
          healAmount({ magia: stats.magia, level, power: t.power, rng: Math.random }),
        );
      } else if (t.kind === "revive") {
        target.hp = Math.max(1, Math.round(target.maxHp * t.power));
        this.setAnim(target, "recover", false);
        this.pop({ target, text: String(target.hp), color: "#80f090" });
      } else {
        target.guard = Math.min(0.6, Math.max(target.guard, t.power));
        this.pop({ target, text: "Defensa+", color: "#f8c040" });
      }
      await game.timers.wait(COMBO_STEP);
    }
    if (cue) await this.returnCombo(cue);
    else await game.timers.wait(COMBO_RETURN);
    if (physicalSingle && users.length === 1) await this.goHome(a.actor);
  }

  private beginCombo(kind: ComboKind, users: Fighter[], targets: Fighter[]): ComboCue | null {
    const first = targets[0];
    if (kind === "hucha" && !first) return null;
    const points =
      kind === "hucha" && first
        ? users.map((u) => flankPoint(first, u.id === "tute07011988" ? 1 : -1))
        : deltaPoints(users);
    let contactPoints = points;
    if (kind === "hucha" && first) {
      const center = fighterCenter(first);
      contactPoints = points.map((p) => {
        const hand = handPoint(p);
        const dx = center.x - hand.x;
        const dy = center.y - hand.y;
        const len = Math.hypot(dx, dy) || 1;
        const step = Math.min(6, len / 3);
        return clampPoint({ x: p.x + (dx / len) * step, y: p.y + (dy / len) * step });
      });
    }
    const total = COMBO_PREP + COMBO_STEP * targets.length + COMBO_RETURN;
    const cue: ComboCue = {
      kind,
      t: 0,
      total,
      users,
      targets,
      points,
      strike: contactPoints,
      moved: false,
    };
    this.comboFx = cue;
    void game.timers
      .tween(total, (k) => {
        cue.t = k * total;
      })
      .then(() => {
        cue.t = total;
      });
    if (!reducedMotion()) {
      cue.moved = true;
      for (const [i, u] of users.entries()) {
        const dest = points[i];
        if (!dest) continue;
        const sx = u.x;
        const sy = u.y;
        void game.timers.tween(
          COMBO_PREP_MOVE,
          (k) => {
            u.x = sx + (dest.x - sx) * k;
            u.y = sy + (dest.y - sy) * k;
          },
          easeOut,
        );
      }
    }
    return cue;
  }

  private startComboContact(cue: ComboCue): void {
    if (cue.kind === "hucha") {
      for (const u of cue.users) this.setAnim(u, "attack", false);
    }
    if (!cue.moved) return;
    for (const [i, u] of cue.users.entries()) {
      const dest = cue.strike[i];
      if (!dest) continue;
      const sx = u.x;
      const sy = u.y;
      void game.timers.tween(COMBO_STRIKE_MOVE, (k) => {
        u.x = sx + (dest.x - sx) * k;
        u.y = sy + (dest.y - sy) * k;
      });
    }
  }

  private async returnCombo(cue: ComboCue): Promise<void> {
    if (cue.moved) {
      await Promise.all(
        cue.users.map((u) => this.moveTo(u, { x: u.homeX, y: u.homeY, seconds: COMBO_RETURN })),
      );
    } else {
      await game.timers.wait(COMBO_RETURN);
    }
    for (const u of cue.users) {
      u.x = u.homeX;
      u.y = u.homeY;
    }
    if (this.comboFx === cue) this.comboFx = null;
  }

  private async doItem(actor: Fighter, item: ItemDef, chosen: Fighter): Promise<void> {
    this.caption = item.name;
    this.setAnim(actor, "cast", false);
    await game.timers.wait(0.25);
    const target = item.kind === "revive" ? chosen : this.retarget(chosen);
    if (!target) return;
    this.spawnFx({ id: "heal", target });
    if (item.kind === "hp" && this.alive(target)) this.heal(target, item.amount);
    if (item.kind === "mp" && this.alive(target)) {
      const before = target.mp;
      target.mp = Math.min(target.maxMp, target.mp + item.amount);
      this.pop({ target, text: `PM ${target.mp - before}`, color: "#80c8f8" });
      playSfx("heal");
    }
    if (item.kind === "revive" && !this.alive(target)) {
      target.hp = Math.max(1, Math.round(target.maxHp * item.amount));
      this.setAnim(target, "recover", false);
      this.pop({ target, text: String(target.hp), color: "#80f090" });
      playSfx("heal");
    }
    await game.timers.wait(0.35);
  }

  private async doEnemy(actor: Fighter, attack: EnemyAttack): Promise<void> {
    const alive = this.party.filter((f) => this.alive(f));
    if (alive.length === 0) return;
    const targets =
      attack.target === "all"
        ? alive
        : [alive[Math.floor(Math.random() * alive.length)] ?? alive[0]].filter(
            (f): f is Fighter => f !== undefined,
          );
    this.caption = attack.name;
    this.setAnim(actor, "attack", false);
    const sx = actor.x;
    await game.timers.tween(0.12, (k) => {
      actor.x = sx + 12 * k;
    });
    if (attack.element)
      playSfx(
        attack.element === "fuego"
          ? "fire"
          : attack.element === "hielo"
            ? "ice"
            : attack.element === "rayo"
              ? "bolt"
              : "shadow",
      );
    for (const target of targets) {
      this.spawnFx({ id: attack.fx, target });
      this.hitWith({
        actor,
        target,
        kind: attack.kind,
        power: attack.power,
        element: attack.element,
      });
    }
    await game.timers.wait(0.3);
    await game.timers.tween(0.12, (k) => {
      actor.x = sx + 12 * (1 - k);
    });
  }

  private hitWith(o: {
    actor: Fighter;
    target: Fighter;
    kind: "physical" | "magic";
    power: number;
    element: TechDef["element"];
    stats?: Stats;
    level?: number;
  }): void {
    const t = o.target;
    const factor = t.enemy ? elementFactor(t.enemy, o.element) : 1;
    const r = strike({
      attacker: o.stats ?? o.actor.stats,
      level: o.level ?? o.actor.level,
      defender: t.stats,
      kind: o.kind,
      power: o.power,
      factor,
      guard: t.guard,
      rng: Math.random,
    });
    if (r.miss) {
      playSfx("miss");
      this.pop({ target: t, text: "Fallo", color: "#c8c8c8" });
      return;
    }
    const critical = r.crit ? "Crítico " : "";
    if (r.amount < 0) {
      this.heal(t, -r.amount, `${critical}Absorbe `);
      return;
    }
    playSfx(r.crit ? "crit" : "hit");
    t.hp = Math.max(0, t.hp - r.amount);
    t.hurtT = 0.3;
    const color = r.crit ? "#f8e040" : factor > 1 ? "#f89060" : factor < 1 ? "#a0a0a0" : "#ffffff";
    const affinity = factor > 1 ? "Débil " : factor < 1 ? "Resiste " : "";
    this.pop({ target: t, text: `${critical}${affinity}${r.amount}`, color });
    if (t.hp > 0) {
      this.setAnim(t, "hurt", false);
      void game.timers.wait(0.3).then(() => {
        if (t.anim === "hurt") this.setAnim(t, this.restAnim(t));
      });
      return;
    }
    this.knockOut(t);
  }

  private knockOut(t: Fighter): void {
    t.atb = 0;
    t.acting = false;
    this.ready = this.ready.filter((f) => f !== t);
    this.queue = this.queue.filter(
      (a) => a.actor !== t && !(a.kind === "tech" && a.partners.includes(t)),
    );
    if (t.side === "party") {
      this.setAnim(t, "ko");
      return;
    }
    void game.timers.tween(0.4, (k) => {
      t.alpha = 1 - k;
    });
  }

  private heal(t: Fighter, amount: number, prefix = ""): void {
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (t.side === "party" && t.hp > before) this.setAnim(t, "recover", false);
    this.pop({ target: t, text: `${prefix}${t.hp - before}`, color: "#80f090" });
    playSfx("heal");
  }

  private pop(o: { target: Fighter; text: string; color: string }): void {
    // Reserve the entire rise and shadow above sprites, between the caption and status panel.
    const targetBox = spriteBox(o.target);
    const visible = this.fighters.filter((f) => f.side === "party" || f.alpha > 0);
    const sprites = visible.map(spriteBox);
    const targetIndex = visible.indexOf(o.target);
    let chosen: Popup | null = null;
    let chosenMis = Infinity;
    for (const text of popupTexts(o.text)) {
      const width = measureText(text) + 2;
      const left = Math.max(0, Math.min(SCREEN_W - width, Math.floor(o.target.x - width / 2)));
      const above = targetBox.top - LINE_H - 1 - POPUP_GAP;
      const start = Math.max(POPUP_TOP, Math.min(POPUP_BOTTOM, above));
      const xs = new Set([0, SCREEN_W - width, left]);
      const ys = new Set([POPUP_TOP, POPUP_BOTTOM, start]);
      for (const p of this.popups) {
        xs.add(p.x - width);
        xs.add(p.x + p.width);
        ys.add(p.y - POPUP_HEIGHT);
        ys.add(p.y + POPUP_HEIGHT);
      }
      for (const s of sprites) {
        xs.add(s.left - POPUP_GAP - width);
        xs.add(s.right + POPUP_GAP);
        ys.add(s.top - LINE_H - 1 - POPUP_GAP);
        ys.add(s.bottom + POPUP_GAP + POPUP_RISE);
      }
      const blocked = (x: number, y: number): boolean =>
        this.popups.some(
          (p) => x < p.x + p.width && p.x < x + width && Math.abs(y - p.y) < POPUP_HEIGHT,
        ) ||
        sprites.some(
          (s) =>
            x < s.right + POPUP_GAP &&
            s.left - POPUP_GAP < x + width &&
            y - POPUP_RISE < s.bottom + POPUP_GAP &&
            s.top - POPUP_GAP < y + LINE_H + 1,
        );
      let position = { x: left, y: start };
      let bestMisattributed = Infinity;
      let bestDistance = Infinity;
      let bestSpread = -Infinity;
      for (const x of xs) {
        if (x < 0 || x + width > SCREEN_W) continue;
        for (const y of ys) {
          if (y < POPUP_TOP || y > POPUP_BOTTOM || blocked(x, y)) continue;
          const box = {
            left: x,
            right: x + measureText(text) + 1,
            top: y - POPUP_RISE,
            bottom: y + LINE_H + 1,
          };
          const own = boxGap(box, targetBox);
          let other = Infinity;
          for (const [i, s] of sprites.entries())
            if (i !== targetIndex) other = Math.min(other, boxGap(box, s));
          // A tie with another sprite is ambiguous too, so only own < other is clean.
          const misattributed = own < other ? 0 : own - other + 1;
          const distance = Math.abs(x - left) + Math.abs(y - start);
          if (
            misattributed > bestMisattributed ||
            (misattributed === bestMisattributed && distance > bestDistance) ||
            (misattributed === bestMisattributed &&
              distance === bestDistance &&
              other <= bestSpread)
          )
            continue;
          position = { x, y };
          bestMisattributed = misattributed;
          bestDistance = distance;
          bestSpread = other;
        }
      }
      if (!chosen || (bestMisattributed === 0 && chosenMis > 0)) {
        chosen = { ...position, width, text, color: o.color, t: 0 };
        chosenMis = bestMisattributed;
      }
    }
    if (chosen) this.popups.push(chosen);
  }

  private spawnFx(o: { id: FxId; target: Fighter }): void {
    this.effects.push({
      id: o.id,
      x: o.target.homeX,
      y: o.target.homeY - o.target.size[1] / 2,
      t: 0,
    });
  }

  // ---- ending ----

  private checkEnd(): void {
    if (this.phase !== "run") return;
    if (this.foes.length === 0) {
      this.phase = "end";
      void this.victory();
    } else if (this.party.every((f) => !this.alive(f))) {
      this.phase = "end";
      void this.defeat();
    }
  }

  private writeBack(): void {
    for (const f of this.party) {
      if (!f.member) continue;
      f.member.hp = Math.max(0, Math.min(f.hp, f.maxHp));
      f.member.mp = Math.max(0, Math.min(f.mp, f.maxMp));
    }
  }

  private async victory(): Promise<void> {
    this.closeUi();
    playMusic("victory");
    for (const f of this.party) if (this.alive(f)) this.setAnim(f, "victory");
    this.writeBack();
    const enemies = this.fighters
      .filter((f) => f.side === "enemy")
      .map((f) => f.enemy)
      .filter((e): e is EnemyDef => e !== null);
    const xp = enemies.reduce((s, e) => s + e.xp, 0);
    const karma = enemies.reduce((s, e) => s + e.karma, 0);
    const s = game.state;
    s.karma += karma;
    await game.timers.wait(0.8);
    const lines: string[] = [];
    for (const id of s.order) {
      const m = s.members[id];
      if (!m) continue;
      const def = memberDef(id);
      const before = m.level;
      const next = gainXp({ level: m.level, xp: m.xp, gained: xp });
      m.xp = next.xp;
      if (next.level === before) continue;
      const hpGain = maxHp(def, next.level) - maxHp(def, before);
      const mpGain = maxMp(def, next.level) - maxMp(def, before);
      m.level = next.level;
      if (m.hp > 0) m.hp += hpGain;
      m.mp += mpGain;
      lines.push(`${memberName(def.id)} sube al nivel ${m.level}.`);
      for (const t of def.techs) {
        const tech = techDef(t.id);
        if (tech && t.level > before && t.level <= m.level)
          lines.push(`${memberName(def.id)} aprende ${tech.name}.`);
      }
    }
    for (const e of enemies) {
      if (e.drop && Math.random() < e.drop.chance) {
        const item = itemDef(e.drop.item);
        if (item) {
          addItem(s, item.id, 1);
          lines.push(`Obtienes: ${item.name}.`);
        }
      }
    }
    const header = karma > 0 ? `¡Victoria! ${xp} XP y ${karma} de karma.` : "¡Victoria!";
    await say(null, header);
    if (lines.length > 0) {
      playSfx("levelup");
      await say(null, lines.join("\n"));
    }
    game.stack.finish(this, "win");
  }

  private async defeat(): Promise<void> {
    this.closeUi();
    this.defeated = true;
    this.defeatFade = 0;
    if (!reducedMotion()) {
      void game.timers.tween(DEFEAT_WAIT, (k) => {
        const elapsed = k * DEFEAT_WAIT;
        this.defeatFade = Math.max(
          0,
          Math.min(1, (elapsed - DEFEAT_FADE_START) / (DEFEAT_WAIT - DEFEAT_FADE_START)),
        );
      });
    }
    await game.timers.wait(DEFEAT_WAIT);
    game.stack.finish(this, "lose");
  }

  private async leave(result: string): Promise<void> {
    this.closeUi();
    this.writeBack();
    for (const f of this.party) {
      if (!this.alive(f)) continue;
      this.setAnim(f, "walk-side");
      const sx = f.x;
      void game.timers.tween(0.5, (k) => {
        f.x = sx + 100 * k;
      });
    }
    await game.timers.wait(0.5);
    game.stack.finish(this, result);
  }

  // ---- drawing ----

  draw(ctx: CanvasRenderingContext2D): void {
    this.backdrop(ctx);
    ctx.fillStyle = "rgba(8,8,24,0.55)";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (this.encounter.enemies.includes("banhammer")) {
      drawBanhammerBackdrop(ctx, game.state, this.phaseT);
    }
    const order = this.fighters.toSorted((a, b) => a.y - b.y);
    for (const f of order) {
      if (f.side === "enemy" && f.alpha <= 0) continue;
      const w = f.side === "enemy" ? f.size[0] : 14;
      ctx.globalAlpha = 0.45 * f.alpha;
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - 1, w / 2 + 2, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      const blink = !reducedMotion() && f.hurtT > 0 && Math.floor(f.hurtT * 20) % 2 === 0;
      const boss = f.side === "enemy" && this.encounter.boss;
      drawActor(ctx, {
        sheet: boss ? bossSheet(f.sheet, f) : f.sheet,
        tag: f.side === "party" && f.anim === "idle-side" ? partyPose(f, "side") : f.anim,
        t: boss && f.anim === "idle" && reducedMotion() ? 0 : f.animT,
        x: f.x,
        y: f.y,
        alpha: blink ? 0.4 : f.alpha,
        loop: f.loop,
        color: f.color,
        size: f.side === "enemy" ? f.size : [12, 26],
      });
      if (f.side === "enemy" && this.encounter.boss) {
        drawBossIntro(ctx, f.id, f.x, f.y, this.t, reducedMotion());
      }
    }
    this.drawEffects(ctx);
    for (const p of this.popups) {
      const y = p.y - Math.min(1, p.t * 3) * POPUP_RISE;
      drawText(ctx, p.text, { x: p.x, y, color: p.color });
    }
    if (this.actor && this.ui !== "idle") {
      const a = this.actor;
      const y = a.y - a.size[1] - 10 - (Math.floor(this.t * 4) % 2);
      ctx.fillStyle = "#200c08";
      ctx.fillRect(a.x - 4, y - 1, 9, 2);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = "#200c08";
        ctx.fillRect(a.x - 4 + i, y + 1 + i, 9 - i * 2, 1);
        ctx.fillStyle = "#f8c060";
        ctx.fillRect(a.x - 3 + i, y + i, 7 - i * 2, 1);
      }
    }
    this.drawStatus(ctx);
    this.drawMenus(ctx);
    if (this.caption) {
      const w = measureText(this.caption) + 24;
      drawWindow(ctx, { x: (SCREEN_W - w) / 2, y: 6, w, h: 22 });
      drawText(ctx, this.caption, { x: SCREEN_W / 2, y: 11, align: "center" });
    }
    if (this.escapeT > 0.1)
      drawText(ctx, "Huyendo...", { x: SCREEN_W - 8, y: 6, align: "right", color: "#f8c060" });
    if (this.defeated) {
      if (this.defeatFade > 0) {
        ctx.globalAlpha = this.defeatFade;
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
        ctx.globalAlpha = 1;
      }
      const label = "Derrota";
      const w = measureText(label) + 32;
      drawWindow(ctx, { x: (SCREEN_W - w) / 2, y: 99, w, h: 26 });
      drawText(ctx, label, { x: SCREEN_W / 2, y: 106, align: "center", color: "#f86060" });
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D): void {
    this.effects = this.effects.filter((e) => drawFx(ctx, e));
    const cue = this.comboFx;
    if (cue && cue.t < cue.total) {
      if (cue.kind === "hucha") this.drawHuchaFx(ctx, cue);
      else this.drawDeltaFx(ctx, cue);
    }
  }

  private drawHuchaFx(ctx: CanvasRenderingContext2D, cue: ComboCue): void {
    const target = cue.targets[0];
    if (!target) return;
    const center = fighterCenter(target);
    const motion = !reducedMotion();
    const prep = cue.t < COMBO_PREP;
    const anchors = (prep ? cue.points : cue.strike).map(handPoint);
    const [left, right] = anchors;
    if (!left || !right) return;
    const contactEnd = cue.total - COMBO_RETURN;
    let alpha = 1;
    if (!prep) {
      if (!motion) {
        if (cue.t >= contactEnd) return;
      } else {
        if (cue.t > contactEnd) alpha = clamp(1 - (cue.t - contactEnd) / 0.14, 0, 1);
        if (alpha <= 0) return;
      }
    }
    ctx.globalAlpha = alpha;
    const halfW = target.size[0] / 2;
    if (prep) {
      const p = motion ? clamp(cue.t / COMBO_PREP, 0, 1) : 1;
      const nodeR = 1 + Math.round(p * 2);
      for (const a of anchors) drawNode(ctx, a, nodeR, HUCHA_FX_COLOR);
      const frac = 0.2 + 0.75 * p;
      for (const a of anchors) {
        const tip = { x: a.x + (center.x - a.x) * frac, y: a.y + (center.y - a.y) * frac };
        ctx.fillStyle = FX_DARK;
        pixelLine(ctx, a, tip, 2);
        ctx.fillStyle = HUCHA_FX_COLOR;
        pixelLine(ctx, a, tip, 1);
      }
      const slide = (1 - p) * 6;
      drawChevron(
        ctx,
        clamp(center.x - halfW - 7 - slide, 4, SCREEN_W - 4),
        center.y,
        1,
        5,
        HUCHA_FX_COLOR,
      );
      drawChevron(
        ctx,
        clamp(center.x + halfW + 7 + slide, 4, SCREEN_W - 4),
        center.y,
        -1,
        5,
        HUCHA_FX_COLOR,
      );
    } else {
      const phase = motion ? cue.t * 45 : 0;
      const amp = motion ? 4.5 : 2;
      drawNode(ctx, left, 2, HUCHA_FX_COLOR);
      drawNode(ctx, right, 2, HUCHA_FX_COLOR);
      pixelBolt(ctx, left, center, { phase, amp, color: HUCHA_FX_COLOR, width: 2 });
      pixelBolt(ctx, right, center, { phase: phase + 1.7, amp, color: HUCHA_FX_COLOR, width: 2 });
      drawChevron(
        ctx,
        clamp(center.x - halfW - 4, 4, SCREEN_W - 4),
        center.y,
        1,
        6,
        HUCHA_FX_COLOR,
      );
      drawChevron(
        ctx,
        clamp(center.x + halfW + 4, 4, SCREEN_W - 4),
        center.y,
        -1,
        6,
        HUCHA_FX_COLOR,
      );
      const pulse = motion ? 1 + Math.round(Math.sin(cue.t * 65)) : 0;
      const burstRadius = 6 + pulse;
      drawBurst(ctx, limitEffectPoint(center, burstRadius), burstRadius, HUCHA_FX_COLOR, 0.75);
    }
    ctx.globalAlpha = 1;
  }

  private drawDeltaFx(ctx: CanvasRenderingContext2D, cue: ComboCue): void {
    const verts = cue.points.map(handPoint);
    if (verts.length < 3) return;
    const motion = !reducedMotion();
    const prep = cue.t < COMBO_PREP;
    const contactEnd = cue.total - COMBO_RETURN;
    let alpha = 1;
    if (!prep) {
      if (!motion) {
        if (cue.t >= contactEnd) return;
      } else {
        if (cue.t > contactEnd) alpha = clamp(1 - (cue.t - contactEnd) / 0.16, 0, 1);
        if (alpha <= 0) return;
      }
    }
    ctx.globalAlpha = alpha;
    if (prep) {
      const p = motion ? clamp(cue.t / COMBO_PREP, 0, 1) : 1;
      const segments = partialTriangle(verts, p);
      for (const [a, b] of segments) {
        ctx.fillStyle = FX_DARK;
        pixelLine(ctx, a, b, 3);
      }
      for (const [a, b] of segments) {
        ctx.fillStyle = DELTA_FX_COLOR;
        pixelLine(ctx, a, b, 1);
      }
      const nodeR = 1 + Math.round(p * 2);
      for (const v of verts) drawNode(ctx, v, nodeR, DELTA_FX_COLOR);
    } else {
      const edges = triangleEdges(verts);
      for (const [a, b] of edges) {
        ctx.fillStyle = FX_DARK;
        pixelLine(ctx, a, b, 4);
      }
      for (const [a, b] of edges) {
        ctx.fillStyle = DELTA_FX_COLOR;
        pixelLine(ctx, a, b, 2);
      }
      for (const v of verts) drawNode(ctx, v, 3, DELTA_FX_COLOR);
      const phase = motion ? cue.t * 50 : 0;
      const hitWindow = 0.2;
      for (const [i, target] of cue.targets.entries()) {
        const hitAt = COMBO_PREP + i * COMBO_STEP;
        if (motion && cue.t < hitAt) continue;
        const age = cue.t - hitAt;
        if (motion && age > hitWindow) continue;
        const c = fighterCenter(target);
        for (const v of verts) {
          pixelBolt(ctx, v, c, {
            phase: phase + i * 1.3 + v.x * 0.02,
            amp: motion ? 4 : 2,
            color: DELTA_FX_COLOR,
            width: motion ? 1 : 2,
          });
        }
        drawTriangleMark(ctx, c, motion ? 5 + (age < 0.08 ? 1 : 0) : 5, DELTA_FX_COLOR);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawStatus(ctx: CanvasRenderingContext2D): void {
    const box = { x: 4, y: 164, w: 172, h: 56 };
    drawWindow(ctx, box);
    const aimed = this.ui === "target" ? this.aimed() : [];
    this.party.forEach((f, i) => {
      const y = box.y + 8 + i * 14;
      const ko = !this.alive(f);
      const nameColor = aimed.includes(f)
        ? "#80f0f8"
        : ko
          ? "#f86060"
          : this.actor === f
            ? "#f8c060"
            : "#f8f8f8";
      const name = f.name;
      const hpText = String(f.hp);
      const nameEnd = box.x + 20 + measureText(name);
      const hpStart = box.x + 114 - measureText(hpText);
      drawText(ctx, name, { x: box.x + 20, y, color: nameColor });
      if (aimed.includes(f)) drawCursor(ctx, { x: box.x + 20, y, t: this.t });
      if (!ko && f.guard > 0) {
        // Prefer the free gutter between name and PV; widen only into empty space if needed.
        const gap = hpStart - nameEnd;
        const x = gap >= 9 ? nameEnd + Math.floor((gap - 7) / 2) + 1 : box.x + 4;
        // One-pixel light rim follows the shield silhouette so it reads at 1x in every theme.
        ctx.fillStyle = "#f8f8f8";
        ctx.fillRect(x, y + 1, 5, 1);
        ctx.fillRect(x - 1, y + 2, 7, 4);
        ctx.fillRect(x, y + 6, 5, 2);
        ctx.fillRect(x + 1, y + 8, 3, 1);
        drawGuardBadge(ctx, x, y + 2);
      }
      const hpColor = ko ? "#f86060" : f.hp < f.maxHp / 4 ? "#f8c060" : "#f8f8f8";
      drawText(ctx, hpText, { x: box.x + 114, y, align: "right", color: hpColor });
      drawText(ctx, String(f.mp), { x: box.x + 138, y, align: "right", color: "#88c0f8" });
      const barX = box.x + 145;
      const barY = y + 4;
      drawBar(ctx, {
        x: barX,
        y: barY,
        w: 21,
        value: f.atb,
        color: f.atb >= 1 ? "#f8c040" : "#58a0f8",
        back: "#685878",
      });
      // Light end caps keep the channel visible even when the bar is empty.
      ctx.fillStyle = "#f8f8f8";
      ctx.fillRect(barX - 1, barY - 1, 1, 5);
      ctx.fillRect(barX + 21, barY - 1, 1, 5);
    });
  }

  private drawMenus(ctx: CanvasRenderingContext2D): void {
    const box = { x: 178, y: 164, w: 74, h: 56 };
    if (this.ui === "idle") {
      drawWindow(ctx, box);
      this.command.items.forEach((it, i) => {
        drawText(ctx, it.label, { x: box.x + 20, y: box.y + 6 + i * LINE_H, color: "#787078" });
      });
      return;
    }
    this.command.draw(ctx, box, this.ui === "command");
    if (this.ui === "techs" || this.ui === "items") {
      // Top of the screen keeps the party and the status panel visible.
      const lines = wrapText(this.currentDesc(), 232).filter(Boolean).slice(0, 2);
      const barH = lines.length > 1 ? 34 : 22;
      this.list.draw(ctx, { x: 4, y: 8 + barH, w: 248, h: 62 });
      if (lines.length > 0) {
        drawWindow(ctx, { x: 4, y: 6, w: 248, h: barH });
        lines.forEach((line, i) => drawText(ctx, line, { x: 12, y: 11 + i * LINE_H }));
      }
    }
    if (this.ui === "target") {
      for (const f of this.aimed()) {
        drawCursor(ctx, { x: f.x - f.size[0] / 2 - 2, y: f.y - f.size[1] / 2 - 6, t: this.t });
      }
      drawWindow(ctx, { x: 4, y: 6, w: 248, h: 22 });
      drawText(ctx, `${this.pendingName()}:`, { x: 12, y: 11, color: "#f8c060" });
      drawText(ctx, this.targetLabel(), { x: 12 + measureText(`${this.pendingName()}: `), y: 11 });
    }
  }

  private aimed(): Fighter[] {
    if (this.targetAll) return this.targets;
    const f = this.targets[this.targetIndex];
    return f ? [f] : [];
  }

  private pendingName(): string {
    const p = this.pending;
    if (p?.kind === "tech") return p.option.tech.name;
    if (p?.kind === "item") return p.item.name;
    return "Atacar";
  }

  private targetLabel(): string {
    const f = this.targets[this.targetIndex];
    if (this.targetAll) return f?.side === "enemy" ? "Todos los enemigos" : "Todo el grupo";
    if (!f) return "";
    return f.side === "enemy" ? f.name : `${f.name}  PV ${f.hp}/${f.maxHp}`;
  }

  private currentDesc(): string {
    if (this.ui === "techs") {
      const o = this.techOptions[this.list.index];
      if (!o) return "";
      return o.reason || heroText(o.tech.desc);
    }
    return itemDef(this.itemIds[this.list.index] ?? "")?.desc ?? "";
  }
}

function bestStats(users: Fighter[]): Stats {
  const first = users[0];
  if (!first) throw new Error("Técnica sin usuarios");
  const pick = (k: keyof Stats): number => Math.max(...users.map((u) => u.stats[k]));
  const bonus = 1 + (users.length - 1) * 0.15;
  return {
    fuerza: Math.round(pick("fuerza") * bonus),
    aguante: first.stats.aguante,
    velocidad: first.stats.velocidad,
    magia: Math.round(pick("magia") * bonus),
    precision: pick("precision"),
    evasion: first.stats.evasion,
    defMagica: first.stats.defMagica,
  };
}
