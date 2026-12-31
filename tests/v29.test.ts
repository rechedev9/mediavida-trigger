import { expect, test } from "bun:test";
import { buildEnemies } from "../scripts/art/enemies";

const enemies = buildEnemies().sprites;

function sprite(id: string) {
  const found = enemies.find((s) => s.id === id);
  if (!found) throw new Error(`falta el sprite ${id}`);
  return found;
}

function attackFrames(id: string) {
  const s = sprite(id);
  const tag = s.tags.find((t) => t.name === "attack");
  if (!tag) throw new Error(`${id}: falta el tag attack`);
  return {
    durations: s.frames.slice(tag.from, tag.to + 1).map((frame) => frame.ms),
    windUp: s.frames[tag.from]?.ms,
    strike: s.frames[tag.to]?.ms,
    total: s.frames.reduce((sum, f) => sum + f.ms, 0),
  };
}

const BOSSES = ["gran-troll", "banhammer", "lagvos", "ia-suprema"];

test("los cuatro jefes golpean a 120 ms y conservan los 480 ms del ataque", () => {
  for (const id of BOSSES) {
    const attack = attackFrames(id);
    expect(attack.windUp).toBe(120);
    expect(attack.strike).toBe(360);
    expect((attack.windUp ?? 0) + (attack.strike ?? 0)).toBe(480);
    expect(attack.total).toBe(1720);
  }
});

test("cada variante dañada conserva todos los tiempos de ataque de su hoja original", () => {
  const damaged = enemies.filter((s) => s.id.endsWith("-damaged"));
  const expected = [...BOSSES, "gran-troll-tactical"].map((id) => `${id}-damaged`);
  expect(damaged.map((s) => s.id).toSorted()).toEqual(expected.toSorted());
  for (const { id } of damaged) {
    expect(attackFrames(id)).toEqual(attackFrames(id.slice(0, -"-damaged".length)));
  }
});

test("el resto de enemigos mantiene la anticipación de 180 ms y el mismo total", () => {
  for (const s of enemies) {
    if (BOSSES.includes(s.id.replace(/-damaged$/, ""))) continue;
    const attack = attackFrames(s.id);
    expect(attack.windUp).toBe(180);
    expect(attack.strike).toBe(300);
    expect(attack.total).toBe(1720);
  }
});
