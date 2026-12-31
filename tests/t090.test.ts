import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import type { Encounter, ScriptApi } from "../src/game/script-api";
import { addItem } from "../src/game/inventory";
import { joinParty, newGame, restoreAll } from "../src/game/state";
import { bargain } from "../src/game/tactics/bargain";
import { logic } from "../src/game/tactics/logic";
import { relay } from "../src/game/tactics/relay";
import { reward } from "../src/game/tactics/rewards";
import { trial } from "../src/game/tactics/trial";
import { witness } from "../src/game/tactics/witness";
import { campaignMap, visitLanMod } from "../src/data/timeline";

type Style = "explorer" | "negotiator" | "direct";
type Route = "closed" | "open" | "copy" | "trace";
type ChoiceArgs = {
  who: string | null;
  text: string;
  choices: string[];
  preselect?: number | undefined;
};
type Spoken = { who: string | null; text: string };
type Resolved = { map: string; spawn: string; result: "win" | "deal" | "paid" };

type Summary = {
  style: Style;
  route: Route;
  level: number;
  activeLevels: number[];
  xpProgress: number;
  xpGained: number;
  karma: number;
  karmaGained: number;
  battles: number;
  deals: number;
  peaceful: boolean;
  ended: boolean;
  visits: Record<string, number>;
  flags: Record<string, number>;
  encounters: Resolved[];
  spoken: number;
  choices: number;
};

const STYLES: readonly Style[] = ["explorer", "negotiator", "direct"];
const ROUTES: readonly Route[] = ["closed", "open", "copy", "trace"];
const ROUTE_LABEL: Readonly<Record<Route, string>> = {
  closed: "Cerrar el hilo",
  open: "Dejarlo abierto",
  copy: "Guardar una copia",
  trace: "Investigar con Mystee",
};
const ROUTE_SAVE_ID: Readonly<Record<Route, number>> = {
  closed: 1,
  open: 2,
  copy: 3,
  trace: 4,
};

const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");

function restoreLocation() {
  if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
  else Reflect.deleteProperty(globalThis, "location");
}

function withSearch(search: string, fn: () => Promise<void>) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
  return fn().finally(restoreLocation);
}

afterEach(restoreLocation);

function answer(o: ChoiceArgs, route: Route): number {
  const c = o.choices;
  const find = (label: string) => c.indexOf(label);
  const starts = (prefix: string) => c.findIndex((choice) => choice.startsWith(prefix));

  if (o.text.includes("Servidores del futuro")) {
    const step = o.text.match(/\((\d)\/3\)/)?.[1];
    if (step === "1") return starts("Cuadrado");
    if (step === "2") return starts("Triángulo");
    if (step === "3") return starts("Círculo");
  }
  if (c.includes("PC 07")) return find("PC 07");
  if (c.includes("Instalar la pieza")) return find("Instalar la pieza");
  if (c.includes("Confirmar")) return find("Confirmar");
  if (o.text.includes("¿Qué hacemos con el hilo?")) {
    const label = ROUTE_LABEL[route];
    const index = find(label);
    if (index >= 0) return index;
  }
  if (c.includes("Yo me apunto")) return find("Yo me apunto");
  if (c.includes("Escuchar")) return find("Escuchar");
  if (c.includes("Rechazar")) return find("Rechazar");
  if (c.includes("Pasar lista")) return find("Pasar lista");
  const proof = c.findIndex((choice) => choice.startsWith("Mostrar"));
  if (proof >= 0) return proof;
  if (o.text.includes("¿Le retiramos el apoyo")) return 0;
  if (o.text.includes("¿Confirmo la prueba") || o.text.includes("¿Presento la prueba")) return 0;
  if (o.text.includes("¿Qué oponéis")) return 0;
  throw new Error(`Sin respuesta para ${o.text}: ${c.join(" / ")}`);
}

