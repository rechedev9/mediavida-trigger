import type { EnemyDef, Grid } from "../types";
import { GRAN_TROLL } from "./gran-troll";

// Dibujado a tamaño táctico. Las orejas, el puño y el teclado ocupan
// los extremos de la silueta; los pies caen a ambos lados del centro.
const head = [
  ".......11.11.11.....",
  "......1431431431....",
  "1....155555544431..1",
  "15111555555544443141",
  "14534551114441111331",
  ".143445166111166131.",
  "..1344416f1551f6131.",
  "...134443455543321..",
  "...134664433334631..",
  "....13466777776631..",
  "....13476666666731..",
  ".....134778887731...",
  "......1344444431....",
  ".......12222221.....",
];
const body = [
  ".......1111111111111....1111",
  ".....11554433333333411.154431",
  "....1555544333333333441545431",
  "...1554431bb9999933344143321",
  "..1544331ba9999944433312221",
  ".1543321ba9945554432111111",
  "1544421ba914555544321",
  "144331ba9134444443321",
  "1eddd1a99134444433321",
  "1cdcc1999123333333221",
  "111111999122222222211",
  "15443199911cddddc11991",
  "14343199999cef9dc99991",
  "13332111111cddddc11111",
  ".1111.1433211111133321",
  ".....154321.....123331",
  "....1544321......134431",
  "...16546431......1346461",
  "...11111111......1111111",
];
const keyboard = [
  "1111111",
  "16eeed1",
  "1ecddc1",
  "1e6cec1",
  "1dcccc1",
  "1decec1",
  "1dcccc1",
  "1decfc1",
  "1dcccc1",
  "1deeec1",
  "1ccccc1",
  "1111111",
  "..1b1..",
  "..1a1..",
];

function guard(pose: "idle" | "breathe" | "raise" | "strike" | "hurt", hunched = false): Grid {
  const breath = pose === "breathe" || pose === "hurt" ? 1 : 0;
  const rows = Array.from({ length: 32 }, () => Array<string>(32).fill("."));
  function place(grid: Grid, x: number, y: number) {
    grid.forEach((row, i) => {
      const line = rows[y + i];
      for (const [j, px] of Array.from(row).entries()) {
        if (line && px !== ".") line[x + j] = px;
      }
    });
  }
  if (pose !== "strike") place(keyboard, 24, pose === "raise" ? 0 : (hunched ? 5 : 1) + breath);
  place(body, 2, 13);
  place([".11", "1ed", "1cc", ".11", "154", "143", "133", ".12", "..1"], 0, 20);
  if (hunched) {
    place(head, 0, 5 + breath);
    place(["111.....111", "4411...1144", "1ff11111ff1"], 6, 9 + breath);
  } else place(head, pose === "raise" ? 1 : 3, pose === "strike" ? 4 : 1 + breath);
  if (pose === "strike") {
    place([".1a1", ".1b1", ".1a1"], 25, 16);
    place(keyboard.slice(0, 12).toReversed(), 25, 19);
  }
  if (pose === "hurt") place(["1111441111", "3444554433"], 10, 7 + breath);
  return rows.map((row) => row.join(""));
}

export const TACTICAL_TROLL: EnemyDef = {
  id: "gran-troll-tactical",
  palette: GRAN_TROLL.palette,
  idle: [guard("idle"), guard("breathe")],
  attack: [guard("raise"), guard("strike")],
  hurt: guard("hurt"),
};

export const HUNCHED_IDLE = [guard("idle", true), guard("breathe", true)] as const;
