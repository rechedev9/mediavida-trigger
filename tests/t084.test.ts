import { expect, test } from "bun:test";
import { MAPS } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import { gainXp, maxHp, maxMp, xpToNext } from "../src/game/combat";
import { joinParty, newGame, parseSave, serialize, type GameState } from "../src/game/state";
import {
  AGREEMENT_FLAG_PREFIX,
  AGREEMENT_TITLES,
  AGREEMENT_XP,
  MILESTONE_FLAG_PREFIX,
  MILESTONES,
  milestones,
} from "../src/game/tactics/milestone";

function earnedXp(lines: string[]): number {
  return lines.reduce((total, line) => {
    const match = /\+(\d+) XP\)\.$/.exec(line);
    return total + (match ? Number(match[1]) : 0);
  }, 0);
}

function withFlags(flags: Record<string, number>, order = ["novato"]): GameState {
  const s = newGame();
  s.flags = { ...flags };
  for (const id of order.slice(1)) joinParty(s, id);
  for (const id of order) {
    const m = s.members[id];
    if (!m) throw new Error(`Falta ${id}`);
    m.level = 10;
    m.xp = 0;
    const def = memberDef(id);
    m.hp = maxHp(def, 10);
    m.mp = maxMp(def, 10);
  }
  return s;
}

const COMMON_BEFORE_BANHAMMER: Record<string, number> = {
  stiles: 1,
  tute: 1,
  portal1: 1,
  "lan-intro": 1,
  timeline: 2,
  "fin-intro": 1,
  "oro-intro": 1,
  don_verde: 1,
  cryoned: 1,
  "mafia-open": 1,
  "fire-shield": 1,
  "vote-proof": 1,
};

const OPEN_BEFORE_BANHAMMER: Record<string, number> = {
  ...COMMON_BEFORE_BANHAMMER,
  "lista-jastro": 1,
  "firma-kaos": 1,
  "firma-hda": 1,
  relay: 1,
};

const COPY_BEFORE_BANHAMMER: Record<string, number> = {
  ...COMMON_BEFORE_BANHAMMER,
  record: 1,
};

const COMMON_BEFORE_LAGVOS: Record<string, number> = {
  "futuro-intro": 1,
  xboss: 1,
  "cueva-intro": 1,
  "nucleo-intro": 1,
};

test("T84 sin banderas no concede nada ni muta la partida", () => {
  const s = newGame();
  const before = JSON.stringify(s);
  expect(milestones(s)).toEqual([]);
  expect(JSON.stringify(s)).toBe(before);
});

test("T84 ignora banderas ausentes, a cero, negativas o no finitas", () => {
  const s = newGame();
  s.flags = {
    portal1: 0,
    timeline: -1,
    record: Number.NaN,
    "lan-proof": Number.POSITIVE_INFINITY,
  };
  const before = JSON.stringify(s);
  expect(milestones(s)).toEqual([]);
  expect(JSON.stringify(s)).toBe(before);
});

test("T84 reparte la XP de los hitos una sola vez entre todo el grupo", () => {
  const s = withFlags({ portal1: 1 }, ["novato", "stiles"]);
  const novato = s.members.novato;
  const stiles = s.members.stiles;
  if (!novato || !stiles) throw new Error("Falta el grupo");
  const beforeHp = novato.hp;
  const beforeMp = novato.mp;
  for (const m of Object.values(s.members)) m.xp = xpToNext(10) - 10;

  const lines = milestones(s);

  const expected = gainXp({ level: 10, xp: xpToNext(10) - 10, gained: 60 });
  expect(expected.level).toBe(11);
  for (const id of s.order) {
    const m = s.members[id];
    if (!m) throw new Error(`Falta ${id}`);
    expect(m.level).toBe(expected.level);
    expect(m.xp).toBe(expected.xp);
  }
  const def = memberDef("novato");
  expect(novato.hp).toBe(beforeHp + maxHp(def, 11) - maxHp(def, 10));
  expect(novato.mp).toBe(beforeMp + maxMp(def, 11) - maxMp(def, 10));
  expect(lines[0]).toBe("Hito: Portal del hilo abierto (+60 XP).");
  expect(lines).toContain("Novato sube al nivel 11.");
  expect(lines).toContain("STILES sube al nivel 11.");
  expect(s.flags[`${MILESTONE_FLAG_PREFIX}portal1`]).toBe(1);
  expect(s.karma).toBe(50);
  expect(s.items).toEqual({ cafe: 3, cerveza: 1 });

  const snapshot = JSON.stringify(s);
  expect(milestones(s)).toEqual([]);
  expect(JSON.stringify(s)).toBe(snapshot);
});

test("T84 los marcadores sobreviven al guardado y no se vuelven a cobrar", () => {
  const s = withFlags({ "lan-proof": 1, "vote-proof": 1 });
  expect(earnedXp(milestones(s))).toBe(100);
  const saved = parseSave(serialize(s));
  if (!saved) throw new Error("No se pudo cargar el guardado");
  expect(saved.flags[`${MILESTONE_FLAG_PREFIX}lan-proof`]).toBe(1);
  expect(saved.flags[`${MILESTONE_FLAG_PREFIX}vote-proof`]).toBe(1);
  const snapshot = JSON.stringify(saved);
  expect(milestones(saved)).toEqual([]);
  expect(JSON.stringify(saved)).toBe(snapshot);
});

