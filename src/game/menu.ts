import { playSfx, setVolume } from "../audio/audio";
import { itemDef } from "../data/items";
import { heroText, memberDef, memberName } from "../data/party";
import { techDef } from "../data/techs";
import { timeline } from "../data/timeline";
import { ELEMENT_NAMES, STAT_NAMES, type Stats, type TechDef } from "../data/types";
import {
  currentWindowTheme,
  drawBar,
  drawText,
  drawWindow,
  LINE_H,
  setWindowTheme,
  WINDOW_THEMES,
  wrapText,
} from "../engine/gfx";
import { wasPressed, wasRepeated } from "../engine/input";
import type { Scene } from "../engine/scene";
import { healAmount, maxHp, maxMp, MAX_LEVEL, memberStats, xpToNext } from "./combat";
import { game } from "./game";
import { drawFace } from "./sprites";
import { addItem } from "./inventory";
import { loadGame, type GameState, type MemberState } from "./state";
import {
  isDemoMode,
  keyLegend,
  MAIN_LABELS,
  MAIN_TITLE_INDEX,
  type MenuMode,
  optionHelp,
  optionRows,
  partyInfoLines,
  titleExitBody,
  zoneBanner,
} from "./menu-info";
import { drawCursor, ListMenu } from "./ui";

type Mode = MenuMode;
type WhoFor = "item" | "techs" | "status" | "tech-use";

const MAIN = MAIN_LABELS;
const OPTION_COUNT = 5;
export const EXIT_DIALOG_RECT = { x: 92, y: 44, w: 160, h: 124 } as const;
export const STATUS_RECT = { x: 4, y: 157, w: 84, h: 67 } as const;

export function currentObjective(state: GameState): string | null {
  const f = state.flags;
  if (f.lagvos || f.answered || f.eternal) return null;
  const route = timeline(state);
  if (!route) {
    if (f["lan-boss"]) return f["timeline-pending"] ? "Habla con el Viejo Mod en la LAN." : null;
    if (f["lan-intro"]) return "Busca al troll del escenario.";
    if (!f.stiles || f.portal1) return null;
    return f.tute ? "Visita la Sede al norte." : "Saluda a tute en la feria.";
  }
  if (route === "copy" || route === "trace") {
    if (f.repaired) return "Usa la terminal del Núcleo.";
    if (!f.record) return "Busca a hda en 2011.";
    if (!state.items["maquina-bump"]) return "Busca la pieza del Banhammer.";
    return "Vuelve al Viejo Mod de la LAN.";
  }
  if (route === "open" && !f.relay) {
    if (f["lista-jastro"]) {
      if (!f["firma-kaos"] && !f["firma-hda"]) return "Pide firmas a Kaos y a hda.";
      if (!f["firma-kaos"]) return "Pide la firma de Kaos.";
      if (!f["firma-hda"]) return "Pide la firma de hda.";
      return "Lleva la lista a Jastro.";
    }
    if (f["oro-intro"] && !f["oro-boss"]) return "Busca a Jastro al noroeste del puente.";
  }
  if (f["futuro-intro"]) {
    if (route === "closed" && !f.xboss) return "Ve a las terminales del norte.";
    if (f.xboss && !f["cueva-intro"] && !f["nucleo-intro"]) return "Baja por la trampilla.";
    return null;
  }
  if (f["oro-boss"]) return "Usa el portal de abajo en el Fin.";
  if (f["mafia-open"]) return "Entra en la mansión.";
  if (f["oro-intro"]) {
    if (!f.don_verde) return "Busca a Don_Verde al oeste.";
    if (!f.cryoned) return "Busca a Cryoned al este.";
    return null;
  }
  if (f["fin-intro"]) return "Viaja a 2011.";
  return f["lan-boss"] ? "Sal por la puerta de abajo." : null;
}

