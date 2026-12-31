import { ENEMIES } from "../../art/src/enemies/index";
import { DAMAGED_BOSSES } from "../../art/src/enemies/boss-damage";
import { TACTICAL_TROLL } from "../../art/src/enemies/gran-troll-pose";
import { HEX_KEY } from "../../art/src/hex-key";
import type { EnemyDef, Grid } from "../../art/src/types";
import { ENEMIES as ENEMY_DATA } from "../../src/data/enemies";
import { parseGrid } from "./canvas";
import { tagRun, type GroupOutput, type SpriteSpec } from "./sprite";

// idle, idle, wind-up, strike, hurt
const FRAME_MS = [460, 460, 180, 300, 320];

// Bosses whose strike frame must land with the 120 ms damage impact in battle.ts.
// Wind-up + strike keep the 480 ms attack total (120 + 360).
const ATTACK_MS: Readonly<Record<string, readonly [number, number]>> = {
  "gran-troll": [120, 360],
  banhammer: [120, 360],
  lagvos: [120, 360],
  "ia-suprema": [120, 360],
};

function frameMs(def: EnemyDef, index: number): number {
  const attack = ATTACK_MS[def.id];
  if (attack && (index === 2 || index === 3)) return attack[index - 2] ?? 0;
  return FRAME_MS[index] ?? 300;
}

function sprite(def: EnemyDef): SpriteSpec {
  const grids: readonly Grid[] = [...def.idle, ...def.attack, def.hurt];
  const cels = grids.map((g) => parseGrid(g, HEX_KEY));
  const first = cels[0];
  if (first === undefined) throw new Error(`enemies/${def.id}: no frames`);
  const size = def.id === TACTICAL_TROLL.id ? [32, 32] : ENEMY_DATA[def.id]?.size;
  if (size === undefined) throw new Error(`enemies/${def.id}: not in src/data/enemies.ts`);
  if (first.width !== size[0] || first.height !== size[1]) {
    throw new Error(
      `enemies/${def.id}: frame ${first.width}x${first.height}, data says ${size.join("x")}`,
    );
  }
  return {
    group: "enemies",
    id: def.id,
    width: first.width,
    height: first.height,
    palette: def.palette,
    layers: ["body"],
    frames: cels.map((body, i) => ({ cels: { body }, ms: frameMs(def, i) })),
    tags: tagRun([
      ["idle", 2],
      ["attack", 2],
      ["hurt", 1],
    ]),
    output: "sheet",
  };
}

export function buildEnemies(): GroupOutput {
  const missing = Object.keys(ENEMY_DATA).filter((id) => !ENEMIES.some((e) => e.id === id));
  if (missing.length > 0) throw new Error(`enemies without art: ${missing.join(", ")}`);
  const damaged = DAMAGED_BOSSES.map((def) => ({ ...sprite(def), id: `${def.id}-damaged` }));
  return { sprites: [...[...ENEMIES, TACTICAL_TROLL].map(sprite), ...damaged], files: {} };
}