test("T84 cada acuerdo concede su bonus una vez y no duplica jefes ya resueltos", () => {
  const boss = withFlags({ "lan-boss": 1, "oro-boss": 1 });
  expect(milestones(boss)).toEqual([]);

  const s = withFlags({
    [`${AGREEMENT_FLAG_PREFIX}lan:boss`]: 1,
    [`${AGREEMENT_FLAG_PREFIX}mafia:boss`]: 1,
  });
  const lines = milestones(s);
  expect(earnedXp(lines)).toBe(AGREEMENT_XP * 2);
  expect(lines).toContain("Hito: Acuerdo con el Gran Troll (+25 XP).");
  expect(lines).toContain("Hito: Acuerdo con el Banhammer (+25 XP).");
  expect(s.flags[`${MILESTONE_FLAG_PREFIX}agreement:lan:boss`]).toBe(1);
  expect(s.flags[`${MILESTONE_FLAG_PREFIX}agreement:mafia:boss`]).toBe(1);

  const snapshot = JSON.stringify(s);
  expect(milestones(s)).toEqual([]);
  expect(JSON.stringify(s)).toBe(snapshot);
});

test("T84 las claves de acuerdo son las de los encuentros reales de los mapas", () => {
  const actual = Object.values(MAPS)
    .flatMap((map) =>
      map.spawns.flatMap((spawn) => {
        const direct =
          spawn.show === "gran-troll" || spawn.show === "banhammer" || spawn.show === "ia-suprema";
        const bargain = map.id === "lan" && spawn.id === "s3";
        return direct || bargain ? [`${map.id}:${spawn.id}`] : [];
      }),
    )
    .toSorted();
  expect(actual).toEqual(["cueva:boss", "lan:boss", "lan:s3", "mafia:boss"]);
  expect(Object.keys(AGREEMENT_TITLES).toSorted()).toEqual(actual);

  for (const key of actual) {
    const s = withFlags({ [`${AGREEMENT_FLAG_PREFIX}${key}`]: 1 });
    const lines = milestones(s);
    expect(lines).toEqual([`Hito: ${AGREEMENT_TITLES[key]} (+${AGREEMENT_XP} XP).`]);
    expect(AGREEMENT_TITLES[key]).not.toBe("Acuerdo alcanzado");
    expect(s.flags[`${MILESTONE_FLAG_PREFIX}agreement:${key}`]).toBe(1);
    expect(milestones(s)).toEqual([]);
  }

  const stale = withFlags({ [`${AGREEMENT_FLAG_PREFIX}oro:boss`]: 1 });
  expect(milestones(stale)).toEqual(["Hito: Acuerdo alcanzado (+25 XP)."]);
});

test("T84 un acuerdo desconocido se cobra una vez con el texto genérico", () => {
  const s = withFlags({ [`${AGREEMENT_FLAG_PREFIX}futuro:s9`]: 1 });
  expect(milestones(s)).toEqual(["Hito: Acuerdo alcanzado (+25 XP)."]);
  expect(milestones(s)).toEqual([]);
});

test("T84 la base común antes del Banhammer alcanza 350 XP", () => {
  const s = withFlags({ ...COMMON_BEFORE_BANHAMMER });
  expect(earnedXp(milestones(s))).toBeGreaterThanOrEqual(350);
});

test("T84 los recorridos antes del Banhammer superan 350 XP", () => {
  for (const flags of [OPEN_BEFORE_BANHAMMER, COPY_BEFORE_BANHAMMER]) {
    const s = withFlags(flags);
    expect(earnedXp(milestones(s))).toBeGreaterThanOrEqual(350);
  }
});

test("T84 los recorridos con exploración llegan a Lagvos con 750 XP o más", () => {
  const open = withFlags({
    ...OPEN_BEFORE_BANHAMMER,
    ...COMMON_BEFORE_LAGVOS,
    "lan-proof": 1,
    mystee: 1,
    "tactical-relay": 1,
  });
  expect(earnedXp(milestones(open))).toBeGreaterThanOrEqual(750);

  for (const extra of [{ ...COMMON_BEFORE_LAGVOS, repaired: 1, "nucleo-repaired": 1 }]) {
    const trace = withFlags({
      ...COPY_BEFORE_BANHAMMER,
      ...extra,
      "pista-mystee": 1,
      mystee: 1,
    });
    expect(earnedXp(milestones(trace))).toBeGreaterThanOrEqual(750);
  }

  const copy = withFlags({
    ...COPY_BEFORE_BANHAMMER,
    ...COMMON_BEFORE_LAGVOS,
    repaired: 1,
    "nucleo-repaired": 1,
  });
  expect(earnedXp(milestones(copy))).toBeGreaterThanOrEqual(750);
});

test("T84 todas las banderas de la tabla son únicas y tienen id de marcador propio", () => {
  const flags = new Set<string>();
  const ids = new Set<string>();
  for (const milestone of MILESTONES) {
    expect(milestone.xp).toBeGreaterThan(0);
    expect(flags.has(milestone.flag)).toBe(false);
    expect(ids.has(milestone.id)).toBe(false);
    flags.add(milestone.flag);
    ids.add(milestone.id);
  }
});
