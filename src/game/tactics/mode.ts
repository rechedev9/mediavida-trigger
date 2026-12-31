import type { Encounter } from "../script-api";

/**
 * La campaña completa también incluye la demo de la LAN.
 * Lee la URL en cada llamada y no depende de `window` ni del estado guardado.
 */
export function tacticalEnabled(): boolean {
  try {
    const loc = globalThis.location;
    if (typeof loc?.search !== "string") return false;
    const mode = new URLSearchParams(loc.search).get("tactics");
    return mode === "1" || mode === "all";
  } catch {
    return false;
  }
}

/** Solo el combate del Gran Troll en la LAN usa la capa táctica, y solo si está activa. */
export function isTacticalEncounter(map: string, encounter: Encounter): boolean {
  return tacticalEnabled() && map === "lan" && encounter.enemies.includes("gran-troll");
}
