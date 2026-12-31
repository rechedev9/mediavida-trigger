import { blownKey, overloadKey } from "./server";
import { fanUsedFlag } from "./smoke";
import type { Device, Match } from "./types";

// Glifos de interfaz. Cada fila empieza en el mismo origen; el borde se
// calcula una vez para mantener el contorno incluso sobre fondos claros.
const ink: Record<string, string> = {
  k: "#101028",
  w: "#f8f0d8",
  y: "#f8c858",
  o: "#f88820",
  s: "#788098",
  b: "#384060",
  c: "#68e8e0",
  r: "#f85838",
};

function glyph(rows: string[]) {
  const pixels = new Map<number, string>();
  const left = Math.floor((16 - Math.max(...rows.map((r) => r.length))) / 2);
  const top = Math.floor((16 - rows.length) / 2);
  rows.forEach((row, y) => {
    row.split("").forEach((key, x) => {
      if (key === ".") return;
      const pos = (top + y) * 16 + left + x;
      for (const n of [pos - 16, pos + 16, pos - 1, pos + 1])
        if (!pixels.has(n)) pixels.set(n, "k");
      pixels.set(pos, key);
    });
  });
  return [...pixels].map(([pos, key]) => ({
    x: pos % 16,
    y: Math.floor(pos / 16),
    color: ink[key] ?? "#101028",
  }));
}

const plug = glyph([
  "..w..w..",
  "..y..y..",
  "..y..y..",
  "wwyyyyyy",
  ".yyyooo.",
  ".yyoooo.",
  "..oooo..",
  "...yy...",
  "...yy..w",
  "....yyyw",
]);
const unplugged = glyph([
  "..sss.....",
  ".swsswwww.",
  ".swss.....",
  "ssssb.....",
  ".ssbbwwww.",
  "..bbb.....",
  ".ss.......",
  ".ssssss...",
]);
const rack = [
  "wwsssssss",
  "wbbbbbbbs",
  "wkkkkykcs",
  "sssssssss",
  "wbbbbbbbs",
  "wkkkkykcs",
  "sssssssss",
  "wbbbbbbbs",
  "wkkkkykcs",
  "sssssssss",
];
const server = glyph(rack);
const cold = glyph([
  "sssssssss",
  "sbbbbbbbs",
  "skkkkkkks",
  "sssssssss",
  "sbbbbbbbs",
  "skkkkkkks",
  "sssssssss",
  ".bb...bb.",
]);
const hot = glyph([
  "....y....",
  ".r.yy..r.",
  ".royy.rr.",
  "roowyyoro",
  ...rack.slice(3).map((row) => row.replace("c", "r")),
]);
const broken = glyph([
  "s....s...",
  "ss..bb..s",
  "sbbsbb.ss",
  "skkkkbbbs",
  "sssssssss",
  "..bb...b.",
]);
const horn = [
  ".....w",
  "....wy",
  "..wwyy",
  "wyyoyo",
  "yyoyoo",
  "oooyoo",
  "..oyoo",
  "....oo",
  ".....o",
];
const speaker = glyph(
  horn.map(
    (row, i) =>
      row + ["...w", "....w", ".w...y", "..y..y", "..y..y", "..y..y", ".y...y", "....y", "...y"][i],
  ),
);
const muted = glyph(horn.map((row) => row.replace(/[yo]/g, "s")));
const blades = [
  "...www....",
  "...wcc....",
  "....cc..cw",
  "cc..cc.ccc",
  "wcccyyccc.",
  ".cccyycccw",
  "ccc.cc..cc",
  "wc..cc....",
  "....ccw...",
  "....www...",
];
const stand = ["....ss....", "..wsssss.."];
const fan = glyph([...blades, ...stand]);
const stopped = glyph([
  ".sss..sss.",
  "..ss..ss..",
  "...ssss...",
  "....ww....",
  "....ww....",
  "...ssss...",
  "..ss..ss..",
  ".sss..sss.",
  ...stand,
]);
const used = glyph([
  ...blades.map((row) => row.replace(/[cwy]/g, "s")),
  "....ss....",
  "..yyyyyy..",
  "..oooooo..",
]);
const drink = glyph([
  "......www",
  ".....ww..",
  "....ww...",
  "wwwwwwwww",
  ".wcccccs.",
  ".wyoooos.",
  ".wyoooos.",
  ".wyoooos.",
  "..wooos..",
  "..wooos..",
  "..wwsss..",
]);
const table = glyph([
  "..wwyyyyyyy.",
  ".wyyyyyyyyyo",
  "wwyyyyyyyyyo",
  "oooooooooooo",
  ".yo......oo.",
  ".yo......oo.",
  ".yo......oo.",
  ".oo......oo.",
]);

function appearance(m: Match, d: Device): [ReturnType<typeof glyph>, string] {
  switch (d.kind) {
    case "power":
      return d.on
        ? [plug, "Enchufe activo: cortar corriente"]
        : [unplugged, "Enchufe apagado: dar corriente"];
    case "server":
      if ((m.flags[blownKey(d.id)] ?? 0) > 0) return [broken, "Servidor calcinado: sin uso"];
      if ((m.flags[overloadKey(d.id)] ?? 0) > 0)
        return d.on
          ? [hot, "Servidor en sobrecarga: desactivar"]
          : [cold, "Servidor desactivado: sin uso"];
      return d.on ? [server, "Servidor activo: sobrecargar"] : [cold, "Servidor apagado: sin uso"];
    case "speaker":
      return d.on
        ? [speaker, "Altavoz listo: interrumpir carga"]
        : [muted, "Altavoz agotado: sin uso"];
    case "fan":
      if (!d.on) return [stopped, "Ventilador apagado: sin uso"];
      return m.flags[fanUsedFlag(d)] === m.round
        ? [used, "Ventilador usado: esperar ronda"]
        : [fan, "Ventilador activo: mover humo"];
    case "drink":
      return [drink, "Bebida llena: derramar"];
    case "table":
      return [table, "Mesa en pie: volcar"];
    default:
      throw new Error(`Dispositivo desconocido: ${d.id}`);
  }
}

export function deviceText(m: Match, d: Device) {
  return appearance(m, d)[1];
}

export function drawDevices(
  ctx: Pick<CanvasRenderingContext2D, "fillRect" | "fillStyle">,
  m: Match,
) {
  for (const d of m.devices) {
    const x = (d.x - m.board.left) * 16;
    const y = (d.y - m.board.top) * 16 + 32;
    for (const p of appearance(m, d)[0]) {
      ctx.fillStyle = p.color;
      ctx.fillRect(x + p.x, y + p.y, 1, 1);
    }
  }
}
