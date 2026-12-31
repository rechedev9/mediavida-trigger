import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const CASES = [
  { id: "abierta-sin-firmas", pattern: "abierta sin firmas" },
  { id: "abierta-con-firmas", pattern: "abierta con firmas" },
  { id: "copia", pattern: "copia con disquete" },
  { id: "investigacion", pattern: "con Mystee" },
] as const;

type UnknownRecord = Record<string, unknown>;

type Bucket = {
  battles: number;
  orders: number;
  attackOrders: number;
  techOrders: number;
  itemOrders: number;
  comboOrders: number;
  duration: number;
  menuOpens: number;
  menusWithComboOption: number;
  menusWithUsableCombo: number;
  menusWithAtbBlock: number;
  comboOptions: number;
  comboEnabled: number;
  comboBlockedAtb: number;
  comboBlockedMp: number;
  comboBlockedLevel: number;
  comboBlockedOther: number;
  combosExecuted: number;
  healTechs: number;
  healItems: number;
  revives: number;
  healHp: number;
  enemyActions: number;
  enemyDuringMenu: number;
  enemyGaugeDuringMenu: number;
};

type CaseSummary = {
  common: Bucket;
  boss: Bucket;
  total: Bucket;
};

type Options = {
  runs: number;
  json: boolean;
  keep: boolean;
  ref: string | null;
};

