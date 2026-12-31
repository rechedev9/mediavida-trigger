import { playMusic, playSfx, stopMusic, type MusicId, type SfxId } from "../audio/audio";
import type { LegendEntry, MapDef, NpcDef, Script, SpawnDef } from "../data/map-types";
import { mapDef } from "../data/maps";
import { campaignMap } from "../data/timeline";
import { drawLanStomp } from "./lan-pulse";
import { drawLanDirection, shadeLanRunner } from "./lan-direction";
import { drawLanContactShadow, lanActorLight } from "./lan-reflection";
import { drawCuevaArt } from "./cueva-art";
import { drawNpcPairs } from "./npc-pairs";
import { drawScenery, drawTimeline } from "./timeline-art";
import { crossesEra, PortalCrossing } from "./portal-crossing";
import {
  bannerAlpha,
  drawEncounterRadii,
  drawGuidePanel,
  drawGuideRoute,
  drawGuideTarget,
  drawNotice,
  ENCOUNTER_RADIUS,
  findGuidePath,
  guideLines,
  guidePlan,
  ROUTE_CLEARANCE,
  type GuidePlan,
  type GuidePoint,
} from "./field-guide";
import { addItem } from "./inventory";
import { memberDef, memberName } from "../data/party";
import { ENEMIES } from "../data/enemies";
import { itemDef } from "../data/items";
import type { Dir } from "../data/types";
import { drawText, drawWindow, measureText, wrapText } from "../engine/gfx";
import { isHeld, wasPressed } from "../engine/input";
import type { Scene } from "../engine/scene";
import { SCREEN_H, SCREEN_W } from "../engine/screen";
import {
  drawTile,
  loadTileset,
  TILE,
  tileIsOver,
  tileIsSolid,
  type Tileset,
} from "../engine/tilemap";
import { autotile } from "./autotile";
import { BattleScene } from "./battle";
import { camp, tacticalCampaign, visit } from "./tactics/campaign";
import { isTacticalEncounter, tacticalEnabled } from "./tactics/mode";
import { prepareBattle, negotiate } from "./tactics/encounter";
import { TacticalScene } from "./tactics/scene";
import { reward } from "./tactics/rewards";
import { writeBack } from "./tactics/outcome";
import { frame } from "./tactics/framing";
import { milestones } from "./tactics/milestone";
import { choose, dialoguePose, say } from "./dialogue";
import { EndingScene } from "./ending";
import { fadeTo, game, shake } from "./game";
import { GameOverScene } from "./gameover";
import { MenuScene } from "./menu";
import type { Encounter, ScriptApi } from "./script-api";
import { ShopScene } from "./shop";
import {
  drawActor,
  drawShadow,
  IDLE_GESTURE_DURATION,
  IDLE_GESTURE_OFFSETS,
  IDLE_GESTURE_PERIOD,
  resolveActorFrame,
} from "./sprites";
import {
  activeIds,
  flag,
  joinParty,
  restoreAll,
  saveGame,
  setFlag,
  type GameState,
  loadGame,
  isDemoMode,
} from "./state";
import { formatPlaytime } from "./save-info";

type Actor = {
  id: string;
  sheet: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  t: number;
  /** Accumulated pixels actually walked, to keep the step phase tied to distance. */
  dist: number;
  /** Local idle-gesture phase in seconds (0..IDLE_GESTURE_PERIOD), never shared across scenes. */
  gestureT: number;
};

type Npc = Actor & { def: NpcDef; visible: boolean; wanderT: number };

/** `tile` is the legend tile used for logic; `draw` is the autotiled name shown on screen. */
type Cell = { tile: string; solid: boolean; draw: string };

const WALK = 72;
const RUN = 124;
const FOLLOW_GAP = 14;
const CORNER_SLIDE = 6;
const BIG_SPRITE = 64;
const LANDMARK_MARGIN = 2;

function isBigEnemy(show: string): boolean {
  const size = ENEMIES[show]?.size;
  return !!size && (size[0] >= BIG_SPRITE || size[1] >= BIG_SPRITE);
}

