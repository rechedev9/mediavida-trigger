import { expect, test } from "bun:test";
import { FUTURO } from "../art/src/tiles/futuro";
import { TILE_KEY } from "../art/src/tiles/key";
import { LAN } from "../art/src/tiles/lan";
import type { Grid, TilesetDef } from "../art/src/types";
import { buildChars } from "../scripts/art/chars";
import type { FrameSpec, SpriteSpec } from "../scripts/art/sprite";

const IDS = [
  "novato",
  "stiles",
  "tute07011988",
  "don_verde",
  "cryoned",
  "mystee",
  "xboss",
] as const;
const EDITADOS = ["novato", "tute07011988", "don_verde", "cryoned", "xboss"] as const;
const LAYERS = ["back", "body", "outfit", "head", "hair", "acc", "arms"] as const;
const POSES = [
  "idle-down",
  "idle-up",
  "idle-side",
  "walk-down",
  "walk-up",
  "walk-side",
  "attack",
  "hurt",
  "cast",
  "ko",
  "victory",
] as const;

const sprites = buildChars().sprites;

function sprite(id: string): SpriteSpec {
  const found = sprites.find((s) => s.id === id);
  if (!found) throw new Error(`falta el sprite ${id}`);
  return found;
}

function framesOf(id: string, tagName: string): FrameSpec[] {
  const s = sprite(id);
  const tag = s.tags.find((t) => t.name === tagName);
  if (!tag) throw new Error(`${id}: falta el tag ${tagName}`);
  const out: FrameSpec[] = [];
  for (let i = tag.from; i <= tag.to; i++) {
    const frame = s.frames[i];
    if (frame) out.push(frame);
  }
  return out;
}

function silhouette(frame: FrameSpec): Uint8Array {
  const mask = new Uint8Array(16 * 32);
  for (const layer of LAYERS) {
    const cel = frame.cels[layer];
    if (!cel) continue;
    for (let i = 0; i < mask.length; i++) if (cel.px[i] !== 0) mask[i] = 1;
  }
  return mask;
}

function xorPixels(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

function unionPixels(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== 0 || b[i] !== 0) n++;
  return n;
}

function floorColors(set: TilesetDef, name: string): string[] {
  for (const tile of set.tiles) {
    if (!("name" in tile) || tile.name !== name) continue;
    const grid: Grid | undefined = "grid" in tile ? tile.grid : undefined;
    if (!grid) continue;
    const out: string[] = [];
    for (const row of grid) {
      for (const ch of row) {
        if (ch === ".") continue;
        const idx = TILE_KEY[ch];
        if (idx === undefined) continue;
        const color = set.palette[idx];
        if (color) out.push(color.toLowerCase());
      }
    }
    return out;
  }
  throw new Error(`falta el tile ${name}`);
}

function rgb(hex: string): readonly [number, number, number] {
  const m = /^#(..)(..)(..)$/i.exec(hex);
  if (!m) throw new Error(`color inválido ${hex}`);
  return [parseInt(m[1] ?? "0", 16), parseInt(m[2] ?? "0", 16), parseInt(m[3] ?? "0", 16)];
}