const INSTRUMENTATION = `
// --- Instrumentacion temporal de scripts/medir-atb.ts (solo copia temporal) ---
const __atbProto = BattleScene.prototype;
let __atbNextId = 0;
const __atbEmit = (row) => {
  const logPath = process.env["ATB_MED_LOG"];
  if (!logPath) return;
  __atbAppendFile(logPath, JSON.stringify(row) + "\\n");
};
const __atbEnsureId = (battle) => {
  if (battle.__atbId === undefined) {
    battle.__atbId = ++__atbNextId;
    const party = battle.fighters.filter((f) => f.side === "party");
    __atbEmit({
      type: "battle_start",
      id: battle.__atbId,
      map: game.state.map,
      enemies: [...battle.encounter.enemies],
      boss: battle.encounter.boss === true,
      mode: game.state.settings.battleMode,
      party: party.map((f) => ({
        id: f.id,
        level: f.level,
        hp: f.hp,
        maxHp: f.maxHp,
        mp: f.mp,
        maxMp: f.maxMp,
      })),
    });
  }
  return battle.__atbId;
};
const __atbPartyHp = (battle) => {
  const hp = new Map();
  for (const f of battle.fighters) if (f.side === "party") hp.set(f.id, f.hp);
  return hp;
};
const __atbDiff = (battle, before) => {
  let healed = 0;
  const revived = [];
  for (const f of battle.fighters) {
    if (f.side !== "party") continue;
    const prev = before.get(f.id);
    if (prev === undefined) continue;
    if (f.hp > prev) healed += f.hp - prev;
    if (prev <= 0 && f.hp > 0) revived.push(f.id);
  }
  return { healed, revived };
};
const __atbUpdate = __atbProto.update;
__atbProto.update = function (dt) {
  __atbEnsureId(this);
  return __atbUpdate.call(this, dt);
};
const __atbOpenNextCommand = __atbProto.openNextCommand;
__atbProto.openNextCommand = function () {
  const result = __atbOpenNextCommand.call(this);
  if (this.actor && this.ui === "command") {
    const options = this.techsFor(this.actor);
    const combos = options.filter((o) => o.tech.users.length > 1);
    const blocked = (needle) =>
      combos.filter((o) => !o.enabled && o.reason.includes(needle)).length;
    const enabled = combos.filter((o) => o.enabled).length;
    const blockedAtb = blocked("ATB incompleto");
    const blockedMp = blocked("PM insuficientes");
    const blockedLevel = blocked("necesita nivel");
    const blockedKo = blocked("KO");
    const blockedActing = blocked("está actuando");
    const blockedOther = Math.max(
      0,
      combos.length - enabled - blockedAtb - blockedMp - blockedLevel - blockedKo - blockedActing,
    );
    __atbEmit({
      type: "menu_open",
      id: __atbEnsureId(this),
      t: this.t,
      actor: this.actor.id,
      options: options.length,
      comboOptions: combos.length,
      comboEnabled: enabled,
      comboBlockedAtb: blockedAtb,
      comboBlockedMp: blockedMp,
      comboBlockedLevel: blockedLevel,
      comboBlockedKo: blockedKo,
      comboBlockedActing: blockedActing,
      comboBlockedOther: blockedOther,
      combos: combos.map((o) => ({ id: o.tech.id, enabled: o.enabled, reason: o.reason })),
    });
  }
  return result;
};
const __atbEnqueue = __atbProto.enqueue;
__atbProto.enqueue = function (a) {
  const id = __atbEnsureId(this);
  const row = {
    type: "order",
    id,
    t: this.t,
    actor: a.actor.id,
    actorSide: a.actor.side,
    kind: a.kind,
  };
  if (a.kind === "tech") {
    row.techId = a.tech.id;
    row.partners = a.partners.length;
  }
  if (a.kind === "item") row.itemId = a.item.id;
  __atbEmit(row);
  return __atbEnqueue.call(this, a);
};
const __atbExecute = __atbProto.execute;
__atbProto.execute = async function (a) {
  const id = __atbEnsureId(this);
  const row = {
    type: "action_start",
    id,
    t: this.t,
    actionKind: a.kind,
    actor: a.actor.id,
    actorSide: a.actor.side,
    duringMenu: this.ui !== "idle",
    ui: this.ui,
  };
  if (a.kind === "tech") {
    row.techId = a.tech.id;
    row.partners = a.partners.length;
  }
  if (a.kind === "item") row.itemId = a.item.id;
  __atbEmit(row);
  return await __atbExecute.call(this, a);
};
const __atbTickGauges = __atbProto.tickGauges;
__atbProto.tickGauges = function (dt) {
  const menuOpen = this.ui !== "idle";
  const before = this.queue.length;
  const result = __atbTickGauges.call(this, dt);
  if (menuOpen) {
    const added = this.queue.slice(before).filter((a) => a.kind === "enemy");
    if (added.length > 0) {
      __atbEmit({
        type: "enemy_gauge_during_menu",
        id: __atbEnsureId(this),
        t: this.t,
        count: added.length,
        enemies: added.map((a) => a.actor.id),
      });
    }
  }
  return result;
};
const __atbDoTech = __atbProto.doTech;
__atbProto.doTech = async function (a) {
  const id = __atbEnsureId(this);
  const before = __atbPartyHp(this);
  const result = await __atbDoTech.call(this, a);
  const diff = __atbDiff(this, before);
  __atbEmit({
    type: "resolved",
    id,
    t: this.t,
    actionType: "tech",
    actor: a.actor.id,
    techId: a.tech.id,
    techKind: a.tech.kind,
    partners: a.partners.length,
    healed: diff.healed,
    revived: diff.revived,
  });
  return result;
};
const __atbDoItem = __atbProto.doItem;
__atbProto.doItem = async function (actor, item, chosen) {
  const id = __atbEnsureId(this);
  const before = __atbPartyHp(this);
  const result = await __atbDoItem.call(this, actor, item, chosen);
  const diff = __atbDiff(this, before);
  __atbEmit({
    type: "resolved",
    id,
    t: this.t,
    actionType: "item",
    actor: actor.id,
    itemId: item.id,
    itemKind: item.kind,
    healed: diff.healed,
    revived: diff.revived,
  });
  return result;
};
const __atbEnd = (battle, result) => {
  if (battle.__atbEnded) return;
  battle.__atbEnded = true;
  const party = battle.fighters
    .filter((f) => f.side === "party")
    .map((f) => ({ id: f.id, hp: f.hp, mp: f.mp }));
  __atbEmit({
    type: "battle_end",
    id: __atbEnsureId(battle),
    t: battle.t,
    result,
    party,
  });
};
for (const [method, result] of [
  ["victory", "win"],
  ["defeat", "lose"],
  ["leave", "run"],
]) {
  const original = __atbProto[method];
  __atbProto[method] = function (...args) {
    __atbEnd(this, result);
    return original.apply(this, args);
  };
}
`;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function emptyBucket(): Bucket {
  return {
    battles: 0,
    orders: 0,
    attackOrders: 0,
    techOrders: 0,
    itemOrders: 0,
    comboOrders: 0,
    duration: 0,
    menuOpens: 0,
    menusWithComboOption: 0,
    menusWithUsableCombo: 0,
    menusWithAtbBlock: 0,
    comboOptions: 0,
    comboEnabled: 0,
    comboBlockedAtb: 0,
    comboBlockedMp: 0,
    comboBlockedLevel: 0,
    comboBlockedOther: 0,
    combosExecuted: 0,
    healTechs: 0,
    healItems: 0,
    revives: 0,
    healHp: 0,
    enemyActions: 0,
    enemyDuringMenu: 0,
    enemyGaugeDuringMenu: 0,
  };
}

