import { expect, test } from "bun:test";
import { joinParty, newGame } from "../src/game/state";
import { finishTurn } from "../src/game/tactics/budget";
import { enemyTurn, plan } from "../src/game/tactics/enemies";
import { drawFlame, flameEffect } from "../src/game/tactics/flame-fx";
import { createMatch } from "../src/game/tactics/match";

function encounter(on: boolean) {
  const state = newGame();
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");
  const m = createMatch(
    state,
    { enemies: ["gran-troll"], boss: true },
    {
      left: 7,
      top: 1,
      width: 16,
      height: 9,
      terrain: (p) => (p.x === 14 && p.y === 7 ? "wall" : "floor"),
    },
  );
  const [a, b, c, boss] = m.units;
  if (!a || !b || !c || !boss) throw Error("Falta grupo");
  Object.assign(a, { x: 13, y: 6 });
  Object.assign(b, { x: 16, y: 8 });
  Object.assign(c, { x: 18, y: 8 });
  Object.assign(boss, { x: 15, y: 3 });
  m.devices.push({ id: "strip", kind: "power", x: 12, y: 6, on });
  m.order = [boss.key, a.key, b.key, c.key];
  plan(m);
  const intent = m.intents[0];
  const before = m.units.map((u) => u.hp);
  enemyTurn(m, boss);
  finishTurn(m);
  const hits = m.units.flatMap((u, i) =>
    u.hp === before[i] ? [] : [{ key: u.key, amount: (before[i] ?? 0) - u.hp }],
  );
  return { m, boss, intent, hits };
}

function render() {
  const rects: number[][] = [];
  const ctx = {
    save() {},
    restore() {},
    fillStyle: "",
    fillRect(...args: number[]) {
      rects.push(args);
    },
  };
  return { ctx, rects };
}

for (const on of [true, false])
  test(`Flame: corriente ${on}, área y tiempos`, () => {
    const { m, boss, intent, hits } = encounter(on);
    const fx = flameEffect(m, boss, intent, hits);
    expect(fx?.tiles.find((t) => t.hit === hits[0])?.hot).toBe(on);
    expect(hits).toHaveLength(2);
    const { ctx, rects } = render();
    expect(drawFlame(ctx, fx, hits, 0.4, false)?.hits).toEqual([]);
    rects.length = 0;
    expect(drawFlame(ctx, fx, hits, 0.3, false)?.hits).toEqual(hits.slice(0, 1));
    expect(drawFlame(ctx, fx, hits, 0.05, false)?.hits).toEqual(hits);
    for (let i = 1; i <= 33; i++) drawFlame(ctx, fx, hits, i / 100, false);
    const valid = rects.every(([x = 0, y = 0, w = 0, h = 0]) =>
      intent?.cells.some((p) => {
        const dx = x - (p.x - m.board.left) * 16,
          dy = y - 32 - (p.y - m.board.top) * 16;
        return dx >= 0 && dy >= 0 && dx + w <= 16 && dy + h <= 16;
      }),
    );
    expect(valid).toBe(true);
    const control = encounter(on).m;
    expect(m.units).toEqual(control.units);
    expect(m.order).toEqual(control.order);
    expect(m.log).toEqual(control.log);
  });

test("Respuesta estática idéntica y caducidad entre acciones", () => {
  const { m, boss, intent, hits } = encounter(true);
  const fx = flameEffect(m, boss, intent, hits);
  const a = render(),
    b = render();
  expect(drawFlame(a.ctx, fx, hits, 0.12, true)).toEqual({ hits, pose: undefined });
  drawFlame(b.ctx, fx, hits, 0.01, true);
  expect(a.rects.length).toBeGreaterThan(0);
  expect(a.rects).toEqual(b.rects);
  expect(drawFlame(a.ctx, fx, hits, 0, false)).toBeUndefined();
  expect(drawFlame(a.ctx, fx, [...hits], 0.45, false)).toBeUndefined();
  expect(flameEffect(m, boss, undefined, hits)).toBeUndefined();
  m.round = 2;
  plan(m);
  expect(flameEffect(m, boss, m.intents[0], hits)).toBeUndefined();
});
