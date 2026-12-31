import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface ArtManifest {
  readonly version: 1;
  readonly files: Readonly<Record<string, string>>;
}

export interface LocalEdit {
  /** Project-relative path, with forward slashes. */
  readonly path: string;
  readonly currentHash: string;
  readonly stagedHash: string;
}

export interface DetectOptions {
  readonly destRoot: string;
  readonly stagedRoot: string;
  readonly group: string;
  /** Project-relative paths of the group's `.aseprite` originals. */
  readonly originals: readonly string[];
}

export function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function manifestPath(root: string, group: string): string {
  return join(root, ".art-build", "protect", `${group}.json`);
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code === "ENOENT"
  );
}

async function readBytes(path: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

function parseManifest(value: unknown): ArtManifest | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (!("version" in value) || value.version !== 1) return undefined;
  if (!("files" in value) || typeof value.files !== "object" || value.files === null) {
    return undefined;
  }
  if (Array.isArray(value.files)) return undefined;
  const files: Record<string, string> = {};
  for (const [key, hash] of Object.entries(value.files)) {
    if (typeof hash !== "string") return undefined;
    files[key] = hash;
  }
  return { version: 1, files };
}

export async function readManifest(root: string, group: string): Promise<ArtManifest | undefined> {
  const raw = await readBytes(manifestPath(root, group));
  if (raw === undefined) return undefined;
  try {
    return parseManifest(JSON.parse(new TextDecoder().decode(raw)));
  } catch {
    return undefined;
  }
}

export async function writeManifest(
  root: string,
  group: string,
  files: Readonly<Record<string, string>>,
): Promise<void> {
  const sorted = Object.entries(files).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const path = manifestPath(root, group);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    `${JSON.stringify({ version: 1, files: Object.fromEntries(sorted) }, null, 2)}\n`,
  );
}

export async function hashOriginals(
  root: string,
  originals: readonly string[],
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const rel of originals) {
    const bytes = await readBytes(join(root, rel));
    if (bytes === undefined) throw new Error(`missing generated original ${rel}`);
    files[rel] = sha256(bytes);
  }
  return files;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Lists originals whose current bytes differ from both the freshly generated
 * copy and the last generated hash recorded in the manifest. A fresh copy
 * equal to the current original is safe to commit; a manifest match means
 * only the TypeScript source changed since the last build.
 */
export async function detectLocalEdits(options: DetectOptions): Promise<LocalEdit[]> {
  const manifest = await readManifest(options.destRoot, options.group);
  const edits: LocalEdit[] = [];
  for (const rel of options.originals) {
    const current = await readBytes(join(options.destRoot, rel));
    if (current === undefined) continue;
    const staged = await readBytes(join(options.stagedRoot, rel));
    if (staged === undefined) throw new Error(`staged original missing for ${rel}`);
    if (sameBytes(current, staged)) continue;
    const currentHash = sha256(current);
    if (manifest?.files[rel] === currentHash) continue;
    edits.push({ path: rel, currentHash, stagedHash: sha256(staged) });
  }
  return edits;
}
