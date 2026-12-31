import type { TileDef, TilesetDef } from "../types";
import { COMMON_TILES } from "./common";

// Ruined future, 2077: bunker walls, metal floors, screens and server racks.
export const FUTURO: TilesetDef = {
  id: "futuro",
  palette: [
    "#000000",
    "#081010",
    "#7890a0",
    "#506878",
    "#304048",
    "#b06838",
    "#784020",
    "#482010",
    "#a0a8a0",
    "#707870",
    "#484848",
    "#f8c020",
    "#b07010",
    "#48e0d0",
    "#208878",
    "#f0f8f8",
  ],
  tiles: [
    ...COMMON_TILES,
    {
      name: "metal",
      desc: "Riveted metal floor plates",
      grid: [
        "1111111111111113",
        "1122212221222123",
        "1232223222322233",
        "1222222222222223",
        "1222222222222223",
        "1221222122212223",
        "1222322232223223",
        "1222222222222223",
        "1222222222222223",
        "1122212221222123",
        "1232223222322233",
        "1222222222222223",
        "1122222222221223",
        "12o1222122212o23",
        "1222322232223223",
        "333333333333333o",
      ],
    },
    {
      name: "metal-2",
      desc: "Metal floor grating",
      grid: [
        "1111111111111111",
        "3333333333333333",
        "2ooo2ooo2ooo2ooo",
        "2ooo2ooo2ooo2ooo",
        "1111111111111111",
        "3333333333333333",
        "2ooo2ooo2ooo2ooo",
        "2ooo2ooo2ooo2ooo",
        "1111111111111111",
        "3333333333333333",
        "2ooo2ooo2ooo2ooo",
        "2ooo2ooo2ooo2ooo",
        "1111111111111111",
        "3333333333333333",
        "2ooo2ooo2ooo2ooo",
        "2ooo2ooo2ooo2ooo",
      ],
    },
    {
      name: "rust",
      desc: "Rusty floor plates",
      grid: [
        "1111111111bca113",
        "11222122212a2123",
        "1232223222322233",
        "1222222222222223",
        "1222222222222223",
        "1221222122212223",
        "1222322232223223",
        "1222222222222223",
        "1222222222222223",
        "1122212221222123",
        "1232223222322233",
        "1222222222222223",
        "1122222222221223",
        "12o1222122212o23",
        "1222322232223223",
        "33333333333a333o",
      ],
    },
    {
      kind: "edges",
      prefix: "rust",
      desc: "Rust patch fading into clean plates",
      inner: "rust",
      outer: "metal",
      depth: 3,
      outerRim: "3",
      seed: 41,
    },
    {
      name: "wall-top",
      desc: "Top of a wall, seen from above",
      solid: true,
      grid: [
        "3ooooooo3ooooooo",
        "ooooooo3ooooooo3",
        "oooooo3ooooooo3o",
        "ooooo3ooooooo3oo",
        "oooo3ooooooo3ooo",
        "ooo3ooooooo3oooo",
        "oo3ooooooo3ooooo",
        "o3ooooooo3oooooo",
        "3ooooooo3ooooooo",
        "ooooooo3ooooooo3",
        "oooooo3ooooooo3o",
        "ooooo3ooooooo3oo",
        "oooo3ooooooo3ooo",
        "ooo3ooooooo3oooo",
        "3333333333333333",
        "2222222222222222",
      ],
    },
    {
      name: "mwall",
      desc: "Concrete bunker wall with a hazard band",
      solid: true,
      grid: [
        "rppppppprppppppp",
        "rpqqqqqqrpqqqqqq",
        "rppqqqqqrpqpqqqq",
        "rpqrqqqqrpqqrqqq",
        "rpqqqqqqrpqqqqqq",
        "rpqqqqqqrpqqqqqq",
        "rpqqqqqqrpqqqqqq",
        "rpqqqqqqrpqqqqqq",
        "rppqqqqqrpqpqqqq",
        "rpqrqqqqrpqqrqqq",
        "rpqqqrqqrprqqqqr",
        "oooooooooooooooo",
        "2222222222222222",
        "xooxxooxxooxxoox",
        "3333333333333333",
        "oooooooooooooooo",
      ],
    },
    {
      name: "mwall-vent",
      desc: "Bunker wall with an air vent",
      solid: true,
      grid: [
        "rppppppprppppppp",
        "rpqqqqqqrpqqqqqq",
        "rppqqqqqrpqpqqqq",
        "rpqooooooooooqqq",
        "rpqo22222222oqqq",
        "rpqooooooooooqqq",
        "rpqo33333333oqqq",
        "rpqooooooooooqqq",
        "rppooooooooooqqq",
        "rpqrqqqqrpqqrqqq",
        "rpqqqrqqrprqqqqr",
        "oooooooooooooooo",
        "2222222222222222",
        "xooxxooxxooxxoox",
        "3333333333333333",
        "oooooooooooooooo",
      ],
    },
    {
      name: "mwall-pipe",
      desc: "Bunker wall with a rusty pipe",
      solid: true,
      grid: [
        "rppppppprppppppp",
        "rpqqqqqqrpqqqqqq",
        "rppqqqqqrpqpqqqq",
        "rpqrprqqrpqqprqq",
        "ooooprooooooproo",
        "aaaapraaaaaapraa",
        "bbbbprbbbbbbprbb",
        "ooooprooooooproo",
        "rppqprqqrpqpprqq",
        "rpqrqqqqrpqqrqqq",
        "rpqqqrqqrprqqqqr",
        "oooooooooooooooo",
        "2222222222222222",
        "xooxxooxxooxxoox",
        "3333333333333333",
        "oooooooooooooooo",
      ],
    },
    {
      name: "screen",
      desc: "Wall screen scrolling data (tiles side by side)",
      solid: true,
      fps: 4,
      frames: [
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhhgghhghhwhho",
          "ohhhhhhhhhhhhhho",
          "ohhhghgggwhghwho",
          "ohhhhhwhhhhhhhho",
          "ohgwgwgwghgwwgho",
          "ohhhhhhhhwhhhhho",
          "ohhgghghghgwhwho",
          "ohhhhhhhhhhhhwho",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhghgggwhghwho",
          "ohhhhhwhhhhhhhho",
          "ohgwgwgwghgwwgho",
          "ohhhhhhhhwhhhhho",
          "ohhgghghghgwhwho",
          "ohhhhhhhhhhhhwho",
          "ohghhhggggwhhgho",
          "ohhhwhhhhhhhhhho",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owgwgwgwghgwwgho",
          "ohhhhhhhhwhhhhho",
          "ohhgghghghgwhwho",
          "ohhhhhhhhhhhhwho",
          "ohghhhggggwhhgho",
          "ohhhwhhhhhhhhhho",
          "ohghghgghhgwhhho",
          "ohhhhhhhhhhhhhho",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhgghghghgwhwho",
          "ohhhhhhhhhhhhwho",
          "ohghhhggggwhhgho",
          "ohhhwhhhhhhhhhho",
          "ohghghgghhgwhhho",
          "ohhhhhhhhhhhhhho",
          "ohhhghhhghhhghho",
          "ohhhhhhhhhhhhhho",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
      ],
    },
    {
      name: "screen-2",
      desc: "Wall screen with a signal graph",
      solid: true,
      fps: 4,
      frames: [
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhhhhhhhhhhhho",
          "ohhhhhhhhhhhhhho",
          "ohhwwhhwwhhhwwho",
          "ohwgghhggwhwggho",
          "ohggghhggghgggho",
          "ohgggwwggghgggwo",
          "owggggggggwggggo",
          "oggggggggggggggo",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhhhhhhhhhhhho",
          "oggggggggggggggo",
          "owwhhhwwhhwwhhho",
          "oggwhwgghhggwhwo",
          "oggghggghhggghgo",
          "oggghgggwwggghgo",
          "ogggwggggggggwgo",
          "oggggggggggggggo",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhhhhhhhhhhhho",
          "ohhhhhhhhhhhhhho",
          "owhhwwhhhwwhhwwo",
          "oghhggwhwgghhggo",
          "oghhggghggghhggo",
          "ogwwggghgggwwggo",
          "oggggggwgggggggo",
          "oggggggggggggggo",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
        [
          "rppppppprppppppp",
          "oooooooooooooooo",
          "owhhhhhhhhhhhhho",
          "ohhhhhhhhhhhhhho",
          "ohhwwhhwwhhhwwho",
          "oggggggggggggggo",
          "ohggghhggghgggho",
          "ohgggwwggghgggwo",
          "owggggggggwggggo",
          "oggggggggggggggo",
          "oorrrrrrrrrrrroo",
          "oooooooooooooooo",
          "2222222222222222",
          "xooxxooxxooxxoox",
          "3333333333333333",
          "oooooooooooooooo",
        ],
      ],
    },
    {
      name: "rack",
      desc: "Server rack with blinking lights, tiles in any direction",
      solid: true,
      fps: 4,
      frames: [
        [
          "qr333333333333ro",
          "qr22x222hogoo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222h2h2oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr2g2h222oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222h22xoooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
        ],
        [
          "qr333333333333ro",
          "qr22h222goooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222g2x2oogo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr2g2h222oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222g22hoooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
        ],
        [
          "qr333333333333ro",
          "qr22x222hoooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222g2x2oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr2h2x222ooog2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222h22xoooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
        ],
        [
          "qr333333333333ro",
          "qr22x222hoooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222g2x2oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr2g2x222oooo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
          "qr333333333333ro",
          "qr222g22hogoo2ro",
          "qr333333333333ro",
          "qrooooooooooooro",
        ],
      ],
    },
    {
      name: "cable",
      desc: "Cables across the floor",
      grid: [
        "1111111111111113",
        "1122212221222123",
        "1232223222322233",
        "1222222222222223",
        "1222222222222223",
        "1221oooo2221oooo",
        "oooo3333oooo3333",
        "3333222233332223",
        "ghhh2222hhgh2223",
        "oooohghhoooohhhg",
        "1232oooo2232oooo",
        "1222yyyy2222yyyy",
        "yyyyooooyyyyoooo",
        "oooo2221oooo2o23",
        "1222322232223223",
        "333333333333333o",
      ],
    },
    {
      name: "cable-v",
      desc: "Cables running north to south",
      grid: [
        "111111o3go11yo13",
        "112222o3ho22yo23",
        "123222o3ho32yo23",
        "122221o3ho22yo23",
        "12222o322hoyo233",
        "11222o322goyo223",
        "12322o322hoyo223",
        "12222o322hoyo123",
        "122222o3ho22yo33",
        "112222o3ho22yo23",
        "123222o3go32yo23",
        "122221o3ho22yo23",
        "12222o322hoyo233",
        "11222o322hoyoo23",
        "12322o322hoyo223",
        "33333o333goyo33o",
      ],
    },
    {
      name: "rubble",
      desc: "Pile of concrete and metal debris",
      solid: true,
      grid: [
        "1111111111111113",
        "1122212221222123",
        "12322232r2322233",
        "12222ooooo222b23",
        "12222opppo22o223",
        "12212oqqroooooo3",
        "12223oqqroppppo3",
        "122oooooooqqqro3",
        "122oppppoqqqqro3",
        "1oooooqroqooooo3",
        "1opppoqrooopppo3",
        "1oqqroooo3oqqro3",
        "1ooooo3333ooooo3",
        "1333333333333333",
        "1223333333333323",
        "333333333333333o",
      ],
    },
    {
      name: "rubble-2",
      desc: "Debris variant",
      solid: true,
      grid: [
        "1111111111111113",
        "1122212221222123",
        "12322232r2322233",
        "12222ooooo222b23",
        "12222opppo22o223",
        "12212oqqroooooo3",
        "12223oqqroppppo3",
        "122oooooooqqqro3",
        "122oaaaaoqqqqro3",
        "1ooooobcoqooooo3",
        "1oaaaobcooopppo3",
        "1obbcoooo3oqqro3",
        "1ooooo3333ooooo3",
        "1333333333333333",
        "1223333333333323",
        "333333333333333o",
      ],
    },
    {
      name: "terminal",
      desc: "Control console (tiles side by side)",
      solid: true,
      fps: 2,
      frames: [
        [
          "1111111111111113",
          "oooooooooooooooo",
          "2222222222222222",
          "33hggggggggghh33",
          "33hhhhhhhhhhhh33",
          "33hggggggggggg33",
          "33hhhhhhhhhhhh33",
          "33hwggggggghhh33",
          "3333333333333333",
          "oooooooooooooooo",
          "pppppppppppppppp",
          "qrqrqrqrqrqrqygq",
          "qpqrqpqrqpqrqpqq",
          "rrrrrrrrrrrrrrrr",
          "oooooooooooooooo",
          "333333333333333o",
        ],
        [
          "1111111111111113",
          "oooooooooooooooo",
          "2222222222222222",
          "33hgggggghhhhh33",
          "33hhhhhhhhhhhh33",
          "33hgggghhhhhhh33",
          "33hhhhhhhhhhhh33",
          "33hgggggwggghh33",
          "3333333333333333",
          "oooooooooooooooo",
          "pppppppppppppppp",
          "qrqrqrqrqrqrqxgq",
          "qpqrqpqrqpqrqpqq",
          "rrrrrrrrrrrrrrrr",
          "oooooooooooooooo",
          "333333333333333o",
        ],
      ],
    },
    {
      name: "pipe",
      desc: "Big floor pipe, tiles east to west",
      solid: true,
      grid: [
        "1111111111111113",
        "1122212221222123",
        "12322ooo22322233",
        "oooooorooooooooo",
        "pppppopopppppppp",
        "ppppporopppppppp",
        "qqqqqoroqqqqqqqq",
        "qqqqqoooqqqqqqqq",
        "bqqqqoroqqqqqqbq",
        "qqqqqoroqqqqqqqq",
        "rrrrrororrrrrrrr",
        "rrrrrororrrrrrrr",
        "oooooooooooooooo",
        "33333ooo33333333",
        "3232323232323233",
        "333333333333333o",
      ],
    },
    {
      name: "pipe-v",
      desc: "Big floor pipe, north to south",
      solid: true,
      grid: [
        "111oppqqbqrro333",
        "112oppqqqqrro323",
        "123oppqqqqrro333",
        "122oppqqqqrro323",
        "122oppqqqqrro333",
        "11oooooooooooo23",
        "12orprrorrrroo33",
        "12oooooooooooo23",
        "122oppqqqqrro333",
        "112oppqqqqrro323",
        "123oppqqqqrro333",
        "122oppqqqqrro323",
        "122oppqqqqrro333",
        "112oppqqqqrro323",
        "123oppqqbqrro333",
        "333oppqqqqrro33o",
      ],
    },
    {
      name: "hazard",
      desc: "Hazard striped floor",
      grid: [
        "yxxxooooyxxxoooo",
        "xxxooooyxxxooooy",
        "xxooooyxxxooooyx",
        "xooooyxxxooooyxx",
        "ooooyxxxooooyxxx",
        "oooyxxxooooyxxxo",
        "ooyxxxooooyxxxoo",
        "oyxxxooooyxxxooo",
        "yxxxooooyxxxoooo",
        "xxxooooyxxxooooy",
        "xxooooyxxxooooyx",
        "xooooyxxxooooyxx",
        "ooooyxxxooooyxxx",
        "oooyxxxooooyxxxo",
        "ooyxxxooooyxxxoo",
        "oyxxxooooyxxxooo",
      ],
    },
    {
      name: "broken",
      desc: "Smashed floor with sparking cables",
      solid: true,
      fps: 3,
      frames: [
        [
          "bbbcbbbca1a1bbbc",
          "cbcbcbrb2a2acbcb",
          "a2acbrcrrr32acb3",
          "122arc3cccr22a23",
          "1222r3o333crrrr3",
          "1rrrcooooo3ccccr",
          "rccc3oooooo3333r",
          "r333oooooooooor3",
          "roooooooooooor23",
          "11ooooooxooooc13",
          "11ooohooyoooo313",
          "121ooohyoooooo13",
          "a121ooooooooo123",
          "1ao1ooo111oo1o23",
          "bcbc1o12321132a3",
          "cbcbc1ca3a3acbcb",
        ],
        [
          "bbbcbbbca1a1bbbc",
          "cbcbcbrb2a2acbcb",
          "a2acbrcrrr32acb3",
          "122arc3cccr22a23",
          "1222r3o333crrrr3",
          "1rrrcooooo3ccccr",
          "rccc3oooooo3333r",
          "r333oooooooooor3",
          "roooooowowooor23",
          "11oooooowowooc13",
          "11ooohooywooo313",
          "121ooohyoooooo13",
          "a121ooooooooo123",
          "1ao1ooo111oo1o23",
          "bcbc1o12321132a3",
          "cbcbc1ca3a3acbcb",
        ],
      ],
    },
    {
      name: "door",
      desc: "Sliding blast door (tiles side by side, warps)",
      grid: [
        "rppppppprppppppp",
        "ooooooggggoooooo",
        "oooooohhhhoooooo",
        "o2333333333333oo",
        "o2oooooooooooooo",
        "o2oggggggggggooo",
        "o2ohhhhhhhhhhooo",
        "o2ohhhhhhhhhhooo",
        "o2oooooooooooooo",
        "o2333333333333oo",
        "o2222222222222oo",
        "o2333333333333oo",
        "o2222222222222oo",
        "o2333333333333oo",
        "o2222222222222oo",
        "o233x333x333x3oo",
      ],
    },
    {
      name: "vent",
      desc: "Floor vent",
      grid: [
        "1111111111111113",
        "1122212221222123",
        "12qooooooooooq33",
        "12o3333333333o23",
        "12o1111111111o23",
        "12o3333333333o23",
        "12o1111111111o23",
        "12o3333333333o23",
        "12o1111111111o23",
        "11o3333333333o23",
        "12o1111111111o33",
        "12o3333333333o23",
        "11o3333333333o23",
        "12qooooooooooq23",
        "1222322232223223",
        "333333333333333o",
      ],
    },
    {
      name: "crate",
      desc: "Supply crate",
      solid: true,
      grid: [
        "1111111111111113",
        "1122212221222123",
        "1oooooooooooooo3",
        "1opppppppppppro3",
        "1opqqqqqqqqqqro3",
        "1opqqqqqqqqqqro3",
        "1opqoxoxoxoxqro3",
        "1opqxyyyyyyxqro3",
        "1opqxxxxxxxxqro3",
        "1opqxoxoxoxoqro3",
        "1opqqqqqqqqqqro3",
        "1opqqqqqqqqqqro3",
        "1opqqqqqqqqqqro3",
        "1orrrrrrrrrrrro3",
        "1oooooooooooooo3",
        "333333333333333o",
      ],
    },
    {
      name: "drum",
      desc: "Leaking chemical drum",
      solid: true,
      fps: 2,
      frames: [
        [
          "1111111111111113",
          "1122212221222123",
          "1232oooooooo2233",
          "122occhhhhcco223",
          "12oboooooooobo23",
          "12obabbbbbbcbo23",
          "12occcccccccco23",
          "12obabbbbbbcbo23",
          "12obabxoxxbcbo23",
          "11obabxxoxbcbo23",
          "12obabbbbbbcbo33",
          "12occcccccccco23",
          "11obabbbbbbcbo23",
          "12obabbbbbbcb323",
          "122oooooooooo333",
          "333333333333333o",
        ],
        [
          "1111111111111113",
          "1122212221222123",
          "1232oooooooo2233",
          "122occggggcco223",
          "12oboooooooobo23",
          "12obabbbbbbcbo23",
          "12occcccccccco23",
          "12obabbbbbbcbo23",
          "12obabxoxxbcbo23",
          "11obabxxoxbcbo23",
          "12obabbbbbbcbo33",
          "12occcccccccco23",
          "11obabbbbbbcbo23",
          "12obabbbbbbcb323",
          "122oooooooooo333",
          "333333333333333o",
        ],
      ],
    },
    {
      name: "metal-3",
      desc: "Metal plates with an oil stain",
      grid: [
        "1111111111111113",
        "1122212221222123",
        "1232223222322233",
        "1222222222222223",
        "1222222222222223",
        "1221222122212223",
        "1223333333333323",
        "1222oooooooooo23",
        "1222oohgooooo223",
        "1133ooooooooo123",
        "123ooooooohoo233",
        "1222oooooooo2223",
        "112222222oo21223",
        "12o1222122212o23",
        "1222322232223223",
        "333333333333333o",
      ],
    },
    {
      name: "locker",
      desc: "Bank of wall lockers",
      solid: true,
      grid: [
        "rppppppprppppppp",
        "rpooooooooooooqq",
        "rpo1222312223oqq",
        "rpo1ooo31ooo3oqq",
        "rpo1222312223oqq",
        "rpo1ooo31ooo3oqq",
        "rpo1222312223oqq",
        "rpo1222312223oqq",
        "rpo122x3122x3oqq",
        "rpo1222312223oqq",
        "rpo1222312223oqr",
        "ooo1222312223ooo",
        "22o1222312223o22",
        "xoo1222312223oox",
        "33oooooooooooo33",
        "oooooooooooooooo",
      ],
    },
    {
      name: "light",
      desc: "Floor light panel",
      fps: 2,
      frames: [
        [
          "1111111111111113",
          "1122212221222123",
          "1232223222322233",
          "122oooooooooo223",
          "122oggggggggo223",
          "122ogwwwwwwgo223",
          "122ogwwwwwwgo223",
          "122ogwwwwwwgo223",
          "122ogwwwwwwgo223",
          "112ogwwwwwwgo123",
          "123ogwwwwwwgo233",
          "122oggggggggo223",
          "112oooooooooo223",
          "12o1222122212o23",
          "1222322232223223",
          "333333333333333o",
        ],
        [
          "1111111111111113",
          "1122212221222123",
          "1232223222322233",
          "122oooooooooo223",
          "122ohhhhhhhho223",
          "122ohggggggho223",
          "122ohggggggho223",
          "122ohggggggho223",
          "122ohggggggho223",
          "112ohggggggho123",
          "123ohggggggho233",
          "122ohhhhhhhho223",
          "112oooooooooo223",
          "12o1222122212o23",
          "1222322232223223",
          "333333333333333o",
        ],
      ],
    },
    ...futuroStateTiles(),
  ],
};

