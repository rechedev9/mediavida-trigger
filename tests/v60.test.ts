import { expect, test } from "bun:test";
import { buildChars } from "../scripts/art/chars";
import { validateSprite } from "../scripts/art/sprite";
import { PARTY } from "../src/data/party";
import { BattleScene } from "../src/game/battle";
import { partyPose } from "../src/game/sprites";

test("V60: umbral estricto del HUD, impacto, cura parcial y KO", () => {
  for (const view of ["down", "side"] as const) {
    const tag = (hp: number, damage = 0) => partyPose({ hp, maxHp: 80 }, view, damage);
    const suffix = view === "side" ? "" : "-down";
    expect(tag(20)).toBe(`idle-${view}`);
    expect(tag(19, 1)).toBe(`hurt${suffix}`);
    expect(tag(19)).toBe(`weary${suffix}`);
    expect(tag(0, 19)).toBe("ko");
    expect(tag(10, -10)).toBe(`recover${suffix}`);
    expect(tag(10)).toBe(`weary${suffix}`);
    expect(tag(20, -10)).toBe(`recover${suffix}`);
  }
});

test("V60: ATB conserva la recuperación tras el efecto y no la reinicia sin ganar PV", () => {
  const scene = new BattleScene({ encounter: { enemies: ["gran-troll"] }, backdrop: () => {} });
  const hero = scene["party"][0];
  if (!hero) throw new Error("Falta Novato");
  hero.hp = 1;
  scene["heal"](hero, hero.maxHp);
  scene.update(0.47);
  expect(hero.anim).toBe("recover");
  scene["heal"](hero, 10);
  scene.update(0.2);
  expect(hero.anim).toBe("idle-side");
  expect(hero.hp).toBe(hero.maxHp);
});

test("V60: siete hojas con poses fijas distintas, misma suela y mismos índices publicados", async () => {
  const { sprites } = buildChars();
  for (const { id } of PARTY) {
    const sprite = sprites.find((s) => s.id === id);
    if (!sprite) throw new Error(id);
    validateSprite(sprite);
    const data = await Bun.file(`public/assets/chars/${id}.json`).json();
    for (const view of ["down", "side"] as const) {
      const poses = [
        [80, 0],
        [12, 7],
        [12, 0],
        [45, -33],
        [0, 45],
      ].map(([hp = 0, damage]) => {
        const name = partyPose({ hp, maxHp: 80 }, view, damage);
        const tag = sprite.tags.find((t) => t.name === name);
        if (!tag) throw new Error(`${id}/${name}`);
        if (!name.startsWith("idle")) expect(tag.from).toBe(tag.to);
        expect(data.meta.frameTags).toContainEqual(expect.objectContaining(tag));
        const frame = sprite.frames[tag.from];
        if (!frame) throw new Error(name);
        const pixels = new Uint8Array(16 * 32);
        for (const layer of sprite.layers)
          frame.cels[layer]?.px.forEach((v, i) => {
            if (v) pixels[i] = v;
          });
        return pixels.join(",");
      });
      expect(new Set(poses).size).toBe(5);
      const shoes = poses.slice(0, 4).map((p) => p.split(",").slice(-48).join(","));
      expect(new Set(shoes).size).toBe(1);
    }
  }
});
