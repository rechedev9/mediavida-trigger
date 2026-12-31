import { expect, test } from "bun:test";
import { LAN } from "../art/src/tiles/lan";
import { buildChars } from "../scripts/art/chars";
import type { FrameSpec } from "../scripts/art/sprite";

const sprites = buildChars().sprites;
const LAYERS = ["back", "body", "outfit", "head", "hair", "acc", "arms"] as const;

function sprite(id: string) {
  const found = sprites.find((s) => s.id === id);
  if (!found) throw new Error(`falta el sprite ${id}`);
  return found;
}

function framesOf(id: string, tagName: string): { name: string; frame: FrameSpec }[] {
  const s = sprite(id);
  const tag = s.tags.find((t) => t.name === tagName);
  if (!tag) throw new Error(`${id}: falta el tag ${tagName}`);
  const out: { name: string; frame: FrameSpec }[] = [];
  for (let i = tag.from; i <= tag.to; i++) {
    const frame = s.frames[i];
    if (frame) out.push({ name: tagName, frame });
  }
  return out;
}

function firstFrame(id: string, tagName: string): FrameSpec {
  const first = framesOf(id, tagName)[0];
  if (!first) throw new Error(`${id}: ${tagName} sin fotogramas`);
  return first.frame;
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

function rowMask(layer: Uint8Array, y: number): string {
  return Array.from({ length: 16 }, (_, x) => (layer[y * 16 + x] !== 0 ? "1" : "0")).join("");
}

test("V14: las siluetas de STILES y Mystee se distinguen sin color de frente, lado y espalda", () => {
  for (const tag of ["idle-down", "idle-side", "idle-up"]) {
    const a = silhouette(firstFrame("stiles", tag));
    const b = silhouette(firstFrame("mystee", tag));
    const diff = xorPixels(a, b);
    expect(diff).toBeGreaterThanOrEqual(24);
    expect(diff / unionPixels(a, b)).toBeGreaterThanOrEqual(0.08);
  }
});

test("V14: caminar, atacar y caer conservan el accesorio y la silueta distinta", () => {
  for (const tag of [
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
  ]) {
    const stiles = framesOf("stiles", tag);
    const mystee = framesOf("mystee", tag);
    expect(stiles.length).toBe(mystee.length);
    for (let k = 0; k < stiles.length; k++) {
      const s = stiles[k];
      const m = mystee[k];
      if (!s || !m) throw new Error(`${tag}: faltan fotogramas`);
      expect(xorPixels(silhouette(s.frame), silhouette(m.frame))).toBeGreaterThanOrEqual(16);
      for (const item of [s, m]) {
        const acc = item.frame.cels["acc"];
        if (!acc) throw new Error(`${tag}: capa acc vacía`);
        const accent = acc.px.filter((v) => v === 13).length;
        expect(accent).toBeGreaterThanOrEqual(4);
      }
    }
  }
});

test("V14: los pies no cambian de ancla en ninguna pose", () => {
  for (const id of ["stiles", "mystee"]) {
    for (const tag of sprite(id).tags) {
      for (const { name, frame } of framesOf(id, tag.name)) {
        const mask = silhouette(frame);
        const body = frame.cels["body"];
        if (!body) throw new Error(`${tag.name}: capa body vacía`);
        let lowest = -1;
        for (let y = 0; y < 32; y++) {
          for (let x = 0; x < 16; x++) if (mask[y * 16 + x] !== 0) lowest = y;
        }
        expect(lowest).toBe(31);
        for (let x = 0; x < 16; x++) {
          if (body.px[31 * 16 + x] !== 0) expect(mask[31 * 16 + x]).toBe(1);
        }
        if (name !== "attack") expect(rowMask(mask, 31)).toBe(rowMask(body.px, 31));
      }
    }
  }
});

function rgb(hex: string): readonly [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ] as const;
}

test("V14: la chaqueta de STILES contrasta con el suelo azul de la LAN en todas las poses", () => {
  const floor = LAN.tiles.find((t) => "name" in t && t.name === "floor");
  if (!floor || !("grid" in floor) || !floor.grid) throw new Error("falta el suelo de la LAN");
  const chars = new Set(floor.grid.join("").replaceAll(".", ""));
  const floorColors = new Set<string>();
  for (const c of chars) {
    const color = LAN.palette[Number(c)];
    if (color) floorColors.add(color.toLowerCase());
  }
  const stiles = sprite("stiles");
  const steel = stiles.palette[9];
  if (!steel || !/^#[0-9a-f]{6}$/i.test(steel))
    throw new Error("falta el gris acero de la chaqueta");
  const [sr, sg, sb] = rgb(steel);
  for (const fc of floorColors) {
    const [r, g, b] = rgb(fc);
    expect(Math.hypot(sr - r, sg - g, sb - b)).toBeGreaterThanOrEqual(48);
  }
  const coatSlots = new Set([8, 9, 10, 13, 14]);
  for (const tag of stiles.tags) {
    for (const { name, frame } of framesOf("stiles", tag.name)) {
      const pixels = new Uint8Array(16 * 32);
      for (const layer of LAYERS) {
        const cel = frame.cels[layer];
        if (!cel) continue;
        for (let i = 0; i < pixels.length; i++) if (cel.px[i] !== 0) pixels[i] = cel.px[i] ?? 0;
      }
      let coatPixels = 0;
      for (let i = 0; i < pixels.length; i++) {
        const v = pixels[i];
        if (v === undefined || !coatSlots.has(v)) continue;
        coatPixels++;
        const color = stiles.palette[v];
        if (!color) throw new Error(`${name}: color ${v} fuera de paleta`);
        expect(floorColors.has(color.toLowerCase())).toBe(false);
      }
      expect(coatPixels).toBeGreaterThan(0);
    }
  }
});
