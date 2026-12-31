import { expect, test } from "bun:test";
import { MAPS, mapDef } from "../src/data/maps";
import type { MapDef } from "../src/data/map-types";
import { makeBoard } from "../src/game/tactics/board";
import type { Cell } from "../src/game/tactics/types";

function bossCenter(): Cell {
  const boss = mapDef("lan").spawns.find((spawn) => spawn.show === "gran-troll");
  if (!boss) throw new Error("Falta el encuentro del Gran Troll");
  return { x: boss.x, y: boss.y };
}

function groundAt(map: MapDef, x: number, y: number): string | undefined {
  const row = map.ground[y];
  return row === undefined ? undefined : Array.from(row)[x];
}

test("T11: el tablero del Gran Troll es 16x9 y queda centrado y ajustado en la LAN", () => {
  const lan = mapDef("lan");
  const board = makeBoard(lan, bossCenter());
  expect(board.left).toBe(7);
  expect(board.top).toBe(1);
  expect(board.width).toBe(16);
  expect(board.height).toBe(9);

  const center = bossCenter();
  expect(center.x).toBeGreaterThanOrEqual(board.left);
  expect(center.x).toBeLessThan(board.left + board.width);
  expect(center.y).toBeGreaterThanOrEqual(board.top);
  expect(center.y).toBeLessThan(board.top + board.height);
});

test("T11: la LAN distingue muro, mesa, pasillo y escenario en coordenadas de mundo", () => {
  const lan = mapDef("lan");
  const board = makeBoard(lan, { x: 15, y: 3 });

  expect(board.terrain({ x: 15, y: 3 })).toBe("stage");
  expect(board.terrain({ x: 15, y: 2 })).toBe("stage");
  expect(board.terrain({ x: 14, y: 8 })).toBe("floor");
  expect(board.terrain({ x: 13, y: 7 })).toBe("floor");
  expect(board.terrain({ x: 7, y: 7 })).toBe("floor");
  expect(board.terrain({ x: 7, y: 8 })).toBe("floor");
  expect(board.terrain({ x: 7, y: 6 })).toBe("table");
  expect(board.terrain({ x: 20, y: 6 })).toBe("table");
  expect(board.terrain({ x: 7, y: 1 })).toBe("wall");
  expect(board.terrain({ x: 10, y: 1 })).toBe("wall");

  for (let y = 2; y <= 4; y++) {
    for (let x = 7; x <= 22; x++) {
      if (groundAt(lan, x, y) === "s") expect(board.terrain({ x, y })).toBe("stage");
    }
  }
  for (let y = 6; y <= 9; y++) {
    for (let x = 7; x <= 22; x++) {
      if (groundAt(lan, x, y) === "P") expect(board.terrain({ x, y })).toBe("table");
    }
  }
});

test("T11: fuera del tablero o del mapa siempre es muro, aunque el mapa tenga suelo", () => {
  const lan = mapDef("lan");
  const board = makeBoard(lan, { x: 15, y: 3 });

  // Celdas reales del mapa pero fuera de la ventana 16x9.
  expect(lan.legend[groundAt(lan, 6, 8) ?? ""]?.solid).toBe(false);
  expect(lan.legend[groundAt(lan, 23, 8) ?? ""]?.solid).toBe(false);
  expect(board.terrain({ x: 6, y: 8 })).toBe("wall");
  expect(board.terrain({ x: 23, y: 8 })).toBe("wall");
  expect(board.terrain({ x: 15, y: 0 })).toBe("wall");
  expect(board.terrain({ x: 15, y: 10 })).toBe("wall");
  expect(board.terrain({ x: 15, y: -1 })).toBe("wall");
  expect(board.terrain({ x: 15, y: 100 })).toBe("wall");
  expect(board.terrain({ x: 7.5, y: 2 })).toBe("wall");
});

test("T11: desplazar el centro no mueve las casillas de mundo compartidas", () => {
  const lan = mapDef("lan");
  const boss = makeBoard(lan, { x: 15, y: 3 });
  const shifted = makeBoard(lan, { x: 15, y: 8 });
  expect(shifted.left).toBe(7);
  expect(shifted.top).toBe(4);

  const shared: Cell[] = [
    { x: 15, y: 4 },
    { x: 7, y: 6 },
    { x: 14, y: 8 },
    { x: 7, y: 9 },
  ];
  for (const p of shared) {
    expect(boss.terrain(p)).toBe(shifted.terrain(p));
    const board = boss;
    expect(board.terrain(p)).toBe(board.terrain({ ...p }));
  }
  // Cada tablero conserva sus propios límites.
  expect(boss.terrain({ x: 15, y: 3 })).toBe("stage");
  expect(shifted.terrain({ x: 15, y: 3 })).toBe("wall");
  expect(shifted.terrain({ x: 15, y: 8 })).toBe("floor");
});

