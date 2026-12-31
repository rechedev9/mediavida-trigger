// Salón de 20 × 16 casillas. Todas las medidas son píxeles de mundo.
type Paint = (color: string, x: number, y: number, w: number, h: number) => void;
const ink = "#201828",
  wood = "#583038",
  brass = "#b87848",
  gold = "#e8b868",
  paper = "#f8f0d8";

function floor(p: Paint) {
  // Tarima a matajunta. Reservar los dos cofres y el punto de guardado,
  // que FieldScene ya ha dibujado antes de esta capa.
  const boards = ["#603838", "#683838", "#704038", "#603038", "#583038"];
  for (let row = 0; row < 26; row++) {
    const y = 32 + 8 * row;
    const start = y >= 208 && y < 224 ? 32 : 16;
    const end = y < 48 ? 288 : 304;
    for (let x = start; x < end;) {
      if (x === 208 && start === 32) {
        x += 16;
        continue;
      }
      const joint = x === start ? 12 + ((row * 17) % 36) : 48;
      const w = Math.min(joint, (start === 32 && x < 208 ? 208 : end) - x);
      p("#382030", x, y, w, 8);
      const n = (x + row * 13) % 5;
      p(boards[n] ?? wood, x, y, w - 1, 7);
      p("#904838", x, y, Math.min(w - 1, 9 + n * 5), 1);
      if (w > 24) p(wood, x + 7 + n, y + 3, 6 + n, 1);
      x += w;
    }
  }
  for (const x of [16, 288]) p("#18103060", x, 48, 16, 160);
  p("#18102868", 32, 32, 256, 7);
  for (const x of [32, 256])
    for (const y of [80, 160]) {
      p("#18081880", x - 2, y + 2, 37, 33);
      p("#18081860", x + 2, y + 35, 34, 2);
      p(ink, x, y, 32, 32);
      p("#985030", x + 1, y + 1, 30, 30);
      p(brass, x + 1, y + 1, 30, 2);
      p("#382038", x + 3, y + 3, 26, 24);
      p("#304048", x + 4, y + 4, 24, 22);
      p(wood, x + 1, y + 29, 30, 2);
    }
}

function runner(p: Paint) {
  // El tapiz sigue el estrechamiento de las filas 13 y 14 del mapa.
  for (const [x, y, w, h] of [
    [112, 48, 96, 160],
    [128, 208, 64, 16],
    [144, 224, 32, 16],
  ] as const) {
    p(ink, x - 1, y, w + 2, h);
    p("#581830", x + 1, y, w - 2, h);
    p("#882038", x + 8, y, w - 16, h);
    for (const a of [x + 2, x + w - 7]) {
      p(brass, a, y, 1, h);
      p(brass, a + 4, y, 1, h);
      for (let b = y + 4; b < y + h; b += 12) {
        p(gold, a + 2, b, 1, 3);
        p(brass, a + 1, b + 1, 3, 1);
      }
    }
  }
  for (const [x, y, w] of [
    [113, 49, 94],
    [113, 206, 16],
    [191, 206, 16],
    [129, 222, 16],
    [175, 222, 16],
  ] as const)
    p(brass, x, y, w, 1);
  for (const y of [84, 156]) {
    for (let i = 0; i < 16; i++) {
      const d = 2 * i;
      for (const s of [-1, 1]) {
        const x = 159 + d * s;
        p("#681830", x, y - 30 + d, 3, 3);
        p("#681830", x, y + 30 - d, 3, 3);
        if (i % 4 === 0) {
          p("#a84038", x, y - 29 + d, 2, 1);
          p("#a84038", x, y + 31 - d, 2, 1);
        }
      }
    }
    // Balanzas bordadas.
    p(brass, 159, y - 10, 2, 20);
    p(brass, 147, y - 6, 26, 1);
    p(brass, 154, y + 9, 12, 2);
    p(gold, 158, y - 9, 4, 3);
    for (const x of [149, 170]) {
      for (let i = 0; i < 4; i++) {
        p(brass, x - i, y - 5 + i * 2, 1, 2);
        p(brass, x + i, y - 5 + i * 2, 1, 2);
      }
      p(brass, x - 5, y + 3, 11, 1);
      p(brass, x - 4, y + 4, 9, 1);
      p(gold, x - 2, y + 5, 5, 1);
    }
  }
}