function addBucket(target: Bucket, source: Bucket): void {
  target.battles += source.battles;
  target.orders += source.orders;
  target.attackOrders += source.attackOrders;
  target.techOrders += source.techOrders;
  target.itemOrders += source.itemOrders;
  target.comboOrders += source.comboOrders;
  target.duration += source.duration;
  target.menuOpens += source.menuOpens;
  target.menusWithComboOption += source.menusWithComboOption;
  target.menusWithUsableCombo += source.menusWithUsableCombo;
  target.menusWithAtbBlock += source.menusWithAtbBlock;
  target.comboOptions += source.comboOptions;
  target.comboEnabled += source.comboEnabled;
  target.comboBlockedAtb += source.comboBlockedAtb;
  target.comboBlockedMp += source.comboBlockedMp;
  target.comboBlockedLevel += source.comboBlockedLevel;
  target.comboBlockedOther += source.comboBlockedOther;
  target.combosExecuted += source.combosExecuted;
  target.healTechs += source.healTechs;
  target.healItems += source.healItems;
  target.revives += source.revives;
  target.healHp += source.healHp;
  target.enemyActions += source.enemyActions;
  target.enemyDuringMenu += source.enemyDuringMenu;
  target.enemyGaugeDuringMenu += source.enemyGaugeDuringMenu;
}

function parseOptions(argv: readonly string[]): Options {
  let runs = 2;
  let json = false;
  let keep = false;
  let ref: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--json") {
      json = true;
    } else if (arg === "--keep") {
      keep = true;
    } else if (arg === "--runs") {
      const value = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(value) || value < 1) throw new Error("--runs necesita un entero >= 1");
      runs = value;
    } else if (arg.startsWith("--runs=")) {
      const value = Number(arg.slice("--runs=".length));
      if (!Number.isInteger(value) || value < 1) throw new Error("--runs necesita un entero >= 1");
      runs = value;
    } else if (arg === "--ref") {
      const value = argv[i + 1];
      i += 1;
      if (!value) throw new Error("--ref necesita una revisión Git");
      ref = value;
    } else if (arg.startsWith("--ref=")) {
      const value = arg.slice("--ref=".length);
      if (!value) throw new Error("--ref necesita una revisión Git");
      ref = value;
    } else if (arg === "-h" || arg === "--help") {
      process.stdout.write(
        "Uso: bun scripts/medir-atb.ts [--runs N] [--ref REV] [--json] [--keep]\n" +
          "Ejecuta los 4 recorridos de tests/v43.test.ts en una copia temporal instrumentada.\n" +
          "  --ref REV  mide src/public/tests exportados de esa revisión Git en vez del árbol actual\n",
      );
      process.exit(0);
    } else {
      throw new Error(`Opción desconocida: ${arg}`);
    }
  }
  return { runs, json, keep, ref };
}

async function copySources(target: string, ref: string | null): Promise<string> {
  if (ref === null) {
    for (const name of ["src", "public", "tests"]) {
      await cp(join(ROOT, name), join(target, name), { recursive: true });
    }
    return "árbol de trabajo";
  }
  const tarPath = join(tmpdir(), `medir-atb-${process.pid}-${Date.now()}.tar`);
  const archive = spawnSync(
    "git",
    ["archive", "--format=tar", "--output", tarPath, ref, "src", "public", "tests"],
    { cwd: ROOT, encoding: "utf8" },
  );
  if (archive.status !== 0) {
    const stderr = typeof archive.stderr === "string" ? archive.stderr : "";
    throw new Error(`No se pudo exportar ${ref}: ${stderr}`);
  }
  try {
    const extract = spawnSync("tar", ["-xf", tarPath, "-C", target], {
      cwd: target,
      encoding: "utf8",
    });
    if (extract.status !== 0) {
      const stderr = typeof extract.stderr === "string" ? extract.stderr : "";
      throw new Error(`No se pudo extraer ${ref}: ${stderr}`);
    }
  } finally {
    await rm(tarPath, { force: true });
  }
  return ref;
}

function parseEvents(content: string): UnknownRecord[] {
  const events: UnknownRecord[] = [];
  for (const line of content.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (isRecord(value)) events.push(value);
  }
  return events;
}

