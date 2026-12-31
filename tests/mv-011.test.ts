import { describe, expect, test } from "bun:test";
import { timeline } from "../src/data/timeline";
import { type GameState, parseSave, serialize, setFlag } from "../src/game/state";
import { SAVE_IN_NUCLEO, TEMPORAL_SAVE_LIST } from "./fixtures/temporal";

const routes = [
  ["closed", 1],
  ["open", 2],
  ["copy", 3],
  ["trace", 4],
] as const;

function readable(text: string): GameState {
  const state = parseSave(text);
  if (!state) throw new Error("expected save to be readable");
  return state;
}

describe("MV-011 temporal save persistence", () => {
  for (const [route, saveId] of routes) {
    test(`${route} route, inventory, party and coordinates survive serialize and parseSave`, () => {
      const original = readable(SAVE_IN_NUCLEO);
      setFlag(original, "timeline", saveId);
      expect(timeline(original)).toBe(route);

      const text = serialize(original);
      const raw = JSON.parse(text);
      expect(raw.version).toBe(1);
      expect(raw.state.flags.timeline).toBe(saveId);

      const restored = readable(text);
      expect(timeline(restored)).toBe(route);
      expect(restored.flags.timeline).toBe(saveId);
      expect(restored).toEqual(original);
      expect(restored.items).toEqual({
        cafe: 5,
        "cafe-doble": 2,
        cerveza: 1,
        desbaneo: 1,
        "maquina-bump": 1,
      });
      expect(restored.order).toEqual(["novato", "stiles", "tute07011988", "xboss"]);
      expect(restored.members).toEqual(original.members);
      expect([restored.map, restored.x, restored.y, restored.dir]).toEqual([
        "nucleo",
        10,
        12,
        "up",
      ]);
    });
  }

  test("the three earlier saves remain readable and timeline-free", () => {
    expect(TEMPORAL_SAVE_LIST).toHaveLength(3);
    for (const fixture of TEMPORAL_SAVE_LIST) {
      const raw = JSON.parse(fixture.text);
      expect(raw.version).toBe(1);
      expect(raw.state.flags.timeline).toBeUndefined();

      const original = readable(fixture.text);
      expect(timeline(original)).toBeUndefined();
      expect("timeline" in original.flags).toBe(false);

      const restored = readable(serialize(original));
      expect(restored).toEqual(original);
      expect(timeline(restored)).toBeUndefined();
      expect("timeline" in restored.flags).toBe(false);
      expect(restored.items).toEqual(raw.state.items);
      expect(restored.order).toEqual(raw.state.order);
      expect([restored.map, restored.x, restored.y, restored.dir]).toEqual([
        raw.state.map,
        raw.state.x,
        raw.state.y,
        raw.state.dir,
      ]);
    }
  });
});
