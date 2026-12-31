import { afterEach, expect, spyOn, test } from "bun:test";
import { LINE_H, measureText } from "../src/engine/gfx";
import { SCREEN_W } from "../src/engine/screen";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { game, setState } from "../src/game/game";
import { joinParty, newGame } from "../src/game/state";

const original = game.state;
afterEach(() => setState(original));

type Rect = { left: number; right: number; top: number; bottom: number };

function arena(enemies: string[]) {
  const state = newGame();
  joinParty(state, "don_verde");
  joinParty(state, "tute07011988");
  setState(state);
  const battle = new BattleScene({ encounter: { enemies }, backdrop: () => {} });
  for (const f of battle["fighters"]) {
    if (f.side === "enemy") f.alpha = 1;
    f.x = f.homeX;
    f.y = f.homeY;
  }
  return battle;
}

function popupRect(p: { x: number; y: number; text: string }): Rect {
  return {
    left: p.x,
    right: p.x + measureText(p.text) + 1,
    top: p.y - 10,
    bottom: p.y + LINE_H + 1,
  };
}

function spriteRects(battle: BattleScene): Rect[] {
  return battle["fighters"].map((f) => {
    if (f.side === "enemy") {
      return {
        left: f.x - f.size[0] / 2,
        right: f.x + f.size[0] / 2,
        top: f.y - f.size[1],
        bottom: f.y,
      };
    }
    return { left: f.x - 8, right: f.x + 8, top: f.y - 32, bottom: f.y };
  });
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function gap(a: Rect, b: Rect): number {
  const dx = Math.max(b.left - a.right, a.left - b.right, 0);
  const dy = Math.max(b.top - a.bottom, a.top - b.bottom, 0);
  return dx + dy;
}

function checkLayout(battle: BattleScene) {
  const boxes = battle["popups"].map(popupRect);
  const sprites = spriteRects(battle);
  for (const [i, box] of boxes.entries()) {
    expect(box.left >= 0 && box.right <= SCREEN_W && box.top >= 28 && box.bottom <= 164).toBe(true);
    for (const sprite of sprites) expect(overlaps(box, sprite)).toBe(false);
    for (const other of boxes.slice(0, i)) expect(overlaps(box, other)).toBe(false);
  }
}

test("MV-V30: crítico con dos enemigos y ataque múltiple con tres no tapan sprites ni cifras", () => {
  for (const n of [2, 3]) {
    const battle = arena(Array.from({ length: n }, () => "troll"));
    const foes = [...battle["foes"]];
    const texts = ["Crítico 111", "222", "333"];
    for (const [i, foe] of foes.entries())
      battle["pop"]({ target: foe, text: texts[i] ?? "", color: "#fff" });
    expect(battle["popups"]).toHaveLength(n);
    checkLayout(battle);
    const sprites = spriteRects(battle).slice(-n);
    for (const [i, popup] of battle["popups"].entries()) {
      const box = popupRect(popup);
      const own = sprites[i];
      if (!own) throw new Error("Falta el sprite del objetivo");
      for (const [j, sprite] of sprites.entries())
        if (j !== i) expect(gap(box, own)).toBeLessThan(gap(box, sprite));
    }
  }
});

test("MV-V30: el ancla usa la posición visible del objetivo, no su punto de reposo", () => {
  const battle = arena(["troll"]);
  const foe = battle["foes"][0];
  if (!foe) throw new Error("Falta el enemigo");
  foe.homeX = 60;
  foe.homeY = 108;
  foe.x = 150;
  foe.y = 120;
  battle["pop"]({ target: foe, text: "Crítico 99", color: "#fff" });
  const popup = battle["popups"][0];
  if (!popup) throw new Error("Falta la cifra");
  expect(popup.x).toBe(Math.floor(150 - popup.width / 2));
  expect(popup.y).toBe(120 - 32 - LINE_H - 1 - 1);
  checkLayout(battle);
});

test("MV-V30: cifras largas y empates quedan estrictamente más cerca de su objetivo", () => {
  const three = arena(["troll", "troll", "troll"]);
  const texts = ["17", "23", "Crítico 42"];
  for (const [i, foe] of [...three["foes"]].entries())
    three["pop"]({ target: foe, text: texts[i] ?? "", color: "#fff" });
  checkLayout(three);
  const enemies3 = spriteRects(three).slice(-3);
  const third = three["popups"][2];
  const ownSprite3 = enemies3[2];
  if (!third || !ownSprite3) throw new Error("Falta la cifra o el objetivo");
  const own3 = gap(popupRect(third), ownSprite3);
  for (const [j, sprite] of enemies3.entries())
    if (j !== 2) expect(own3).toBeLessThan(gap(popupRect(third), sprite));

  const two = arena(["troll", "troll"]);
  const texts2 = ["17", "Crítico Resiste 42"];
  for (const [i, foe] of [...two["foes"]].entries())
    two["pop"]({ target: foe, text: texts2[i] ?? "", color: "#fff" });
  checkLayout(two);
  const enemies2 = spriteRects(two).slice(-2);
  const second = two["popups"][1];
  const ownSprite2 = enemies2[1];
  const otherSprite2 = enemies2[0];
  if (!second || !ownSprite2 || !otherSprite2) throw new Error("Falta la cifra o el objetivo");
  expect(gap(popupRect(second), ownSprite2)).toBeLessThan(gap(popupRect(second), otherSprite2));
});

test("MV-V30: AOE aliado con clon y spambot asocia cada cifra a su miembro", () => {
  const battle = arena(["clon", "spambot"]);
  const texts = ["17", "Crítico 42", "23"];
  for (const [i, member] of battle["party"].entries())
    battle["pop"]({ target: member, text: texts[i] ?? "", color: "#fff" });
  checkLayout(battle);
  const sprites = spriteRects(battle);
  for (const [i, popup] of battle["popups"].entries()) {
    const box = popupRect(popup);
    const own = sprites[i];
    if (!own) throw new Error("Falta el sprite del objetivo");
    for (const [j, sprite] of sprites.entries())
      if (j !== i) expect(gap(box, own)).toBeLessThan(gap(box, sprite));
  }
  expect(battle["popups"].map((p) => p.text.replace(/^Crit\. /, "Crítico "))).toEqual(texts);
});

test("MV-V30: tres críticos simultáneos de área aliada no desplazan p1", () => {
  const battle = arena(["clon", "spambot"]);
  const values = ["17", "42", "23"];
  for (const [i, member] of battle["party"].entries())
    battle["pop"]({ target: member, text: `Crítico ${values[i]}`, color: "#fff" });
  checkLayout(battle);
  const sprites = spriteRects(battle);
  for (const [i, popup] of battle["popups"].entries()) {
    expect(popup.text).toMatch(/^(Crítico|Crit\.) \d+$/);
    expect(popup.text).toContain(values[i] ?? "");
    const box = popupRect(popup);
    const own = sprites[i];
    if (!own) throw new Error("Falta el sprite del objetivo");
    for (const [j, sprite] of sprites.entries())
      if (j !== i) expect(gap(box, own)).toBeLessThan(gap(box, sprite));
  }
});

test("MV-V30: crítico y ataque múltiple reales conservan daño y azar", () => {
  const timers = game.timers;
  game.timers = new Timers();
  const rng = spyOn(Math, "random").mockReturnValue(0);
  try {
    for (const n of [2, 3]) {
      const battle = arena(Array.from({ length: n }, () => "troll"));
      const actor = battle["party"][0];
      if (!actor) throw new Error("Falta el actor");
      for (const target of battle["foes"]) {
        rng.mockClear();
        const before = target.hp;
        battle["hitWith"]({ actor, target, kind: "physical", power: 1, element: null });
        expect(rng).toHaveBeenCalledTimes(3);
        expect(target.hp).toBeLessThan(before);
        expect(battle["popups"].at(-1)?.text).toMatch(/^Crítico \d+$/);
      }
      expect(battle["popups"]).toHaveLength(n);
      checkLayout(battle);
    }
  } finally {
    rng.mockRestore();
    game.timers = timers;
  }
});