function summarize(events: readonly UnknownRecord[]): CaseSummary {
  const common = emptyBucket();
  const boss = emptyBucket();
  const categories = new Map<number, boolean>();
  const bucketFor = (id: number): Bucket | undefined => {
    const isBoss = categories.get(id);
    if (isBoss === undefined) return undefined;
    return isBoss ? boss : common;
  };
  for (const event of events) {
    const type = text(event.type);
    const id = num(event.id, -1);
    if (type === "battle_start") {
      const isBoss = event.boss === true;
      categories.set(id, isBoss);
      const bucket = isBoss ? boss : common;
      bucket.battles += 1;
      continue;
    }
    const bucket = bucketFor(id);
    if (!bucket) continue;
    if (type === "order") {
      bucket.orders += 1;
      const kind = text(event.kind);
      if (kind === "attack") bucket.attackOrders += 1;
      if (kind === "tech") bucket.techOrders += 1;
      if (kind === "item") bucket.itemOrders += 1;
      if (kind === "tech" && num(event.partners) > 0) bucket.comboOrders += 1;
    } else if (type === "menu_open") {
      bucket.menuOpens += 1;
      const options = num(event.comboOptions);
      const enabled = num(event.comboEnabled);
      bucket.comboOptions += options;
      bucket.comboEnabled += enabled;
      if (options > 0) bucket.menusWithComboOption += 1;
      if (enabled > 0) bucket.menusWithUsableCombo += 1;
      if (num(event.comboBlockedAtb) > 0) bucket.menusWithAtbBlock += 1;
      bucket.comboBlockedAtb += num(event.comboBlockedAtb);
      bucket.comboBlockedMp += num(event.comboBlockedMp);
      bucket.comboBlockedLevel += num(event.comboBlockedLevel);
      bucket.comboBlockedOther += num(event.comboBlockedOther);
    } else if (type === "resolved") {
      const actionType = text(event.actionType);
      const healed = num(event.healed);
      if (actionType === "tech") {
        if (text(event.techKind) === "heal") {
          bucket.healTechs += 1;
          bucket.healHp += healed;
        }
        if (num(event.partners) > 0) bucket.combosExecuted += 1;
      } else if (actionType === "item") {
        if (text(event.itemKind) === "hp") {
          bucket.healItems += 1;
          bucket.healHp += healed;
        }
      }
      if (Array.isArray(event.revived) && event.revived.length > 0) bucket.revives += 1;
    } else if (type === "action_start") {
      if (text(event.actionKind) === "enemy") {
        bucket.enemyActions += 1;
        if (event.duringMenu === true) bucket.enemyDuringMenu += 1;
      }
    } else if (type === "enemy_gauge_during_menu") {
      bucket.enemyGaugeDuringMenu += num(event.count, 1);
    } else if (type === "battle_end") {
      bucket.duration += num(event.t);
    }
  }
  const total = emptyBucket();
  addBucket(total, common);
  addBucket(total, boss);
  return { common, boss, total };
}

