import { describe, expect, test } from "bun:test";
import { parseSave, serialize } from "../src/game/state";
import {
  SAVE_AFTER_GRAN_TROLL,
  SAVE_BEFORE_LAN,
  SAVE_IN_NUCLEO,
  TEMPORAL_SAVE_LIST,
} from "./fixtures/temporal";

describe("MV-006 synthetic version 1 saves", () => {
  test("parseSave accepts before the LAN", () => {
    const s = parseSave(SAVE_BEFORE_LAN);
    expect(s).not.toBeNull();
    expect(s?.map).toBe("plaza");
    expect(s?.order).toEqual(["novato", "stiles", "tute07011988"]);
    expect(s?.flags["lan-boss"]).toBeUndefined();
    expect(s?.flags.timeline).toBeUndefined();
  });

  test("parseSave accepts after the Gran Troll", () => {
    const s = parseSave(SAVE_AFTER_GRAN_TROLL);
    expect(s).not.toBeNull();
    expect(s?.map).toBe("lan");
    expect(s?.flags["lan-boss"]).toBe(1);
    expect(s?.flags.timeline).toBeUndefined();
    expect(s?.order).toEqual(["novato", "stiles", "tute07011988"]);
  });

  test("parseSave accepts in the Núcleo", () => {
    const s = parseSave(SAVE_IN_NUCLEO);
    expect(s).not.toBeNull();
    expect(s?.map).toBe("nucleo");
    expect(s?.flags["ia-boss"]).toBe(1);
    expect(s?.flags.lagvos).toBeUndefined();
    expect(s?.flags.timeline).toBeUndefined();
    expect(s?.order).toEqual(["novato", "stiles", "tute07011988", "xboss"]);
  });

  test("fixtures are version 1, distinct and stable through a round trip", () => {
    const maps = new Set<string>();
    for (const fixture of TEMPORAL_SAVE_LIST) {
      const raw = JSON.parse(fixture.text);
      expect(raw.version).toBe(1);
      const s = parseSave(fixture.text);
      expect(s).not.toBeNull();
      if (!s) continue;
      maps.add(s.map);
      expect(parseSave(serialize(s))).toEqual(s);
      expect(s.items).toEqual(raw.state.items);
      expect([s.x, s.y, s.dir]).toEqual([raw.state.x, raw.state.y, raw.state.dir]);
    }
    expect(maps.size).toBe(3);
  });
});