// Los cuatro futuros comparten silueta, pero no forma ni ritmo: apagado (inmóvil y oscuro),
// tráfico automático (paquetes que avanzan a 8 fps), archivo protegido (candado con pulso lento)
// y señal humana (cursor de escritura intermitente a 2 fps).
function futuroStateTiles() {
  return [
    rackState(
      "rack-off",
      "Server rack powered down, blank dark screens",
      [[rackOffPanel(), rackOffPanel()]],
      undefined,
    ),
    rackState(
      "rack-bot",
      "Server rack flooded by automated traffic, marching packets",
      botRackFrames(),
      8,
    ),
    rackState(
      "rack-archive",
      "Protected archive rack, locked panels with a slow pulse",
      archiveRackFrames(),
      1,
    ),
    rackState("rack-human", "Server rack with a human signal, typing cursor", humanRackFrames(), 2),
    screenState(
      "screen-off",
      "Dead wall monitor, blank dark screen",
      [screenOffContent()],
      undefined,
    ),
    screenState(
      "screen-bot",
      "Wall monitor flooded by automated traffic, scrolling packets",
      botScreenFrames(),
      8,
    ),
    screenState(
      "screen-archive",
      "Wall monitor showing a protected archive lock, slow pulse",
      archiveScreenFrames(),
      1,
    ),
    screenState("screen-human", "Wall monitor with a human typing cursor", humanScreenFrames(), 2),
    terminalState(
      "terminal-off",
      "Control console powered down, dark screen",
      [terminalOffContent()],
      ["33"],
      undefined,
    ),
    terminalState(
      "terminal-bot",
      "Control console flooded by automated traffic, scrolling rows",
      botTerminalFrames(),
      ["wg", "3g"],
      8,
    ),
    terminalState(
      "terminal-archive",
      "Control console guarding a protected archive, lock icon",
      archiveTerminalFrames(),
      ["x3", "33"],
      1,
    ),
    terminalState(
      "terminal-human",
      "Control console with a human typing cursor",
      humanTerminalFrames(),
      ["xw", "xw", "33", "xw", "xw", "33"],
      2,
    ),
    lightState("light-off", "Floor panel switched off", [lightOffContent()], undefined),
    lightState("light-bot", "Floor panel streaming automated traffic", botLightFrames(), 8),
    lightState("light-archive", "Floor panel marking a protected archive", archiveLightFrames(), 1),
    lightState("light-human", "Floor panel showing a human typing cursor", humanLightFrames(), 2),
  ];
}