function gallery(p: Paint) {
  p(ink, 0, 0, 320, 32);
  p(wood, 1, 2, 318, 27);
  p(brass, 0, 1, 320, 1);
  for (const x of [16, 176, 208, 272]) {
    p(ink, x, 4, 32, 27);
    for (const y of [14, 26]) {
      for (let i = 0; i < 9; i++) {
        const h = 5 + ((i * 3 + x + y) % 5);
        const a = x + 2 + i * 3;
        p(
          ["#883038", "#386068", "#906040", "#604058"][(i + y + x / 16) % 4] ?? wood,
          a,
          y - h,
          i === 8 ? 4 : 2,
          h,
        );
        if (i % 3 !== 1) p(brass, a, y - h + 2, 2, 1);
      }
      p(brass, x, y, 32, 1);
      p(wood, x, y + 1, 32, 2);
    }
  }
  for (const x of [54, 246]) {
    p(ink, x - 1, 3, 22, 26);
    p(brass, x, 4, 20, 23);
    p(gold, x, 4, 19, 1);
    p("#383048", x + 2, 6, 16, 19);
    const a = x === 54 ? 1 : -1;
    p(ink, x + 5, 9, 10, 10);
    p(ink, x + 7, 8, 6, 2);
    p("#986050", x + 8 + a * 3, 11, 4, 6);
    p(brass, x + 8 + a * 5, 14, 2, 1);
    p(ink, x + 4, 20, 12, 5);
    p(ink, x + 6, 18, 8, 2);
    p(gold, x + 9 + a * 2, 19, 2, 3);
    if (a === 1) p(ink, x + 3, 11, 15, 2);
    else p("#b88868", x + 5, 8, 8, 4);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const width = i < 10 ? 22 - i : 10 + i - 10;
      const x = side < 0 ? 80 : 176 - width;
      p("#501830", x, i * 2, width, 2);
      for (let j = 0; j < 3; j++) {
        const a = x + Math.floor((j * width) / 3);
        p("#982038", a, i * 2, 3, 2);
        p("#c04038", a, i * 2, 1, 2);
      }
      if (i === 10) p(gold, x, i * 2, width, 2);
    }
  }
}

function hearth(p: Paint, frame: number) {
  p(ink, 105, 6, 46, 26);
  p("#885050", 107, 8, 42, 22);
  p(brass, 104, 5, 48, 3);
  p(gold, 104, 5, 48, 1);
  p(ink, 113, 13, 30, 17);
  p(ink, 116, 11, 24, 2);
  for (const x of [108, 144]) {
    p(brass, x, 11, 3, 17);
    p(gold, x, 12, 1, 13);
    p(gold, x - 1, 10, 5, 2);
  }
  for (let i = 0; i < 7; i++) {
    const x = 114 + 4 * i;
    const h = ([5, 9, 7, 13, 8, 10, 6][i] ?? 5) + ((frame + i) % 3);
    p("#b83820", x, 28 - h, 4, h);
    p("#f88820", x + 1, 29 - h, 2, h - 1);
    p(gold, x, 23 + (i % 2), 4, 5 - (i % 2));
    p(paper, x + 1, 26 - (i % 3), 2, 2 + (i % 3));
  }
  p(wood, 115, 28, 26, 2);
  p(brass, 104, 30, 48, 2);
  for (let i = 0; i < 6; i++) p("#f8882028", 87 + i * 5, 32, 82 - i * 10, 33 - i * 5);
}

function lamp(p: Paint, x: number, y: number, cleared: boolean) {
  if (!cleared) {
    for (let i = 0; i < 6; i++) {
      const r = y === 136 ? 40 - i * 5 : 24 - i * 3;
      const top = Math.max(32, y - 17 + i * 2);
      const bottom = y + 21 - i * 2;
      p("#f8882018", x - r, top + 3, 2 * r, bottom - top - 6);
      p("#f8882018", x - r + 8, top, 2 * r - 16, 3);
      p("#f8882018", x - r + 8, bottom - 3, 2 * r - 16, 3);
    }
  }
  p(ink, x - 6, y + 4, 12, 3);
  p(brass, x - 4, y + 4, 8, 1);
  p(ink, x - 2, y - 4, 4, 9);
  p(gold, x - 1, y - 4, 1, 8);
  p(ink, x - 5, y - 7, 10, 4);
  p(ink, x - 7, y - 4, 14, 5);
  p(cleared ? wood : gold, x - 4, y - 6, 8, 3);
  p(cleared ? "#885050" : paper, x - 6, y - 3, 12, 3);
  p(brass, x - 6, y, 12, 1);
}

export function mansion(p: Paint, cleared: boolean, frame: number) {
  floor(p);
  runner(p);
  gallery(p);
  hearth(p, frame);
  // Luz rasante sobre el paño del voto (después, sobre la vitrina).
  for (let i = 0; i < 5; i++) {
    p("#f8b05018", 24 + i * 4, 153 + i * 2, 64 - i * 8, 45 - i * 4);
  }
  for (const x of [56, 264]) for (const y of [40, 136, 216]) lamp(p, x, y, cleared);
  // Umbral iluminado, con peldaños y punta hacia el sur.
  p(ink, 142, 240, 36, 16);
  for (const x of [143, 174]) p(gold, x, 240, 3, 16);
  for (let i = 0; i < 3; i++) p(brass, 147, 243 + i * 5, 26, 1);
  p(ink, 153, 240, 14, 14);
  p(paper, 158, 241, 4, 7);
  for (let i = 0; i < 6; i++) p(paper, 154 + i, 247 + i, 12 - i * 2, 1);
}

export function ballots(p: Paint, x: number, y: number) {
  for (const [a, b] of [
    [x + 2, y + 1],
    [x + 7, y + 4],
  ] as const) {
    p(ink, a - 1, b - 1, 10, 12);
    p(paper, a, b, 8, 10);
    p(wood, a + 1, b + 1, 6, 1);
    for (let i = 0; i < 4; i++) {
      p(ink, a + 2 + i, b + 4 + i, 1, 1);
      p(ink, a + 5 - i, b + 4 + i, 1, 1);
    }
  }
}