export const TARGET_CONTEXT_RECT = { x: 92, y: 4, w: 160, h: 116 } as const;
export const TARGET_PICKER_RECT = { x: 92, y: 124, w: 160, h: 96 } as const;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export class MenuScene implements Scene {
  readonly transparent = false;
  private mode: Mode = "main";
  private main = new ListMenu(
    MAIN.map((label) => ({ label })),
    { rows: MAIN.length },
  );
  private list = new ListMenu([], { rows: 9 });
  private who = 0;
  private whoFor: WhoFor = "status";
  private itemIds: string[] = [];
  private techs: TechDef[] = [];
  private pendingItem: string | null = null;
  private pendingTech: TechDef | null = null;
  private techUser: MemberState | null = null;
  private swapFirst: number | null = null;
  private option = 0;
  private t = 0;
  private message = "";
  private exitMenu = new ListMenu([{ label: "Seguir jugando" }, { label: "Salir al título" }], {
    rows: 2,
  });
  private hasSaveOnExit = false;
  private leaving = false;

  private get members(): MemberState[] {
    const s = game.state;
    return s.order.map((id) => s.members[id]).filter((m): m is MemberState => m !== undefined);
  }

  update(dt: number): void {
    this.t += dt;
    if (this.leaving) return;
    if (this.mode === "main") this.updateMain(dt);
    else if (this.mode === "items") this.updateItems(dt);
    else if (this.mode === "techs") this.updateTechs(dt);
    else if (this.mode === "who") this.updateWho();
    else if (this.mode === "status") this.updateStatus();
    else if (this.mode === "order") this.updateOrder();
    else if (this.mode === "options") this.updateOptions();
    else this.updateTitleConfirm(dt);
  }

  private updateMain(dt: number): void {
    const r = this.main.update(dt);
    if (r === "cancel" || wasPressed("menu")) {
      game.stack.finish(this);
      return;
    }
    if (r !== "confirm") return;
    this.message = "";
    const i = this.main.index;
    if (i === 0) this.openItems();
    if (i === 1) this.pickWho("techs");
    if (i === 2) this.pickWho("status");
    if (i === 3) {
      this.mode = "order";
      this.who = 0;
      this.swapFirst = null;
    }
    if (i === 4) {
      this.mode = "options";
      this.option = 0;
    }
    if (i === 5) game.stack.finish(this);
    if (i === MAIN_TITLE_INDEX) this.openExitConfirm();
  }

  private updateTitleConfirm(dt: number): void {
    if (wasPressed("menu")) {
      playSfx("cancel");
      this.mode = "main";
      return;
    }
    const r = this.exitMenu.update(dt);
    if (r === "cancel") {
      this.mode = "main";
      return;
    }
    if (r !== "confirm") return;
    if (this.exitMenu.index === 0) {
      this.mode = "main";
      return;
    }
    // Finish the pause run first so FieldScene resumes its await cleanly, then hand off to title.
    // Nothing is written to localStorage: the last save stays untouched.
    this.leaving = true;
    game.stack.finish(this);
    game.hooks.title();
  }

  private openExitConfirm(): void {
    this.mode = "titleConfirm";
    this.hasSaveOnExit = loadGame() !== null;
    this.exitMenu = new ListMenu([{ label: "Seguir jugando" }, { label: "Salir al título" }], {
      rows: 2,
    });
  }

  private openItems(): void {
    const s = game.state;
    this.itemIds = Object.keys(s.items).filter((id) => itemDef(id));
    this.list = new ListMenu(
      this.itemIds.map((id) => ({
        label: itemDef(id)?.name ?? id,
        right: `x${s.items[id] ?? 0}`,
        enabled: itemDef(id)?.kind !== "key",
      })),
      { rows: 9 },
    );
    this.mode = "items";
  }

  private pickWho(f: WhoFor): void {
    this.whoFor = f;
    this.who = 0;
    this.mode = "who";
  }

  private updateItems(dt: number): void {
    const r = this.list.update(dt);
    if (r === "cancel") this.mode = "main";
    if (r !== "confirm") return;
    const id = this.itemIds[this.list.index];
    if (!id) return;
    this.pendingItem = id;
    this.pickWho("item");
  }

  private updateWho(): void {
    const n = this.members.length;
    const prev = this.who;
    if (wasRepeated("down")) this.who = (this.who + 1) % n;
    if (wasRepeated("up")) this.who = (this.who - 1 + n) % n;
    if (prev !== this.who) playSfx("cursor");
    if (wasPressed("cancel")) {
      playSfx("cancel");
      this.mode = this.whoFor === "item" ? "items" : this.whoFor === "tech-use" ? "techs" : "main";
      return;
    }
    if (!wasPressed("confirm")) return;
    const m = this.members[this.who];
    if (!m) return;
    if (this.whoFor === "status") {
      playSfx("confirm");
      this.mode = "status";
    } else if (this.whoFor === "techs") {
      playSfx("confirm");
      this.openTechs(m);
    } else if (this.whoFor === "item") {
      this.useItem(m);
    } else {
      this.useTech(m);
    }
  }

  private useItem(m: MemberState): void {
    const s = game.state;
    const item = itemDef(this.pendingItem ?? "");
    if (!item || (s.items[item.id] ?? 0) <= 0) return;
    const def = memberDef(m.id);
    const hpMax = maxHp(def, m.level);
    const mpMax = maxMp(def, m.level);
    const ok =
      (item.kind === "hp" && m.hp > 0 && m.hp < hpMax) ||
      (item.kind === "mp" && m.hp > 0 && m.mp < mpMax) ||
      (item.kind === "revive" && m.hp <= 0);
    if (!ok) {
      playSfx("buzz");
      return;
    }
    if (item.kind === "hp") m.hp = Math.min(hpMax, m.hp + item.amount);
    if (item.kind === "mp") m.mp = Math.min(mpMax, m.mp + item.amount);
    if (item.kind === "revive") m.hp = Math.max(1, Math.round(hpMax * item.amount));
    addItem(s, item.id, -1);
    playSfx("heal");
    this.message = `${memberName(def.id)}: ${item.name}.`;
    if ((s.items[item.id] ?? 0) <= 0) this.openItems();
    else
      this.list.items[this.list.index] = { label: item.name, right: `x${s.items[item.id] ?? 0}` };
  }

  private openTechs(m: MemberState): void {
    const def = memberDef(m.id);
    this.techUser = m;
    this.techs = def.techs
      .filter((t) => t.level <= m.level)
      .map((t) => techDef(t.id))
      .filter((t): t is TechDef => t !== null);
    this.list = new ListMenu(
      this.techs.map((t) => ({
        label: t.name,
        right: String(t.mp),
        enabled: (t.kind === "heal" || t.kind === "revive") && m.mp >= t.mp && m.hp > 0,
      })),
      { rows: 9 },
    );
    this.mode = "techs";
  }

  private updateTechs(dt: number): void {
    const r = this.list.update(dt);
    if (r === "cancel") this.pickWho("techs");
    if (r !== "confirm") return;
    const tech = this.techs[this.list.index];
    if (!tech) return;
    this.pendingTech = tech;
    if (tech.target === "allies") {
      this.useTech(null);
      return;
    }
    this.whoFor = "tech-use";
    this.who = 0;
    this.mode = "who";
  }

  private useTech(target: MemberState | null): void {
    const tech = this.pendingTech;
    const user = this.techUser;
    if (!tech || !user || user.mp < tech.mp) {
      playSfx("buzz");
      return;
    }
    const userDef = memberDef(user.id);
    const stats = memberStats(userDef, user.level);
    const targets = target ? [target] : this.members;
    let changed = false;
    for (const m of targets) {
      const hpMax = maxHp(memberDef(m.id), m.level);
      if (tech.kind === "heal" && m.hp > 0 && m.hp < hpMax) {
        m.hp = Math.min(
          hpMax,
          m.hp +
            healAmount({
              magia: stats.magia,
              level: user.level,
              power: tech.power,
              rng: Math.random,
            }),
        );
        changed = true;
      }
      if (tech.kind === "revive" && m.hp <= 0) {
        m.hp = Math.max(1, Math.round(hpMax * tech.power));
        changed = true;
      }
    }
    if (!changed) {
      playSfx("buzz");
      return;
    }
    user.mp -= tech.mp;
    playSfx("heal");
    this.message = `${memberName(userDef.id)} usa ${tech.name}.`;
    this.mode = "techs";
  }

  private updateStatus(): void {
    const n = this.members.length;
    if (wasRepeated("down") || wasRepeated("right")) this.who = (this.who + 1) % n;
    if (wasRepeated("up") || wasRepeated("left")) this.who = (this.who - 1 + n) % n;
    if (wasPressed("cancel") || wasPressed("confirm")) {
      playSfx("cancel");
      this.mode = "main";
    }
  }

  private updateOrder(): void {
    const n = this.members.length;
    const prev = this.who;
    if (wasRepeated("down")) this.who = (this.who + 1) % n;
    if (wasRepeated("up")) this.who = (this.who - 1 + n) % n;
    if (prev !== this.who) playSfx("cursor");
    if (wasPressed("cancel")) {
      playSfx("cancel");
      if (this.swapFirst === null) this.mode = "main";
      this.swapFirst = null;
      return;
    }
    if (!wasPressed("confirm")) return;
    playSfx("confirm");
    if (this.swapFirst === null) {
      this.swapFirst = this.who;
      return;
    }
    const order = game.state.order;
    const a = order[this.swapFirst];
    const b = order[this.who];
    if (a !== undefined && b !== undefined) {
      order[this.swapFirst] = b;
      order[this.who] = a;
    }
    this.swapFirst = null;
  }

  private updateOptions(): void {
    const st = game.state.settings;
    const prev = this.option;
    if (wasRepeated("down")) this.option = (this.option + 1) % OPTION_COUNT;
    if (wasRepeated("up")) this.option = (this.option + OPTION_COUNT - 1) % OPTION_COUNT;
    if (prev !== this.option) playSfx("cursor");
    const left = wasRepeated("left");
    const right = wasRepeated("right");
    const confirm = wasPressed("confirm");
    const d = (right ? 1 : 0) - (left ? 1 : 0) + (confirm ? 1 : 0);
    if (d !== 0) {
      playSfx("cursor");
      if (this.option === 0) {
        if (confirm) st.battleMode = st.battleMode === "wait" ? "active" : "wait";
        else st.battleMode = right ? "active" : "wait";
      }
      if (this.option === 1) {
        st.windowTheme = (st.windowTheme + d + WINDOW_THEMES.length) % WINDOW_THEMES.length;
        setWindowTheme(st.windowTheme);
      }
      if (this.option === 2) st.music = clamp01(st.music + d * 0.1);
      if (this.option === 3) st.sfx = clamp01(st.sfx + d * 0.1);
      if (this.option === 4) st.reducedMotion = !st.reducedMotion;
      setVolume(st.music, st.sfx);
    }
    if (wasPressed("cancel")) {
      playSfx("cancel");
      this.mode = "main";
    }
  }

  // ---- drawing ----

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#100810";
    ctx.fillRect(0, 0, 256, 224);
    this.main.draw(ctx, { x: 4, y: 4, w: 84, h: 96 }, this.mode === "main");
    this.drawBottomPanel(ctx);
    if (this.mode === "items") this.drawItems(ctx);
    else if (this.mode === "techs") this.drawTechs(ctx);
    else if (this.mode === "who" && (this.whoFor === "item" || this.whoFor === "tech-use"))
      this.drawTargetContext(ctx);
    else if (this.mode === "status") this.drawStatus(ctx);
    else if (this.mode === "options") this.drawOptions(ctx);
    else this.drawParty(ctx);
    if (this.mode === "who" && (this.whoFor === "item" || this.whoFor === "tech-use"))
      this.drawPartyPicker(ctx);
    if (this.mode === "titleConfirm") this.drawTitleConfirm(ctx);
    const note =
      this.mode === "main"
        ? (currentObjective(game.state) ?? "Explora y habla con la gente.")
        : this.message;
    if (note) this.drawNote(ctx, note);
  }

  private drawBottomPanel(ctx: CanvasRenderingContext2D): void {
    const r = STATUS_RECT;
    drawWindow(ctx, r);
    const x = r.x + 4;
    const right = r.x + r.w - 6;
    const demo = isDemoMode();
    drawText(ctx, "Karma", { x, y: 160, color: "#a8a0b8" });
    drawText(ctx, String(game.state.karma), { x: right, y: 160, align: "right" });
    drawText(ctx, "Tiempo", { x, y: 172, color: "#a8a0b8" });
    drawText(ctx, formatTime(game.state.playtime), { x: right, y: 172, align: "right" });
    drawText(ctx, zoneBanner(game.state.map, demo), {
      x,
      y: 184,
      color: demo ? "#f8c060" : "#a8a0b8",
    });
    const legend = keyLegend(this.mode);
    drawText(ctx, legend[0], { x, y: 196, color: "#a8a0b8" });
    drawText(ctx, legend[1], { x, y: 208, color: "#a8a0b8" });
  }

  private drawParty(ctx: CanvasRenderingContext2D): void {
    drawWindow(ctx, { x: 92, y: 4, w: 160, h: 216 });
    this.members.forEach((m, i) => {
      const def = memberDef(m.id);
      const y = 13 + i * 28;
      if (i === 3) {
        ctx.fillStyle = "#585068";
        ctx.fillRect(100, y - 2, 144, 1);
      }
      drawFace(ctx, { id: m.id, x: 100, y, color: def.color, h: 26 });
      const color = i < 3 ? "#f8f8f8" : "#a8a0b8";
      const marked = this.mode === "order" && this.swapFirst === i;
      drawText(ctx, memberName(m.id), { x: 136, y: y + 1, color: marked ? "#60e0f8" : color });
      drawText(ctx, `Nv ${m.level}`, { x: 244, y: y + 1, align: "right", color: "#f8c060" });
      drawText(ctx, `PV ${m.hp}/${maxHp(def, m.level)}`, {
        x: 136,
        y: y + 13,
        color: m.hp <= 0 ? "#f86060" : color,
      });
      drawText(ctx, `PM ${m.mp}`, { x: 244, y: y + 13, align: "right", color });
      const picking = this.mode === "who" || this.mode === "order";
      if (picking && i === this.who) drawCursor(ctx, { x: 104, y: y + 7, t: this.t });
    });
    if (this.mode === "order") this.drawNote(ctx, "Luchan los 3 primeros.");
    if (this.mode === "main" && this.members.length <= 5) this.drawPartyInfo(ctx);
  }

  private drawPartyInfo(ctx: CanvasRenderingContext2D): void {
    const demo = isDemoMode();
    const lines = partyInfoLines(game.state, demo);
    const top = 13 + this.members.length * 28;
    ctx.fillStyle = "#585068";
    ctx.fillRect(100, top + 2, 144, 1);
    lines.forEach((line, i) => {
      const accent = i === lines.length - 1 || (i === 1 && demo);
      drawText(ctx, line, { x: 100, y: top + 8 + i * 12, color: accent ? "#f8c060" : "#a8a0b8" });
    });
  }

  private drawTitleConfirm(ctx: CanvasRenderingContext2D): void {
    const r = EXIT_DIALOG_RECT;
    drawWindow(ctx, r);
    const x = r.x + 8;
    const width = r.w - 16;
    drawText(ctx, "¿Salir al título?", { x, y: r.y + 8, color: "#f8c060" });
    const body = wrapText(
      titleExitBody({ demo: isDemoMode(), hasSave: this.hasSaveOnExit }),
      width,
    ).slice(0, 4);
    body.forEach((line, i) => drawText(ctx, line, { x, y: r.y + 24 + i * 12 }));
    ctx.fillStyle = "#000000";
    ctx.fillRect(x, r.y + 74, width, 1);
    const accent = currentWindowTheme().tint;
    const choices = ["Seguir jugando", "Salir al título"];
    choices.forEach((label, i) => {
      const y = r.y + 82 + i * 14;
      const active = i === this.exitMenu.index;
      drawText(ctx, label, {
        x: x + 20,
        y,
        color: active ? accent : "#f8f8f8",
        spoken: active ? `Selección: ${label}` : label,
      });
      if (active) drawCursor(ctx, { x: x + 20, y, t: this.t });
    });
  }

  private drawNote(ctx: CanvasRenderingContext2D, text: string): void {
    drawWindow(ctx, { x: 4, y: 100, w: 84, h: 56 });
    wrapText(text, 68)
      .slice(0, 4)
      .forEach((line, i) => drawText(ctx, line, { x: 12, y: 104 + i * LINE_H }));
  }

  private drawTargetContext(ctx: CanvasRenderingContext2D): void {
    const r = TARGET_CONTEXT_RECT;
    drawWindow(ctx, r);
    const x = r.x + 8;
    const width = r.w - 16;
    if (this.whoFor === "item") {
      const item = itemDef(this.pendingItem ?? "");
      if (!item) return;
      drawText(ctx, "Usar objeto", { x, y: r.y + 6, color: "#f8c060" });
      drawText(ctx, item.name, { x, y: r.y + 20 });
      wrapText(item.desc, width)
        .slice(0, 4)
        .forEach((line, i) => drawText(ctx, line, { x, y: r.y + 36 + i * LINE_H }));
      const count = game.state.items[item.id] ?? 0;
      drawText(ctx, `Tienes x${count}`, { x, y: r.y + r.h - 20, color: "#a8a0b8" });
      return;
    }
    const tech = this.pendingTech;
    if (!tech) return;
    drawText(ctx, "Usar técnica", { x, y: r.y + 6, color: "#f8c060" });
    drawText(ctx, tech.name, { x, y: r.y + 20 });
    wrapText(heroText(tech.desc), width)
      .slice(0, 4)
      .forEach((line, i) => drawText(ctx, line, { x, y: r.y + 36 + i * LINE_H }));
    const el = tech.element ? ELEMENT_NAMES[tech.element] : "Físico";
    drawText(ctx, `${el}  PM ${tech.mp}`, { x, y: r.y + r.h - 20, color: "#a8a0b8" });
  }

  private drawPartyPicker(ctx: CanvasRenderingContext2D): void {
    const r = TARGET_PICKER_RECT;
    drawWindow(ctx, r);
    const x = r.x + 20;
    this.members.forEach((m, i) => {
      const y = r.y + 6 + i * LINE_H;
      drawText(ctx, memberName(m.id), { x, y, color: m.hp <= 0 ? "#f86060" : "#f8f8f8" });
      drawText(ctx, String(m.hp), { x: r.x + r.w - 8, y, align: "right" });
      if (i === this.who) drawCursor(ctx, { x, y, t: this.t });
    });
  }

  private drawItems(ctx: CanvasRenderingContext2D): void {
    this.list.draw(ctx, { x: 92, y: 4, w: 160, h: 122 }, this.mode === "items");
    const item = itemDef(this.itemIds[this.list.index] ?? "");
    if (item) {
      drawWindow(ctx, { x: 92, y: 128, w: 160, h: 40 });
      wrapText(item.desc, 144)
        .slice(0, 2)
        .forEach((line, i) => drawText(ctx, line, { x: 100, y: 134 + i * LINE_H }));
    }
  }

  private drawTechs(ctx: CanvasRenderingContext2D): void {
    this.list.draw(ctx, { x: 92, y: 4, w: 160, h: 122 }, this.mode === "techs");
    const tech = this.techs[this.list.index];
    if (tech) {
      const lines = wrapText(heroText(tech.desc), 144).slice(0, 2);
      drawWindow(ctx, { x: 92, y: 128, w: 160, h: 38 + lines.length * LINE_H });
      lines.forEach((line, i) => drawText(ctx, line, { x: 100, y: 134 + i * LINE_H }));
      const el = tech.element ? ELEMENT_NAMES[tech.element] : "Físico";
      drawText(ctx, `${el}  PM ${tech.mp}`, {
        x: 100,
        y: 138 + lines.length * LINE_H,
        color: "#a8a0b8",
      });
    }
  }

  private drawStatus(ctx: CanvasRenderingContext2D): void {
    const m = this.members[this.who];
    if (!m) return;
    const def = memberDef(m.id);
    const st = memberStats(def, m.level);
    drawWindow(ctx, { x: 92, y: 4, w: 160, h: 216 });
    drawFace(ctx, { id: m.id, x: 100, y: 12, color: def.color });
    drawText(ctx, memberName(m.id), { x: 138, y: 14 });
    drawText(ctx, def.element ? ELEMENT_NAMES[def.element] : "Sin elemento", {
      x: 138,
      y: 28,
      color: "#a8a0b8",
    });
    drawText(ctx, def.title, { x: 102, y: 46, color: "#f8c060" });
    const rows: [string, string][] = [
      ["Nivel", String(m.level)],
      ["PV", `${m.hp}/${maxHp(def, m.level)}`],
      ["PM", `${m.mp}/${maxMp(def, m.level)}`],
      ["XP", m.level >= MAX_LEVEL ? "MÁX" : `${m.xp}/${xpToNext(m.level)}`],
    ];
    const keys: (keyof Stats)[] = [
      "fuerza",
      "aguante",
      "velocidad",
      "magia",
      "precision",
      "evasion",
      "defMagica",
    ];
    for (const k of keys) rows.push([STAT_NAMES[k], String(st[k])]);
    rows.forEach(([label, value], i) => {
      const y = 62 + i * 13;
      drawText(ctx, label, { x: 102, y, color: "#a8a0b8" });
      drawText(ctx, value, { x: 242, y, align: "right" });
    });
    const ratio = m.level >= MAX_LEVEL ? 1 : m.xp / xpToNext(m.level);
    drawBar(ctx, { x: 102, y: 207, w: 140, value: ratio, color: "#f8c060" });
  }

  private drawOptions(ctx: CanvasRenderingContext2D): void {
    const st = game.state.settings;
    drawWindow(ctx, { x: 92, y: 4, w: 160, h: 96 });
    optionRows(st).forEach(({ label, value }, i) => {
      const y = 12 + i * 16;
      drawText(ctx, label, {
        x: 112,
        y,
        spoken: i === this.option ? `Selección: ${label}` : label,
      });
      drawText(ctx, value, { x: 244, y, align: "right", color: "#f8c060" });
      if (i === this.option) drawCursor(ctx, { x: 112, y, t: this.t });
    });
    drawWindow(ctx, { x: 92, y: 100, w: 160, h: 56 });
    wrapText(optionHelp(this.option, st), 144)
      .slice(0, 3)
      .forEach((line, i) => drawText(ctx, line, { x: 100, y: 108 + i * 12 }));
  }
}

function clamp01(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 10) / 10;
}
