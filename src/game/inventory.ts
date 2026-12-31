import type { GameState } from "./state";

// Los guiones pueden modificar el inventario sin inicializar el registro de mapas.
export function addItem(s: GameState, id: string, n = 1): void {
  const next = (s.items[id] ?? 0) + n;
  if (next <= 0) delete s.items[id];
  else s.items[id] = Math.min(99, next);
}
