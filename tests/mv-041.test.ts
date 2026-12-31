import { expect, spyOn, test } from "bun:test";
import { LINE_H, measureText } from "../src/engine/gfx";
import { SCREEN_W } from "../src/engine/screen";
import { Timers } from "../src/engine/tween";
import { BattleScene } from "../src/game/battle";
import { game } from "../src/game/game";

function battle() {
  return new BattleScene({
    encounter: { enemies: ["gran-troll"], boss: true },
    backdrop: () => {},
  });
}

test("MV-041: afinidad y crítico se leen juntos; absorber muestra los PV realmente recuperados", () => {
  const b = battle();
  const actor = b["party"][0];
  const target = b["foes"][0];
  if (!actor || !target?.enemy) throw new Error("Faltan combatientes");
  target.enemy = { ...target.enemy, weak: ["rayo"], resist: ["hielo"], absorb: ["fuego"] };
  const timers = game.timers;
  game.timers = new Timers();
  const rng = spyOn(Math, "random").mockReturnValue(0);
  try {
    const hit = (element: "rayo" | "hielo" | "fuego" | null, kind: "physical" | "magic") => {
      rng.mockClear();
      b["hitWith"]({ actor, target, element, kind, power: 1 });
      expect(rng).toHaveBeenCalledTimes(kind === "physical" ? 3 : 1);
      return b["popups"].at(-1)?.text;
    };
    expect(hit("rayo", "magic")).toMatch(/^Débil \d+$/);
    expect(hit("hielo", "magic")).toMatch(/^Resiste \d+$/);
    expect(hit(null, "magic")).toMatch(/^\d+$/);
    expect(hit(null, "physical")).toMatch(/^Crítico \d+$/);
    expect(hit("rayo", "physical")).toMatch(/^Crítico Débil \d+$/);
    target.hp = target.maxHp - 1;
    expect(hit("fuego", "physical")).toBe("Crítico Absorbe 1");
    expect(hit("fuego", "magic")).toBe("Absorbe 0");
    b["heal"](target, 10);
    expect(b["popups"].at(-1)?.text).toBe("0");
  } finally {
    rng.mockRestore();
    game.timers = timers;
  }
});

test("MV-041: impactos sucesivos en los bordes dejan sitio para la sombra y el ascenso", () => {
  const b = battle();
  const target = b["foes"][0];
  if (!target) throw new Error("Falta el objetivo");
  for (const x of [0, SCREEN_W]) {
    target.homeX = x;
    for (const y of [0, 0, 224, 224]) {
      target.homeY = y;
      b["pop"]({ target, text: "Crítico Absorbe 9999", color: "#fff" });
    }
  }
  const boxes = b["popups"].map(({ x, y, text }) => ({
    left: x,
    right: x + measureText(text) + 1,
    top: y - 10,
    bottom: y + LINE_H + 1,
  }));
  for (const [i, a] of boxes.entries()) {
    expect(a.left >= 0 && a.right <= SCREEN_W && a.top >= 28 && a.bottom <= 164).toBe(true);
    for (const other of boxes.slice(0, i))
      expect(
        a.right <= other.left ||
          other.right <= a.left ||
          a.bottom <= other.top ||
          other.bottom <= a.top,
      ).toBe(true);
  }
});
