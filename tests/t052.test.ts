import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PARTY } from "../src/data/party";
import { comboTechs, techDef } from "../src/data/techs";
import type { TechDef } from "../src/data/types";
import {
  auditTechCatalog,
  TECH_CATALOG,
  techCatalog,
  techRange,
  techRule,
  techUtility,
} from "../src/game/tactics/catalog";
import { distance } from "../src/game/tactics/types";

function mustTech(id: string): TechDef {
  const tech = techDef(id);
  if (!tech) throw new Error(`Falta la técnica ${id}`);
  return tech;
}

function sourceTechIds(): string[] {
  const source = readFileSync(new URL("../src/data/techs.ts", import.meta.url), "utf8");
  const start = source.indexOf("const SPECS");
  const end = source.indexOf("const TECHS");
  if (start < 0 || end < 0) throw new Error("No se encontró SPECS en src/data/techs.ts");
  const block = source.slice(start, end);
  return [...block.matchAll(/^ {2}(?:"([^"]+)"|([a-z][a-z0-9-]*)): \{\r?$/gm)].flatMap((m) => {
    const id = m[1] ?? m[2];
    return id ? [id] : [];
  });
}

const PARTY_IDS = PARTY.map((m) => m.id);

function allSourceTechs(): TechDef[] {
  return sourceTechIds().map(mustTech);
}

test("el catálogo cubre exactamente todas las técnicas de los datos, incluidas las de PARTY", () => {
  const ids = sourceTechIds();
  expect(ids.length).toBe(41);
  expect(new Set(ids).size).toBe(ids.length);
  const techs = ids.map(mustTech);
  expect(TECH_CATALOG.map((e) => e.id).toSorted()).toEqual(ids.toSorted());
  expect(auditTechCatalog(techs, PARTY_IDS)).toEqual([]);
  for (const member of PARTY) {
    for (const learned of member.techs) {
      const entry = techCatalog(learned.id);
      if (!entry) throw new Error(`Técnica de ${member.id} sin catalogar: ${learned.id}`);
      expect(entry.combo).toBe(false);
      expect(entry.users).toEqual([member.id]);
    }
  }
});

test("cada entrada reutiliza usuario, objetivo, elemento, coste y utilidad de TechDef", () => {
  for (const tech of allSourceTechs()) {
    const entry = techCatalog(tech.id);
    if (!entry) throw new Error(`Técnica sin entrada: ${tech.id}`);
    expect(entry.name).toBe(tech.name);
    expect(entry.kind).toBe(tech.kind);
    expect(entry.users).toEqual(tech.users);
    expect(entry.minLevel).toBe(tech.minLevel);
    expect(entry.range).toBe(techRange(tech));
    expect(entry.target).toBe(tech.target);
    expect(entry.element).toBe(tech.element);
    expect(entry.cost).toBe(tech.mp);
    expect(entry.power).toBe(tech.power);
    expect(entry.utility).toBe(techUtility(tech.kind));
    expect(entry.area).toBe(tech.target === "enemies" || tech.target === "allies");
    expect(entry.combo).toBe(tech.users.length > 1);
    expect(entry.note).toBe(techRule(tech.id)?.note ?? null);
    expect(techRule(tech.id)?.range).toBe(entry.range);
  }
  expect(techUtility("physical")).toBe("damage");
  expect(techUtility("magic")).toBe("damage");
  expect(techUtility("buff")).toBe("guard");
  expect(techUtility("heal")).toBe("heal");
  expect(techUtility("revive")).toBe("revive");
});

