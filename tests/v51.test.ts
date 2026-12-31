import { afterEach, beforeEach, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import { initInput, updateInput } from "../src/engine/input";
import { game } from "../src/game/game";
import { spendAction } from "../src/game/tactics/budget";
import { demoState } from "../src/game/tactics/demo";
import { prepareBattle } from "../src/game/tactics/encounter";
import { drawQuotes, quoteEffect } from "../src/game/tactics/quote-fx";
import { reserve } from "../src/game/tactics/reserve";
import { TacticalScene } from "../src/game/tactics/scene";

let previous: typeof game.state;
let locationDescriptor: PropertyDescriptor | undefined;
beforeEach(() => {
  previous = game.state;
  locationDescriptor = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { search: "?demo=lan&tactics=1" },
  });
});
afterEach(() => {
  game.state = previous;
  if (locationDescriptor) Object.defineProperty(globalThis, "location", locationDescriptor);
  else Reflect.deleteProperty(globalThis, "location");
});

function isContext(value: object): value is CanvasRenderingContext2D {
  return "fillRect" in value && "fillStyle" in value && "save" in value && "restore" in value;
}

function demo(reduced = false) {
  const state = demoState();
  const map = mapDef("lan");
  const boss = map.spawns.find((s) => s.id === "boss");
  if (!state || !boss) throw Error("Falta la demo LAN");
  game.state = state;
  state.settings.reducedMotion = reduced;
  const m = prepareBattle(state, map, boss.encounter, boss);
  if (!m) throw Error("Falta el tablero");
  const scene = new TacticalScene(m, boss.encounter, () => {});
  const unit = (id: string) => {
    const u = m.units.find((v) => v.id === id);
    if (!u) throw Error(id);
    return u;
  };
  const novato = unit("novato"),
    stiles = unit("stiles"),
    troll = unit("gran-troll");
  const order = (label: string) => {
    const o = scene["options"].find((v) => v.label.startsWith(label));
    if (!o) throw Error(label);
    return o;
  };
  function prepare() {
    order("Cooperar").apply();
    const reservation = order("Reservar");
    scene["execute"](novato, reservation);
    expect(quoteEffect(reservation, novato, scene["impacts"])).toBeUndefined();
    scene.update(1);
    order("Fin de turno").apply();
    order("Atacar / técnicas").apply();
    return order("Tormenta de Quotes");
  }
  function draw(wait = scene["wait"], hits = scene["impacts"]) {
    const rects: { color: string; x: number; y: number; w: number; h: number }[] = [];
    const ctx = {
      fillStyle: "",
      save() {},
      restore() {},
      fillRect(x: number, y: number, w: number, h: number) {
        rects.push({ color: this.fillStyle, x, y, w, h });
      },
    };
    if (!isContext(ctx)) throw Error("Falta contexto de dibujo");
    drawQuotes(ctx, scene.match, scene["quotes"], hits, wait, reduced);
    return rects;
  }
  return { m, scene, novato, stiles, troll, prepare, draw };
}

test("V51: reservar sin acción falla y no dibuja cita", () => {
  const { m, novato, draw } = demo();
  expect(spendAction(novato)).toBe(true);
  expect(reserve(m, novato)).toBe(false);
  expect(novato.reserved).toBe(false);
  expect(draw()).toEqual([]);
});

test("V51: X cancela la selección y conserva solo la reserva de Novato", () => {
  const { scene, prepare, draw, novato } = demo();
  expect(prepare().disabled).not.toBe(true);
  const mark = draw();
  expect(mark.some((r) => r.color === "#f8d048")).toBe(true);
  expect(mark.some((r) => r.color === "#80f8f8")).toBe(false);
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  const keys = new EventTarget();
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: keys });
    initInput(() => {});
    keys.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyX" }));
    updateInput(0);
    scene.update(0);
  } finally {
    keys.dispatchEvent(Object.assign(new Event("keyup"), { code: "KeyX" }));
    updateInput(0);
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
  expect(scene["panel"]).toBe("menu");
  expect(scene["quotes"]).toBeUndefined();
  expect(novato.reserved).toBe(true);
  expect(draw()).toEqual(mark);
});

test("V51: la orden revalidada sin acción no activa el remate", () => {
  const { scene, prepare, draw, stiles, troll } = demo();
  const combo = prepare();
  const mark = draw();
  expect(spendAction(stiles)).toBe(true);
  scene["execute"](stiles, combo);
  expect(scene["quotes"]).toBeUndefined();
  expect(troll.hp).toBe(420);
  expect(draw()).toEqual(mark);
});

for (const reduced of [false, true]) {
  test(`V51: éxito en la demo, movimiento reducido=${reduced}`, () => {
    const { scene, prepare, draw, novato, stiles, troll } = demo(reduced);
    const mpN = novato.mp,
      mpS = stiles.mp;
    const combo = prepare();
    const mark = draw();
    scene["execute"](stiles, combo);
    const hits = scene["impacts"];
    expect(hits).toEqual([{ key: troll.key, amount: 126 }]);
    expect([troll.hp, mpN - novato.mp, mpS - stiles.mp]).toEqual([294, 4, 4]);
    expect(quoteEffect(combo, stiles, hits)).toEqual({ finisher: stiles.key, hits });
    expect(scene["quotes"]?.hits).toBe(hits);
    expect(scene["wait"]).toBe(reduced ? 0.12 : 0.45);
    const end = draw(0.01);
    for (const color of ["#f8d048", "#80f8f8"])
      expect(end.some((r) => r.color === color && r.w === 2 && r.h === 2)).toBe(true);
    expect(end.every((r) => r.y >= 32 && r.y + r.h <= 176)).toBe(true);
    if (reduced) expect(draw()).toEqual(end);
    else {
      expect(draw()).toEqual(mark);
      expect(draw(0.3).some((r) => r.color === "#80f8f8")).toBe(true);
      expect(draw(0.3).length).toBeLessThan(end.length);
    }
    expect(draw(0)).toEqual([]);
    expect(draw(0.1, [...hits])).toEqual([]);
  });
}
