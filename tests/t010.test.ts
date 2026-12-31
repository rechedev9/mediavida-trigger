import { expect, test } from "bun:test";
import { join } from "node:path";
import type { Order } from "../scripts/pausa-tactica";
import {
  advanceRun,
  attackOrder,
  buildReport,
  confirmDraft,
  confirmTurn,
  createDraft,
  createScene,
  formatReport,
  moveOrder,
  passTurn,
  pauseRun,
  previewDraft,
  previewTurn,
  removeOrder,
  resumeRun,
  runPauseExperiment,
  runRealTimeScenario,
  runTurnsScenario,
  snapshotMatch,
  startRealTime,
  startTurns,
  upsertOrder,
} from "../scripts/pausa-tactica";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

test("escena aislada: tablero 16x9, fuera es muro y dos escenas no comparten estado", () => {
  const first = createScene();
  const second = createScene();
  expect(first.board.left).toBe(0);
  expect(first.board.top).toBe(0);
  expect(first.board.width).toBe(16);
  expect(first.board.height).toBe(9);
  expect(first.board.terrain({ x: -1, y: 0 })).toBe("wall");
  expect(first.board.terrain({ x: 16, y: 0 })).toBe("wall");
  expect(first.board.terrain({ x: 0, y: 9 })).toBe("wall");
  expect(first.board.terrain({ x: 15, y: 8 })).toBe("floor");
  expect(first.board.terrain({ x: 0, y: 0 })).toBe("floor");

  const vega = first.units.find((unit) => unit.key === "vega");
  if (!vega) throw new Error("Falta Vega en la escena aislada");
  vega.hp = 1;
  first.log.push("mutación local");
  first.order.push("extra");
  const otherVega = second.units.find((unit) => unit.key === "vega");
  expect(otherVega?.hp).toBe(30);
  expect(second.log).toEqual([]);
  expect(second.order).toEqual(["vega", "ivo", "ogre"]);
  expect(second.round).toBe(1);
});

test("turnos: order[0] activo, se quita al terminar y la ronda empieza en 1", () => {
  const run = startTurns("turn-order");
  expect(run.match.round).toBe(1);
  expect(run.match.order[0]).toBe("vega");

  const wrong = confirmTurn(run, moveOrder("ivo-move", "ivo", { x: 4, y: 4 }));
  expect(wrong.ok).toBe(false);
  expect(wrong.issues.map((issue) => issue.code)).toContain("not-active-actor");
  expect(run.rejectedOrders).toBe(1);
  expect(run.clock).toBe(0);
  expect(run.match.order).toEqual(["vega", "ivo", "ogre"]);
  expect(run.match.units.find((unit) => unit.key === "ivo")?.x).toBe(5);

  const preview = previewTurn(run, moveOrder("vega-move", "vega", { x: 4, y: 4 }));
  expect(preview.ok).toBe(true);
  expect(preview.seconds).toBe(1);
  const accepted = confirmTurn(run, moveOrder("vega-move", "vega", { x: 4, y: 4 }));
  expect(accepted.ok).toBe(true);
  expect(accepted.seconds).toBe(1);
  expect(run.clock).toBe(1);
  expect(run.match.round).toBe(1);
  expect(run.match.order).toEqual(["ivo", "ogre"]);
  expect(run.match.units.find((unit) => unit.key === "vega")?.x).toBe(4);

  passTurn(run);
  expect(run.match.order).toEqual(["ogre"]);
  expect(run.match.round).toBe(1);
  passTurn(run);
  expect(run.match.round).toBe(2);
  expect(run.match.order).toEqual(["vega", "ivo", "ogre"]);
});