test("cada categoría táctica tiene un caso real con alcance comprobable", () => {
  const cases: {
    id: string;
    target: TechDef["target"];
    kind: TechDef["kind"];
    element: TechDef["element"];
    range: number;
    utility: ReturnType<typeof techUtility>;
    combo: boolean;
  }[] = [
    {
      id: "bump",
      target: "enemy",
      kind: "physical",
      element: null,
      range: 1,
      utility: "damage",
      combo: false,
    },
    {
      id: "rayo-quote",
      target: "enemy",
      kind: "magic",
      element: "rayo",
      range: 3,
      utility: "damage",
      combo: false,
    },
    {
      id: "spoiler",
      target: "enemy",
      kind: "magic",
      element: null,
      range: 4,
      utility: "damage",
      combo: false,
    },
    {
      id: "soldadura",
      target: "enemy",
      kind: "physical",
      element: "fuego",
      range: 1,
      utility: "damage",
      combo: false,
    },
    {
      id: "hilo-cortado",
      target: "enemies",
      kind: "physical",
      element: null,
      range: 1,
      utility: "damage",
      combo: false,
    },
    {
      id: "rafaga",
      target: "enemies",
      kind: "physical",
      element: null,
      range: 3,
      utility: "damage",
      combo: false,
    },
    {
      id: "chispazo",
      target: "enemies",
      kind: "magic",
      element: "rayo",
      range: 3,
      utility: "damage",
      combo: false,
    },
    {
      id: "desbaneo",
      target: "ally",
      kind: "revive",
      element: null,
      range: 3,
      utility: "revive",
      combo: false,
    },
    {
      id: "cafe-para-todos",
      target: "allies",
      kind: "heal",
      element: null,
      range: 3,
      utility: "heal",
      combo: false,
    },
    {
      id: "ahorro",
      target: "allies",
      kind: "buff",
      element: null,
      range: 3,
      utility: "guard",
      combo: false,
    },
    {
      id: "pasta-termica",
      target: "allies",
      kind: "buff",
      element: null,
      range: 3,
      utility: "guard",
      combo: false,
    },
  ];
  for (const c of cases) {
    const tech = mustTech(c.id);
    const entry = techCatalog(c.id);
    if (!entry) throw new Error(`Falta ${c.id}`);
    expect(techRange(tech)).toBe(c.range);
    expect(entry.range).toBe(c.range);
    expect(entry.target).toBe(c.target);
    expect(entry.kind).toBe(c.kind);
    expect(entry.element).toBe(c.element);
    expect(entry.utility).toBe(c.utility);
    expect(entry.combo).toBe(c.combo);
  }
  const utilities = new Set(TECH_CATALOG.map((e) => e.utility));
  expect(utilities).toEqual(new Set(["damage", "guard", "heal", "revive"]));
  const targets = new Set(TECH_CATALOG.map((e) => e.target));
  expect(targets).toEqual(new Set(["enemy", "enemies", "ally", "allies"]));
  const kinds = new Set(TECH_CATALOG.map((e) => e.kind));
  expect(kinds).toEqual(new Set(["physical", "magic", "heal", "revive", "buff"]));
  for (const entry of TECH_CATALOG) {
    expect(Number.isInteger(entry.range)).toBe(true);
    expect(entry.range).toBeGreaterThanOrEqual(1);
    expect(entry.range).toBeLessThanOrEqual(23);
  }
});

test("el alcance se mide en casillas y distingue cuerpo a cuerpo de rayo", () => {
  const origin = { x: 4, y: 4 };
  const bump = techRange(mustTech("bump"));
  const rayo = techRange(mustTech("rayo-quote"));
  const beside = { x: 5, y: 4 };
  const twoAway = { x: 6, y: 4 };
  const threeAway = { x: 7, y: 4 };
  const fourAway = { x: 8, y: 4 };
  expect(distance(origin, beside)).toBe(1);
  expect(distance(origin, beside) <= bump).toBe(true);
  expect(distance(origin, twoAway) <= bump).toBe(false);
  expect(bump).toBe(1);
  expect(distance(origin, threeAway) <= rayo).toBe(true);
  expect(distance(origin, fourAway) <= rayo).toBe(false);
  expect(rayo).toBe(3);
});

test("todos los combos están catalogados con usuarios válidos, coste y nivel", () => {
  const combos = comboTechs();
  expect(combos.length).toBe(12);
  for (const tech of combos) {
    const entry = techCatalog(tech.id);
    if (!entry) throw new Error(`Combo sin catalogar: ${tech.id}`);
    expect(entry.combo).toBe(true);
    expect(entry.users).toEqual(tech.users);
    expect(entry.users.length).toBeGreaterThanOrEqual(2);
    expect(entry.users.length).toBeLessThanOrEqual(3);
    expect(new Set(entry.users).size).toBe(entry.users.length);
    for (const user of entry.users) {
      expect(PARTY_IDS).toContain(user);
    }
    expect(entry.minLevel).toBe(tech.minLevel);
    expect(entry.cost).toBe(tech.mp);
    expect(entry.range).toBeGreaterThanOrEqual(1);
  }
  expect(techCatalog("hucha-electrica")).toMatchObject({
    users: ["novato", "tute07011988"],
    minLevel: 3,
    range: 2,
    target: "enemy",
    element: "rayo",
    cost: 3,
    utility: "damage",
    combo: true,
    area: false,
  });
  expect(techCatalog("cafe-con-hielo")).toMatchObject({
    users: ["stiles", "don_verde"],
    minLevel: 5,
    range: 4,
    target: "allies",
    cost: 5,
    utility: "heal",
    combo: true,
    area: true,
  });
  expect(techCatalog("rescate")).toMatchObject({
    users: ["don_verde", "tute07011988"],
    minLevel: 6,
    range: 4,
    target: "allies",
    cost: 8,
    utility: "revive",
    combo: true,
    area: true,
  });
  expect(techCatalog("camping")).toMatchObject({
    users: ["mystee", "tute07011988"],
    minLevel: 5,
    range: 5,
    target: "enemy",
    cost: 4,
    utility: "damage",
    combo: true,
    area: false,
  });
  expect(techCatalog("delta-mv")).toMatchObject({
    users: ["novato", "stiles", "tute07011988"],
    minLevel: 8,
    range: 5,
    target: "enemies",
    element: "rayo",
    cost: 8,
    utility: "damage",
    combo: true,
    area: true,
  });
  expect(techCatalog("lan-party")).toMatchObject({
    users: ["mystee", "cryoned", "novato"],
    minLevel: 8,
    range: 5,
    target: "enemies",
    element: "fuego",
    cost: 8,
    combo: true,
    area: true,
  });
  expect(techCatalog("fin-del-hilo")).toMatchObject({
    users: ["novato", "xboss", "stiles"],
    minLevel: 10,
    range: 5,
    target: "enemies",
    element: "sombra",
    cost: 10,
    combo: true,
    area: true,
  });
});

