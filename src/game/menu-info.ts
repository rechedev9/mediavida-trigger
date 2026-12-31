import { WINDOW_THEMES } from "../engine/gfx";
import { MAX_LEVEL, xpToNext } from "./combat";
import { isDemoMode, type GameState } from "./state";
export { isDemoMode };

export type MenuMode =
  | "main"
  | "items"
  | "who"
  | "techs"
  | "status"
  | "order"
  | "options"
  | "titleConfirm";

export type MenuSettings = GameState["settings"];

/** Main rows keep the first six indices stable: pilots and tests rely on them. */
export const MAIN_LABELS = [
  "Objetos",
  "Técnicas",
  "Estado",
  "Formación",
  "Opciones",
  "Reanudar",
  "Título",
] as const;
export const MAIN_RESUME_INDEX = 5;
export const MAIN_TITLE_INDEX = 6;

const ZONES: Readonly<Record<string, string>> = {
  plaza: "Plaza",
  lan: "LAN",
  fin: "Fin",
  oro: "Oro",
  mafia: "Mafia",
  futuro: "Futuro",
  cueva: "Cueva",
  nucleo: "Núcleo",
};

function zoneName(mapId: string): string {
  return ZONES[mapId] ?? "Zona";
}

export function optionRows(settings: MenuSettings): { label: string; value: string }[] {
  return [
    { label: "Combate ATB", value: settings.battleMode === "wait" ? "Espera" : "Activo" },
    { label: "Ventana", value: WINDOW_THEMES[settings.windowTheme]?.name ?? "" },
    { label: "Música", value: `${Math.round(settings.music * 10)}/10` },
    { label: "Efectos", value: `${Math.round(settings.sfx * 10)}/10` },
    {
      label: "Movimiento",
      value: settings.reducedMotion ? "Reducido" : "Normal",
    },
  ];
}

/** Help text specific to the highlighted option row. */
export function optionHelp(index: number, settings: MenuSettings): string {
  if (index === 0) {
    return settings.battleMode === "wait"
      ? "ATB en Espera: el tiempo se para mientras eliges."
      : "ATB Activo: el tiempo sigue sin parar mientras eliges.";
  }
  if (index === 1) return "Ventana: cambia el marco y el color de los recuadros.";
  if (index === 2) return "Música: volumen de la banda sonora, de 0 a 10.";
  if (index === 3) return "Efectos: volumen de los sonidos, de 0 a 10.";
  return settings.reducedMotion
    ? "Movimiento reducido: sin sacudidas ni destellos fuertes."
    : "Movimiento normal: mantiene sacudidas y animaciones.";
}

/** Two short lines (<= 76 px each) for the status box key legend. */
export function keyLegend(mode: MenuMode): readonly [string, string] {
  if (mode === "items" || mode === "techs") return ["Flechas: elegir", "Z: usar X:atrás"];
  if (mode === "status") return ["Flechas: elegir", "Z/X: volver"];
  if (mode === "order") return ["Flechas: elegir", "Z: cambiar X:no"];
  if (mode === "options") return ["Flechas: valor", "Z: OK X: volver"];
  if (mode === "titleConfirm") return ["Flechas: elegir", "Z: sí X:no"];
  return ["Flechas: elegir", "Z: OK X: volver"];
}

/** Remaining XP for the first active member, or a max-level note. */
export function progressSummary(state: GameState): string {
  const id = state.order.find((key) => state.members[key] !== undefined);
  const member = id ? state.members[id] : undefined;
  if (!member) return "";
  if (member.level >= MAX_LEVEL) return "Nivel máximo";
  return `Próximo nivel: ${Math.max(0, xpToNext(member.level) - member.xp)} XP`;
}

export function zoneBanner(mapId: string, demo = isDemoMode()): string {
  return demo ? "Demo: LAN" : `Zona: ${zoneName(mapId)}`;
}

/** Footer lines inside the party panel when there is room (< 6 members). */
export function partyInfoLines(state: GameState, demo = isDemoMode()): string[] {
  const lines = [
    "Guardar: en las chinchetas.",
    demo ? "Demo: LAN · Ranura demo" : "Ranura: normal",
  ];
  const progress = progressSummary(state);
  if (progress) lines.push(progress);
  return lines;
}

export function titleExitBody(o: { demo: boolean; hasSave: boolean }): string {
  if (o.demo) return "Demo de la LAN. Se conserva la ranura demo. Se guarda en las chinchetas.";
  if (o.hasSave) return "Se conserva tu último guardado. Se guarda en las chinchetas.";
  return "Aún no hay partida guardada. Se guarda en las chinchetas.";
}