function shiftRow(row: string, steps: number): string {
  const n = ((steps % row.length) + row.length) % row.length;
  return n === 0 ? row : row.slice(-n) + row.slice(0, -n);
}

function rackGrid([top, bottom]: readonly [readonly string[], readonly string[]]): string[] {
  return [
    "qr333333333333ro",
    "qr222222222222ro",
    ...top.map((row) => `qr${row}ro`),
    "qr222222222222ro",
    "qr333333333333ro",
    "qr222222222222ro",
    ...bottom.map((row) => `qr${row}ro`),
    "qr222222222222ro",
    "qr333333333333ro",
    "qrooooooooooooro",
  ];
}

function rackState(
  name: string,
  desc: string,
  frames: readonly (readonly [readonly string[], readonly string[]])[],
  fps: number | undefined,
): TileDef {
  const grids = frames.map(rackGrid);
  const grid = grids[0];
  if (!grid) throw new Error(`${name}: sin cuadros`);
  return grids.length === 1
    ? { name, desc, solid: true, grid }
    : { name, desc, solid: true, ...(fps === undefined ? {} : { fps }), frames: grids };
}

function rackLock(): readonly string[] {
  return ["333wwwwww333", "333ww33ww333", "3wwwwwwwwww3", "3wwww33wwww3"];
}

