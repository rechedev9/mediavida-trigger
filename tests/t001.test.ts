import { afterEach, expect, test } from "bun:test";
import { mapDef } from "../src/data/maps";
import type { Encounter } from "../src/game/script-api";
import { isTacticalEncounter, tacticalEnabled } from "../src/game/tactics/mode";

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

function withSearch(search: string, fn: () => void) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  try {
    fn();
  } finally {
    restoreLocation();
  }
}

afterEach(restoreLocation);

test("tacticalEnabled está desactivado sin location o sin ?tactics=1", () => {
  Reflect.deleteProperty(globalThis, "location");
  expect(tacticalEnabled()).toBe(false);
  for (const search of ["", "?tactics=0", "?tactics=true", "?tactics=01", "?tactics="]) {
    withSearch(search, () => expect(tacticalEnabled()).toBe(false));
  }
});

test("tacticalEnabled se activa con ?tactics=1 junto a otros parámetros", () => {
  for (const search of ["?tactics=1", "?foo=bar&tactics=1", "?tactics=1&lang=es"]) {
    withSearch(search, () => expect(tacticalEnabled()).toBe(true));
  }
});

test("tacticalEnabled tolera un location que lanza al leerlo", () => {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    get() {
      throw new Error("sin location");
    },
  });
  expect(tacticalEnabled()).toBe(false);
});

test("solo el Gran Troll de la LAN es táctico y solo con el modo activo", () => {
  const boss = mapDef("lan").spawns.find((spawn) => spawn.show === "gran-troll")?.encounter;
  if (!boss) throw new Error("Falta el encuentro del Gran Troll");
  const normal: Encounter = { enemies: ["spambot", "clan"] };
  const otherBoss: Encounter = { enemies: ["banhammer"], boss: true };

  withSearch("", () => {
    expect(isTacticalEncounter("lan", boss)).toBe(false);
  });
  withSearch("?tactics=1", () => {
    expect(isTacticalEncounter("lan", boss)).toBe(true);
    expect(isTacticalEncounter("lan", normal)).toBe(false);
    expect(isTacticalEncounter("lan", otherBoss)).toBe(false);
    expect(isTacticalEncounter("plaza", boss)).toBe(false);
    expect(isTacticalEncounter("LAN", boss)).toBe(false);
  });
});
