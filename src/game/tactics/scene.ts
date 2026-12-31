import { playMusic, playSfx } from "../../audio/audio";
import { drawText, drawWindow, measureText, wrapText } from "../../engine/gfx";
import { wasPressed, wasRepeated } from "../../engine/input";
import type { Scene } from "../../engine/scene";
import { game } from "../game";
import type { Encounter } from "../script-api";
import { attacks } from "./actions";
import { drawUnits } from "./actors";
import { finishTurn } from "./budget";
import { drawPath, moveCursor } from "./cursor";
import { enemyTurn, expectedHit, plan } from "./enemies";
import { drawHelp } from "./help";
import { drawHistory, record } from "./history";
import { startRound } from "./initiative";
import { outcome } from "./outcome";
import { paths, pathTo } from "./path";
import { releaseInvalid } from "./reserve";
import { drawOrder } from "./ribbon";
import { type Cell, type Match, type Unit, type Order } from "./types";
import { Walk } from "./walk";
import { drawWarnings } from "./warnings";
import { extraOrders } from "./options";
import { restoreBans } from "./moderation";
import { explode, blast } from "./server";
import { delay } from "./delay";
import { amplify, REPLIES_FLAG } from "./audience";
import { drawShelter } from "./shelter";
import { announce, invert } from "./inversion";
import { trigger } from "./trap";
import { closed } from "./tension";
import { react } from "./reactions";
import { risks, provoke } from "./opportunity";
import { drawDanger, warning } from "./danger";
import { smoky, obscured } from "./smoke";
import { icy } from "./ice";
import { wet } from "./water";
import { trapped } from "./trap";
import { interrupted } from "./speaker";
import { isReported } from "./report";
import { pan } from "./framing";

type Panel = "menu" | "move" | "orders" | "history" | "help" | "confirm";
function line(ctx: CanvasRenderingContext2D, s: string, y: number, color?: string) {
  let text = s;
  if (measureText(text) > 240) {
    while (text && measureText(`${text}…`) > 240) text = text.slice(0, -1);
    text = `${text}…`;
  }
  drawText(ctx, text, { x: 8, y, color: color ?? "#fff" });
}

export class TacticalScene implements Scene {
  readonly transparent = false;
  readonly match: Match;
  readonly items = { ...game.state.items };
  private readonly encounter: Encounter;
  private readonly backdrop: (ctx: CanvasRenderingContext2D) => void;
  private panel: Panel = "menu";
  private index = 0;
  private page = 0;
  private details = false;
  private cursor: Cell = { x: 0, y: 0 };
  private walk: Walk | null = null;
  private options: Order[] = [];
  private time = 0;
  private wait = 0;
  private note = "";
  private impacts: { key: string; amount: number }[] = [];

