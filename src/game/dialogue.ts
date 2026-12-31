import { playSfx } from "../audio/audio";
import { speaker } from "../data/speakers";
import { drawText, drawWindow, LINE_H, measureText, wrapText } from "../engine/gfx";
import { isHeld, wasPressed, wasRepeated } from "../engine/input";
import type { Scene } from "../engine/scene";
import { game } from "./game";
import { drawJastro, farewell, stageSpeaker, type StageActor } from "./dialogue-acting";
import {
  normalizeExpression,
  parseSpeakerRef,
  type FaceExpression,
  type ScriptApi,
} from "./script-api";
import { drawFace } from "./sprites";
import { drawThread } from "./thread-art";
import { ListMenu } from "./ui";

const BOX = { x: 4, y: 140, w: 248, h: 80 };
const LINES = 4;
const CPS = 45;
/** Pause after finishing the typewriter with confirm before a risky choice accepts it. */
const CONFIRM_GUARD = 0.3;
const MUTED_COLOR = "#a8a0b8";

const SAFE_EXIT =
  /^(volver|decidir despues|retirarse|desconectar|esperar|todavia no|otro dia|ahora no|omitir el repetidor|mantener como esta|cancelar|salir|no)$/;
const RISKY_CHOICE =
  /(luchar|combate|pelear|atacar|ceder|rendir|borrar|eliminar|mentir|mantener la versi|presionar|pagar|dejarlo estar|peligros|permanente|irreversible)/i;

function isSafeExit(label: string): boolean {
  const normalized = label
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return SAFE_EXIT.test(normalized);
}

/** Frame of the selector that opens above the dialogue box, wide enough for every label. */
export function selectorLayout(labels: string[]): { x: number; y: number; w: number; h: number } {
  const h = labels.length * LINE_H + 12;
  const w = Math.max(100, ...labels.map((label) => measureText(label) + 30));
  return { x: BOX.x + BOX.w - w, y: BOX.y - h - 2, w, h };
}

/** Spreads wrapped lines over pages of at most `body` lines, avoiding a lone word on the last one. */
export function paginateLines(lines: string[], body: number): string[][] {
  const per = Math.max(1, Math.ceil(lines.length / Math.max(1, Math.ceil(lines.length / body))));
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += per) pages.push(lines.slice(i, i + per));
  if (pages.length === 0) pages.push([]);
  return pages;
}

type ChoiceOptions = Parameters<ScriptApi["choose"]>[0];
type DialogueOptions = Omit<ChoiceOptions, "choices"> & { choices?: string[] };

/** Typewriter dialogue box; with `choices` it resolves with the chosen index. */
class DialogueScene implements Scene {
  readonly transparent = true;
  private pages: string[][];
  private page = 0;
  private shown = 0;
  private menu: ListMenu | null;
  private blink = 0;
  private guard = 0;
  private name: string;
  readonly face: string | null;
  readonly expression: FaceExpression;
  private color: string;
  private textX: number;
  private cancel: NonNullable<ChoiceOptions["cancel"]> | "auto";
  private guardChoice: boolean | undefined;
  private readonly thread: ChoiceOptions["threadRoute"];

  constructor(o: DialogueOptions) {
    this.thread = o.threadRoute;
    const ref = parseSpeakerRef(o.who);
    const sp = ref.id ? speaker(ref.id) : null;
    this.name = sp?.name ?? "";
    this.face = sp?.face ?? null;
    this.expression = normalizeExpression(o.expression ?? ref.expression);
    if (this.expression === "neutral" && farewell(game.state, this.face))
      this.expression = "alegria";
    this.color = sp?.color ?? "#ffffff";
    this.textX = BOX.x + (this.face ? 44 : 10);
    this.cancel = o.cancel ?? "auto";
    this.guardChoice = o.guard;
    const width = BOX.x + BOX.w - 18 - this.textX;
    const lines = wrapText(o.text, width);
    const body = this.name ? LINES - 1 : LINES;
    this.pages = paginateLines(lines, body);
    this.menu = o.choices
      ? new ListMenu(
          o.choices.map((label) => ({ label })),
          { rows: o.choices.length },
        )
      : null;
    if (this.menu && o.preselect !== undefined) {
      const max = Math.max(0, this.menu.items.length - 1);
      const chosen = Number.isFinite(o.preselect) ? Math.trunc(o.preselect) : 0;
      this.menu.index = Math.min(max, Math.max(0, chosen));
    }
  }

  private get lines(): string[] {
    return this.pages[this.page] ?? [];
  }

  private get pageLength(): number {
    return this.lines.reduce((n, l) => n + Array.from(l).length, 0);
  }

  private get lastPage(): boolean {
    return this.page >= this.pages.length - 1;
  }

  private cancelIndex(): number | null {
    const count = this.menu?.items.length ?? 0;
    if (count === 0) return null;
    if (this.cancel === "ignore") return null;
    if (typeof this.cancel === "number") {
      const index = Math.trunc(this.cancel);
      return index >= 0 && index < count ? index : null;
    }
    if (this.cancel === "last") return count - 1;
    const last = this.menu?.items[count - 1]?.label ?? "";
    return isSafeExit(last) ? count - 1 : null;
  }

