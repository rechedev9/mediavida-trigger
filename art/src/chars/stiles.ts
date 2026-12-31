import type { CharDef } from "../types";

// Film critic mage: slicked dark hair, round sunglasses, long grey-blue coat, pale scarf, clapperboard.
const CLAP_OPEN = [
  "oo....",
  "owoo..",
  "ooowoo",
  "..oooo",
  "oooooo",
  "owwwwo",
  "ohhhho",
  "owhwho",
  "oooooo",
];
const CLAP_SHUT = ["oooooo", "owowow", "oooooo", "ohwwho", "ohhhho", "owhwho", "oooooo"];

// Long trench coat hem: flares below the hands so walk and attack keep the same feet.
const COAT_DOWN = ["..oaaaaaaaacco..", ".oaaaaaccaaaaao.", ".oaaaaccccaaaao.", "..occccaaaccco.."];
const COAT_STEP = [".oaaaaaccaaaaao.", ".oaaaaccccaaaao.", "..occccaaaccco.."];
const COAT_SIDE = ["....oaaaaaaco...", "...oaaaaaaacco..", "..oaaaaaaaaacco.", "...oaaaaaaaacco."];
const COAT_SIDE_STEP = ["...oaaaaaaacco..", "..oaaaaaaaaacco.", "...oaaaaaaaacco."];

// Pale scarf: wraps the neck and trails behind the coat in every pose.
const SCARF_DOWN = [
  "..ogggggggggggo.",
  ".............ggo",
  ".............ggh",
  "..............go",
  "..............go",
  ".............ggo",
  "..............ho",
];
const SCARF_SIDE = [
  "...ogggggggggo..",
  "............gggo",
  ".............ggo",
  ".............ggo",
  ".............ggo",
  "............gggo",
  "............gho.",
];