  constructor(m: Match, e: Encounter, backdrop: (ctx: CanvasRenderingContext2D) => void) {
    this.match = m;
    this.encounter = e;
    this.backdrop = backdrop;
    this.round();
  }
  onEnter() {
    playMusic(this.encounter.music ?? (this.encounter.boss ? "boss" : "battle"));
  }
  private round() {
    const m = this.match;
    for (const u of m.units) u.reserved = false;
    restoreBans(m);
    explode(m);
    startRound(m);
    // Let the group answer a first-turn telegraph before the boss resolves it.
    const first = this.actor;
    if (first?.id === "gran-troll" || first?.id === "lagvos") {
      const responder = m.units.find(
        (v) => v.side === "party" && v.hp > 0 && (first.id === "gran-troll" || v.id === "novato"),
      );
      if (responder) m.order = [responder.key, ...m.order.filter((k) => k !== responder.key)];
    }
    plan(m);
    delay(m);
    if (m.units.some((v) => v.id === "gran-troll")) {
      m.flags[REPLIES_FLAG] ??= m.units.filter((v) => v.side === "party" && v.hp > 0).length;
      amplify(m);
    }
    if (m.units.some((v) => v.id === "lagvos")) announce(m);
    record(m, `Ronda ${m.round}`);
    this.menu();
  }
  private get actor() {
    return this.match.units.find((u) => u.key === this.match.order[0]);
  }
  private menu() {
    this.index = 0;
    this.panel = "menu";
    this.note = "";
    this.options = [];
    this.details = false;
    const u = this.actor;
    if (!u || u.side === "enemy") return;
    const m = this.match;
    const group = (label: string, hint: string, entries: Order[]) => {
      if (entries.length)
        this.options.push({
          label,
          hint,
          apply: () => {
            this.options = entries;
            this.panel = "orders";
            this.index = 0;
            return true;
          },
        });
    };
    if (u.steps > 0)
      this.options.push({
        label: "Mover",
        hint: `Z: elegir   C: historial   Shift: ayuda`,
        apply: () => {
          this.cursor = { x: u.x, y: u.y };
          this.panel = "move";
          return true;
        },
      });
    if (u.action) group("Atacar / técnicas", "Elige técnica y objetivo.", attacks(m, u));
    extraOrders(m, u, this.items, group);
    this.options.push({
      label: "Fin de turno",
      hint: "Cede el turno al siguiente.",
      apply: () => {
        finishTurn(m);
        this.menu();
        return true;
      },
    });
    if (this.encounter.canRun ?? !this.encounter.boss)
      group("Huir", "Salir sin recompensa.", [
        {
          label: "Confirmar huida",
          hint: "X: volver",
          apply: () => {
            this.finish("run");
            return true;
          },
        },
      ]);
  }
  private finish(result: string) {
    if (result !== "lose") game.state.items = this.items;
    game.stack.finish(this, result);
  }
  private animate(before: number[]) {
    const m = this.match;
    trigger(m);
    this.impacts = m.units.flatMap((v, i) =>
      v.hp === before[i] ? [] : [{ key: v.key, amount: (before[i] ?? v.hp) - v.hp }],
    );
    this.wait = game.state.settings.reducedMotion ? 0.12 : 0.45;
    releaseInvalid(m);
    m.order = m.order.filter((k) => m.units.some((v) => v.key === k && v.hp > 0));
    m.intents = m.intents.filter((i) => m.order.includes(i.actor));
    this.menu();
  }
  private execute(u: Unit, o: Order) {
    const m = this.match;
    const before = m.units.map((v) => v.hp);
    const hadAction = u.action;
    if (o.disabled || !o.apply()) {
      this.note = o.hint;
      playSfx("buzz");
      return;
    }
    record(m, `${u.name}: ${o.label}`);
    if (
      m.flags[REPLIES_FLAG] !== undefined &&
      m.units.some((v, i) => v.id === "gran-troll" && v.hp < (before[i] ?? 0))
    ) {
      m.flags[REPLIES_FLAG]++;
    }
    playSfx("confirm");
    this.animate(before);
    // Keep movement and bonus actions available; ending still requires confirmation.
    if (hadAction && !u.action && this.actor === u) {
      const end = this.options.findIndex((entry) => entry.label === "Fin de turno");
      if (end >= 0) this.index = end;
    }
  }
  update(dt: number) {
    this.time += dt;
    const m = this.match;
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    this.impacts = [];
    if (this.walk) {
      if (this.walk.update(dt)) {
        this.walk = null;
        trigger(m);
        this.menu();
      }
      return;
    }
    const result = outcome(m);
    if (result) {
      this.finish(result);
      return;
    }
    if (m.flags["optional-thread"] && closed(m)) {
      this.finish("deal");
      return;
    }
    const u = this.actor;
    if (!u) {
      m.round++;
      this.round();
      return;
    }
    if (u.side === "enemy") {
      const before = m.units.map((v) => v.hp);
      const intent = m.intents.find((i) => i.actor === u.key);
      const target = m.units.find((v) => v.key === intent?.target);
      if (intent && target && obscured(m, u, target)) intent.damage = 0;
      const helper =
        intent && isReported(m, u.key)
          ? m.units.find(
              (v, i) =>
                v.side === "party" && v.hp > 0 && v.reaction && i !== m.flags[`reporter:${u.key}`],
            )
          : undefined;
      if (helper && !interrupted(m, u.key)) helper.reaction = false;
      if (!helper && !interrupted(m, u.key)) {
        if (intent) react(m, intent);
        enemyTurn(m, u);
      } else record(m, `${u.name}: ataque interrumpido`);
      finishTurn(m);
      if (u.id === "lagvos") invert(m);
      this.animate(before);
      return;
    }
    if (this.panel === "help" || this.panel === "history") {
      if (wasPressed("cancel") || wasPressed("menu")) this.menu();
      else if (wasPressed("confirm") && (this.panel === "history" || ++this.page >= 3)) this.menu();
      return;
    }
    if (this.details) {
      if (wasRepeated("down") || wasRepeated("right")) this.page++;
      if (wasRepeated("up") || wasRepeated("left")) this.page = Math.max(0, this.page - 1);
      if (wasPressed("cancel") || wasPressed("menu") || wasPressed("confirm")) this.details = false;
      return;
    }
    if (this.panel === "orders" && wasPressed("menu")) {
      this.page = 0;
      this.details = true;
      return;
    }
    if (wasPressed("cancel")) {
      if (this.panel === "confirm") this.panel = "orders";
      else this.menu();
      return;
    }
    if (this.panel === "menu" && (wasPressed("menu") || wasPressed("run"))) {
      this.page = 0;
      this.panel = wasPressed("menu") ? "history" : "help";
      return;
    }
    if (this.panel === "move") {
      this.cursor = moveCursor(m.board, this.cursor);
      if (wasPressed("confirm")) {
        const path = pathTo(m, u, this.cursor);
        if (path?.length) {
          const before = m.units.map((v) => v.hp);
          provoke(m, u, path);
          if (u.hp <= 0) this.animate(before);
          else this.walk = new Walk(u, path, game.state.settings.reducedMotion);
        } else playSfx("buzz");
      }
      return;
    }
    if (this.panel !== "confirm") {
      const direction =
        wasRepeated("down") || wasRepeated("right")
          ? 1
          : wasRepeated("up") || wasRepeated("left")
            ? -1
            : 0;
      if (direction) {
        this.note = "";
        this.index = (this.index + direction + this.options.length) % this.options.length;
      }
    }
    const o = this.options[this.index];
    if (!o || !wasPressed("confirm")) return;
    if (this.panel === "menu") {
      o.apply();
      return;
    }
    if (this.panel === "orders" && !o.disabled && o.danger?.length) {
      this.panel = "confirm";
      return;
    }
    this.execute(u, o);
  }
  draw(ctx: CanvasRenderingContext2D) {
    const m = this.match,
      u = this.actor;
    const o = this.options[this.index];
    const p = this.panel === "move" ? this.cursor : (o?.focus ?? u);
    ctx.fillStyle = "#101329";
    ctx.fillRect(0, 0, 256, 224);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 32, 256, 144);
    ctx.clip();
    const shift = p ? pan(m, p, game.state.settings.reducedMotion) : { x: 0, y: 0 };
    ctx.translate(Math.round(shift.x), Math.round(shift.y));
    this.backdrop(ctx);
    ctx.fillStyle = "#04062355";
    ctx.fillRect(0, 32, 256, 144);
    for (let y = 0; y < m.board.height; y++)
      for (let x = 0; x < m.board.width; x++) {
        const cell = { x: x + m.board.left, y: y + m.board.top };
        const fog = smoky(m, cell);
        const ice = icy(m, cell);
        if (fog || ice || wet(m, cell)) {
          ctx.fillStyle = fog ? "#9f9eabc0" : ice ? "#b8ffffb0" : "#4397ff90";
          ctx.fillRect(x * 16, 32 + y * 16, 16, 16);
          drawText(ctx, fog ? "=" : ice ? "*" : "~", { x: x * 16 + 5, y: y * 16 + 36 });
        }
        if (trapped(m, cell))
          drawText(ctx, "!", { x: x * 16 + 6, y: y * 16 + 36, color: "#ffac4a" });
      }
    if (p) drawWarnings(ctx, m, p, "areas");
    for (const d of m.devices) {
      if (d.kind === "table") continue;
      const x = (d.x - m.board.left) * 16,
        y = (d.y - m.board.top) * 16 + 32;
      ctx.fillStyle = "#101329";
      ctx.fillRect(x + 2, y + 2, 12, 12);
      drawText(ctx, d.kind === "power" ? (d.on ? "+" : "-") : (d.kind[0]?.toUpperCase() ?? "?"), {
        x: x + 8,
        y: y + 4,
        align: "center",
        color: "#ffdc80",
      });
    }
    if (u && this.panel === "move" && !this.walk) drawPath(ctx, m, this.cursor, paths(m, u));
    const moving =
      this.walk && u
        ? { key: u.key, position: this.walk.position, anim: this.walk.anim }
        : undefined;
    drawUnits(
      ctx,
      m,
      game.state.settings.reducedMotion ? 0 : this.time,
      moving,
      this.impacts[0],
      this.impacts.slice(1),
    );
    drawShelter(ctx, m);
    if (p) drawWarnings(ctx, m, p, "markers");
    drawDanger(ctx, m, [...blast(m), ...(o?.danger ?? [])]);
    if (o?.focus && this.panel === "orders") {
      ctx.strokeStyle = "#ffe5a0";
      ctx.strokeRect(
        (o.focus.x - m.board.left) * 16 + 0.5,
        (o.focus.y - m.board.top) * 16 + 32.5,
        15,
        15,
      );
    }
    ctx.restore();
    if (p) drawWarnings(ctx, m, p, "header");
    drawOrder(ctx, m);
    drawWindow(ctx, { x: 0, y: 176, w: 256, h: 48 });
    if (this.wait > 0 || !u || u.side === "enemy") {
      line(ctx, m.log.at(-1) ?? "", 191);
      return;
    }
    const [first, second] = o?.hint.split("\n") ?? [];
    line(
      ctx,
      second && first ? first : `${u.name}  ${u.hp}/${u.maxHp} PV  ${u.mp} PM  ${u.steps} pasos`,
      182,
    );
    const move = this.panel === "move";
    const position = `${this.index + 1}/${this.options.length}`;
    const label = o?.label.split(" · ")[0] ?? "";
    const selection = `< ${position}  ${label} >`;
    const details = this.panel === "orders" && measureText(`${selection}  C: detalles`) <= 240;
    line(
      ctx,
      move ? "Mover   Z: ir   X: volver" : details ? `${selection}  C: detalles` : selection,
      194,
      "#ffdf89",
    );
    const path = move ? pathTo(m, u, this.cursor) : null;
    const danger = path ? risks(m, u, path) : [];
    let projected = 0;
    if (move && path) {
      const target = { ...u, ...this.cursor };
      for (const intent of m.intents) {
        const actor = m.units.find((v) => v.key === intent.actor);
        if (actor && !interrupted(m, actor.key)) projected += expectedHit(m, actor, intent, target);
      }
    }
    const hint = danger.length
      ? `Riesgo: ${danger.map((v) => v.name).join(", ")}`
      : move
        ? path
          ? `Daño previsto: ${projected} antes de reacciones`
          : "Destino fuera de alcance"
        : (second ?? first ?? "");
    line(
      ctx,
      this.panel === "confirm" ? `Z: sí X: no  ${warning(m, o?.danger ?? [])}` : this.note || hint,
      206,
    );
    if (this.panel === "history") drawHistory(ctx, m);
    if (this.panel === "help") drawHelp(ctx, this.page);
    if (this.details && o) {
      drawWindow(ctx, { x: 4, y: 36, w: 248, h: 136 });
      line(ctx, o.label, 45, "#ffdf89");
      const lines = wrapText(o.hint, 232);
      const pages = Math.max(1, Math.ceil(lines.length / 7));
      const current = this.page % pages;
      lines.slice(current * 7, current * 7 + 7).forEach((text, i) => line(ctx, text, 61 + i * 12));
      line(ctx, pages === 1 ? "X: volver" : `< ${current + 1}/${pages} >     X: volver`, 151);
    }
  }
}
