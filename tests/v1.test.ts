import { afterEach, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  detectLocalEdits,
  hashOriginals,
  manifestPath,
  readManifest,
  sha256,
  writeManifest,
} from "../scripts/art/protect";

const REPO = resolve(import.meta.dir, "..");
const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function put(root: string, rel: string, content: string): Promise<void> {
  const path = join(root, rel);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("art originals protection", () => {
  test("detects an edited original against a freshly staged copy without a manifest", async () => {
    const root = await tempDir("mv-v1-unit-");
    const dest = join(root, "out");
    const staged = join(root, "stage");
    const rel = "art/aseprite/ui/window.aseprite";
    await put(dest, rel, "generated");
    await put(staged, rel, "generated");

    const clean = await detectLocalEdits({
      destRoot: dest,
      stagedRoot: staged,
      group: "ui",
      originals: [rel],
    });
    expect(clean).toEqual([]);

    await put(dest, rel, "manual retouch");
    const edits = await detectLocalEdits({
      destRoot: dest,
      stagedRoot: staged,
      group: "ui",
      originals: [rel],
    });
    expect(edits.map((edit) => edit.path)).toEqual([rel]);
    expect(edits[0]?.currentHash).toBe(sha256("manual retouch"));
    expect(edits[0]?.stagedHash).toBe(sha256("generated"));
  });

  test("uses the manifest to tell source changes from manual edits", async () => {
    const root = await tempDir("mv-v1-unit-");
    const dest = join(root, "out");
    const staged = join(root, "stage");
    const rel = "art/aseprite/ui/window.aseprite";
    await put(dest, rel, "old generated");
    await put(staged, rel, "new source output");
    await writeManifest(dest, "ui", { [rel]: sha256("old generated") });
    expect(manifestPath(dest, "ui")).toBe(join(dest, ".art-build", "protect", "ui.json"));
    const manifest = await readManifest(dest, "ui");
    expect(manifest?.files[rel]).toBe(sha256("old generated"));

    const sourceChange = await detectLocalEdits({
      destRoot: dest,
      stagedRoot: staged,
      group: "ui",
      originals: [rel],
    });
    expect(sourceChange).toEqual([]);

    await put(dest, rel, "manual edit");
    const manual = await detectLocalEdits({
      destRoot: dest,
      stagedRoot: staged,
      group: "ui",
      originals: [rel],
    });
    expect(manual.map((edit) => edit.path)).toEqual([rel]);

    await put(staged, rel, "manual edit");
    const incorporated = await detectLocalEdits({
      destRoot: dest,
      stagedRoot: staged,
      group: "ui",
      originals: [rel],
    });
    expect(incorporated).toEqual([]);
  });

  test("hashes generated originals and tolerates a corrupt manifest", async () => {
    const root = await tempDir("mv-v1-unit-");
    const rel = "art/aseprite/fx/slash.aseprite";
    await put(root, rel, "sprite bytes");
    expect(await hashOriginals(root, [rel])).toEqual({ [rel]: sha256("sprite bytes") });

    await put(root, ".art-build/protect/fx.json", "{not json");
    expect(await readManifest(root, "fx")).toBeUndefined();
  });

  test("cancelling preserves originals and PNGs; a clean group still builds; --force overwrites", async () => {
    const fixture = await tempDir("mv-v1-e2e-");
    const out = join(fixture, "out");
    await mkdir(out);
    const fake = await fakeAseprite(fixture);
    const env = { ...process.env, ASEPRITE_PATH: fake };

    const first = await runBuild(["ui", "--out", out], env);
    expect(first.code).toBe(0);
    expect(first.stderr).not.toContain("Cambios locales");
    const manifest = JSON.parse(await readFile(manifestPath(out, "ui"), "utf8"));
    expect(Object.keys(manifest.files)).toContain("art/aseprite/ui/window.aseprite");
    const original = join(out, "art/aseprite/ui/window.aseprite");
    const png = join(out, "public/assets/ui/window.png");
    expect(await readFile(original, "utf8")).toBe("ase:art/aseprite/ui/window.aseprite");
    const pngBefore = await readFile(png);

    await writeFile(original, "manual retouch\n");
    const edited = await readFile(original);
    const second = await runBuild(["ui", "--out", out], env, "n\n");
    expect(second.code).toBe(1);
    expect(second.stderr).toContain("Cambios locales detectados");
    expect(second.stderr).toContain("art/aseprite/ui/window.aseprite");
    expect(await readFile(original)).toEqual(edited);
    expect(await readFile(png)).toEqual(pngBefore);

    const clean = await runBuild(["fx", "--out", out], env);
    expect(clean.code).toBe(0);
    expect(clean.stderr).not.toContain("Cambios locales");
    expect((await readdir(join(out, "public/assets/fx"))).length).toBeGreaterThan(0);
    expect(await readFile(original)).toEqual(edited);
    expect(await readFile(png)).toEqual(pngBefore);

    const forced = await runBuild(["ui", "--out", out, "--force"], env);
    expect(forced.code).toBe(0);
    expect(await readFile(original, "utf8")).toBe("ase:art/aseprite/ui/window.aseprite");
    expect(await readFile(png)).toEqual(pngBefore);

    const again = await runBuild(["ui", "--out", out], env);
    expect(again.code).toBe(0);
    expect(again.stderr).not.toContain("Cambios locales");
  }, 30000);
});

async function runBuild(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  answer?: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn([process.execPath, join(REPO, "scripts/build-art.ts"), ...args], {
    cwd: REPO,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  if (answer !== undefined) await proc.stdin.write(answer);
  await proc.stdin.end();
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

async function fakeAseprite(dir: string): Promise<string> {
  const script = join(dir, "fake-aseprite.ts");
  await writeFile(
    script,
    `import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const rootArg = args.find((arg) => arg.startsWith("root="));
const scriptIndex = args.indexOf("--script");
const scriptPath = args[scriptIndex + 1];
if (rootArg === undefined || scriptPath === undefined) process.exit(2);
const root = rootArg.slice("root=".length);
const lua = await readFile(scriptPath, "utf8");
for (const match of lua.matchAll(/\\b(ase|png|json)="([^"]+)"/g)) {
  const kind = match[1];
  const rel = match[2];
  if (kind === undefined || rel === undefined) continue;
  const path = join(root, rel);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, kind + ":" + rel);
}
`,
  );
  if (process.platform === "win32") {
    const cmd = join(dir, "fake-aseprite.cmd");
    await writeFile(cmd, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
    return cmd;
  }
  const sh = join(dir, "fake-aseprite");
  await writeFile(sh, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  await chmod(sh, 0o755);
  return sh;
}
