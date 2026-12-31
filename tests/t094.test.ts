import { expect, test } from "bun:test";

const scriptUrl = new URL("../scripts/captura-tactica.mjs", import.meta.url).href;
const imported: unknown = await import(scriptUrl);
if (typeof imported !== "object" || imported === null)
  throw new Error("Módulo de captura ilegible");
const scriptRoot: object = imported;

function exported(name: string): unknown {
  const value: unknown = Reflect.get(scriptRoot, name);
  return value;
}

function fn(name: string): (...args: unknown[]) => unknown {
  const value = exported(name);
  if (typeof value !== "function") throw new Error(`Falta la función exportada ${name}`);
  return (...args: unknown[]): unknown => Reflect.apply(value, undefined, args);
}

function num(name: string): number {
  const value = exported(name);
  if (typeof value !== "number") throw new Error(`Falta el número exportado ${name}`);
  return value;
}

const WIDTH = num("WIDTH");
const HEIGHT = num("HEIGHT");
const REVIEW_SCALE = num("REVIEW_SCALE");
const SEED = num("SEED");
const MODE = exported("MODE");
if (typeof MODE !== "string") throw new Error("Falta el modo exportado");
const createManifest = fn("createManifest");
const encodePng = fn("encodePng");
const grayscalePixels = fn("grayscalePixels");
const hashPixels = fn("hashPixels");
const reviewImages = fn("reviewImages");
const scalePixels = fn("scalePixels");
const withMetadata = fn("withMetadata");

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new Error("Se esperaba un objeto");
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const child: unknown = Reflect.get(value, key);
    out[key] = child;
  }
  return out;
}

function bufferOf(value: unknown): Buffer {
  if (!Buffer.isBuffer(value)) throw new Error("Se esperaba un Buffer PNG");
  return value;
}

function pixelsOf(value: unknown): ArrayLike<number> {
  if (!(value instanceof Uint8ClampedArray || value instanceof Uint8Array)) {
    throw new Error("Se esperaban píxeles RGBA");
  }
  return value;
}

type Chunk = { type: string; data: Buffer };

function pngChunks(buffer: Buffer): Chunk[] {
  const out: Chunk[] = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    out.push({ type, data: buffer.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
  }
  return out;
}

function ihdrSize(buffer: Buffer): { width: number; height: number; depth: number; color: number } {
  const header = pngChunks(buffer).find((chunk) => chunk.type === "IHDR");
  if (!header) throw new Error("Falta IHDR");
  return {
    width: header.data.readUInt32BE(0),
    height: header.data.readUInt32BE(4),
    depth: header.data[8] ?? 0,
    color: header.data[9] ?? 0,
  };
}

function pixelAt(pixels: ArrayLike<number>, width: number, x: number, y: number): number[] {
  const i = (y * width + x) * 4;
  return [pixels[i] ?? -1, pixels[i + 1] ?? -1, pixels[i + 2] ?? -1, pixels[i + 3] ?? -1];
}

test("T94: el manifiesto declara estructura, semilla, modo y escenas preparadas", () => {
  const ids = [
    "tactica-inicio",
    "tactica-area-amenazada",
    "tactica-cobertura",
    "tactica-cobertura-clasico",
    "tactica-cobertura-noche",
    "tactica-cobertura-bosque",
    "tactica-combo",
    "tactica-acuerdo",
    "tactica-regreso-mapa",
  ];
  const manifest = record(
    createManifest(
      ids.map((id) => ({ id })),
      { seed: SEED, mode: MODE },
    ),
  );
  expect(manifest.script).toBe("scripts/captura-tactica.mjs");
  expect(manifest).toMatchObject({
    ancho: WIDTH,
    alto: HEIGHT,
    tipo: "montaje",
    preparada: true,
    tiempo: 0,
    semilla: SEED,
    modo: MODE,
  });
  expect(manifest.dobleEjecucion).toEqual({
    comprobada: true,
    paginas: 2,
    estados: ids.length,
    imagen: "píxeles y PNG idénticos por estado",
  });
  expect(manifest.revision).toEqual({
    triple: "3× vecino más cercano (768×672)",
    gris: "gris Rec.709 (256×224)",
  });
  expect(manifest.escenasPreparadas).toEqual(ids);
  expect(manifest.escenas).toEqual([]);
});

test("T94: el PNG lleva IHDR y metadatos iTXt con la escena preparada", () => {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = (i / 4) % 256;
    pixels[i + 1] = Math.floor(i / 4 / WIDTH) % 256;
    pixels[i + 2] = 128;
    pixels[i + 3] = 255;
  }
  const base = bufferOf(encodePng(WIDTH, HEIGHT, pixels));
  expect(ihdrSize(base)).toEqual({
    width: 256,
    height: 224,
    depth: 8,
    color: 6,
  });
  const meta = {
    id: "tactica-cobertura-clasico",
    descripcion: "Cobertura real con escudo y porcentaje",
    estado: {
      semilla: SEED,
      modo: MODE,
      ventanaTema: 1,
      preparada: true,
      cobertura: { fuente: "drawShelter", porcentaje: 35 },
    },
  };
  const png = bufferOf(withMetadata(base, meta));
  expect(ihdrSize(png)).toEqual(ihdrSize(base));
  const chunks = pngChunks(png);
  const types = chunks.map((chunk) => chunk.type);
  expect(types[0]).toBe("IHDR");
  expect(types.at(-1)).toBe("IEND");
  const idat = types.indexOf("IDAT");
  const metadata = chunks
    .map((chunk) => {
      if (chunk.type !== "iTXt") return null;
      const zero = chunk.data.indexOf(0);
      const text = chunk.data.subarray(zero + 5).toString("utf8");
      return [chunk.data.subarray(0, zero).toString("latin1"), text] as const;
    })
    .filter((entry): entry is readonly [string, string] => entry !== null);
  const entries = new Map(metadata);
  expect(entries.get("Title")).toBe(meta.id);
  expect(entries.get("Description")).toBe(meta.descripcion);
  expect(entries.get("Software")).toBe("scripts/captura-tactica.mjs");
  expect(entries.get("Tipo")).toBe("montaje");
  expect(entries.get("Comment")).toContain("escena sintética preparada");
  expect(JSON.parse(entries.get("Estado") ?? "null")).toEqual(meta.estado);
  const firstMetadata = chunks.findIndex((chunk) => chunk.type === "iTXt");
  const firstImage = chunks.findIndex((chunk) => chunk.type === "IDAT");
  expect(idat).toBe(firstImage);
  expect(firstMetadata).toBe(1);
  expect(firstMetadata).toBeLessThan(firstImage);
});