/** Large bosses never dip above their tile row, so a small camera margin always fits. */
function spawnBob(mapId: string, show: string, time: number, tileX: number): number {
  const bob = Math.round(Math.sin(time * 3 + tileX) * 1.5);
  return mapId === "nucleo" && isBigEnemy(show) ? Math.max(0, bob) : bob;
}
const DIR_VEC: Record<Dir, [number, number]> = {
  down: [0, 1],
  up: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

function facingTag(a: Actor): { tag: string; flip: boolean } {
  const side = a.dir === "left" || a.dir === "right";
  const base = side ? "side" : a.dir;
  return { tag: `${a.moving ? "walk" : "idle"}-${base}`, flip: a.dir === "right" };
}

export class FieldScene implements Scene, ScriptApi {
  readonly transparent = false;
  private map: MapDef = mapDef("plaza");
  private set: Tileset | null = null;
  private cells: Cell[][] = [];
  private over: (string | null)[][] = [];
  private player: Actor = {
    id: "novato",
    sheet: "chars/novato",
    color: "#f88820",
    x: 0,
    y: 0,
    dir: "down",
    moving: false,
    t: 0,
    dist: 0,
    gestureT: 0,
  };
  private followers: Actor[] = [];
  private trail: { x: number; y: number; dir: Dir }[] = [];
  private npcs: Npc[] = [];
  private defeated = new Set<string>();
  private cooldown = 0;
  private busy = 0;
  private crossing: PortalCrossing | undefined;
  private banner = 0;
  private cam = { x: 0, y: 0 };
  private firedTriggers = new Set<string>();
  private walking = false;
  /** Ventana local de reacción de CRT del pisotón del Gran Troll (segundos restantes). */
  private lanStompRemaining = 0;
  /** Encuentros de los que el jugador se retiró: no reabren hasta salir del radio o pulsar Z. */
  private dismissed = new Set<string>();
  /** Aviso breve tras retirarse de un encuentro (segundos restantes). */
  private notice = 0;
  private routeKey = "";
  private routePath: GuidePoint[] = [];

  get state(): GameState {
    return game.state;
  }

  private get w(): number {
    return this.cells[0]?.length ?? 0;
  }

  private get h(): number {
    return this.cells.length;
  }

  async enter(o: { map: string; x: number; y: number; dir: Dir }): Promise<void> {
    this.busy++;
    await this.load(o);
    this.busy--;
    void fadeTo({ alpha: 0, seconds: 0.6 });
    this.arrive();
  }

  private arrive(): void {
    const enter = this.map.onEnter;
    if (!tacticalCampaign()) {
      if (enter) void this.run(enter);
      return;
    }
    void this.run(async (api) => {
      await enter?.(api);
      await visit(api);
    });
  }

  private async load(o: { map: string; x: number; y: number; dir: Dir }): Promise<void> {
    this.map = campaignMap(mapDef(o.map), this.state);
    this.set = await loadTileset(this.map.tileset);
    this.parseMap();
    this.defeated.clear();
    this.firedTriggers.clear();
    this.lanStompRemaining = 0;
    this.dismissed.clear();
    this.notice = 0;
    this.routeKey = "";
    this.routePath = [];
    this.state.map = o.map;
    this.state.x = o.x;
    this.state.y = o.y;
    this.state.dir = o.dir;
    this.player.x = o.x * TILE + TILE / 2;
    this.player.y = o.y * TILE + TILE;
    this.player.dir = o.dir;
    this.player.moving = false;
    this.player.dist = 0;
    this.player.gestureT = IDLE_GESTURE_OFFSETS[this.player.sheet] ?? 0;
    this.trail = [];
    this.rebuildFollowers();
    // Keep map indices stable without drawing animation RNG for hidden tactical props.
    this.npcs = this.map.npcs.map((def) => {
      const enabled = this.includeNpc(def);
      return {
        id: def.id,
        sheet: def.sprite ? `chars/${def.sprite}` : "",
        color: def.color ?? "#a08868",
        x: def.x * TILE + TILE / 2,
        y: def.y * TILE + TILE,
        dir: def.dir ?? "down",
        moving: false,
        t: enabled ? Math.random() : 0,
        dist: 0,
        gestureT: def.sprite ? (IDLE_GESTURE_OFFSETS[`chars/${def.sprite}`] ?? 0) : 0,
        def,
        visible: this.npcVisible(def),
        wanderT: enabled ? 1 + Math.random() * 2 : 0,
      };
    });
    this.banner = 2.5;
    this.updateCamera();
    playMusic(this.map.music);
  }

  private includeNpc(def: NpcDef): boolean {
    if (def.id === "registro-lan" && !tacticalEnabled()) return false;
    if (def.id === "papeletas-125" && !tacticalCampaign()) return false;
    return true;
  }

  private npcVisible(def: NpcDef): boolean {
    if (!this.includeNpc(def)) return false;
    if (def.showIf && !flag(this.state, def.showIf)) return false;
    if (def.hideIf && flag(this.state, def.hideIf)) return false;
    return true;
  }

  private parseMap(): void {
    const set = this.set;
    const fallback: LegendEntry = Object.values(this.map.legend)[0] ?? {
      tile: "floor",
      solid: false,
    };
    const width = Math.max(...this.map.ground.map((r) => Array.from(r).length));
    this.cells = this.map.ground.map((row) => {
      const chars = Array.from(row);
      return Array.from({ length: width }, (_, x) => {
        const e = this.map.legend[chars[x] ?? ""] ?? fallback;
        const known = set ? tileIsSolid(set, e.tile) : null;
        return { tile: e.tile, solid: e.solid || known === true, draw: e.tile };
      });
    });
    this.over = this.cells.map((row) => row.map(() => null));
    // The cell under a crown or awning is solid, so no head pokes out above it.
    this.map.ground.forEach((row, y) => {
      Array.from(row).forEach((c, x) => {
        const above = this.map.legend[c]?.above;
        const line = this.over[y - 1];
        const cell = this.cells[y - 1]?.[x];
        if (!above || !line || !cell) return;
        line[x] = above;
        cell.solid = true;
      });
    });
    const has = (name: string): boolean => set?.tiles.has(name) ?? false;
    const tileset = this.map.tileset;
    const grid = this.cells.map((row) => row.map((c) => c.tile));
    const drawn = autotile({ grid, tileset, has });
    this.cells.forEach((row, y) =>
      row.forEach((c, x) => {
        c.draw = drawn[y]?.[x] ?? c.tile;
      }),
    );
    this.over = autotile({ grid: this.over, tileset, has });
  }

  private alignedGesturePhase(sheet: string): number {
    const own = IDLE_GESTURE_OFFSETS[sheet];
    if (own === undefined) return 0;
    const refOffset = IDLE_GESTURE_OFFSETS[this.player.sheet] ?? 0;
    const phase = this.player.gestureT + (own - refOffset);
    return ((phase % IDLE_GESTURE_PERIOD) + IDLE_GESTURE_PERIOD) % IDLE_GESTURE_PERIOD;
  }

  rebuildFollowers(preserveGesture = false): void {
    const previous = preserveGesture
      ? new Map(this.followers.map((f) => [f.id, f.gestureT]))
      : new Map<string, number>();
    const ids = activeIds(this.state);
    const leader = ids[0] ?? "novato";
    const def = memberDef(leader);
    this.player.id = leader;
    this.player.sheet = `chars/${leader}`;
    this.player.color = def.color;
    this.followers = ids.slice(1).map((id) => {
      const sheet = `chars/${id}`;
      return {
        id,
        sheet,
        color: memberDef(id).color,
        x: this.player.x,
        y: this.player.y,
        dir: this.player.dir,
        moving: false,
        t: 0,
        dist: 0,
        gestureT: previous.get(id) ?? this.alignedGesturePhase(sheet),
      };
    });
  }

  private async run(script: Script | undefined): Promise<void> {
    if (!script) return;
    this.busy++;
    this.cancelIdleGestures();
    try {
      await script(this);
    } finally {
      this.busy--;
    }
  }

  /** Ends the current pulse for every actor; the next one only starts in a new cycle. */
  private cancelIdleGestures(): void {
    for (const a of [this.player, ...this.followers, ...this.npcs]) {
      if (IDLE_GESTURE_OFFSETS[a.sheet] === undefined) continue;
      if (a.gestureT < IDLE_GESTURE_DURATION) a.gestureT = IDLE_GESTURE_DURATION;
    }
  }

  private advanceGesture(a: Actor, dt: number, interrupted: boolean): void {
    if (IDLE_GESTURE_OFFSETS[a.sheet] === undefined) return;
    let phase = a.gestureT + dt;
    if (phase >= IDLE_GESTURE_PERIOD) phase %= IDLE_GESTURE_PERIOD;
    if (interrupted && phase < IDLE_GESTURE_DURATION) phase = IDLE_GESTURE_DURATION;
    a.gestureT = phase;
  }

  private updateIdleGestures(dt: number): void {
    const paused = this.busy > 0 || this.walking;
    this.advanceGesture(this.player, dt, paused || this.player.moving);
    for (const f of this.followers) this.advanceGesture(f, dt, paused || f.moving);
    for (const n of this.npcs) this.advanceGesture(n, dt, paused || n.moving);
  }

  private idleGestureOn(a: Actor): boolean {
    if (this.busy > 0 || this.walking || a.moving) return false;
    if (this.state.settings.reducedMotion) return false;
    if (IDLE_GESTURE_OFFSETS[a.sheet] === undefined) return false;
    return a.gestureT < IDLE_GESTURE_DURATION;
  }

  // ---- movement and collision ----

  private solidAt(px: number, py: number): boolean {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return true;
    if (this.cells[ty]?.[tx]?.solid) return true;
    if (this.map.chests.some((c) => c.x === tx && c.y === ty)) return true;
    return false;
  }

  private blockedBy(o: { x: number; y: number; self: Actor | null }): boolean {
    const box = { l: o.x - 5, r: o.x + 5, t: o.y - 6, b: o.y - 1 };
    for (const [cx, cy] of [
      [box.l, box.t],
      [box.r, box.t],
      [box.l, box.b],
      [box.r, box.b],
    ] as const) {
      if (this.solidAt(cx, cy)) return true;
    }
    const actors: Actor[] = [
      ...this.npcs.filter((n) => n.visible),
      ...(o.self === this.player ? [] : [this.player]),
    ];
    const self = o.self;
    const hits = (a: Actor, x: number, y: number): boolean =>
      Math.abs(a.x - x) < 11 && Math.abs(a.y - y) < 8;
    // An actor already overlapping another (a wanderer stepped in) may still move apart.
    const apart = (a: Actor): boolean =>
      self !== null &&
      hits(a, self.x, self.y) &&
      Math.hypot(a.x - o.x, a.y - o.y) > Math.hypot(a.x - self.x, a.y - self.y);
    return actors.some((a) => a !== self && hits(a, o.x, o.y) && !apart(a));
  }

  /** Slides the player past a corner they only clip by a few pixels. */
  private nudge(o: { dx: number; dy: number; speed: number }): void {
    const p = this.player;
    for (let off = 1; off <= CORNER_SLIDE; off++) {
      for (const side of [-1, 1]) {
        const sx = o.dy !== 0 ? side * off : 0;
        const sy = o.dx !== 0 ? side * off : 0;
        const ahead = { x: p.x + sx + o.dx * o.speed, y: p.y + sy + o.dy * o.speed, self: p };
        if (this.blockedBy(ahead)) continue;
        const step = Math.min(o.speed, off);
        const next = { x: p.x + Math.sign(sx) * step, y: p.y + Math.sign(sy) * step, self: p };
        if (!this.blockedBy(next)) {
          p.x = next.x;
          p.y = next.y;
        }
        return;
      }
    }
  }

  private movePlayer(dt: number): void {
    let dx = 0;
    let dy = 0;
    if (isHeld("left")) dx -= 1;
    if (isHeld("right")) dx += 1;
    if (isHeld("up")) dy -= 1;
    if (isHeld("down")) dy += 1;
    const p = this.player;
    p.moving = dx !== 0 || dy !== 0;
    if (!p.moving) return;
    if (dx !== 0 && dy === 0) p.dir = dx < 0 ? "left" : "right";
    else if (dy !== 0 && dx === 0) p.dir = dy < 0 ? "up" : "down";
    else if (!(DIR_VEC[p.dir][0] === dx || DIR_VEC[p.dir][1] === dy))
      p.dir = dy < 0 ? "up" : "down";
    const speed = (isHeld("run") ? RUN : WALK) * dt * (dx !== 0 && dy !== 0 ? 0.7071 : 1);
    const ox = p.x;
    const oy = p.y;
    if (dx !== 0 && !this.blockedBy({ x: p.x + dx * speed, y: p.y, self: p })) p.x += dx * speed;
    if (dy !== 0 && !this.blockedBy({ x: p.x, y: p.y + dy * speed, self: p })) p.y += dy * speed;
    if (p.x === ox && p.y === oy && (dx === 0 || dy === 0)) this.nudge({ dx, dy, speed });
    if (p.x !== ox || p.y !== oy) {
      p.dist += Math.hypot(p.x - ox, p.y - oy);
      this.trail.unshift({ x: p.x, y: p.y, dir: p.dir });
      if (this.trail.length > FOLLOW_GAP * 3 + 1) this.trail.length = FOLLOW_GAP * 3 + 1;
    } else {
      p.moving = false;
    }
  }

  private updateFollowers(): void {
    this.followers.forEach((f, i) => {
      const step = this.trail[(i + 1) * FOLLOW_GAP] ?? this.trail.at(-1);
      if (!step) {
        f.moving = false;
        return;
      }
      f.moving = this.player.moving && (f.x !== step.x || f.y !== step.y);
      if (f.x !== step.x || f.y !== step.y) f.dist += Math.hypot(step.x - f.x, step.y - f.y);
      f.x = step.x;
      f.y = step.y;
      f.dir = step.dir;
    });
  }

  private updateNpcs(dt: number): void {
    for (const n of this.npcs) {
      n.t += dt;
      if (!n.def.wander || !n.visible || this.busy > 0) continue;
      n.wanderT -= dt;
      if (n.wanderT > 0) continue;
      n.wanderT = 2 + Math.random() * 3;
      const dirs: Dir[] = ["down", "up", "left", "right"];
      const dir = dirs[Math.floor(Math.random() * 4)] ?? "down";
      const [vx, vy] = DIR_VEC[dir];
      const home = { x: n.def.x * TILE + TILE / 2, y: n.def.y * TILE + TILE };
      const nx = n.x + vx * TILE;
      const ny = n.y + vy * TILE;
      if (Math.abs(nx - home.x) > TILE * 2 || Math.abs(ny - home.y) > TILE * 2) continue;
      if (this.blockedBy({ x: nx, y: ny, self: n })) {
        n.dir = dir;
        continue;
      }
      void this.walkActor({ a: n, steps: [dir], speed: 32 });
    }
  }

  private walkActor(o: { a: Actor; steps: Dir[]; speed: number }): Promise<void> {
    const a = o.a;
    return o.steps.reduce<Promise<void>>(
      (p, dir) =>
        p.then(async () => {
          a.dir = dir;
          a.moving = true;
          const [vx, vy] = DIR_VEC[dir];
          const sx = a.x;
          const sy = a.y;
          await game.timers.tween(TILE / o.speed, (k) => {
            const nx = sx + vx * TILE * k;
            const ny = sy + vy * TILE * k;
            a.dist += Math.hypot(nx - a.x, ny - a.y);
            a.x = nx;
            a.y = ny;
          });
          a.moving = false;
        }),
      Promise.resolve(),
    );
  }

  // ---- interaction ----

  private frontPoint(): { x: number; y: number } {
    const [vx, vy] = DIR_VEC[this.player.dir];
    return { x: this.player.x + vx * 14, y: this.player.y - 4 + vy * 14 };
  }

  private interact(): void {
    if (this.rearmSpawn()) return;
    const action = this.interaction();
    if (action) void this.run(action.script);
  }

  /** Pulsar Z dentro del radio de un encuentro del que te retiraste lo reabre. */
  private rearmSpawn(): boolean {
    for (const s of this.map.spawns) {
      if (!this.dismissed.has(s.id) || !this.spawnVisible(s)) continue;
      if (this.spawnDistance(s) > ENCOUNTER_RADIUS) continue;
      this.dismissed.delete(s.id);
      this.notice = 0;
      return true;
    }
    return false;
  }

  private interaction(): { label: string; script: Script } | null {
    if (this.busy > 0) return null;
    const f = this.frontPoint();
    const tx = Math.floor(f.x / TILE);
    const ty = Math.floor(f.y / TILE);
    const [vx, vy] = DIR_VEC[this.player.dir];
    const near = (n: Npc, reach: number): boolean =>
      Math.abs(n.x - (f.x + vx * reach)) < 12 && Math.abs(n.y - 4 - (f.y + vy * reach)) < 12;
    // The second probe reaches across shop counters.
    const npc =
      this.npcs.find((n) => n.visible && near(n, 0)) ??
      this.npcs.find((n) => n.visible && near(n, 16));
    const talk = npc?.def.talk;
    if (npc && talk) {
      return {
        label: npc.id === "terminal" ? "Usar terminal" : npc.def.sprite ? "Hablar" : "Examinar",
        script: (api) => {
          if (npc.def.sprite) npc.dir = opposite(this.player.dir);
          return talk(api);
        },
      };
    }
    const chest = this.map.chests.find((c) => c.x === tx && c.y === ty);
    if (chest) {
      const key = `chest:${this.map.id}:${chest.id}`;
      if (flag(this.state, key)) return null;
      return {
        label: "Abrir",
        script: (api) => {
          setFlag(this.state, key);
          return api.give(chest.item, chest.n ?? 1);
        },
      };
    }
    const ptx = Math.floor(this.player.x / TILE);
    const pty = Math.floor((this.player.y - 4) / TILE);
    const save = this.map.saves.find(
      (s) => (s.x === tx && s.y === ty) || (s.x === ptx && s.y === pty),
    );
    return save
      ? { label: "Guardar", script: () => (tacticalCampaign() ? camp(this) : this.saveMenu()) }
      : null;
  }

  private checkWarps(): void {
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 4) / TILE);
    for (const w of this.map.warps) {
      const inside = tx >= w.x && tx < w.x + (w.w ?? 1) && ty >= w.y && ty < w.y + (w.h ?? 1);
      if (!inside) continue;
      if (w.requires && !flag(this.state, w.requires)) {
        const [vx, vy] = DIR_VEC[this.player.dir];
        this.player.x -= vx * 6;
        this.player.y -= vy * 6;
        if (w.lockedText) {
          const text = w.lockedText;
          void this.run((api) => api.say(null, text));
        }
        return;
      }
      void this.run(async () => {
        playSfx("door");
        await this.warp({ map: w.to, x: w.tx, y: w.ty, dir: w.dir ?? this.player.dir });
      });
      return;
    }
  }

  private checkTriggers(): void {
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 4) / TILE);
    for (const t of this.map.triggers) {
      if (tx < t.x || tx >= t.x + t.w || ty < t.y || ty >= t.y + t.h) continue;
      if (t.requires && !flag(this.state, t.requires)) continue;
      if (t.flag && flag(this.state, t.flag)) continue;
      if (this.firedTriggers.has(t.id)) continue;
      this.firedTriggers.add(t.id);
      const fl = t.flag;
      void this.run(async (api) => {
        if (fl) setFlag(this.state, fl);
        await t.run(api);
      });
      return;
    }
  }

  private spawnVisible(s: SpawnDef): boolean {
    if (flag(this.state, `agreement:${this.map.id}:${s.id}`)) return false;
    if (this.defeated.has(s.id)) return false;
    if (s.flag && flag(this.state, s.flag)) return false;
    if (s.requires && !flag(this.state, s.requires)) return false;
    return true;
  }

  private spawnDistance(s: Pick<SpawnDef, "x" | "y">): number {
    const sx = s.x * TILE + TILE / 2;
    const sy = s.y * TILE + TILE;
    return Math.hypot(sx - this.player.x, sy - this.player.y);
  }

  private checkSpawns(): void {
    for (const s of this.map.spawns) {
      if (
        this.dismissed.has(s.id) &&
        (!this.spawnVisible(s) || this.spawnDistance(s) > ENCOUNTER_RADIUS)
      ) {
        this.dismissed.delete(s.id);
      }
    }
    if (this.cooldown > 0) return;
    for (const s of this.map.spawns) {
      if (!this.spawnVisible(s)) continue;
      if (this.dismissed.has(s.id)) continue;
      if (this.spawnDistance(s) > ENCOUNTER_RADIUS) continue;
      void this.run(async (api) => {
        const tactical = tacticalCampaign() || isTacticalEncounter(this.map.id, s.encounter);
        if (tacticalCampaign()) {
          const gains = milestones(this.state);
          if (gains.length) await say(null, gains.join("\n"));
        }
        const choice = tactical ? await negotiate(api, s) : "fight";
        if (choice === "leave") {
          this.dismissed.add(s.id);
          this.notice = 3.5;
          this.sfx("cancel");
          return;
        }
        if (choice === "fight" && s.before) await s.before(api);
        const won = choice === "deal" || (await this.battle(s.encounter, s));
        if (!won) return;
        if (choice === "deal") {
          const paid = this.map.id === "lan" && s.id === "s3" && api.flag("s3-bargain") === 3;
          const lines = reward(
            this.state,
            s.encounter,
            `${this.map.id}:${s.id}`,
            paid ? "paid" : "deal",
          );
          this.setFlag(`agreement:${this.map.id}:${s.id}`);
          if (lines.length) await say(null, lines.join("\n"));
        }
        this.defeated.add(s.id);
        if (s.flag) this.setFlag(s.flag);
        if (s.after) await s.after(api);
      });
      return;
    }
  }

  // ---- scene ----

  update(dt: number): void {
    this.banner = Math.max(0, this.banner - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.notice = Math.max(0, this.notice - dt);
    this.lanStompRemaining = Math.max(0, this.lanStompRemaining - dt);
    this.player.t += dt;
    for (const f of this.followers) f.t += dt;
    this.updateNpcs(dt);
    if (this.busy === 0) {
      this.movePlayer(dt);
      this.updateFollowers();
      if (wasPressed("confirm")) this.interact();
      else if (wasPressed("menu"))
        void this.run(async () => {
          await game.stack.run(new MenuScene());
          this.rebuildFollowers(true);
        });
      if (this.busy === 0) this.checkWarps();
      if (this.busy === 0) this.checkTriggers();
      if (this.busy === 0) this.checkSpawns();
    } else {
      if (!this.walking) this.player.moving = false;
      this.updateFollowers();
    }
    this.updateIdleGestures(dt);
    this.state.x = Math.floor(this.player.x / TILE);
    this.state.y = Math.floor((this.player.y - 1) / TILE);
    this.state.dir = this.player.dir;
    this.updateCamera();
  }

  private updateCamera(): void {
    const mw = this.w * TILE;
    const mh = this.h * TILE;
    const cx = this.player.x - SCREEN_W / 2;
    const cy = this.player.y - 16 - SCREEN_H / 2;
    let x = mw <= SCREEN_W ? (mw - SCREEN_W) / 2 : Math.max(0, Math.min(mw - SCREEN_W, cx));
    let y = mh <= SCREEN_H ? (mh - SCREEN_H) / 2 : Math.max(0, Math.min(mh - SCREEN_H, cy));
    // Keep a large visible boss framed with the player in the Núcleo, with a 2 px top
    // margin for its bob. When the player walks down past the point where both fit, the
    // clamp yields continuously to the player's position instead of jumping to the edge.
    for (const s of this.map.spawns) {
      if (this.map.id !== "nucleo" || !this.spawnVisible(s) || !isBigEnemy(s.show)) continue;
      const size = ENEMIES[s.show]?.size;
      if (!size) continue;
      const sx = s.x * TILE + TILE / 2;
      const sy = s.y * TILE + TILE;
      if (sy > this.player.y) continue;
      const left = sx - size[0] / 2 - LANDMARK_MARGIN;
      const right = sx + size[0] / 2 + LANDMARK_MARGIN;
      const top = sy - size[1] - LANDMARK_MARGIN;
      const pLeft = this.player.x - 8;
      const pRight = this.player.x + 8;
      if (Math.max(right, pRight) - Math.min(left, pLeft) > SCREEN_W) continue;
      if (mw > SCREEN_W) {
        const lo = Math.max(0, Math.max(right, pRight) - SCREEN_W);
        const hi = Math.min(mw - SCREEN_W, Math.min(left, pLeft));
        if (lo <= hi) x = Math.max(lo, Math.min(hi, x));
      }
      if (mh > SCREEN_H) {
        const lo = Math.max(sy - SCREEN_H, this.player.y - SCREEN_H);
        y = Math.max(lo, Math.min(top, y));
      }
    }
    this.cam.x = x;
    this.cam.y = y;
  }

  private isTalking(): boolean {
    const top = game.stack.top;
    return top !== null && top !== this;
  }

  private guide(): GuidePlan | null {
    const pcAvailable = Boolean(this.npc("registro-lan")?.visible);
    return guidePlan(this.state, this.map, pcAvailable);
  }

  private guideBlocked(x: number, y: number): boolean {
    if (this.cells[y]?.[x]?.solid) return true;
    if (this.map.chests.some((c) => c.x === x && c.y === y)) return true;
    if (
      this.map.warps.some(
        (w) => x >= w.x && x < w.x + (w.w ?? 1) && y >= w.y && y < w.y + (w.h ?? 1),
      )
    ) {
      return true;
    }
    if (
      this.npcs.some(
        (n) => n.visible && Math.floor(n.x / TILE) === x && Math.floor((n.y - 1) / TILE) === y,
      )
    ) {
      return true;
    }
    for (const s of this.map.spawns) {
      if (!this.spawnVisible(s)) continue;
      const sx = s.x * TILE + TILE / 2;
      const sy = s.y * TILE + TILE;
      const cx = (x + 0.5) * TILE;
      const cy = (y + 1) * TILE;
      if (Math.hypot(cx - sx, cy - sy) <= ENCOUNTER_RADIUS + ROUTE_CLEARANCE) return true;
    }
    return false;
  }

  private guideRoute(plan: GuidePlan): GuidePoint[] {
    const pc = plan.optionalPc;
    if (!pc) return [];
    const px = Math.floor(this.player.x / TILE);
    const py = Math.floor((this.player.y - 1) / TILE);
    const spawns = this.map.spawns
      .filter((s) => this.spawnVisible(s))
      .map((s) => s.id)
      .join(",");
    const npcs = this.npcs
      .filter((n) => n.visible)
      .map((n) => `${n.x}|${n.y}`)
      .join(",");
    const key = `${this.map.id}:${px},${py}:${pc.standX},${pc.standY}:${spawns}:${npcs}`;
    if (key === this.routeKey) return this.routePath;
    this.routeKey = key;
    this.routePath =
      findGuidePath({
        width: this.w,
        height: this.h,
        from: { x: px, y: py },
        to: { x: pc.standX, y: pc.standY },
        blocked: (x, y) => this.guideBlocked(x, y),
      }) ?? [];
    return this.routePath;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    this.drawWorld(ctx);
    if (this.crossing) {
      this.crossing.draw(
        ctx,
        this.player.x - Math.round(this.cam.x),
        this.player.y - 16 - Math.round(this.cam.y),
      );
      return;
    }
    const talking = this.isTalking();
    if (this.banner > 0) {
      const title = this.map.name;
      const fullW = measureText(title) + 24;
      const box = { x: (SCREEN_W - fullW) / 2, y: 8, w: fullW, h: 24 };
      const camX = Math.round(this.cam.x);
      const camY = Math.round(this.cam.y);
      const bosses = this.map.spawns.flatMap((s) => {
        if (!this.spawnVisible(s)) return [];
        const size = ENEMIES[s.show]?.size;
        if (!size || (size[0] < 64 && size[1] < 64)) return [];
        const cx = s.x * TILE + TILE / 2 - camX;
        const ground = s.y * TILE + TILE - camY;
        const rect = {
          left: cx - size[0] / 2,
          right: cx + size[0] / 2,
          top: ground - size[1],
          bottom: ground,
        };
        return rect.right > 0 && rect.left < SCREEN_W && rect.bottom > 0 && rect.top < SCREEN_H
          ? [rect]
          : [];
      });
      const hits = (r: typeof box, b: (typeof bosses)[number]): boolean =>
        r.x < b.right && r.x + r.w > b.left && r.y < b.bottom && r.y + r.h > b.top;
      const blocking = bosses.filter((b) => hits(box, b));
      ctx.globalAlpha = bannerAlpha(this.banner, talking);
      if (blocking.length === 0) {
        drawWindow(ctx, box);
        drawText(ctx, title, { x: SCREEN_W / 2, y: 14, align: "center", color: "#f8c060" });
      } else {
        const leftEdge = Math.min(...blocking.map((b) => b.left));
        const rightEdge = Math.max(...blocking.map((b) => b.right));
        const rightSpace = SCREEN_W - rightEdge - 8;
        const leftSpace = leftEdge - 8;
        const toRight = rightSpace >= leftSpace;
        const space = Math.max(0, toRight ? rightSpace : leftSpace);
        const lines = wrapText(title, Math.max(24, Math.min(60, space - 12)));
        const textW = Math.max(...lines.map(measureText));
        const w = textW + 12;
        const h = lines.length * 12 + 12;
        const x = toRight ? SCREEN_W - w - 4 : 4;
        drawWindow(ctx, { x, y: 8, w, h });
        lines.forEach((line, i) =>
          drawText(ctx, line, {
            x: toRight ? x + 6 : x + w / 2,
            y: 14 + i * 12,
            ...(toRight ? {} : { align: "center" as const }),
            color: "#f8c060",
          }),
        );
      }
      ctx.globalAlpha = 1;
    }
    if (this.busy === 0 && !talking) {
      const plan = this.guide();
      if (plan) {
        const camX = Math.round(this.cam.x);
        const camY = Math.round(this.cam.y);
        if (plan.target) drawGuideTarget(ctx, plan.target, camX, camY);
        drawGuidePanel(ctx, guideLines(plan));
      }
      if (this.notice > 0) drawNotice(ctx);
    }
    const action = this.interaction();
    if (action) {
      const text = `Z o Enter: ${action.label}`;
      const w = measureText(text) + 16;
      const x = this.player.x - this.cam.x < SCREEN_W / 2 ? SCREEN_W - w - 6 : 6;
      const y = SCREEN_H - 26;
      drawWindow(ctx, { x, y, w, h: 20 });
      drawText(ctx, text, { x: x + 8, y: y + 4 });
    }
  }

  /** Draws the map and actors without the HUD; battles use the terrain alone as their backdrop. */
  drawWorld(ctx: CanvasRenderingContext2D, opts: { actors: boolean } = { actors: true }): void {
    const set = this.set;
    ctx.fillStyle = "#080810";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (!set) return;
    const camX = Math.round(this.cam.x);
    const camY = Math.round(this.cam.y);
    const x0 = Math.max(0, Math.floor(camX / TILE));
    const y0 = Math.max(0, Math.floor(camY / TILE));
    const x1 = Math.min(this.w, Math.ceil((camX + SCREEN_W) / TILE) + 1);
    const y1 = Math.min(this.h, Math.ceil((camY + SCREEN_H) / TILE) + 1);
    const time = game.time;
    const tileTime = this.state.settings.reducedMotion ? 0 : time;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const c = this.cells[y]?.[x];
        if (c)
          drawTile(ctx, set, {
            name: c.draw,
            x: x * TILE - camX,
            y: y * TILE - camY,
            time: tileTime,
            solid: c.solid,
          });
      }
    }
    if (this.map.id === "lan") shadeLanRunner(ctx, camX, camY);
    for (const s of this.map.saves) {
      drawTile(ctx, set, {
        name: "save",
        x: s.x * TILE - camX,
        y: s.y * TILE - camY,
        time: tileTime,
        solid: false,
      });
    }
    for (const c of this.map.chests) {
      const open = flag(this.state, `chest:${this.map.id}:${c.id}`) > 0;
      drawTile(ctx, set, {
        name: open ? "chest-open" : "chest",
        x: c.x * TILE - camX,
        y: c.y * TILE - camY,
        time: tileTime,
        solid: true,
      });
    }
    this.drawOver({ ctx, set, front: false });
    drawTimeline(ctx, this.map, this.state, camX, camY, time);
    if (this.map.id === "lan") drawLanDirection(ctx, this.state, camX, camY);
    drawScenery(ctx, this.map, this.state, camX, camY, time);
    drawNpcPairs(ctx, this.map, this.state, camX, camY, time, this.busy > 0 || this.isTalking());
    if (this.map.id === "cueva") {
      drawCuevaArt(ctx, this.map, this.state, camX, camY, time, {
        x: this.player.x,
        y: this.player.y,
      });
    }
    if (this.lanStompRemaining > 0) {
      drawLanStomp(ctx, this.map, this.state, camX, camY, time, this.lanStompRemaining);
    }
    if (opts.actors && this.busy === 0 && !this.isTalking()) {
      const active = this.map.spawns.filter((s) => this.spawnVisible(s));
      drawEncounterRadii(ctx, active, camX, camY);
      const plan = this.guide();
      if (plan?.optionalPc) drawGuideRoute(ctx, this.guideRoute(plan), camX, camY);
    }
    type Drawable = { y: number; draw: () => void };
    const list: Drawable[] = [];
    for (const s of this.map.spawns) {
      if (!opts.actors || !this.spawnVisible(s)) continue;
      const x = s.x * TILE + TILE / 2 - camX;
      const ground = s.y * TILE + TILE - camY;
      const y = ground + spawnBob(this.map.id, s.show, time, s.x);
      drawShadow(ctx, { x, y: ground, w: 14 });
      list.push({
        y,
        draw: () =>
          drawActor(ctx, {
            sheet: `enemies/${s.show}`,
            tag: "idle",
            t: time,
            x,
            y,
            color: "#c04848",
            size: [16, 18],
          }),
      });
    }
    const actors: Actor[] = opts.actors
      ? [...this.npcs.filter((n) => n.visible && n.sheet), ...this.followers, this.player]
      : [];
    const speaker = dialoguePose(actors);
    for (const a of actors) {
      const x = a.x - camX;
      const y = a.y - camY;
      if (this.map.id === "lan") {
        const { tag, flip } = facingTag(a);
        const pose = resolveActorFrame({
          sheet: a.sheet,
          tag,
          t: a.t,
          distance: a.dist,
          idleGesture: this.idleGestureOn(a),
        });
        if (
          pose &&
          drawLanContactShadow(ctx, {
            sheet: pose.sheet,
            frame: pose.frame,
            x,
            y,
            flip,
          })
        )
          continue;
      }
      drawShadow(ctx, { x, y, w: 12 });
    }
    for (const a of actors) {
      const { tag, flip } = speaker?.actor === a ? speaker : facingTag(a);
      const light =
        this.map.id === "lan"
          ? lanActorLight(this.map, this.state, { x: a.x, y: a.y }, time)
          : undefined;
      list.push({
        y: a.y,
        draw: () =>
          drawActor(ctx, {
            sheet: a.sheet,
            tag,
            t: a.t,
            distance: a.dist,
            idleGesture: this.idleGestureOn(a),
            x: a.x - camX,
            y: a.y - camY,
            flip,
            color: a.color,
            ...(light ? { light } : {}),
          }),
      });
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();
    this.drawOver({ ctx, set, front: true });
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const c = this.cells[y]?.[x];
        if (c && tileIsOver(set, c.draw))
          drawTile(ctx, set, {
            name: c.draw,
            x: x * TILE - camX,
            y: y * TILE - camY,
            time: tileTime,
            solid: false,
          });
      }
    }
  }

  /** Crowns flagged `over` go in front of actors; awnings sit behind the stall keeper. */
  private drawOver(o: { ctx: CanvasRenderingContext2D; set: Tileset; front: boolean }): void {
    const camX = Math.round(this.cam.x);
    const camY = Math.round(this.cam.y);
    const tileTime = this.state.settings.reducedMotion ? 0 : game.time;
    this.over.forEach((row, y) =>
      row.forEach((name, x) => {
        if (!name || tileIsOver(o.set, name) !== o.front) return;
        const px = x * TILE - camX;
        const py = y * TILE - camY;
        if (px <= -TILE || py <= -TILE || px >= SCREEN_W || py >= SCREEN_H) return;
        drawTile(o.ctx, o.set, { name, x: px, y: py, time: tileTime, solid: false });
      }),
    );
  }

  // ---- ScriptApi ----

  say(who: string | null, text: string): Promise<void> {
    this.cancelIdleGestures();
    return say(who, text);
  }

  choose(o: Parameters<typeof choose>[0]): Promise<number> {
    this.cancelIdleGestures();
    return choose(o);
  }

  wait(seconds: number): Promise<void> {
    return game.timers.wait(seconds);
  }

  fadeOut(seconds = 0.4): Promise<void> {
    return fadeTo({ alpha: 1, seconds, color: "#000000" });
  }

  fadeIn(seconds = 0.4): Promise<void> {
    return fadeTo({ alpha: 0, seconds });
  }

  async flash(color: string): Promise<void> {
    await fadeTo({ alpha: 0.9, seconds: 0.08, color });
    await fadeTo({ alpha: 0, seconds: 0.35 });
  }

  shake(seconds: number): void {
    shake(seconds);
    const lanTroll =
      this.map.id === "lan" &&
      this.map.spawns.some((s) => s.show === "gran-troll" && this.spawnVisible(s));
    if (lanTroll && Number.isFinite(seconds) && seconds > 0) {
      this.lanStompRemaining = Math.max(this.lanStompRemaining, seconds);
    }
  }

  music(id: MusicId | null): void {
    if (id) playMusic(id);
    else stopMusic();
  }

  sfx(id: SfxId): void {
    playSfx(id);
  }

  flag(name: string): number {
    return flag(this.state, name);
  }

  setFlag(name: string, value = 1): void {
    const refreshLan = this.map.id === "lan" && this.flag(name) !== value;
    setFlag(this.state, name, value);
    // Let campaignMap own the pending/legacy rules; keep live actors and terrain intact.
    if (refreshLan) this.map = campaignMap(mapDef("lan"), this.state);
    for (const n of this.npcs) n.visible = this.npcVisible(n.def);
  }

  async join(id: string): Promise<void> {
    joinParty(this.state, id);
    this.rebuildFollowers(true);
    playSfx("levelup");
    await say(null, `¡${memberName(id)} se une al grupo!`);
  }

  async give(item: string, n = 1): Promise<void> {
    const def = itemDef(item);
    if (!def) return;
    addItem(this.state, item, n);
    playSfx("chest");
    await say(null, `Has obtenido: ${def.name}${n > 1 ? ` x${n}` : ""}.`);
  }

  async battle(e: Encounter, spawn?: SpawnDef): Promise<boolean> {
    const checkpoint = isDemoMode() && spawn ? structuredClone(this.state) : undefined;
    playSfx("buzz");
    await this.flash("#ffffff");
    const match =
      tacticalCampaign() || isTacticalEncounter(this.map.id, e)
        ? prepareBattle(this.state, this.map, e, spawn)
        : null;
    const scene = match
      ? new TacticalScene(match, e, (ctx) => {
          const previous = this.cam;
          this.cam = frame(match, match.units.find((v) => v.key === match.order[0]) ?? this.state);
          try {
            this.drawWorld(ctx, { actors: false });
          } finally {
            this.cam = previous;
          }
        })
      : new BattleScene({
          encounter: e,
          backdrop: (ctx) => this.drawWorld(ctx, { actors: false }),
        });
    const result = await game.stack.run(scene);
    if (match && (result === "win" || result === "run" || result === "deal")) {
      writeBack(this.state, match);
      if (result === "win" || result === "deal") {
        playMusic("victory");
        const key = `${this.map.id}:${spawn?.id ?? "intro"}`;
        if (result === "deal") this.setFlag(`agreement:${key}`);
        const lines = reward(this.state, e, key, result);
        if (lines.length) await say(null, lines.join("\n"));
      }
    }
    playMusic(this.map.music);
    if (result === "win" || result === "deal") return true;
    if (result === "run") {
      this.cooldown = 2.5;
      const [vx, vy] = DIR_VEC[this.player.dir];
      for (let i = 0; i < 4; i++) {
        const nx = this.player.x - vx * 6;
        const ny = this.player.y - vy * 6;
        if (!this.blockedBy({ x: nx, y: ny, self: this.player })) {
          this.player.x = nx;
          this.player.y = ny;
        }
      }
      return false;
    }
    game.stack.reset(new GameOverScene(checkpoint));
    return new Promise<boolean>(() => {});
  }

  async warp(o: { map: string; x: number; y: number; dir?: Dir }): Promise<void> {
    const destination = { ...o, dir: o.dir ?? this.player.dir };
    if (crossesEra(this.map.id, o.map)) {
      const crossing = new PortalCrossing();
      this.crossing = crossing;
      try {
        // Keep the old map intact until the destination can be drawn, even on a cut.
        await Promise.all([loadTileset(mapDef(o.map).tileset), crossing.play(false)]);
        await this.load(destination);
        await crossing.play(true);
      } finally {
        this.crossing = undefined;
      }
    } else {
      await this.fadeOut(0.3);
      await this.load(destination);
      await this.fadeIn(0.3);
    }
    this.arrive();
  }

  private npc(id: string): Npc | undefined {
    return this.npcs.find((n) => n.id === id);
  }

  async npcWalk(id: string, steps: Dir[]): Promise<void> {
    const n = this.npc(id);
    if (n) await this.walkActor({ a: n, steps, speed: 56 });
  }

  npcFace(id: string, dir: Dir): void {
    const n = this.npc(id);
    if (n) n.dir = dir;
  }

  npcShow(id: string, visible: boolean): void {
    const n = this.npc(id);
    if (n) n.visible = visible;
  }

  npcPlace(o: { id: string; x: number; y: number }): void {
    const n = this.npc(o.id);
    if (!n) return;
    n.x = o.x * TILE + TILE / 2;
    n.y = o.y * TILE + TILE;
  }

  async playerWalk(steps: Dir[]): Promise<void> {
    this.walking = true;
    const p = this.player;
    for (const dir of steps) {
      await this.walkActor({ a: p, steps: [dir], speed: 64 });
      p.moving = true;
      this.trail.unshift({ x: p.x, y: p.y, dir: p.dir });
      for (let i = 0; i < FOLLOW_GAP - 1; i++) this.trail.unshift({ x: p.x, y: p.y, dir: p.dir });
    }
    p.moving = false;
    this.walking = false;
  }

  playerFace(dir: Dir): void {
    this.player.dir = dir;
  }

  healParty(): void {
    restoreAll(this.state);
    playSfx("heal");
  }

  async shop(items: string[]): Promise<void> {
    await game.stack.run(new ShopScene(items));
  }

  async saveMenu(): Promise<void> {
    playSfx("save");
    restoreAll(this.state);
    const previous = loadGame();
    const slot = isDemoMode() ? "demo" : "normal";
    const r = await choose({
      who: null,
      text: previous
        ? `El grupo descansa. ¿Sobrescribir la partida ${slot} de ${previous.map} (${formatPlaytime(previous.playtime)})? Se conserva una copia anterior.`
        : "Un hilo con chincheta. El grupo descansa. ¿Guardar la partida?",
      preselect: previous ? 1 : 0,
      choices: ["Guardar", "No"],
    });
    if (r !== 0) return;
    const ok = saveGame(this.state);
    await say(null, ok ? "Partida guardada." : "No se pudo guardar la partida.");
  }

  async ending(): Promise<void> {
    await this.fadeOut(1);
    game.stack.reset(new EndingScene());
    await this.fadeIn(1);
  }
}

function opposite(d: Dir): Dir {
  if (d === "up") return "down";
  if (d === "down") return "up";
  if (d === "left") return "right";
  return "left";
}