test("T11: los centros en esquinas se ajustan sin salirse del interior del mapa", () => {
  const lan = mapDef("lan");
  const topLeft = makeBoard(lan, { x: 0, y: 0 });
  expect([topLeft.left, topLeft.top]).toEqual([1, 1]);

  const bottomRight = makeBoard(lan, { x: 29, y: 19 });
  expect([bottomRight.left, bottomRight.top]).toEqual([13, 10]);

  const farOutside = makeBoard(lan, { x: -50, y: 500 });
  expect([farOutside.left, farOutside.top]).toEqual([1, 10]);
});

test("T11: otros mapas producen tableros válidos alrededor de sus encuentros", () => {
  for (const [id, map] of Object.entries(MAPS)) {
    const width = Math.max(...map.ground.map((row) => Array.from(row).length));
    const height = map.ground.length;
    for (const center of [
      { x: 0, y: 0 },
      { x: width - 1, y: height - 1 },
      ...map.spawns.map((spawn) => ({ x: spawn.x, y: spawn.y })),
    ]) {
      const board = makeBoard(map, center);
      expect(board.width, id).toBe(16);
      expect(board.height, id).toBe(9);
      expect(board.left, id).toBeGreaterThanOrEqual(1);
      expect(board.top, id).toBeGreaterThanOrEqual(1);
      expect(board.left + board.width, id).toBeLessThanOrEqual(width - 1);
      expect(board.top + board.height, id).toBeLessThanOrEqual(height - 1);
      if (center.x >= 1 && center.y >= 1 && center.x <= width - 2 && center.y <= height - 2) {
        expect(center.x, id).toBeGreaterThanOrEqual(board.left);
        expect(center.x, id).toBeLessThan(board.left + board.width);
        expect(center.y, id).toBeGreaterThanOrEqual(board.top);
        expect(center.y, id).toBeLessThan(board.top + board.height);
      }
      for (let y = board.top; y < board.top + board.height; y++) {
        for (let x = board.left; x < board.left + board.width; x++) {
          const entry = map.legend[groundAt(map, x, y) ?? ""];
          const got = board.terrain({ x, y });
          if (!entry) expect(got, `${id} ${x},${y}`).toBe("wall");
          else if (entry.solid) expect(got, `${id} ${x},${y}`).not.toBe("floor");
          else expect(got, `${id} ${x},${y}`).not.toBe("wall");
        }
      }
      expect(board.terrain({ x: board.left - 1, y: board.top })).toBe("wall");
      expect(board.terrain({ x: board.left + board.width, y: board.top })).toBe("wall");
      expect(board.terrain({ x: board.left, y: board.top - 1 })).toBe("wall");
      expect(board.terrain({ x: board.left, y: board.top + board.height })).toBe("wall");
    }
  }
});

test("T11: la mansión adapta su tablero estrecho y clasifica mesas y muros", () => {
  const mafia = mapDef("mafia");
  const board = makeBoard(mafia, { x: 10, y: 8 });
  expect([board.left, board.top]).toEqual([2, 4]);
  expect(board.terrain({ x: 0, y: 0 })).toBe("wall");
  expect(board.terrain({ x: 2, y: 4 })).toBe("floor");
  expect(board.terrain({ x: 2, y: 5 })).toBe("table");
  expect(board.terrain({ x: 3, y: 6 })).toBe("table");
  expect(board.terrain({ x: 3, y: 8 })).toBe("wall");
  expect(board.terrain({ x: 10, y: 8 })).toBe("floor");

  // La esquina superior izquierda del tablero queda fuera del mapa amurallado.
  const corner = makeBoard(mafia, { x: 0, y: 0 });
  expect([corner.left, corner.top]).toEqual([1, 1]);
  expect(corner.terrain({ x: 1, y: 1 })).toBe("wall");
  expect(corner.terrain({ x: 1, y: 2 })).toBe("floor");
});

test("T11: el tablero es una extracción estable aunque cambie el mapa después", () => {
  const original = mapDef("lan");
  const ground = [...original.ground];
  const map: MapDef = { ...original, ground };
  const board = makeBoard(map, { x: 15, y: 3 });
  expect(board.terrain({ x: 15, y: 3 })).toBe("stage");

  const row = ground[3];
  if (row === undefined) throw new Error("Falta la fila del jefe");
  ground[3] = `${row.slice(0, 15)}.${row.slice(16)}`;
  expect(board.terrain({ x: 15, y: 3 })).toBe("stage");
  expect(original.ground[3]?.[15]).toBe("s");
});
