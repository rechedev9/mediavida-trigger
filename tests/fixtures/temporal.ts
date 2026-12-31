// Synthetic version 1 saves for temporal tests. They never read or write real storage.
type SaveV1State = {
  heroName: string;
  members: Record<string, { id: string; level: number; xp: number; hp: number; mp: number }>;
  order: string[];
  items: Record<string, number>;
  karma: number;
  flags: Record<string, number>;
  map: string;
  x: number;
  y: number;
  dir: "down" | "up" | "left" | "right";
  playtime: number;
  settings: { battleMode: "wait" | "active"; windowTheme: number; music: number; sfx: number };
};

const settings: SaveV1State["settings"] = {
  battleMode: "wait",
  windowTheme: 0,
  music: 0.6,
  sfx: 0.8,
};

function saveV1(state: SaveV1State): string {
  return JSON.stringify({ version: 1, state });
}

/** Original campaign in 2026, just before jumping into the LAN portal. */
export const SAVE_BEFORE_LAN = saveV1({
  heroName: "Novato",
  members: {
    novato: { id: "novato", level: 3, xp: 40, hp: 108, mp: 12 },
    stiles: { id: "stiles", level: 3, xp: 30, hp: 82, mp: 20 },
    tute07011988: { id: "tute07011988", level: 3, xp: 25, hp: 144, mp: 6 },
  },
  order: ["novato", "stiles", "tute07011988"],
  items: { cafe: 4, cerveza: 1 },
  karma: 50,
  flags: { intro: 1, stiles: 1, tute: 1 },
  map: "plaza",
  x: 14,
  y: 5,
  dir: "up",
  playtime: 240,
  settings,
});

/** Original campaign in the LAN after the Gran Troll, with the decision still absent. */
export const SAVE_AFTER_GRAN_TROLL = saveV1({
  heroName: "Novato",
  members: {
    novato: { id: "novato", level: 5, xp: 80, hp: 136, mp: 16 },
    stiles: { id: "stiles", level: 5, xp: 70, hp: 102, mp: 26 },
    tute07011988: { id: "tute07011988", level: 5, xp: 65, hp: 182, mp: 8 },
  },
  order: ["novato", "stiles", "tute07011988"],
  items: { cafe: 2, cerveza: 1, desbaneo: 1 },
  karma: 70,
  flags: { intro: 1, stiles: 1, tute: 1, portal1: 1, "lan-intro": 1, "lan-boss": 1 },
  map: "lan",
  x: 15,
  y: 4,
  dir: "down",
  playtime: 900,
  settings,
});

/** Original campaign at the Núcleo entrance, before facing Lagvos. */
export const SAVE_IN_NUCLEO = saveV1({
  heroName: "Novato",
  members: {
    novato: { id: "novato", level: 13, xp: 520, hp: 248, mp: 32 },
    stiles: { id: "stiles", level: 13, xp: 480, hp: 182, mp: 50 },
    tute07011988: { id: "tute07011988", level: 13, xp: 470, hp: 326, mp: 16 },
    xboss: { id: "xboss", level: 13, xp: 430, hp: 234, mp: 54 },
  },
  order: ["novato", "stiles", "tute07011988", "xboss"],
  items: { cafe: 5, "cafe-doble": 2, cerveza: 1, desbaneo: 1, "maquina-bump": 1 },
  karma: 140,
  flags: {
    intro: 1,
    stiles: 1,
    tute: 1,
    portal1: 1,
    "lan-intro": 1,
    "lan-boss": 1,
    "fin-intro": 1,
    "mafia-open": 1,
    "oro-intro": 1,
    "oro-boss": 1,
    "futuro-intro": 1,
    xboss: 1,
    "cueva-intro": 1,
    "ia-boss": 1,
    "nucleo-intro": 1,
  },
  map: "nucleo",
  x: 10,
  y: 12,
  dir: "up",
  playtime: 5400,
  settings,
});

export const TEMPORAL_SAVE_LIST = [
  { id: "before-lan", label: "Antes de la LAN", text: SAVE_BEFORE_LAN },
  { id: "after-gran-troll", label: "Después del Gran Troll", text: SAVE_AFTER_GRAN_TROLL },
  { id: "in-nucleo", label: "En el Núcleo", text: SAVE_IN_NUCLEO },
] as const;
