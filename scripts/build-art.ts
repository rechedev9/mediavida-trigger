import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface, type Interface } from "node:readline";
import { buildChars, buildFaces } from "./art/chars";
import { buildEnemies } from "./art/enemies";
import { buildFx } from "./art/fx";
import { groupScript } from "./art/lua";
import { detectLocalEdits, hashOriginals, writeManifest, type LocalEdit } from "./art/protect";
import { validateSprite, type GroupOutput } from "./art/sprite";
import { buildTiles } from "./art/tiles";
import { buildTrollFace } from "./art/troll-face";
import { buildUi } from "./art/ui";

const ROOT = resolve(import.meta.dir, "..");
const ASEPRITE =
  process.env["ASEPRITE_PATH"] ??
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Aseprite\\Aseprite.exe";

/** Party/NPC faces from art/src plus the original Gran Troll boss bust. */
export function buildFacesGroup(): GroupOutput {
  const base = buildFaces();
  return { sprites: [...base.sprites, buildTrollFace()], files: base.files };
}

const GROUPS: Readonly<Record<string, () => GroupOutput>> = {
  ui: buildUi,
  tiles: buildTiles,
  chars: buildChars,
  faces: buildFacesGroup,
  enemies: buildEnemies,
  fx: buildFx,
};

const USAGE = `Usage: bun scripts/build-art.ts [groups...] [--out <dir>] [--force]

  groups        ui, tiles, chars, faces, enemies, fx (default: all)
  --out <dir>   write art/aseprite, public/assets and extra files under <dir>
                instead of the project root; an empty directory is fine
  --force       overwrite originals with local changes without asking
  -h, --help    show this help`;

interface Options {
  readonly names: readonly string[];
  readonly outRoot: string;
  readonly force: boolean;
  readonly help: boolean;
}

interface StagedGroup {
  readonly name: string;
  readonly out: GroupOutput;
  readonly stageRoot: string;
  readonly originals: readonly string[];
}

class Prompter {
  private rl: Interface | undefined;
  private iterator: AsyncIterator<string> | undefined;

  async ask(question: string): Promise<string | undefined> {
    this.rl ??= createInterface({ input: process.stdin, crlfDelay: Infinity });
    this.iterator ??= this.rl[Symbol.asyncIterator]();
    process.stderr.write(question);
    const step = await this.iterator.next();
    return step.done === true ? undefined : step.value;
  }

  close(): void {
    this.rl?.close();
  }
}

