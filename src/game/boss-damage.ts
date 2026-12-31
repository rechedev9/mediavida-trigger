import { getSheet, loadSheet } from "../engine/assets";

const bosses = new Set([
  "enemies/gran-troll",
  "enemies/gran-troll-tactical",
  "enemies/banhammer",
  "enemies/ia-suprema",
  "enemies/lagvos",
]);

if (typeof Image !== "undefined") {
  for (const id of bosses) void loadSheet(`${id}-damaged`).catch(() => null);
}

/** Desgaste visual por debajo de la mitad de PV. Sin memoria entre combates ni dependencia de la intención. */
export function bossSheet(base: string, unit: { hp: number; maxHp: number }): string {
  if (!bosses.has(base) || !(unit.hp > 0 && unit.hp < unit.maxHp / 2)) return base;
  const variant = `${base}-damaged`;
  // Sin el JSON de Aseprite, la imagen completa se interpreta como una sola celda.
  return getSheet(variant)?.tags.has("idle") ? variant : base;
}
