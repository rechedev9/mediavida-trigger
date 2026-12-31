import type { CharDef } from "../types";

// LAN veteran since 2005: headset with boom mic, olive tactical jacket, fingerless gloves, foam AWP.
const AWP = [
  "......oooo.....",
  "......owgo.....",
  "oooooooooooooo.",
  "ogggggggggghhho",
  "oooooooohoohhho",
  ".......oo.ohhho",
  "..........oooo.",
];
const AWP_FIRE = [
  ".......oooo.....",
  ".......owgo.....",
  "woooooooooooooo.",
  "wwgggggggggghhho",
  "woooooooohoohhho",
  "........oo.ohhho",
  "...........oooo.",
];

// Over-ear headset: band above the hair and a boom mic that hangs past the jaw.
const HEADSET_BAND = ["................", "......ohho......", "....ohggggho...."];
const HEADSET_BOOM_DOWN = [
  "..............h.",
  ".............hg.",
  "............hg..",
  ".............gh.",
  "............gh..",
];
const HEADSET_BOOM_SIDE = [
  "......h.........",
  "....hg..........",
  ".hg.............",
  ".gh.............",
  "..gh............",
  "...h............",
];

// Padded tactical vest (front) and radio pack with antenna (back/side).
const VEST_DOWN = [
  ".oab........bao.",
  ".oaab......baao.",
  ".oaab......baao.",
  ".ocb........bco.",
  ".oa..........ao.",
  ".oa..........ao.",
  "..oaaaaaaaaaao..",
];
const PACK_UP = [
  "..occcccccccco..",
  ".occcccccccccco.",
  ".ocggccccccggco.",
  ".occcccghccccco.",
  ".occcccghccccco.",
  ".occcccghccccco.",
  ".occcccccccccco.",
  "..occcccccccco..",
  "...occcccccco...",
];
const PACK_SIDE = [
  "...............o",
  "...............o",
  ".............gho",
  ".............gho",
  "............occo",
  "............cgco",
  "............cgco",
  "............ccco",
  "............ccco",
  "............ccco",
  "............ccco",
  "............ccco",
];
const PACK_KO = PACK_SIDE.slice(3);

export const MYSTEE: CharDef = {
  id: "mystee",
  palette: [
    "#000000",
    "#181810",
    "#f8d0a8",
    "#d8a070",
    "#a06840",
    "#786050",
    "#483830",
    "#281818",
    "#98a058",
    "#687038",
    "#384020",
    "#505058",
    "#303038",
    "#808088",
    "#383840",
    "#f8f8f8",
  ],
  bodyRemap: { l: "h", m: "h" },
  hair: {
    down: [
      "................",
      ".....oooooo.....",
      "...ooghhhhgoo...",
      "..oIoooooooIIo..",
      ".oIHHIIIIIIIIJo.",
      ".oHHIIIIIIIIIJo.",
      "oHHIIIIIIIIIIJJo",
      "oHIIIIIIIIIIIJJo",
      "ogIJIIJIIJIIJJgo",
      "gho..........ohg",
      "gho..........ohg",
      "oho..........oho",
      ".ohhho..........",
      "....oho.........",
    ],
    up: [
      "................",
      ".....oooooo.....",
      "...ooghhhhgoo...",
      "..oIoooooooIIo..",
      ".oIHHIIIIIIIIJo.",
      ".oHHIIIIIIIIIJo.",
      "oHHIIIIIIIIIIJJo",
      "oHIIIIIIIIIIIJJo",
      "ogIIIIIIIIIIIJgo",
      "ghIIIIIIIIIIJJhg",
      "ghIJIIIJIIIJJJhg",
      "ohJJIJJIJJIJJJho",
      ".oooJJoJJoJJooo.",
      "....oo.oo.oo....",
    ],
    side: [
      "................",
      ".....oooooo.....",
      "...ooIHHgHIoo...",
      "..oIHHHHgIIIIo..",
      ".oIHHIIIgIIIIJo.",
      ".oHHIIIIgIIIIJo.",
      "oHIIIIIIgIIIIJJo",
      "oIIIIIIIgIIIIJJo",
      "oIJIIJIoggoIIJJo",
      "oJo.oJoghhgoIJJo",
      ".o...oghhhgoJJo.",
      ".....oghhhgoJo..",
      ".....ooggoooo...",
      ".ohhhhoo........",
    ],
  },
  outfit: [
    {
      anchor: "body",
      views: { down: VEST_DOWN, up: PACK_UP, side: PACK_SIDE, ko: [] },
      at: { down: [0, 19], up: [0, 18], side: [0, 15] },
    },
    {
      anchor: "body",
      views: { ko: PACK_KO },
      at: { ko: [0, 13] },
    },
  ],
  acc: [
    {
      anchor: "head",
      views: { down: HEADSET_BAND, up: HEADSET_BAND, side: HEADSET_BAND },
      at: { down: [0, -2], up: [0, -2], side: [0, -2] },
    },
    {
      anchor: "head",
      views: { down: HEADSET_BOOM_DOWN, side: HEADSET_BOOM_SIDE },
      at: { down: [0, 11], side: [0, 11] },
    },
  ],
  weapon: [
    { grid: AWP, at: [1, 11] },
    { grid: AWP, at: [0, 17] },
    { grid: AWP_FIRE, at: [0, 20] },
  ],
  face: {
    hair: [
      "................................",
      "..........oooooooooooo..........",
      "........ooghhhhhhhhhhgoo........",
      ".......oghooooooooooooggo.......",
      "......oghoIIHHHIIIIIIIohgo......",
      ".....oghoIHHHIIIIIIIIIIohgo.....",
      ".....ohoIHHIIIIIIIIIIIIIoho.....",
      "....ohoIHHIIIIIIIIIIIIIIJoho....",
      "....ohoHIIIIIIIIIIIIIIIIJoho....",
      "....ohoIIIIIIIIIIIIIIIIJJoho....",
      "....ohoIIIIIIIIIIIIIIIIJJoho....",
      "....ohoIIJIIIIJIIIIIJIIJJoho....",
      "....ohoIJoJIIJoJIIIJoJIJJoho....",
      "...oghooo.oJJo.oJJJo.oJoooggo...",
      "..oggggo...oo...ooo...oogggggo..",
      "..oghhhho..............ohhhhgo..",
      "..oghhhho..............ohhhhgo..",
      "..oghhhho..............ohhhhgo..",
      "..oghhhho..............ohhhhgo..",
      "..oggggoo..............oogggo...",
      "...oooo.oo......................",
      "........oho.....................",
      ".........ohho...................",
      "..........oohhho................",
      ".............ooo................",
    ],
    acc: [
      {
        grid: [
          "...oooo..........oooo...........",
          ".ooaaabo........obbccoo.........",
          "oaaabbbbo......obbbbccco........",
          "aaabbbbbbo....obbbbbbccc........",
        ],
        at: [4, 26],
      },
    ],
  },
};