function rackOffPanel() {
  return ["333333333333", "333333333333", "333333333333", "333333333333"] as const;
}

function pulseRow(row: string, on: boolean): string {
  return on ? `x${row.slice(1)}` : row;
}

function archiveRackFrames(): [readonly string[], readonly string[]][] {
  const lock = rackLock();
  const top = lock.map((row, i) => (i === 3 ? pulseRow(row, true) : row));
  return [
    [top, [...lock]],
    [[...lock], [...lock]],
  ];
}

function trafficRows(width: number, frames: number): string[][] {
  const pattern = width === 12 ? "wwg3".repeat(3) : "wwg3".repeat(2);
  return Array.from({ length: frames }, (_frame, f) =>
    Array.from({ length: 4 }, (_row, r) => shiftRow(pattern, f + (r % 2) * 2)),
  );
}

function botRackFrames(): [readonly string[], readonly string[]][] {
  const rows = trafficRows(12, 4);
  const out: [readonly string[], readonly string[]][] = [];
  for (const row of rows) out.push([[...row], [...row]]);
  return out;
}

function humanBayRow(textLen: number, cursorCol: number, cursorOn: boolean): string {
  const row = Array<string>(12).fill("3");
  for (let i = 0; i < textLen; i++) row[1 + i] = "p";
  if (cursorOn) {
    row[cursorCol] = "w";
    row[cursorCol + 1] = "w";
  }
  return row.join("");
}

