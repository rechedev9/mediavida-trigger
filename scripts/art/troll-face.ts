import { GRAN_TROLL } from "../../art/src/enemies/gran-troll";
import { HEX_KEY } from "../../art/src/hex-key";
import type { Grid } from "../../art/src/types";
import { parseGrid } from "./canvas";
import type { SpriteSpec } from "./sprite";

/** Speaker id of the LAN boss; the dialogue box loads faces/<id>.png. */
export const TROLL_FACE_ID = "gran-troll";

// Original 32x32 bust: green tusked giant with a steel keyboard-slab collar and
// a Mediavida orange emblem. HEX_KEY uses the same palette as the enemy sprite.
const TROLL_BUST: Grid = [
  "................................",
  ".........1.....11.....1.........",
  ".......2121...2112...1212.......",
  "......212321.122221.123212......",
  "....112333333333333333333211....",
  "...12333344444444444443332211...",
  "...12334445555544444443333221...",
  "...12334455555555444444333221...",
  "...12334455555555444444333221...",
  "...12334445555544444443333221...",
  "...12333111122333322111133221...",
  "...1233366f6122222216f6633221...",
  "...12333661612322321616633221...",
  "...12333444423322332444433221...",
  "...12334444423322332444433221...",
  "...12334466443222234466433221...",
  "...12333466332222223366433221...",
  "...12333336687777778663333221...",
  "...12333436677777777663433221...",
  "...12333444387777778344433221...",
  "...12333444336666663344433221...",
  "....123332222222222222333211....",
  "....111112222222222222211111....",
  "..1122333322222222222233332211..",
  ".122334433332222222233334433221.",
  "12233443cddeddddddddeddc34433221",
  "12233443cdddeddeeddedddc34433221",
  "12233443cddddffeeffddddc34433221",
  "12233443cdddddfddfdddddc34433221",
  "12233443ccddddddddddddcc34433221",
  "12233443333333333333333334433221",
  "11222333333333333333333333322211",
];

export function buildTrollFace(): SpriteSpec {
  const bust = parseGrid(TROLL_BUST, HEX_KEY);
  if (bust.width !== 32 || bust.height !== 32) {
    throw new Error(`faces/${TROLL_FACE_ID}: bust is ${bust.width}x${bust.height}, expected 32x32`);
  }
  return {
    group: "faces",
    id: TROLL_FACE_ID,
    width: 32,
    height: 32,
    palette: GRAN_TROLL.palette,
    layers: ["bust"],
    frames: [{ ms: 100, cels: { bust } }],
    tags: [],
    output: "png",
  };
}
