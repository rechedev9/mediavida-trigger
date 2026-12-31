import { expect, spyOn, test } from "bun:test";
import * as gfx from "../src/engine/gfx";
import { chars, widths } from "../public/assets/ui/font.json";
import { measureText, setWindowTheme, WINDOW_THEMES } from "../src/engine/gfx";
import { hudRow, incomingRow, orderKeys } from "../src/game/tactics/turn-hud";
import { exposure } from "../src/game/tactics/guidance";
import type { Match, Unit } from "../src/game/tactics/types";

function battle(): Match {
  const units: Unit[] = ["Novato", "STILES", "Tute", "gran-troll"].map((id, i) => ({
    id,
    key: id,
    name: id + "ExtraordinariamenteLargo",
    side: i === 3 ? "enemy" : "party",
    x: 13 + i,
    y: i === 3 ? 3 : 6,
    hp: 100,
    maxHp: 100,
    mp: 16,
    maxMp: 16,
    level: 4,
    action: true,
    reaction: true,
    bonus: true,
    reserved: false,
    steps: 4,
    stats: {
      fuerza: 5,
      aguante: 5,
      velocidad: 5,
      magia: 5,
      precision: 5,
      evasion: 5,
      defMagica: 5,
    },
  }));
  return {
    board: { left: 7, top: 1, width: 16, height: 9, terrain: () => "floor" },
    devices: [{ kind: "power", id: "regleta", x: 12, y: 6, on: true }],
    units,
    order: units.map((u) => u.key),
    round: 1,
    flags: {},
    log: [],
    intents: [
      {
        name: "Flame masivo",
        actor: "gran-troll",
        damage: 44,
        target: null,
        cells: units.slice(0, 3),
      },
    ],
  };
}

test("V52: el corte conserva las tres cifras, la lectura íntegra y la intención original", () => {
  const m = battle();
  const before = JSON.stringify(m);
  const row = incomingRow(m, m.devices[0]);
  expect(row.text.match(/-\d+/g)).toEqual(["-22", "-22", "-44"]);
  expect(measureText(row.text)).toBeLessThanOrEqual(232);
  for (const u of m.units.slice(0, 3)) expect(row.spoken).toContain(u.name);
  expect(incomingRow(m).text.match(/-\d+/g)).toEqual(["-44", "-44", "-44"]);
  expect(JSON.stringify(m)).toBe(before);
});

test("V52: esquivar deja dos aliados expuestos", () => {
  const m = battle();
  const actor = m.units[0];
  if (!actor) throw Error();
  expect(exposure(m, { ...actor, y: 5 })).toBe(0);
  expect(m.units.filter((u) => u !== actor && u.side === "party" && exposure(m, u))).toHaveLength(
    2,
  );
});

function isCtx(o: object): o is CanvasRenderingContext2D {
  return "fillText" in o;
}

test("V52: Tormenta de Quotes, Gran Troll y Z: usar caben con la fuente real", () => {
  const calls: { text: string; x: number }[] = [];
  const ctx = {
    fillRect() {},
    fillText(text: string, x: number) {
      calls.push({ text, x });
    },
  };
  if (!isCtx(ctx)) throw Error();
  const label = "Tormenta de Quotes > Gran Troll";
  const selection = `1/5  ${label}`;
  const atlas = spyOn(gfx, "measureText").mockImplementation((s) =>
    Array.from(s).reduce((sum, c) => sum + (widths[chars.indexOf(c)] ?? 6), 0),
  );
  try {
    const keys = orderKeys("orders", undefined, false, selection);
    hudRow(ctx, 194, selection, keys);
    const left = calls[3],
      right = calls[7];
    if (!left || !right) throw Error();
    expect(left.text.replace("  ", " ")).toBe(`1/5 ${label}`);
    expect(right.text).toBe("Z: usar");
    expect(left.x + gfx.measureText(left.text) + 6).toBeLessThanOrEqual(right.x);
  } finally {
    atlas.mockRestore();
  }
});

test("V52: teclas y costes tienen espacio propio aunque el nombre desborde", () => {
  const calls: { text: string; x: number }[] = [];
  const ctx = {
    fillRect() {},
    fillText(text: string, x: number) {
      calls.push({ text, x });
    },
  };
  if (!isCtx(ctx)) throw Error();
  try {
    for (let i = 0; i < WINDOW_THEMES.length; i++) {
      setWindowTheme(i);
      for (const right of ["Z: usar", "Z: sí  X: no", "4PM Rango 2", "Coste: 2  Restan: 2/4"]) {
        calls.length = 0;
        hudRow(ctx, right.startsWith("Z") ? 194 : 182, "1/7  Rayo > " + "W".repeat(60), right);
        const left = calls[3],
          key = calls[7];
        if (!left || !key) throw Error();
        expect(left.text).toStartWith("1/7  Rayo");
        expect(key.text).toBe(right);
        expect(left.x + measureText(left.text)).toBeLessThan(key.x);
        expect(key.x + measureText(key.text)).toBe(248);
      }
    }
  } finally {
    setWindowTheme(0);
  }
});