function humanBay(textLen: number, cursorCol: number, cursorOn: boolean): readonly string[] {
  const line = humanBayRow(textLen, cursorCol, cursorOn);
  return ["333333333333", line, line, "333333333333"];
}

function humanRackFrames(): [readonly string[], readonly string[]][] {
  const steps: readonly [number, number, boolean][] = [
    [2, 4, true],
    [2, 4, false],
    [3, 5, true],
    [5, 7, true],
    [6, 8, true],
    [6, 8, false],
  ];
  return steps.map(([len, col, on], i) => {
    const other = steps[(i + 2) % steps.length];
    if (!other) throw new Error("Paso de rack humano fuera de rango");
    return [humanBay(len, col, on), humanBay(other[0], other[1], other[2])];
  });
}

function rowAt(rows: string[][], index: number): string[] {
  const row = rows[index];
  if (!row) throw new Error("Fila de pantalla fuera de rango");
  return row;
}

function screenChassis(content: readonly string[]): string[] {
  return [
    "rppppppprppppppp",
    "oooooooooooooooo",
    ...content.map((row) => `o${row}o`),
    "oorrrrrrrrrrrroo",
    "oooooooooooooooo",
    "2222222222222222",
    "xooxxooxxooxxoox",
    "3333333333333333",
    "oooooooooooooooo",
  ];
}

