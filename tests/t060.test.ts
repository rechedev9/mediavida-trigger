import { expect, spyOn, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { memberDef } from "../src/data/party";
import { gainXp, maxHp, maxMp } from "../src/game/combat";
import { newGame } from "../src/game/state";
import { reward } from "../src/game/tactics/rewards";

test("T60 win concede la misma XP, karma, subidas y drops que battle.ts", () => {
  const rng = spyOn(Math, "random").mockReturnValue(0.01);
  try {
    const s = newGame();
    const novato = s.members.novato;
    if (!novato) throw new Error("Falta Novato");
    novato.xp = 50;
    const beforeHp = novato.hp;
    const beforeMp = novato.mp;
    const encounter = { enemies: ["spambot", "troll"] };
    const xp = enemyDef("spambot").xp + enemyDef("troll").xp;
    const karma = enemyDef("spambot").karma + enemyDef("troll").karma;

    const lines = reward(s, encounter, "lan:s1", "win");

    const expected = gainXp({ level: 1, xp: 50, gained: xp });
    expect(expected.level).toBe(3);
    expect(novato.level).toBe(expected.level);
    expect(novato.xp).toBe(expected.xp);
    const def = memberDef("novato");
    expect(novato.hp).toBe(beforeHp + maxHp(def, 3) - maxHp(def, 1));
    expect(novato.mp).toBe(beforeMp + maxMp(def, 3) - maxMp(def, 1));
    expect(s.karma).toBe(50 + karma);
    expect(s.items.cafe).toBe(5);
    expect(lines[0]).toBe(`¡Victoria! ${xp} XP y ${karma} de karma.`);
    expect(lines).toContain("Novato sube al nivel 3.");
    expect(lines).toContain("Novato aprende Rayo Quote.");
    expect(lines.filter((line) => line === "Obtienes: Café.").length).toBe(2);
  } finally {
    rng.mockRestore();
  }
});

test("T60 es idempotente para la misma clave y resultado", () => {
  const rng = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const s = newGame();
    const encounter = { enemies: ["spambot"] };
    expect(reward(s, encounter, "s1", "win").length).toBeGreaterThan(0);
    const snapshot = JSON.stringify(s);
    expect(reward(s, encounter, "s1", "win")).toEqual([]);
    expect(reward(s, encounter, "s1", "deal")).toEqual([]);
    expect(JSON.stringify(s)).toBe(snapshot);
  } finally {
    rng.mockRestore();
  }
});

test("T60 la clave queda aislada por mapa y por spawn", () => {
  const rng = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const s = newGame();
    const encounter = { enemies: ["spambot"] };
    s.map = "lan";
    expect(reward(s, encounter, "s1", "win").length).toBeGreaterThan(0);
    expect(reward(s, encounter, "s1", "win")).toEqual([]);
    expect(reward(s, encounter, "s2", "win").length).toBeGreaterThan(0);
    s.map = "oro";
    expect(reward(s, encounter, "s1", "win").length).toBeGreaterThan(0);
    expect(s.karma).toBe(50 + enemyDef("spambot").karma * 3);
  } finally {
    rng.mockRestore();
  }
});

test("T60 run no da nada y permite recompensar después", () => {
  const rng = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const s = newGame();
    const before = JSON.stringify(s);
    expect(reward(s, { enemies: ["spambot"] }, "s1", "run")).toEqual([]);
    expect(JSON.stringify(s)).toBe(before);
    expect(reward(s, { enemies: ["spambot"] }, "s1", "win").length).toBeGreaterThan(0);
    expect(s.karma).toBe(50 + enemyDef("spambot").karma);
  } finally {
    rng.mockRestore();
  }
});

function resolveBoss(result: "win" | "deal" | "paid") {
  const rng = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const s = newGame();
    const lines = reward(s, { enemies: ["banhammer"], boss: true }, "boss", result);
    return { s, lines };
  } finally {
    rng.mockRestore();
  }
}

test("T60 deal y paid dan el mismo progreso que win y no pierden la pieza obligatoria", () => {
  const win = resolveBoss("win");
  const deal = resolveBoss("deal");
  const paid = resolveBoss("paid");
  for (const other of [deal, paid]) {
    expect(other.s.karma).toBe(win.s.karma);
    expect(other.s.members.novato?.level).toBe(win.s.members.novato?.level);
    expect(other.s.members.novato?.xp).toBe(win.s.members.novato?.xp);
    expect(other.s.items["maquina-bump"]).toBe(1);
    expect(other.lines).toContain("Obtienes: Pieza de la Máquina.");
  }
  expect(deal.lines[0]?.startsWith("Acuerdo alcanzado.")).toBe(true);
  expect(paid.lines[0]?.startsWith("Acuerdo pagado.")).toBe(true);
});

test("T60 alternar acuerdo y pelea no duplica XP ni objetos", () => {
  const rng = spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const s = newGame();
    const encounter = { enemies: ["banhammer"], boss: true };
    reward(s, encounter, "boss", "deal");
    const snapshot = JSON.stringify(s);
    expect(reward(s, encounter, "boss", "win")).toEqual([]);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(s.items["maquina-bump"]).toBe(1);
    expect(s.karma).toBe(50 + enemyDef("banhammer").karma);
  } finally {
    rng.mockRestore();
  }
});
