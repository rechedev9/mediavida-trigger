import { expect, test } from "bun:test";
import { Walk } from "../src/game/tactics/walk";
import type { Cell, Unit } from "../src/game/tactics/types";

const STATS = {
  fuerza: 10,
  aguante: 10,
  velocidad: 10,
  magia: 10,
  precision: 10,
  evasion: 10,
  defMagica: 10,
};

function unit(x = 2, y = 3, steps = 4): Unit {
  return {
    key: "u",
    id: "u",
    side: "party",
    name: "u",
    level: 1,
    hp: 10,
    maxHp: 10,
    mp: 0,
    maxMp: 0,
    stats: { ...STATS },
    steps,
    action: true,
    bonus: false,
    reaction: true,
    reserved: false,
    x,
    y,
  };
}

function run(walk: Walk, dt: number, cap = 10000): number {
  let frames = 0;
  while (frames < cap) {
    frames++;
    if (walk.update(dt)) return frames;
  }
  throw new Error("El recorrido no terminó");
}

test("recorre la ruta interpolando y descuenta un paso al llegar a cada casilla", () => {
  const u = unit(2, 3, 4);
  const path: Cell[] = [
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 4, y: 2 },
  ];
  const walk = new Walk(u, path, false);

  expect(walk.position).toEqual({ x: 2, y: 3 });
  expect(walk.anim).toBe("walk-side");
  expect(u.steps).toBe(4);
  expect(u.x).toBe(2);
  expect(u.y).toBe(3);

  expect(walk.update(0.1)).toBe(false);
  const mid = walk.position;
  expect(mid.x).toBeGreaterThan(2);
  expect(mid.x).toBeLessThan(3);
  expect(mid.y).toBe(3);
  expect(u.steps).toBe(4);

  // Al cruzar la primera casilla se descuenta un paso, no todos de golpe.
  expect(walk.update(0.2)).toBe(false);
  expect(u.steps).toBe(3);
  expect(walk.position.x).toBeGreaterThanOrEqual(3);
  expect(walk.anim).toBe("walk-side");

  expect(run(walk, 1 / 60)).toBeGreaterThan(0);
  expect(walk.position).toEqual({ x: 4, y: 2 });
  expect(u).toMatchObject({ x: 4, y: 2, steps: 1 });
  expect(walk.anim).toBe("idle-up");
});

test("la posición final y el coste coinciden a 30 y 60 fps", () => {
  const path: Cell[] = [
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
    { x: 5, y: 4 },
    { x: 4, y: 4 },
  ];
  const slow = unit(2, 3, 5);
  const fast = unit(2, 3, 5);
  const w30 = new Walk(slow, path, false);
  const w60 = new Walk(fast, path, false);
  run(w30, 1 / 30);
  run(w60, 1 / 60);

  expect(w30.position).toEqual(w60.position);
  expect(w30.position).toEqual({ x: 4, y: 4 });
  expect(slow).toMatchObject({ x: 4, y: 4, steps: 5 - path.length });
  expect(fast).toMatchObject({ x: 4, y: 4, steps: 5 - path.length });
});

test("las animaciones siguen las direcciones del mapa", () => {
  const u = unit(0, 0, 4);
  const walk = new Walk(
    u,
    [
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: -1, y: 2 },
    ],
    false,
  );
  expect(walk.anim).toBe("walk-down");
  expect(walk.update(0.15)).toBe(false);
  expect(walk.position.x).toBe(0);
  expect(walk.position.y).toBeGreaterThan(0);
  expect(walk.position.y).toBeLessThan(1);
  expect(walk.anim).toBe("walk-down");
  expect(walk.update(0.1)).toBe(false);
  expect(walk.position).toEqual({ x: 0, y: 1.125 });
  expect(u.steps).toBe(3);
  expect(walk.anim).toBe("walk-down");
  // Cruza de golpe la segunda casilla y entra en la tercera.
  run(walk, 0.25);
  expect(walk.position).toEqual({ x: -1, y: 2 });
  expect(walk.anim).toBe("idle-side");
});

test("no repite pasos ni reinicia el recorrido con órdenes durante el desplazamiento", () => {
  const u = unit(1, 1, 4);
  const path: Cell[] = [
    { x: 2, y: 1 },
    { x: 3, y: 1 },
  ];
  const walk = new Walk(u, path, false);
  expect(walk.update(0.12)).toBe(false);
  const before = walk.position;
  // Llamadas repetidas con el mismo dt solo avanzan el tiempo una vez por llamada.
  expect(walk.update(0.12)).toBe(false);
  expect(walk.position.x).toBeGreaterThan(before.x);
  expect(walk.position.x).toBeGreaterThan(2);
  expect(u.steps).toBe(3);
  expect(walk.update(0.11)).toBe(false);
  expect(u.steps).toBe(3);
  expect(walk.update(0.2)).toBe(true);
  expect(walk.position).toEqual({ x: 3, y: 1 });
  expect(u).toMatchObject({ x: 3, y: 1, steps: 2 });

  // Tras terminar, actualizar de nuevo no vuelve a descontar pasos.
  expect(walk.update(1)).toBe(true);
  expect(walk.update(0)).toBe(true);
  expect(u.steps).toBe(2);
  expect(walk.position).toEqual({ x: 3, y: 1 });
  expect(walk.anim).toBe("idle-side");
});

test("con movimiento reducido completa al instante y cobra la ruta una sola vez", () => {
  const u = unit(2, 2, 4);
  const walk = new Walk(
    u,
    [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ],
    true,
  );
  expect(walk.position).toEqual({ x: 4, y: 2 });
  expect(u).toMatchObject({ x: 4, y: 2, steps: 2 });
  expect(walk.anim).toBe("idle-side");
  expect(walk.update(0)).toBe(true);
  expect(walk.update(1 / 60)).toBe(true);
  expect(u.steps).toBe(2);
});

test("una ruta vacía termina sin mover ni cobrar", () => {
  const u = unit(5, 5, 3);
  const walk = new Walk(u, [], false);
  expect(walk.position).toEqual({ x: 5, y: 5 });
  expect(walk.anim).toBe("idle-down");
  expect(walk.update(0)).toBe(true);
  expect(u).toMatchObject({ x: 5, y: 5, steps: 3 });
});