function screenState(
  name: string,
  desc: string,
  frames: readonly (readonly string[])[],
  fps: number | undefined,
): TileDef {
  const grids = frames.map(screenChassis);
  const grid = grids[0];
  if (!grid) throw new Error(`${name}: sin cuadros`);
  return grids.length === 1
    ? { name, desc, solid: true, grid }
    : { name, desc, solid: true, ...(fps === undefined ? {} : { fps }), frames: grids };
}

function screenOffContent(): readonly string[] {
  return Array.from({ length: 8 }, () => "33333333333333");
}

function botScreenFrames(): readonly string[][] {
  const pattern = "wwg3ww3".repeat(2);
  return Array.from({ length: 4 }, (_frame, f) =>
    Array.from({ length: 8 }, (_row, r) => shiftRow(pattern, f + r)),
  );
}

function screenLock(): readonly string[] {
  return [
    "3333wwwwww3333",
    "3333ww33ww3333",
    "3333ww33ww3333",
    "33wwwwwwwwww33",
    "33wwwwwwwwww33",
    "33wwww33wwww33",
    "33wwww33wwww33",
    "33wwwwwwwwww33",
  ];
}

function archiveScreenFrames(): readonly string[][] {
  const lock = screenLock();
  const lit = [...lock];
  lit[7] = "3xwwwwwwwwww33";
  return [lit, [...lock]];
}

