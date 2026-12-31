import type { Stats } from "../../data/types";

export type Cell = { x: number; y: number };
export type Board = {
  left: number;
  top: number;
  width: number;
  height: number;
  terrain: (p: Cell) => "floor" | "wall" | "table" | "stage";
};
export type Unit = Cell & {
  key: string;
  id: string;
  side: "party" | "enemy";
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  stats: Stats;
  steps: number;
  action: boolean;
  bonus: boolean;
  reaction: boolean;
  reserved: boolean;
};
export type Device = Cell & {
  id: string;
  kind: "power" | "server" | "fan" | "speaker" | "drink" | "table";
  on: boolean;
};
export type Intent = {
  actor: string;
  name: string;
  target: string | null;
  cells: Cell[];
  damage: number;
};
export type Match = {
  board: Board;
  units: Unit[];
  devices: Device[];
  intents: Intent[];
  round: number;
  order: string[];
  log: string[];
  flags: Record<string, number>;
};
export type Order = {
  label: string;
  hint: string;
  /** Solo para la vista previa; la ejecución siempre vuelve a validar el alcance. */
  from?: (cell: Cell) => boolean;
  combo?: boolean;
  future?: boolean;
  submenu?: boolean;
  disabled?: boolean;
  focus?: Cell;
  danger?: Cell[];
  apply: () => boolean;
};
export function same(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}
export function distance(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}