export const STILES: CharDef = {
  id: "stiles",
  palette: [
    "#000000",
    "#101020",
    "#f8d8b8",
    "#e0a888",
    "#a87058",
    "#586080",
    "#303850",
    "#181828",
    "#8890a8",
    "#a0a8b8",
    "#303048",
    "#404050",
    "#282830",
    "#b8d8f0",
    "#283860",
    "#f8f8f8",
  ],
  hair: {
    down: [
      "................",
      ".....oooooo.....",
      "...ooIIHHHIoo...",
      "..oIIHHHHIIIIo..",
      ".oIHHHIIIIIIIJo.",
      ".oHHIIIIIIIIIJo.",
      "oIHIIIJJJJIIIJJo",
      "oIIJJo....oJIJJo",
      "oIJo........oJJo",
      "oJo..........oJo",
    ],
    up: [
      "................",
      ".....oooooo.....",
      "...ooIIHHHIoo...",
      "..oIIHHHHIIIIo..",
      ".oIHHHIIIIIIIJo.",
      ".oHHIIIIIIIIIJo.",
      "oIHIIIIHIIIIIJJo",
      "oIHIIIIHHIIIIJJo",
      "oIIIIIIIHIIIJJJo",
      "oIIJIIIIIIIJIJJo",
      "oJIJIIIIIIIJJJJo",
      "oJJIJIIIIIJJJJJo",
      ".oJJJJJJJJJJJJo.",
      "..ooJJJJJJJJoo..",
      "....oooooooo....",
    ],
    side: [
      "................",
      "......oooooo....",
      "....ooIHHHIIoo..",
      "...oIHHHHIIIIIo.",
      "..oIHHIIIIIIIIJo",
      ".oIHIIIIIIIIIIJo",
      ".oHIIIJJIIIIIJJo",
      "oIIJJo.oJIIIIJJo",
      "oJo.....oJIIIJJo",
      ".........oJIJJJo",
      "..........oJJJo.",
      "..........oJJJo.",
      "...........oJo..",
      "............o...",
    ],
  },
  coat: { rows: 3, fill: true },
  // `b` -> `a`: the coat body is light steel instead of LAN-floor blue.
  // Slot 9 is steel grey too, so hurt/ko coat edges never reuse LAN floor blue.
  bodyRemap: { w: "d", g: "f", h: "f", b: "a" },
  outfit: [
    {
      anchor: "body",
      views: {
        down: [".ogggho.", "ogwgghho", ".oggho..", ".oggo...", ".ohho...", "..oo...."],
        up: [".oggggo.", "ogggghho"],
        side: [".oggho..", "ogwghho.", "...oggo.", "....ogo.", ".....o.."],
      },
      at: { down: [4, 16], up: [4, 16], side: [5, 16] },
    },
    {
      anchor: "body",
      bodies: ["down-idle", "up-idle", "cast-1", "cast-2", "victory-1", "victory-2"],
      views: { down: COAT_DOWN, up: COAT_DOWN },
      at: { down: [0, 25], up: [0, 25] },
    },
    {
      anchor: "body",
      bodies: ["down-step-l", "down-step-r", "up-step-l", "up-step-r"],
      views: { down: COAT_STEP, up: COAT_STEP },
      at: { down: [0, 25], up: [0, 25] },
    },
    {
      anchor: "body",
      bodies: ["side-idle", "side-pass", "attack-1"],
      views: { side: COAT_SIDE },
      at: { side: [0, 25] },
    },
    {
      anchor: "body",
      bodies: ["side-step-a", "side-step-b", "hurt"],
      views: { side: COAT_SIDE_STEP },
      at: { side: [0, 25] },
    },
    {
      anchor: "body",
      bodies: ["attack-2"],
      views: { side: COAT_SIDE_STEP },
      at: { side: [0, 24] },
    },
    {
      anchor: "body",
      bodies: ["attack-3"],
      views: { side: COAT_SIDE_STEP },
      at: { side: [0, 23] },
    },
  ],
  acc: [
    {
      anchor: "head",
      views: {
        down: ["owhoooowho", "ohho..ohho", ".oo....oo."],
        side: ["owhoooooo", "ohho.....", ".oo......"],
      },
      at: { down: [3, 10], side: [1, 10] },
    },
    {
      anchor: "head",
      views: { down: SCARF_DOWN, up: SCARF_DOWN, side: SCARF_SIDE },
      at: { down: [0, 16], up: [0, 16], side: [0, 16], ko: [3, 13] },
    },
  ],
  weapon: [
    { grid: CLAP_OPEN, at: [10, 8] },
    { grid: CLAP_SHUT, at: [0, 14] },
    { grid: CLAP_SHUT, at: [0, 25] },
  ],
  face: {
    hair: [
      "................................",
      "...........oooooooooo...........",
      ".........ooIIHHHHIIIIoo.........",
      "........oIIHHHHHIIIIIIIoo.......",
      ".......oIHHHHIIIIIIIIIIIJo......",
      "......oIHHHIIIIIIIIIIIIIJJo.....",
      ".....oIHHIIIIIIIIIIIIIIIIJJo....",
      ".....oHHIIIIIIIIIIIIIIIIIJJo....",
      "....oIHIIIIIIIJJJJJIIIIIIJJJo...",
      "....oIIIIIIJJJo...oJJIIIIJJJo...",
      "....oIIIJJJo........oJJIIJJJo...",
      "....oIJJo.............oJJJJJo...",
      "....oJo.................oJJJo...",
      "....oJo..................oJJo...",
      "....oJo..................oJJo...",
      ".....o....................oo....",
    ],
    acc: [
      {
        grid: [
          ".......oooo....oooo.............",
          "......ohhhho..ohhhho............",
          "oooooowhhhhoooowhhhhooooo.......",
          "......ohwhho..ohwhho............",
          ".......oooo....oooo.............",
        ],
        at: [4, 15],
      },
      {
        grid: [
          "..oooooooooooooo................",
          ".ogggggggggggghho...............",
          "ogggwggggggggghhho..............",
          "ohgggggggggggghhho..............",
          "oohhhhhhhhhhhhhhoo..............",
          "...oggho........................",
          "...ogghho.......................",
        ],
        at: [7, 25],
      },
    ],
  },
};