function humanScreenRow(textLen: number, cursorCol: number, cursorOn: boolean): string[] {
  const rows = Array.from({ length: 8 }, () => Array<string>(14).fill("3"));
  for (const c of [2, 3, 5, 6, 8, 9]) rowAt(rows, 1)[c] = "p";
  for (let i = 0; i < textLen; i++) {
    rowAt(rows, 3)[2 + i] = "p";
    rowAt(rows, 4)[2 + i] = "p";
  }
  if (cursorOn) {
    for (let r = 3; r <= 5; r++) {
      rowAt(rows, r)[cursorCol] = "w";
      rowAt(rows, r)[cursorCol + 1] = "w";
    }
  }
  return rows.map((row) => row.join(""));
}

function humanScreenFrames(): readonly string[][] {
  const steps: readonly [number, number, boolean][] = [
    [1, 4, true],
    [2, 5, false],
    [3, 6, true],
    [4, 7, true],
    [6, 9, true],
    [7, 10, false],
  ];
  return steps.map(([len, col, on]) => humanScreenRow(len, col, on));
}

function terminalChassis(screen: readonly string[], led: string): string[] {
  return [
    "1111111111111113",
    "oooooooooooooooo",
    "2222222222222222",
    ...screen.map((row) => `33${row}33`),
    "3333333333333333",
    "oooooooooooooooo",
    `qrqrqrqrqrqrq${led}q`,
    "qpqrqpqrqpqrqpqq",
    "rrrrrrrrrrrrrrrr",
    "oooooooooooooooo",
    "333333333333333o",
  ];
}

function terminalState(
  name: string,
  desc: string,
  frames: readonly (readonly string[])[],
  leds: readonly string[],
  fps: number | undefined,
): TileDef {
  const grids = frames.map((frame, i) => terminalChassis(frame, leds[i] ?? "33"));
  const grid = grids[0];
  if (!grid) throw new Error(`${name}: sin cuadros`);
  return grids.length === 1
    ? { name, desc, solid: true, grid }
    : { name, desc, solid: true, ...(fps === undefined ? {} : { fps }), frames: grids };
}

