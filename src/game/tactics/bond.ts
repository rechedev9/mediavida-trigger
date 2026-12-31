import type { ScriptApi } from "../script-api";
import type { Match } from "./types";

/** Bandera de partida y de combate que desbloquea la protección compartida frente al fuego. */
export const FIRE_SHIELD_FLAG = "fire-shield";

/** Reducción máxima del daño de fuego cuando la protección está desbloqueada. */
export const FIRE_SHIELD_MAX = 0.3;

/**
 * Escena breve en la entrada de la mansión: Don_Verde y Cryoned acuerdan cubrirse
 * frente al fuego. Es idempotente: con la bandera ya activa no repite la escena.
 * La bandera se marca antes de hablar para que saltar o interrumpir la escena no
 * bloquee el desbloqueo; cargar una partida anterior sin la bandera la concede de nuevo.
 */
export async function bond(api: ScriptApi): Promise<void> {
  if (api.flag(FIRE_SHIELD_FLAG) > 0) return;
  api.setFlag(FIRE_SHIELD_FLAG);
  await api.say(
    "don_verde@preocupacion",
    "Cryoned, tu overclock calienta hasta la madera de la mansión. Si arde, nos quedamos sin salida.",
  );
  await api.say(
    "cryoned",
    "Tranquilo. Tú enfrías el marco y yo sello la chispa. Cubre mi espalda y te cubro la mía.",
  );
  await api.say(
    "don_verde@alegria",
    "Hecho. Mientras nos cubramos el uno al otro, el fuego nos hará menos daño.",
  );
  await api.say(
    null,
    "Don_Verde y Cryoned han desbloqueado una protección compartida contra el fuego: reducirá el daño ígneo en una pelea posterior.",
  );
}

/**
 * Reducción pasiva (0..0.3) del daño de fuego según la protección compartida.
 * Solo lee `m.flags`; no muta ni consulta azar.
 */
export function fireShield(m: Match): number {
  const value = m.flags[FIRE_SHIELD_FLAG];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(FIRE_SHIELD_MAX, Math.max(0, FIRE_SHIELD_MAX * Math.min(1, value)));
}