test("pausa congela 60 s y reanudar continúa desde el mismo estado", () => {
  const run = startRealTime("pause-freeze");
  let draft: Order[] = [];
  draft = upsertOrder(draft, moveOrder("vega-move", "vega", { x: 3, y: 7 }));
  draft = upsertOrder(draft, moveOrder("ivo-move", "ivo", { x: 5, y: 7 }));
  expect(confirmDraft(run, draft).ok).toBe(true);
  resumeRun(run);
  advanceRun(run, 1);
  pauseRun(run);
  expect(run.clock).toBe(1);
  expect(run.phase).toBe("paused");
  expect(run.match.units.find((unit) => unit.key === "vega")?.y).toBe(5);

  const before = snapshotMatch(run.match, run.clock);
  advanceRun(run, 60);
  expect(run.clock).toBe(1);
  expect(run.phase).toBe("paused");
  expect(snapshotMatch(run.match, run.clock)).toEqual(before);

  resumeRun(run);
  expect(run.phase).toBe("running");
  advanceRun(run, 2);
  expect(run.clock).toBe(3);
  expect(run.phase).toBe("finished");
  expect(run.match.units.find((unit) => unit.key === "vega")?.y).toBe(7);
  expect(run.match.units.find((unit) => unit.key === "ivo")?.y).toBe(7);
});

test("editar en pausa: borrador puro, vista previa sin mutar y confirmar solo al confirmar", () => {
  const run = startRealTime("edit");
  let draft: Order[] = [];
  draft = upsertOrder(draft, moveOrder("vega-move", "vega", { x: 3, y: 7 }));
  draft = upsertOrder(draft, moveOrder("ivo-move", "ivo", { x: 5, y: 7 }));
  expect(confirmDraft(run, draft).ok).toBe(true);
  resumeRun(run);
  advanceRun(run, 1);
  pauseRun(run);

  const baseDraft = createDraft(run);
  expect(baseDraft).toHaveLength(2);
  const replaced = upsertOrder(baseDraft, attackOrder("ivo-hit", "ivo", "ogre"));
  expect(replaced).toHaveLength(2);
  expect(baseDraft.find((order) => order.actor === "ivo")?.kind).toBe("move");
  expect(replaced.find((order) => order.actor === "ivo")?.kind).toBe("attack");
  const removed = removeOrder(baseDraft, "ivo-move");
  expect(removed).toHaveLength(1);
  expect(baseDraft).toHaveLength(2);

  const before = snapshotMatch(run.match, run.clock);
  const originalPreview = previewDraft(run, baseDraft);
  const editedPreview = previewDraft(run, replaced);
  expect(snapshotMatch(run.match, run.clock)).toEqual(before);
  expect(run.scheduled).toHaveLength(2);
  expect(run.phase).toBe("paused");
  expect(originalPreview.ok).toBe(true);
  expect(editedPreview.ok).toBe(true);
  expect(originalPreview.projectedSeconds).toBe(2);
  expect(editedPreview.projectedSeconds).toBe(2);
  expect(originalPreview.projectedErrors).toBe(0);
  expect(editedPreview.projectedErrors).toBe(0);
  expect(originalPreview.finalState.units.find((unit) => unit.key === "ogre")?.hp).toBe(10);
  expect(editedPreview.finalState.units.find((unit) => unit.key === "ogre")?.hp).toBe(0);

  const badDraft = [moveOrder("bad-move", "vega", { x: 16, y: 0 })];
  const badPreview = previewDraft(run, badDraft);
  expect(badPreview.ok).toBe(false);
  expect(badPreview.issues[0]?.code).toBe("outside-board");
  const badConfirm = confirmDraft(run, badDraft);
  expect(badConfirm.ok).toBe(false);
  expect(badConfirm.issues[0]?.code).toBe("outside-board");
  expect(snapshotMatch(run.match, run.clock)).toEqual(before);
  expect(run.scheduled).toHaveLength(2);
  expect(run.phase).toBe("paused");

  const confirmed = confirmDraft(run, replaced);
  expect(confirmed.ok).toBe(true);
  expect(run.clock).toBe(1);
  expect(run.match.log.length).toBeGreaterThan(before.log.length);
  expect(snapshotMatch(run.match, run.clock).units).toEqual(before.units);
  resumeRun(run);
  advanceRun(run, 2);
  expect(run.clock).toBe(3);
  expect(run.phase).toBe("finished");
  expect(run.match.units.find((unit) => unit.key === "ogre")?.hp).toBe(0);
});