function colorDistance(a: string, b: string): number {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

function rowMask(px: Uint8Array, y: number): string {
  return Array.from({ length: 16 }, (_, x) => (px[y * 16 + x] !== 0 ? "1" : "0")).join("");
}

function visiblePixels(s: SpriteSpec, frame: FrameSpec): { index: number; color: string }[] {
  const px = new Uint8Array(16 * 32);
  for (const layer of LAYERS) {
    const cel = frame.cels[layer];
    if (!cel) continue;
    for (let i = 0; i < px.length; i++) if (cel.px[i] !== 0) px[i] = cel.px[i] ?? 0;
  }
  const out: { index: number; color: string }[] = [];
  for (const value of px) {
    if (value === 0) continue;
    const color = s.palette[value];
    if (!color) throw new Error(`${s.id}: índice ${value} fuera de paleta`);
    out.push({ index: value, color: color.toLowerCase() });
  }
  return out;
}

test("V15: las siete siluetas se distinguen en reposo, movimiento y combate", () => {
  for (const tag of POSES) {
    const masks = new Map<string, Uint8Array[]>();
    let count = 0;
    for (const id of IDS) {
      const list = framesOf(id, tag).map(silhouette);
      masks.set(id, list);
      count = Math.max(count, list.length);
    }
    for (let k = 0; k < count; k++) {
      for (let i = 0; i < IDS.length; i++) {
        for (let j = i + 1; j < IDS.length; j++) {
          const idA = IDS[i] ?? "";
          const idB = IDS[j] ?? "";
          const listA = masks.get(idA) ?? [];
          const listB = masks.get(idB) ?? [];
          const a = listA[k % listA.length];
          const b = listB[k % listB.length];
          if (!a || !b) throw new Error(`${tag}[${k}]: faltan fotogramas`);
          const diff = xorPixels(a, b);
          const ratio = diff / unionPixels(a, b);
          expect(diff, `${idA}/${idB} ${tag}[${k}]`).toBeGreaterThanOrEqual(24);
          expect(ratio, `${idA}/${idB} ${tag}[${k}]`).toBeGreaterThanOrEqual(0.06);
        }
      }
    }
  }
});

function connectedComponents(mask: Uint8Array): number[] {
  const seen = new Uint8Array(mask.length);
  const sizes: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] === 0 || seen[start] !== 0) continue;
    const queue = [start];
    seen[start] = 1;
    let size = 0;
    while (queue.length > 0) {
      const i = queue.pop();
      if (i === undefined) break;
      size++;
      const x = i % 16;
      const y = Math.floor(i / 16);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= 16 || ny < 0 || ny >= 32) continue;
        const ni = ny * 16 + nx;
        if (mask[ni] !== 0 && seen[ni] === 0) {
          seen[ni] = 1;
          queue.push(ni);
        }
      }
    }
    sizes.push(size);
  }
  return sizes;
}

test("V15: todas las siluetas son una sola pieza conectada en todas sus poses", () => {
  for (const id of IDS) {
    for (const tag of sprite(id).tags) {
      const frames = framesOf(id, tag.name);
      for (const [k, frame] of frames.entries()) {
        const sizes = connectedComponents(silhouette(frame));
        expect(sizes.length, `${id}/${tag.name}[${k}] islas ${sizes.join(",")}`).toBe(1);
      }
    }
  }
});

test("V15: los cinco compañeros editados contrastan sobre el suelo azul de la LAN y el metal", () => {
  const raw = [
    ...floorColors(LAN, "floor").map((color) => ({ scene: "LAN", color })),
    ...floorColors(FUTURO, "metal").map((color) => ({ scene: "metal", color })),
  ];
  const counts = new Map<string, { scene: string; color: string; count: number }>();
  for (const item of raw) {
    const entry = counts.get(item.color) ?? { ...item, count: 0 };
    entry.count++;
    counts.set(item.color, entry);
  }
  const floorSet = new Set(raw.map((f) => f.color));
  // Las vetas oscuras del metal son una minoría de píxeles; el contorno se mide contra el suelo dominante.
  const floors = [...counts.values()].filter((f) => f.count >= 8);
  for (const id of EDITADOS) {
    const s = sprite(id);
    const outline = s.palette[1];
    if (!outline) throw new Error(`${id}: falta el color de contorno`);
    for (const floor of floors) {
      expect(
        colorDistance(outline, floor.color),
        `${id} contorno ${outline} sobre ${floor.scene} ${floor.color}`,
      ).toBeGreaterThanOrEqual(60);
    }
    for (const tag of ["idle-down", "idle-side", "idle-up"] as const) {
      const frame = framesOf(id, tag)[0];
      if (!frame) throw new Error(`${id}: ${tag} sin fotogramas`);
      for (const pixel of visiblePixels(s, frame)) {
        expect(floorSet.has(pixel.color), `${id} ${tag} color ${pixel.color} se funde`).toBe(false);
      }
    }
  }
});

test("V15: los añadidos de silueta no mueven los pies de los cinco compañeros", () => {
  for (const id of EDITADOS) {
    const s = sprite(id);
    for (const tag of s.tags) {
      for (const frame of framesOf(id, tag.name)) {
        const mask = silhouette(frame);
        const body = frame.cels["body"];
        if (!body) throw new Error(`${id}/${tag.name}: capa body vacía`);
        let lowest = -1;
        for (let y = 0; y < 32; y++) {
          for (let x = 0; x < 16; x++) if (mask[y * 16 + x] !== 0) lowest = y;
        }
        expect(lowest, `${id}/${tag.name}`).toBe(31);
        for (let x = 0; x < 16; x++) {
          if (body.px[31 * 16 + x] !== 0) expect(mask[31 * 16 + x]).toBe(1);
        }
        if (tag.name !== "attack" && tag.name !== "ko") {
          expect(rowMask(mask, 31), `${id}/${tag.name}`).toBe(rowMask(body.px, 31));
        }
      }
    }
  }
});