  /** Moves the choice cursor even while the text is still being written. */
  private moveCursor(): void {
    if (!this.menu) return;
    const count = this.menu.items.length;
    if (count === 0) return;
    const cols = this.menu.opts.columns ?? 1;
    const prev = this.menu.index;
    if (wasRepeated("down")) this.menu.index = (this.menu.index + cols) % count;
    if (wasRepeated("up")) this.menu.index = (this.menu.index - cols + count) % count;
    if (cols > 1 && wasRepeated("right")) this.menu.index = (this.menu.index + 1) % count;
    if (cols > 1 && wasRepeated("left")) this.menu.index = (this.menu.index - 1 + count) % count;
    if (prev !== this.menu.index) {
      playSfx("cursor");
      // Moving the cursor is deliberate: release the confirm guard.
      this.guard = 0;
    }
    const row = Math.floor(this.menu.index / cols);
    if (row < this.menu.top) this.menu.top = row;
    if (row >= this.menu.top + this.menu.opts.rows) this.menu.top = row - this.menu.opts.rows + 1;
  }

  private guardedChoice(): boolean {
    if (this.guardChoice !== undefined) return this.guardChoice;
    const selected = this.menu?.current?.label ?? "";
    return RISKY_CHOICE.test(selected);
  }

  private legend(): string {
    const typing = this.shown < this.pageLength;
    if (this.menu && this.lastPage) {
      const cancel = this.cancelIndex() !== null;
      const action = typing ? "Z: completar" : "Z: elegir";
      if (cancel) return `${action}  X: salir  Flechas: mover`;
      return `${action}  Flechas: mover`;
    }
    if (typing) return "Z: completar  Mayús: rápido";
    if (!this.lastPage) return "Z: seguir";
    return "Z: continuar";
  }

  update(dt: number): void {
    this.blink += dt;
    if (this.guard > 0) this.guard = Math.max(0, this.guard - dt);
    const total = this.pageLength;
    if (this.shown < total) {
      if (this.menu && this.lastPage) {
        this.menu.t += dt;
        this.moveCursor();
      }
      const before = Math.floor(this.shown);
      this.shown = Math.min(total, this.shown + dt * CPS * (isHeld("run") ? 3 : 1));
      if (Math.floor(this.shown / 3) !== Math.floor(before / 3)) playSfx("text");
      if (wasPressed("confirm")) {
        this.shown = total;
        if (this.menu && this.lastPage && isHeld("confirm") && this.guardedChoice()) {
          this.guard = CONFIRM_GUARD;
        }
      }
      return;
    }
    if (this.lastPage && this.menu) {
      if (this.guard > 0) {
        this.menu.t += dt;
        this.moveCursor();
        return;
      }
      const r = this.menu.update(dt);
      if (r === "confirm") {
        game.stack.finish(this, this.menu.index);
        return;
      }
      if (r === "cancel") {
        const index = this.cancelIndex();
        if (index !== null) game.stack.finish(this, index);
      }
      return;
    }
    if (wasPressed("confirm") || wasPressed("cancel")) {
      if (this.lastPage) {
        game.stack.finish(this, 0);
      } else {
        this.page++;
        this.shown = 0;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.thread) drawThread(ctx, this.thread, 46, 88);
    drawWindow(ctx, BOX);
    if (this.face)
      drawFace(ctx, {
        id: this.face,
        x: BOX.x + 8,
        y: BOX.y + 24,
        color: this.color,
        expression: this.expression,
      });
    if (this.face === "npc-jastro") drawJastro(ctx, this.expression, BOX.x + 8, BOX.y + 24);
    let y = BOX.y + 6;
    if (this.name) {
      drawText(ctx, this.name, { x: this.textX, y, color: "#f8c060" });
      y += LINE_H;
    }
    let left = Math.floor(this.shown);
    for (const line of this.lines) {
      const chars = Array.from(line);
      drawText(ctx, chars.slice(0, Math.max(0, left)).join(""), { x: this.textX, y, spoken: line });
      left -= chars.length;
      y += LINE_H;
    }
    if (this.pages.length > 1) {
      drawText(ctx, `${this.page + 1}/${this.pages.length}`, {
        x: BOX.x + BOX.w - 24,
        y: BOX.y + BOX.h - 18,
        color: MUTED_COLOR,
        align: "right",
      });
    }
    const footerY = BOX.y + BOX.h - 18;
    drawText(ctx, this.legend(), { x: BOX.x + 10, y: footerY, color: MUTED_COLOR });
    const done = this.shown >= this.pageLength;
    if (done && this.lastPage && this.menu) {
      const labels = this.menu.items.map((item) => item.label);
      this.menu.draw(ctx, selectorLayout(labels));
    } else if (
      done &&
      (game.state.settings.reducedMotion || Math.floor(this.blink * 3) % 2 === 0)
    ) {
      drawText(ctx, "v", { x: BOX.x + BOX.w - 16, y: footerY, color: "#f8c060" });
    }
  }
}

export function dialoguePose<T extends StageActor>(actors: T[]) {
  const top = game.stack.top;
  return top instanceof DialogueScene ? stageSpeaker(actors, game.state, top) : null;
}

export async function say(
  who: string | null,
  text: string,
  expression?: FaceExpression,
): Promise<void> {
  const o = { who, text };
  await game.stack.run(new DialogueScene(expression === undefined ? o : { ...o, expression }));
}

export async function choose(o: ChoiceOptions): Promise<number> {
  const r = await game.stack.run(new DialogueScene(o));
  return typeof r === "number" ? r : 0;
}