function sumSummaries(summaries: readonly CaseSummary[]): CaseSummary {
  const common = emptyBucket();
  const boss = emptyBucket();
  for (const summary of summaries) {
    addBucket(common, summary.common);
    addBucket(boss, summary.boss);
  }
  const total = emptyBucket();
  addBucket(total, common);
  addBucket(total, boss);
  return { common, boss, total };
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatTime(value: number): string {
  return round(value, 1).toFixed(1);
}

function tableRowFor(name: string, group: string, bucket: Bucket): string[] {
  return [
    name,
    group,
    String(bucket.battles),
    `${bucket.orders} (${bucket.attackOrders}/${bucket.techOrders}/${bucket.itemOrders})`,
    formatTime(bucket.duration),
    `${bucket.menuOpens} (${bucket.menusWithAtbBlock})`,
    String(bucket.comboOptions),
    String(bucket.comboEnabled),
    String(bucket.comboBlockedAtb),
    String(bucket.combosExecuted),
    `${bucket.healTechs}/${bucket.healItems}/${bucket.revives}`,
    String(bucket.healHp),
    `${bucket.enemyDuringMenu}/${bucket.enemyGaugeDuringMenu}`,
  ];
}

function printTable(cases: readonly { id: string; summary: CaseSummary }[], totals: CaseSummary) {
  const header = [
    "Caso",
    "Grupo",
    "Luchas",
    "Órdenes A/T/O",
    "Dur. s",
    "Menús (bloq. ATB)",
    "Combos disp.",
    "Usables",
    "Bloq. ATB",
    "Usados",
    "Curas téc/obj/rev",
    "PV curados",
    "Enem. menú exec/cola",
  ];
  const rows: string[][] = [];
  for (const item of cases) {
    rows.push(tableRowFor(item.id, "común", item.summary.common));
    rows.push(tableRowFor(item.id, "jefe", item.summary.boss));
  }
  rows.push(tableRowFor("TOTAL", "común", totals.common));
  rows.push(tableRowFor("TOTAL", "jefe", totals.boss));
  const widths = header.map((cell, column) =>
    Math.max(cell.length, ...rows.map((row) => (row[column] ?? "").length)),
  );
  const render = (cells: readonly string[]) =>
    cells.map((cell, column) => cell.padEnd(widths[column] ?? cell.length)).join(" | ");
  process.stdout.write(`${render(header)}\n`);
  process.stdout.write(`${widths.map((width) => "-".repeat(width)).join("-+-")}\n`);
  for (const row of rows) process.stdout.write(`${render(row)}\n`);
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const tempRoot = await mkdtemp(join(tmpdir(), "medir-atb-"));
  try {
    const sourceLabel = await copySources(tempRoot, options.ref);
    const battlePath = join(tempRoot, "src", "game", "battle.ts");
    const originalBattle = await readFile(battlePath, "utf8");
    const importLine = 'import { appendFileSync as __atbAppendFile } from "node:fs";\n';
    await writeFile(battlePath, `${importLine}${originalBattle}\n${INSTRUMENTATION}\n`, "utf8");

    const runs: Record<string, CaseSummary>[] = [];
    const runLogs: string[] = [];
    for (let run = 0; run < options.runs; run += 1) {
      const summaries: Record<string, CaseSummary> = {};
      for (const testCase of CASES) {
        const logPath = join(tempRoot, `events-${run}-${testCase.id}.jsonl`);
        await writeFile(logPath, "", "utf8");
        const result = spawnSync(
          process.execPath,
          ["test", "tests/v43.test.ts", "-t", testCase.pattern, "--timeout", "60000"],
          {
            cwd: tempRoot,
            env: { ...process.env, ATB_MED_LOG: logPath },
            encoding: "utf8",
            timeout: 180_000,
          },
        );
        if (result.status !== 0) {
          const stdout = typeof result.stdout === "string" ? result.stdout : "";
          const stderr = typeof result.stderr === "string" ? result.stderr : "";
          throw new Error(`Falló el caso ${testCase.id} (pasada ${run + 1})\n${stdout}\n${stderr}`);
        }
        const content = await readFile(logPath, "utf8");
        const events = parseEvents(content);
        if (!events.some((event) => text(event.type) === "battle_start")) {
          throw new Error(`El caso ${testCase.id} no emitió eventos de combate`);
        }
        summaries[testCase.id] = summarize(events);
      }
      runs.push(summaries);
      runLogs.push(JSON.stringify(summaries));
    }

    const reference = runLogs[0] ?? "";
    const deterministic = runLogs.every((log) => log === reference);
    if (!deterministic) {
      throw new Error("La medición no es repetible: las pasadas producen resúmenes distintos");
    }
    const firstRun = runs[0];
    if (!firstRun) throw new Error("No se ejecutó ninguna pasada");
    const caseResults = CASES.map((testCase) => ({
      id: testCase.id,
      summary: firstRun[testCase.id] ?? {
        common: emptyBucket(),
        boss: emptyBucket(),
        total: emptyBucket(),
      },
    }));
    const totals = sumSummaries(caseResults.map((item) => item.summary));

    if (options.json) {
      const payload = {
        runs: options.runs,
        deterministic,
        seed: 25,
        strategy: "piloto de tests/v43.test.ts",
        battleMode: "wait",
        source: sourceLabel,
        availabilityMeasuredAt: "openNextCommand (apertura del menú de comando)",
        cases: caseResults,
        totals,
      };
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Medición ATB · ${CASES.length} casos de tests/v43.test.ts · ${options.runs} pasada(s) · semilla 25 · modo Espera · fuente: ${sourceLabel}\n`,
      );
      process.stdout.write(
        `Repetibilidad: ${deterministic ? "OK (resúmenes idénticos)" : "FALLO"}\n`,
      );
      process.stdout.write(
        "Disponibilidad de combos medida al abrir el menú de comando (openNextCommand).\n" +
          "Menús (bloq. ATB) = aperturas de menú (de ellas, cuántas tenían algún combo bloqueado por ATB).\n" +
          "Órdenes A/T/O = ataque/técnica/objeto. Curas téc/obj/rev = técnicas de cura/objetos de PV/revivals.\n" +
          "Enem. menú exec/cola = acciones enemigas ejecutadas con menú abierto / gauges completados con menú abierto.\n\n",
      );
      printTable(caseResults, totals);
    }
    if (options.keep) process.stdout.write(`\nCopia temporal conservada en ${tempRoot}\n`);
  } finally {
    if (!options.keep) await rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