test("dos unidades disputan la misma casilla en ambos modos", () => {
  const rt = runRealTimeScenario("cell-contest");
  const turns = runTurnsScenario("cell-contest");
  expect(rt.simulatedSeconds).toBe(1);
  expect(turns.simulatedSeconds).toBe(1);
  expect(rt.rejectedOrders).toBe(0);
  expect(rt.cancelledOrders).toBe(1);
  expect(turns.rejectedOrders).toBe(1);
  expect(turns.cancelledOrders).toBe(0);
  expect(rt.errors).toBe(1);
  expect(turns.errors).toBe(1);

  expect(rt.units.find((unit) => unit.key === "vega")).toMatchObject({ x: 4, y: 4 });
  expect(rt.units.find((unit) => unit.key === "ivo")).toMatchObject({ x: 5, y: 4 });
  expect(turns.units.find((unit) => unit.key === "vega")).toMatchObject({ x: 4, y: 4 });
  expect(turns.units.find((unit) => unit.key === "ivo")).toMatchObject({ x: 5, y: 4 });

  const rtCancel = rt.events.find((event) => event.kind === "cancel");
  expect(rtCancel?.actor).toBe("ivo");
  expect(rtCancel?.code).toBe("cell-conflict");
  expect(rtCancel?.at).toBe(1);
  expect(rt.events.filter((event) => event.kind === "move" && event.at === 1)).toHaveLength(1);
  const turnReject = turns.events.find((event) => event.kind === "reject");
  expect(turnReject?.actor).toBe("ivo");
  expect(turnReject?.code).toBe("occupied");
});

test("un blanco que cae antes de actuar: cancelado en tiempo real y rechazado en turnos", () => {
  const rt = runRealTimeScenario("target-falls");
  const turns = runTurnsScenario("target-falls");
  expect(rt.simulatedSeconds).toBe(2);
  expect(turns.simulatedSeconds).toBe(1);
  expect(rt.rejectedOrders).toBe(0);
  expect(rt.cancelledOrders).toBe(1);
  expect(turns.rejectedOrders).toBe(1);
  expect(turns.cancelledOrders).toBe(0);
  expect(rt.errors).toBe(1);
  expect(turns.errors).toBe(1);

  const rtOgre = rt.units.find((unit) => unit.key === "ogre");
  expect(rtOgre?.hp).toBe(0);
  expect(rtOgre?.alive).toBe(false);
  const rtAttacks = rt.events.filter((event) => event.kind === "attack");
  expect(rtAttacks).toHaveLength(1);
  expect(rtAttacks[0]?.actor).toBe("vega");
  expect(rtAttacks[0]?.at).toBe(1);
  const rtCancel = rt.events.find((event) => event.kind === "cancel");
  expect(rtCancel?.actor).toBe("ivo");
  expect(rtCancel?.code).toBe("target-fell");
  expect(rtCancel?.at).toBe(2);

  const turnsOgre = turns.units.find((unit) => unit.key === "ogre");
  expect(turnsOgre?.hp).toBe(0);
  expect(turns.events.filter((event) => event.kind === "attack")).toHaveLength(1);
  const turnReject = turns.events.find((event) => event.kind === "reject");
  expect(turnReject?.actor).toBe("ivo");
  expect(turnReject?.code).toBe("target-dead");
  expect(turnReject?.at).toBe(1);
});