async function simulate(style: Style, route: Route): Promise<Summary> {
  const state = newGame();
  joinParty(state, "stiles");
  joinParty(state, "tute07011988");

  const spoken: Spoken[] = [];
  const choices: ChoiceArgs[] = [];
  const visits: Record<string, number> = {};
  const encounters: Resolved[] = [];
  let ended = false;
  let battles = 0;
  let deals = 0;
  let xpGained = 0;
  let karmaGained = 0;

  const api: ScriptApi = {
    state,
    say: async (who, text) => {
      spoken.push({ who, text });
    },
    choose: async (o) => {
      choices.push({ who: o.who, text: o.text, choices: [...o.choices], preselect: o.preselect });
      return answer(o, route);
    },
    wait: async () => {},
    fadeOut: async () => {},
    fadeIn: async () => {},
    flash: async () => {},
    shake: () => {},
    music: () => {},
    sfx: () => {},
    flag: (name) => state.flags[name] ?? 0,
    setFlag: (name, value = 1) => {
      state.flags[name] = value;
    },
    join: async (id) => {
      joinParty(state, id);
    },
    give: async (item, n = 1) => {
      addItem(state, item, n);
    },
    battle: async () => {
      throw new Error("La simulación resuelve encuentros por reward()");
    },
    warp: async () => {},
    npcWalk: async () => {},
    npcFace: () => {},
    npcShow: () => {},
    npcPlace: () => {},
    playerWalk: async () => {},
    playerFace: () => {},
    healParty: () => restoreAll(state),
    shop: async () => {},
    saveMenu: async () => {},
    ending: async () => {
      ended = true;
    },
  };

  const go = (mapId: string) => {
    state.map = mapId;
    visits[mapId] = (visits[mapId] ?? 0) + 1;
  };

  const talk = async (mapId: string, npcId: string) => {
    state.map = mapId;
    const npc = mapDef(mapId).npcs.find((entry) => entry.id === npcId);
    if (!npc?.talk) throw new Error(`Falta npc ${mapId}/${npcId}`);
    await npc.talk(api);
  };

  const grant = (
    mapId: string,
    spawnId: string,
    encounter: Encounter,
    result: "win" | "deal" | "paid",
  ) => {
    state.map = mapId;
    const xp = encounter.enemies.reduce((sum, id) => sum + enemyDef(id).xp, 0);
    const karma = encounter.enemies.reduce((sum, id) => sum + enemyDef(id).karma, 0);
    const lines = reward(state, encounter, `${mapId}:${spawnId}`, result);
    if (lines.length > 0) {
      xpGained += xp;
      karmaGained += karma;
    }
    if (result === "win") battles++;
    else deals++;
    encounters.push({ map: mapId, spawn: spawnId, result });
  };

  go("plaza");
  go("lan");

  if (style === "explorer" || style === "negotiator") {
    await talk("lan", "mystee");
    await talk("lan", "registro-lan");
  } else if (route === "trace") {
    await talk("lan", "mystee");
  }

  const lanMap = mapDef("lan");
  const lanOptional = lanMap.spawns.filter((spawn) => spawn.id !== "boss");

  if (style === "explorer") {
    for (const spawn of lanOptional) grant("lan", spawn.id, spawn.encounter, "win");
  } else if (style === "negotiator") {
    const s3 = lanOptional.find((spawn) => spawn.id === "s3");
    if (!s3) throw new Error("Falta lan/s3");
    state.map = "lan";
    if (!(await bargain(api))) throw new Error("bargain debía aceptar la prueba");
    const result = state.flags["s3-bargain"] === 3 ? "paid" : "deal";
    grant("lan", s3.id, s3.encounter, result);
    state.flags["agreement:lan:s3"] = 1;
  }

  const lanBoss = lanMap.spawns.find((spawn) => spawn.id === "boss");
  if (!lanBoss) throw new Error("Falta lan/boss");
  if (style === "negotiator") {
    state.map = "lan";
    if (!(await witness(api))) throw new Error("witness debía corroborar la prueba");
    grant("lan", lanBoss.id, lanBoss.encounter, "deal");
    state.flags["agreement:lan:boss"] = 1;
  } else {
    grant("lan", lanBoss.id, lanBoss.encounter, "win");
  }
  state.flags["lan-boss"] = 1;
  if (!lanBoss.after) throw new Error("Falta lan/boss.after");
  await lanBoss.after(api);

  go("fin");
  go("oro");
  await talk("oro", "don_verde");
  await talk("oro", "cryoned");

  if ((style === "explorer" || style === "negotiator") && route === "open") {
    await talk("oro", "jastro");
    await talk("oro", "kaos");
    await talk("oro", "hda");
    await talk("oro", "jastro");
  }
  if (route === "copy" || route === "trace") await talk("oro", "hda");

  const oroMap = mapDef("oro");
  if (style === "explorer") {
    for (const spawn of oroMap.spawns) grant("oro", spawn.id, spawn.encounter, "win");
  }

  go("mafia");
  if (style === "explorer" || style === "negotiator") await talk("mafia", "papeletas-125");

  const mafiaMap = mapDef("mafia");
  if (style === "explorer") {
    for (const spawn of mafiaMap.spawns) {
      if (spawn.id !== "boss") grant("mafia", spawn.id, spawn.encounter, "win");
    }
  }
  const banhammer = mafiaMap.spawns.find((spawn) => spawn.id === "boss");
  if (!banhammer) throw new Error("Falta mafia/boss");
  if (style === "negotiator") {
    if (!(await trial(api))) throw new Error("trial debía aceptar las papeletas");
    state.flags["agreement:mafia:boss"] = 1;
    grant("mafia", banhammer.id, banhammer.encounter, "deal");
  } else {
    grant("mafia", banhammer.id, banhammer.encounter, "win");
  }
  state.flags["oro-boss"] = 1;
  if (!banhammer.after) throw new Error("Falta mafia/boss.after");
  await banhammer.after(api);

  go("fin");
  if (route === "copy" || route === "trace") {
    go("lan");
    state.map = "lan";
    await visitLanMod(api);
    if (!state.flags.repaired) throw new Error("La reparación debía completarse");
    go("fin");
  }

  go("futuro");
  await talk("futuro", "xboss");
  if (route === "open" && style !== "direct") {
    state.map = "futuro";
    await relay(api);
    if (!state.flags["tactical-relay"]) throw new Error("El repetidor debía quedar enlazado");
  }

  const future = campaignMap(mapDef("futuro"), state);
  if (style === "explorer") {
    for (const spawn of future.spawns) {
      if (spawn.id !== "flood") grant("futuro", spawn.id, spawn.encounter, "win");
    }
  } else if (style === "direct" && route === "open") {
    const flood = future.spawns.find((spawn) => spawn.id === "flood");
    if (!flood) throw new Error("La ruta abierta sin firmas debía añadir flood");
    grant("futuro", flood.id, flood.encounter, "win");
  }

  if (route !== "closed") {
    go("cueva");
    const cuevaMap = mapDef("cueva");
    if (style === "explorer") {
      for (const spawn of cuevaMap.spawns) {
        if (spawn.id !== "boss") grant("cueva", spawn.id, spawn.encounter, "win");
      }
    }
    const ia = cuevaMap.spawns.find((spawn) => spawn.id === "boss");
    if (!ia) throw new Error("Falta cueva/boss");
    if (style === "negotiator") {
      state.map = "cueva";
      if (!(await logic(api))) throw new Error("logic debía aceptar la contradicción");
      state.flags["agreement:cueva:boss"] = 1;
      grant("cueva", ia.id, ia.encounter, "deal");
    } else {
      grant("cueva", ia.id, ia.encounter, "win");
    }
    state.flags["ia-boss"] = 1;
    if (ia.after) await ia.after(api);
  }

  go("nucleo");
  let peaceful = false;
  if (style !== "direct") {
    await talk("nucleo", "terminal");
    peaceful = state.flags.answered === 1 && ended;
  }
  if (!peaceful) {
    const lagvos = mapDef("nucleo").spawns.find((spawn) => spawn.id === "boss");
    if (!lagvos) throw new Error("Falta nucleo/boss");
    grant("nucleo", lagvos.id, lagvos.encounter, "win");
    state.flags.lagvos = 1;
    if (!lagvos.after) throw new Error("Falta nucleo/boss.after");
    await lagvos.after(api);
  }

  const flagKeys = [
    "timeline",
    "lan-proof",
    "vote-proof",
    "record",
    "relay",
    "tactical-relay",
    "repaired",
    "answered",
    "eternal",
    "lan-boss",
    "oro-boss",
    "ia-boss",
    "lagvos",
  ];
  const flags: Record<string, number> = {};
  for (const key of flagKeys) flags[key] = state.flags[key] ?? 0;

  return {
    style,
    route,
    level: state.members.novato?.level ?? 0,
    activeLevels: state.order.slice(0, 3).map((id) => state.members[id]?.level ?? 0),
    xpProgress: state.members.novato?.xp ?? 0,
    xpGained,
    karma: state.karma,
    karmaGained,
    battles,
    deals,
    peaceful,
    ended,
    visits,
    flags,
    encounters,
    spoken: spoken.length,
    choices: choices.length,
  };
}