function terminalOffContent(): readonly string[] {
  return Array.from({ length: 6 }, () => "333333333333");
}

function botTerminalFrames(): readonly string[][] {
  const pattern = "wwg3".repeat(3);
  return Array.from({ length: 4 }, (_frame, f) =>
    Array.from({ length: 6 }, (_row, r) => shiftRow(pattern, f + r)),
  );
}

function terminalLock(): readonly string[] {
  return [
    "3333wwww3333",
    "333ww33ww333",
    "333ww33ww333",
    "33wwwwwwww33",
    "33www33www33",
    "33wwwwwwww33",
  ];
}

function archiveTerminalFrames(): readonly string[][] {
  const lock = terminalLock();
  return [[...lock], [...lock]];
}

function humanTerminalRow(textLen: number, cursorCol: number, cursorOn: boolean): string[] {
  const rows = Array.from({ length: 6 }, () => Array<string>(12).fill("3"));
  for (const c of [1, 2, 4, 5, 7, 8]) rowAt(rows, 1)[c] = "p";
  for (let i = 0; i < textLen; i++) {
    rowAt(rows, 2)[1 + i] = "p";
    rowAt(rows, 3)[1 + i] = "p";
  }
  if (cursorOn) {
    for (let r = 2; r <= 4; r++) {
      rowAt(rows, r)[cursorCol] = "w";
      rowAt(rows, r)[cursorCol + 1] = "w";
    }
  }
  return rows.map((row) => row.join(""));
}

function humanTerminalFrames(): readonly string[][] {
  const steps: readonly [number, number, boolean][] = [
    [2, 4, true],
    [3, 5, true],
    [4, 7, false],
    [6, 9, true],
    [8, 10, true],
    [8, 10, false],
  ];
  return steps.map(([len, col, on]) => humanTerminalRow(len, col, on));
}

function lightChassis(content: readonly string[]): string[] {
  return [
    "1111111111111113",
    "1122212221222123",
    "1232223222322233",
    "122oooooooooo223",
    ...content.map((row) => `122o${row}o223`),
    "112oooooooooo223",
    "12o1222122212o23",
    "1222322232223223",
    "333333333333333o",
  ];
}

function lightState(
  name: string,
  desc: string,
  frames: readonly (readonly string[])[],
  fps: number | undefined,
): TileDef {
  const grids = frames.map(lightChassis);
  const grid = grids[0];
  if (!grid) throw new Error(`${name}: sin cuadros`);
  return grids.length === 1
    ? { name, desc, grid }
    : { name, desc, ...(fps === undefined ? {} : { fps }), frames: grids };
}

function lightOffContent(): readonly string[] {
  return Array.from({ length: 8 }, () => "33333333");
}

function botLightFrames(): readonly string[][] {
  const pattern = "wwg3wwg3";
  return Array.from({ length: 4 }, (_frame, f) =>
    Array.from({ length: 8 }, (_row, r) => shiftRow(pattern, f + (r % 2) * 2)),
  );
}

function lightLock(): readonly string[] {
  return [
    "22wwww22",
    "2ww22ww2",
    "2ww22ww2",
    "2wwwwww2",
    "2wwwwww2",
    "2ww22ww2",
    "2wwwwww2",
    "22222222",
  ];
}

function archiveLightFrames(): readonly string[][] {
  const lock = lightLock();
  const lit = [...lock];
  lit[7] = "x2222222";
  return [lit, [...lock]];
}

function humanLightRow(textLen: number, cursorCol: number, cursorOn: boolean): string[] {
  const rows = Array.from({ length: 8 }, () => Array<string>(8).fill("3"));
  for (const c of [1, 2, 4, 5]) rowAt(rows, 1)[c] = "p";
  for (let i = 0; i < textLen; i++) {
    rowAt(rows, 3)[1 + i] = "p";
    rowAt(rows, 4)[1 + i] = "p";
  }
  if (cursorOn) {
    for (let r = 3; r <= 5; r++) {
      rowAt(rows, r)[cursorCol] = "w";
      rowAt(rows, r)[cursorCol + 1] = "w";
    }
  }
  return rows.map((row) => row.join(""));
}

function humanLightFrames(): readonly string[][] {
  const steps: readonly [number, number, boolean][] = [
    [1, 3, true],
    [1, 3, false],
    [2, 4, true],
    [3, 5, true],
    [4, 6, true],
    [4, 6, false],
  ];
  return steps.map(([len, col, on]) => humanLightRow(len, col, on));
}
