import type { FacePart } from "../types";

// Keep the moustache and headset (accessory layer) intact.
export const tuteDoubt: readonly FacePart[] = [
  { at: [10, 14], grid: ["..ooo....1111", "oo111....1111"] },
  { at: [11, 16], grid: ["1111111ooooo", "ooow1111ooww", "ooww1111ooww", "oo1111111111"] },
  { at: [13, 23], grid: ["..oo..", "oo..oo"] },
];

export const mysteeFarewell: readonly FacePart[] = [
  { at: [11, 16], grid: ["111111111111", "1oo111111oo1", "o11o1111o11o", "111111111111"] },
  { at: [12, 22], grid: ["1111111o", "111111o1", "11oooo11"] },
];