test("T94: el escalado 3× repite cada píxel sin interpolar y es determinista", () => {
  const pixels = Uint8Array.from([
    10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255,
  ]);
  const scaled = record(scalePixels(pixels, 2, 2, REVIEW_SCALE));
  const scaledPixels = pixelsOf(scaled.pixels);
  expect(scaled.width).toBe(6);
  expect(scaled.height).toBe(6);
  expect(scaledPixels.length).toBe(6 * 6 * 4);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) {
      const sourceX = Math.floor(x / REVIEW_SCALE);
      const sourceY = Math.floor(y / REVIEW_SCALE);
      expect(pixelAt(scaledPixels, 6, x, y)).toEqual(pixelAt(pixels, 2, sourceX, sourceY));
    }
  }
  const again = record(scalePixels(pixels, 2, 2, REVIEW_SCALE));
  expect(again.pixels).toEqual(scaled.pixels);
  expect(() => scalePixels(pixels, 2, 2, 0)).toThrow();
  expect(() => scalePixels(pixels, 3, 2, 3)).toThrow();
});

test("T94: el gris usa luminancia Rec.709, conserva el alfa y es reproducible", () => {
  const pixels = Uint8Array.from([
    255, 0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255,
  ]);
  const gray = pixelsOf(grayscalePixels(pixels, 5, 1));
  expect(Array.from(gray)).toEqual([
    54, 54, 54, 255, 182, 182, 182, 0, 18, 18, 18, 255, 255, 255, 255, 255, 0, 0, 0, 255,
  ]);
  const again = pixelsOf(grayscalePixels(pixels, 5, 1));
  expect(again).toEqual(gray);
  expect(() => grayscalePixels(pixels, 2, 1)).toThrow();
});

test("T94: las revisiones 3× y gris salen del RGBA sin leer directorios generados", () => {
  const rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      rgba[i] = (x * 5 + y) % 256;
      rgba[i + 1] = (y * 3 + x) % 256;
      rgba[i + 2] = (x + y * 2) % 256;
      rgba[i + 3] = 255;
    }
  }
  const first = record(reviewImages(rgba));
  const second = record(reviewImages(rgba));
  const firstTriple = record(first.triple);
  const secondTriple = record(second.triple);
  const firstGris = record(first.gris);
  const secondGris = record(second.gris);
  const triplePng = bufferOf(firstTriple.png);
  const grisPng = bufferOf(firstGris.png);
  expect(ihdrSize(triplePng)).toMatchObject({ width: 768, height: 672 });
  expect(ihdrSize(grisPng)).toMatchObject({ width: 256, height: 224 });
  expect(triplePng.equals(bufferOf(secondTriple.png))).toBe(true);
  expect(grisPng.equals(bufferOf(secondGris.png))).toBe(true);
  expect(firstTriple.pixelsFnv).toBe(secondTriple.pixelsFnv);
  expect(firstGris.pixelsFnv).toBe(secondGris.pixelsFnv);
  const scaled = record(scalePixels(rgba, WIDTH, HEIGHT, REVIEW_SCALE));
  expect(firstTriple.pixelsFnv).toBe(hashPixels(pixelsOf(scaled.pixels)));
  expect(firstGris.pixelsFnv).toBe(hashPixels(pixelsOf(grayscalePixels(rgba, WIDTH, HEIGHT))));
});