function parseArgs(argv: readonly string[]): Options {
  const names: string[] = [];
  let outRoot = ROOT;
  let force = false;
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--force" || arg === "--yes" || arg === "-y") {
      force = true;
    } else if (arg === "--out") {
      const value = argv[i + 1];
      i += 1;
      if (value === undefined || value === "") throw new Error("--out needs a directory");
      outRoot = resolve(process.cwd(), value);
    } else if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length);
      if (value === "") throw new Error("--out needs a directory");
      outRoot = resolve(process.cwd(), value);
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown option ${arg}`);
    } else {
      names.push(arg);
    }
  }
  return { names: names.length > 0 ? names : Object.keys(GROUPS), outRoot, force, help };
}

async function stageGroup(name: string, out: GroupOutput, outRoot: string): Promise<StagedGroup> {
  for (const sprite of out.sprites) validateSprite(sprite);
  const originals = out.sprites.map(
    (sprite) => `art/aseprite/${sprite.group}/${sprite.id}.aseprite`,
  );
  const stageRoot = await mkdtemp(join(tmpdir(), `mv-art-${name}-`));
  try {
    for (const sprite of out.sprites) {
      await mkdir(join(stageRoot, "art", "aseprite", sprite.group), { recursive: true });
      await mkdir(join(stageRoot, "public", "assets", sprite.group), { recursive: true });
    }
    for (const rel of Object.keys(out.files)) {
      await mkdir(dirname(join(stageRoot, rel)), { recursive: true });
    }
    const scriptDir = join(outRoot, ".art-build");
    await mkdir(scriptDir, { recursive: true });
    const script = join(scriptDir, `${name}.lua`);
    await writeFile(script, groupScript(out.sprites));
    const proc = Bun.spawn(
      [
        ASEPRITE,
        "-b",
        "--script-param",
        `root=${stageRoot.replaceAll("\\", "/")}`,
        "--script",
        script,
      ],
      {
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [code, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const log = `${stdout}${stderr}`.trim();
    if (code !== 0 || /error/i.test(log)) {
      throw new Error(`Aseprite failed on group ${name} (exit ${code}):\n${log}`);
    }
    for (const [rel, content] of Object.entries(out.files)) {
      await mkdir(dirname(join(stageRoot, rel)), { recursive: true });
      await writeFile(join(stageRoot, rel), content);
    }
    return { name, out, stageRoot, originals };
  } catch (error) {
    await rm(stageRoot, { recursive: true, force: true });
    throw error;
  }
}

async function copyDir(src: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });
  for (const entry of await readdir(src, { withFileTypes: true })) {
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(from, to);
    } else {
      await copyFile(from, to);
    }
  }
}

async function commitGroup(staged: StagedGroup, outRoot: string): Promise<void> {
  const { name, out, stageRoot, originals } = staged;
  const destPublic = join(outRoot, "public", "assets", name);
  await rm(destPublic, { recursive: true, force: true });
  await copyDir(join(stageRoot, "public", "assets", name), destPublic);
  for (const rel of originals) {
    const dest = join(outRoot, rel);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(stageRoot, rel), dest);
  }
  for (const rel of Object.keys(out.files)) {
    const dest = join(outRoot, rel);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(stageRoot, rel), dest);
  }
  const hashes = await hashOriginals(outRoot, originals);
  await writeManifest(outRoot, name, hashes);
}

async function confirmOverwrite(
  prompter: Prompter,
  group: string,
  edits: readonly LocalEdit[],
  outRoot: string,
): Promise<boolean> {
  const where = outRoot === ROOT ? "el proyecto" : outRoot;
  console.error(`\nCambios locales detectados en los originales de "${group}" (${where}):`);
  for (const edit of edits) console.error(`  - ${edit.path}`);
  console.error("Regenerar los sobrescribiría. Cancelar conserva originales y PNG.");
  const answer = await prompter.ask(`¿Regenerar "${group}" y sobrescribir? [s/N] `);
  if (answer === undefined) {
    console.error("");
    return false;
  }
  return /^(s|si|sí|y|yes)$/iu.test(answer.trim());
}

async function main(): Promise<void> {
  const started = performance.now();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const jobs = options.names.map((name) => {
    const make = GROUPS[name];
    if (make === undefined) throw new Error(`unknown group ${name}`);
    return { name, out: make() };
  });
  await mkdir(options.outRoot, { recursive: true });
  const results = await Promise.allSettled(
    jobs.map((job) => stageGroup(job.name, job.out, options.outRoot)),
  );
  const staged: StagedGroup[] = [];
  let failed: unknown;
  for (const result of results) {
    if (result.status === "fulfilled") {
      staged.push(result.value);
    } else if (failed === undefined) {
      failed = result.reason;
    }
  }
  if (failed !== undefined) {
    await Promise.all(staged.map((item) => rm(item.stageRoot, { recursive: true, force: true })));
    throw failed;
  }

  const prompter = new Prompter();
  let cancelled = 0;
  try {
    for (const item of staged) {
      const edits = await detectLocalEdits({
        destRoot: options.outRoot,
        stagedRoot: item.stageRoot,
        group: item.name,
        originals: item.originals,
      });
      let proceed = edits.length === 0;
      if (edits.length > 0) {
        if (options.force) {
          console.log(
            `  ${item.name}: ${edits.length} original(es) con cambios locales; --force los sobrescribe`,
          );
          proceed = true;
        } else {
          proceed = await confirmOverwrite(prompter, item.name, edits, options.outRoot);
        }
      }
      if (!proceed) {
        console.log(`  ${item.name}: cancelado (originales y assets conservados)`);
        cancelled += 1;
        continue;
      }
      await commitGroup(item, options.outRoot);
      console.log(`  ${item.name}: ${item.out.sprites.length} sprites`);
    }
  } finally {
    prompter.close();
    await Promise.all(staged.map((item) => rm(item.stageRoot, { recursive: true, force: true })));
  }
  console.log(`art built in ${((performance.now() - started) / 1000).toFixed(1)}s`);
  if (cancelled > 0) {
    console.error(`${cancelled} grupo(s) cancelado(s) por cambios locales en originales.`);
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
