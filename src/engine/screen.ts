export const SCREEN_W = 256;
export const SCREEN_H = 224;

export type Screen = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
};

export type ScreenFit = {
  cssWidth: number;
  cssHeight: number;
  /** Escala entera en píxeles físicos del dispositivo. */
  scale: number;
  /** Densidad aplicada; siempre finita y positiva. */
  dpr: number;
  /** Origen horizontal en píxeles físicos enteros. */
  left: number;
  /** Origen vertical en píxeles físicos enteros. */
  top: number;
};

/** Ajusta el lienzo con un número entero de píxeles físicos por píxel del juego. */
export function fitScreen(viewportW: number, viewportH: number, dpr = 1): ScreenFit {
  const density = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const scale = Math.max(
    1,
    Math.floor(Math.min((viewportW * density) / SCREEN_W, (viewportH * density) / SCREEN_H)),
  );
  const viewW = Math.round(viewportW * density);
  const viewH = Math.round(viewportH * density);
  return {
    cssWidth: (SCREEN_W * scale) / density,
    cssHeight: (SCREEN_H * scale) / density,
    scale,
    dpr: density,
    left: Math.max(0, Math.floor((viewW - SCREEN_W * scale) / 2)),
    top: Math.max(0, Math.floor((viewH - SCREEN_H * scale) / 2)),
  };
}

export function createScreen(host: HTMLElement): Screen {
  const canvas = document.createElement("canvas");
  canvas.width = SCREEN_W;
  canvas.height = SCREEN_H;
  canvas.className = "screen";
  host.append(canvas);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D no disponible");
  ctx.imageSmoothingEnabled = false;
  // El lienzo conserva 256 × 224 px CSS de maquetación y se amplía con transform:
  // así el compositor rasteriza exactamente `scale` píxeles físicos por píxel de juego,
  // también con densidades fraccionarias (125 %, 150 %), sin redondeos de layout.
  // La traslación sitúa su origen en un píxel físico entero para no muestrear a medias.
  canvas.style.position = "fixed";
  canvas.style.left = "0";
  canvas.style.top = "0";
  canvas.style.width = `${SCREEN_W}px`;
  canvas.style.height = `${SCREEN_H}px`;
  canvas.style.transformOrigin = "0 0";
  const fit = (): void => {
    const { scale, dpr, left, top } = fitScreen(innerWidth, innerHeight, devicePixelRatio);
    canvas.style.transform = `translate(${left / dpr}px, ${top / dpr}px) scale(${scale / dpr})`;
  };
  let densityQuery: MediaQueryList | null = null;
  const watchDensity = (): void => {
    densityQuery?.removeEventListener("change", onDensityChange);
    if (typeof matchMedia !== "function") return;
    densityQuery = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    densityQuery.addEventListener("change", onDensityChange);
  };
  const onDensityChange = (): void => {
    fit();
    watchDensity();
  };
  addEventListener("resize", fit);
  watchDensity();
  fit();
  return { canvas, ctx };
}