async function simulateAll(): Promise<Record<string, Summary>> {
  const out: Record<string, Summary> = {};
  for (const style of STYLES) {
    for (const route of ROUTES) out[`${style}:${route}`] = await simulate(style, route);
  }
  return out;
}

type Combo = `${Style}:${Route}`;

function expectedLevels(): Record<Combo, number> {
  return {
    "explorer:closed": 8,
    "explorer:open": 12,
    "explorer:copy": 12,
    "explorer:trace": 12,
    "negotiator:closed": 6,
    "negotiator:open": 8,
    "negotiator:copy": 8,
    "negotiator:trace": 8,
    "direct:closed": 5,
    "direct:open": 8,
    "direct:copy": 8,
    "direct:trace": 8,
  };
}

describe("T90 progresión con tres estilos y cuatro rutas", () => {
  test("los tres estilos recorren las cuatro rutas con recompensas y diálogo reales", async () => {
    const random = spyOn(Math, "random").mockReturnValue(0.99);
    try {
      await withSearch("?tactics=all", async () => {
        const first = await simulateAll();
        const second = await simulateAll();
        expect(second).toEqual(first);
        for (const style of STYLES) {
          for (const route of ROUTES) {
            const run = first[`${style}:${route}`];
            if (!run) throw new Error(`Falta ${style}:${route}`);
            expect(run.ended).toBe(true);
            expect(run.flags.timeline).toBe(ROUTE_SAVE_ID[route]);
            expect(run.activeLevels.every((level) => level === run.level)).toBe(true);
            expect(run.level).toBe(expectedLevels()[`${style}:${route}`]);
          }
        }
      });
    } finally {
      random.mockRestore();
    }
  });

  test("registra la diferencia medible de cada estilo sin inventar tiempo ni muertes", async () => {
    const random = spyOn(Math, "random").mockReturnValue(0.99);
    try {
      await withSearch("?tactics=all", async () => {
        const all = await simulateAll();
        const get = (style: Style, route: Route) => {
          const run = all[`${style}:${route}`];
          if (!run) throw new Error(`Falta ${style}:${route}`);
          return run;
        };

        expect(get("explorer", "closed").battles).toBe(17);
        expect(get("explorer", "open").battles).toBe(23);
        expect(get("explorer", "copy").battles).toBe(22);
        expect(get("explorer", "trace").battles).toBe(22);
        expect(get("explorer", "open").deals).toBe(0);

        expect(get("negotiator", "closed").battles).toBe(1);
        expect(get("negotiator", "closed").deals).toBe(3);
        expect(get("negotiator", "open").battles).toBe(1);
        expect(get("negotiator", "open").deals).toBe(4);
        expect(get("negotiator", "copy").battles).toBe(0);
        expect(get("negotiator", "copy").deals).toBe(4);
        expect(get("negotiator", "copy").peaceful).toBe(true);
        expect(get("negotiator", "trace").peaceful).toBe(true);

        expect(get("direct", "closed").battles).toBe(3);
        expect(get("direct", "open").battles).toBe(5);
        expect(get("direct", "copy").battles).toBe(4);
        expect(get("direct", "trace").battles).toBe(4);
        expect(get("direct", "open").peaceful).toBe(false);

        expect(get("explorer", "open").xpGained).toBe(2423);
        expect(get("explorer", "open").karma).toBe(1553);
        expect(get("negotiator", "open").xpGained).toBe(1155);
        expect(get("direct", "open").xpGained).toBe(1147);
        expect(get("direct", "closed").xpGained).toBe(420);
        expect(get("explorer", "closed").xpGained).toBe(1185);
        expect(get("explorer", "copy").xpGained).toBe(2460);
        expect(get("explorer", "copy").karma).toBe(1573);
        expect(get("negotiator", "copy").xpGained).toBe(1155);
        expect(get("direct", "copy").xpGained).toBe(1120);

        const truth = get("negotiator", "open");
        expect(truth.flags["lan-proof"]).toBe(1);
        expect(truth.flags["vote-proof"]).toBe(1);
        expect(truth.flags.relay).toBe(1);
        expect(truth.flags["tactical-relay"]).toBe(1);

        const blind = get("direct", "open");
        expect(blind.flags["lan-proof"]).toBe(0);
        expect(blind.flags["vote-proof"]).toBe(0);
        expect(blind.flags.relay).toBe(0);
        expect(blind.flags["tactical-relay"]).toBe(0);
        expect(
          blind.encounters.some((entry) => entry.map === "futuro" && entry.spawn === "flood"),
        ).toBe(true);

        const repaired = get("direct", "copy");
        expect(repaired.flags.record).toBe(1);
        expect(repaired.flags.repaired).toBe(1);
        expect(repaired.flags["lan-proof"]).toBe(0);
        expect(
          repaired.encounters.some((entry) => entry.map === "cueva" && entry.spawn === "boss"),
        ).toBe(true);

        for (const style of STYLES) {
          const closed = get(style, "closed");
          expect(closed.visits.cueva ?? 0).toBe(0);
          expect(closed.flags["ia-boss"]).toBe(0);
          expect(closed.visits.fin).toBe(2);
          expect(get(style, "copy").visits.lan).toBe(2);
          expect(get(style, "copy").visits.fin).toBe(3);
          expect(get(style, "trace").visits.lan).toBe(2);
          expect(get(style, "trace").visits.fin).toBe(3);
        }
      });
    } finally {
      random.mockRestore();
    }
  });

  test("reward es idempotente por spawn y acuerdo paga la misma progresión que victoria", async () => {
    const random = spyOn(Math, "random").mockReturnValue(0.99);
    try {
      const win = newGame();
      joinParty(win, "stiles");
      joinParty(win, "tute07011988");
      const deal = structuredClone(win);
      win.map = "lan";
      deal.map = "lan";
      const encounter: Encounter = { enemies: ["gran-troll"], boss: true };
      reward(win, encounter, "lan:boss", "win");
      reward(deal, encounter, "lan:boss", "deal");
      expect(deal.members).toEqual(win.members);
      expect(deal.karma).toBe(win.karma);
      const afterWin = structuredClone(win);
      expect(reward(win, encounter, "lan:boss", "win")).toEqual([]);
      expect(win).toEqual(afterWin);
      expect(reward(win, encounter, "lan:boss", "deal")).toEqual([]);
      expect(win).toEqual(afterWin);
    } finally {
      random.mockRestore();
    }
  });

  test("el documento separa la simulación de los datos humanos pendientes", () => {
    const doc = readFileSync(new URL("../docs/estilos-tacticos.md", import.meta.url), "utf8");
    for (const term of [
      "explorador",
      "negociador",
      "directo",
      "closed",
      "open",
      "copy",
      "trace",
      "Tiempo",
      "Nivel",
      "Muertes",
      "Recargas",
      "Repeticiones",
      "pendiente",
      "P__",
      "No se ha aplicado ningún ajuste de balance",
    ]) {
      expect(doc).toContain(term);
    }
    expect(doc).toMatch(/\|\s*Explorador\s*\|\s*8\s*\|\s*12\s*\|\s*12\s*\|\s*12\s*\|/);
    expect(doc).toMatch(/\|\s*Negociador\s*\|\s*6\s*\|\s*8\s*\|\s*8\s*\|\s*8\s*\|/);
    expect(doc).toMatch(/\|\s*Directo\s*\|\s*5\s*\|\s*8\s*\|\s*8\s*\|\s*8\s*\|/);
  });
});
