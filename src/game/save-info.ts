import type { GameState } from "./state";

/** Short human-readable playtime for save slots (minutes:seconds). */
export function formatPlaytime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(total / 60);
  return `${m}:${String(total % 60).padStart(2, "0")}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Date and time shown next to a saved slot, in local time. */
export function formatSavedAt(timestamp: number | null): string | null {
  if (timestamp === null || !Number.isFinite(timestamp)) return null;
  const d = new Date(timestamp);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function savePointLabel(state: GameState): string {
  return `${state.map} (${state.x}, ${state.y})`;
}