test("órdenes independientes simultáneas: duración simulada menor en tiempo real", () => {
  const rt = runRealTimeScenario("parallel-orders");
  const turns = runTurnsScenario("parallel-orders");
  expect(rt.errors).toBe(0);
  expect(turns.errors).toBe(0);
  expect(rt.simulatedSeconds).toBe(2);
  expect(turns.simulatedSeconds).toBe(4);
  expect(rt.simulatedSeconds).toBeLessThan(turns.simulatedSeconds);
  expect(rt.units.find((unit) => unit.key === "vega")).toMatchObject({ x: 3, y: 6 });
  expect(rt.units.find((unit) => unit.key === "ivo")).toMatchObject({ x: 5, y: 6 });
  expect(turns.units.find((unit) => unit.key === "vega")).toMatchObject({ x: 3, y: 6 });
  expect(turns.units.find((unit) => unit.key === "ivo")).toMatchObject({ x: 5, y: 6 });
  expect(turns.round).toBe(2);
});

test("pausa, edición y reanudación: experimento completo y separación de tiempos", () => {
  const experiment = runPauseExperiment();
  expect(experiment.pausedClock).toBe(1);
  expect(experiment.pausedFrozen).toBe(true);
  expect(experiment.previewDidNotMutate).toBe(true);
  expect(experiment.editChangedTarget).toBe(true);
  expect(experiment.confirmClockUnchanged).toBe(true);
  expect(experiment.confirmMutatedLog).toBe(true);
  expect(experiment.result.simulatedSeconds).toBe(3);
  expect(experiment.result.errors).toBe(0);
  expect(experiment.result.units.find((unit) => unit.key === "ogre")?.hp).toBe(0);
  expect(experiment.originalPreview.finalState.units.find((unit) => unit.key === "ogre")?.hp).toBe(
    10,
  );
  expect(experiment.editedPreview.finalState.units.find((unit) => unit.key === "ogre")?.hp).toBe(0);

  const report = buildReport();
  expect(report.humanTime.status).toBe("pending");
  expect(report.humanTime.measured).toBeNull();
  expect(report.decision).toBe("pending");
  expect(report.decisionOwner).toBe("Luis");
  expect(report.simulated).toHaveLength(6);
  expect(report.simulated.every((item) => typeof item.simulatedSeconds === "number")).toBe(true);
  expect(report.simulated.every((item) => typeof item.errors === "number")).toBe(true);
  const text = formatReport(report);
  expect(text).toContain("Tiempo simulado");
  expect(text).toContain("Tiempo humano: pendiente");
  expect(text).toContain("Decisión: pendiente de Luis");
});

test("determinismo y ejecutable Bun con --json", async () => {
  const first = buildReport();
  const second = buildReport();
  expect(JSON.stringify(first)).toBe(JSON.stringify(second));

  const root = join(import.meta.dir, "..");
  const script = join(root, "scripts", "pausa-tactica.ts");
  const proc = Bun.spawn([process.execPath, script, "--json"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = await new Response(proc.stdout).text();
  const exitCode = await proc.exited;
  expect(exitCode).toBe(0);
  const parsed: unknown = JSON.parse(output);
  if (!isRecord(parsed)) throw new Error("La salida JSON no es un objeto");
  expect(parsed.decision).toBe("pending");
  expect(parsed.decisionOwner).toBe("Luis");
  const human = parsed.humanTime;
  if (!isRecord(human)) throw new Error("Falta humanTime en la salida");
  expect(human.status).toBe("pending");
  expect(human.measured).toBeNull();
  const simulated = parsed.simulated;
  expect(Array.isArray(simulated)).toBe(true);
  if (!Array.isArray(simulated)) throw new Error("Falta simulated en la salida");
  expect(simulated).toHaveLength(6);
  const pause = parsed.pause;
  if (!isRecord(pause)) throw new Error("Falta pause en la salida");
  expect(pause.pausedFrozen).toBe(true);
  expect(pause.previewDidNotMutate).toBe(true);
});