test("las excepciones tácticas están documentadas en el catálogo", () => {
  const exceptions = [
    "spoiler",
    "soldadura",
    "headshot",
    "awp",
    "rafaga",
    "ace",
    "camping",
    "hucha-electrica",
    "ahorro",
    "pasta-termica",
    "desbaneo",
    "rescate",
    "delta-mv",
    "lan-party",
    "fin-del-hilo",
  ];
  for (const id of exceptions) {
    const entry = techCatalog(id);
    if (!entry) throw new Error(`Falta ${id}`);
    expect(entry.note).not.toBeNull();
    expect(entry.note?.length ?? 0).toBeGreaterThan(0);
  }
  expect(techCatalog("spoiler")?.note).toContain("sin elemento");
  expect(techCatalog("rescate")?.utility).toBe("revive");
  expect(techCatalog("rescate")?.area).toBe(true);
  expect(techCatalog("desbaneo")?.area).toBe(false);
});

test("la auditoría detecta técnicas sin regla táctica o sin usuario válido", () => {
  const base = mustTech("bump");
  const noRule: TechDef = { ...base, id: "tecnica-sin-regla" };
  const missing = auditTechCatalog([...allSourceTechs(), noRule], PARTY_IDS);
  expect(missing).toContainEqual({ kind: "missing-rule", tech: "tecnica-sin-regla" });

  const unknownUser: TechDef = {
    ...base,
    users: ["novato", "fantasma"],
  };
  const invalid = auditTechCatalog(
    allSourceTechs().map((t) => (t.id === "bump" ? unknownUser : t)),
    PARTY_IDS,
  );
  expect(invalid).toEqual([{ kind: "invalid-user", tech: "bump", user: "fantasma" }]);

  const noUser: TechDef = { ...base, users: [] };
  const empty = auditTechCatalog(
    allSourceTechs().map((t) => (t.id === "bump" ? noUser : t)),
    PARTY_IDS,
  );
  expect(empty).toEqual([{ kind: "no-users", tech: "bump" }]);

  const repeated: TechDef = { ...base, users: ["novato", "novato"] };
  const duplicated = auditTechCatalog(
    allSourceTechs().map((t) => (t.id === "bump" ? repeated : t)),
    PARTY_IDS,
  );
  expect(duplicated).toEqual([{ kind: "duplicate-user", tech: "bump", user: "novato" }]);

  const orphans = auditTechCatalog([], PARTY_IDS);
  expect(orphans.length).toBe(TECH_CATALOG.length);
  expect(orphans.every((issue) => issue.kind === "orphan-rule")).toBe(true);
});

test("una técnica ajena al catálogo usa alcance conservador y queda marcada", () => {
  const base = mustTech("rayo-quote");
  const physical: TechDef = { ...base, id: "nueva-fisica", kind: "physical", target: "enemy" };
  const magicArea: TechDef = { ...base, id: "nueva-magia", kind: "magic", target: "enemies" };
  const support: TechDef = { ...base, id: "nuevo-apoyo", kind: "heal", target: "allies" };
  expect(techRange(physical)).toBe(1);
  expect(techRange(magicArea)).toBe(3);
  expect(techRange(support)).toBe(3);
  expect(techRule("nueva-fisica")).toBeNull();
  expect(techCatalog("nueva-fisica")).toBeNull();
  expect(auditTechCatalog([physical], PARTY_IDS)).toContainEqual({
    kind: "missing-rule",
    tech: "nueva-fisica",
  });
});
