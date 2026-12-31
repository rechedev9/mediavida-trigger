# Escalado del lienzo en pantallas estrechas y HiDPI

Corresponde a GitHub #40 (V39). La única pieza de producción modificada es
`src/engine/screen.ts`; la comparación se hace contra la escala CSS entera anterior.

## Opción elegida

`fitScreen(viewportW, viewportH, dpr)` calcula la **escala entera en píxeles físicos**:

```text
scale = max(1, floor(min(viewportW * dpr / 256, viewportH * dpr / 224)))
```

El lienzo sigue midiendo 256 × 224 px de dibujo y 256 × 224 px CSS de maquetación, pero
se presenta con `position: fixed`, origen en `0 0` y:

```text
transform: translate(left / dpr, top / dpr) scale(scale / dpr)
```

`left` y `top` son píxeles físicos enteros calculados con el viewport físico redondeado
(`round(viewport * dpr)`). Así cada píxel del juego ocupa exactamente `scale × scale`
píxeles físicos, también con densidades fraccionarias (125 %, 150 %, 175 %), y el origen
del lienzo cae en un píxel físico entero.

Se descartó aplicar solo `style.width`/`style.height` con la escala física: en Chromium
el layout cuantiza el ancho CSS a 1/64 px y, con DPR 3 o 125 %, la caja se rasteriza con
un píxel de más/menos o se coloca a medio píxel físico. `transform` evita ese redondeo y
mantiene bloques uniformes.

## Comparativa antes / después

Escena: pantalla de título (`TitleScene`, `t = 1`) dibujada de forma determinista sobre
el canvas de 256 × 224. Cada captura se toma en Chrome con Playwright (`deviceScaleFactor`
indicado) y se compara contra el canvas fuente (`fuentes/fuente-*.png`). «Uniforme» significa
que todos los píxeles del bloque de cada píxel fuente tienen el color esperado y la escala
es entera; «irregular» es una escala física fraccionaria (bloques de 3/4 o 4/5 px).

| Viewport CSS                              | DPR  | Antes: escala / lienzo físico | Después: escala / lienzo físico       |
| ----------------------------------------- | ---- | ----------------------------- | ------------------------------------- |
| 390 × 844                                 | 1    | 1× / 256 × 224 uniforme       | 1× / 256 × 224 uniforme (igual)       |
| 390 × 844                                 | 2    | 2× / 512 × 448 uniforme       | 3× / 768 × 672 uniforme (más grande)  |
| 390 × 844                                 | 3    | 3× / 768 × 672 uniforme       | 4× / 1024 × 896 uniforme (más grande) |
| 1366 × 768                                | 1    | 3× / 768 × 672 uniforme       | 3× / 768 × 672 uniforme (igual)       |
| 1366 × 768                                | 1.25 | 3,75× / 960 × 840 irregular   | 4× / 1024 × 896 uniforme              |
| 1366 × 768                                | 1.5  | 4,5× / 1152 × 1008 irregular  | 5× / 1280 × 1120 uniforme             |
| 1366 × 768                                | 2    | 6× / 1536 × 1344 uniforme     | 6× / 1536 × 1344 uniforme (igual)     |
| 1920 × 1080                               | 1    | 4× / 1024 × 896 uniforme      | 4× / 1024 × 896 uniforme (igual)      |
| 1920 × 1080                               | 1.25 | 5× / 1280 × 1120 uniforme     | 6× / 1536 × 1344 uniforme             |
| 1920 × 1080                               | 1.5  | 6× / 1536 × 1344 uniforme     | 7× / 1792 × 1568 uniforme             |
| 1920 × 1080                               | 2    | 8× / 2048 × 1792 uniforme     | 9× / 2304 × 2016 uniforme             |
| 1366 × 768 físico 125 % (1093 × 614 CSS)  | 1.25 | 2,5× / 640 × 560 irregular    | 3× / 768 × 672 uniforme               |
| 1366 × 768 físico 150 % (911 × 512 CSS)   | 1.5  | 3× / 768 × 672 uniforme       | 3× / 768 × 672 uniforme (igual)       |
| 1920 × 1080 físico 125 % (1536 × 864 CSS) | 1.25 | 3,75× / 960 × 840 irregular   | 4× / 1024 × 896 uniforme              |
| 1920 × 1080 físico 150 % (1280 × 720 CSS) | 1.5  | 4,5× / 1152 × 1008 irregular  | 4× / 1024 × 896 uniforme              |

Resultados medidos con `analyze.py` sobre las 15 capturas:

- Después: las 15 tienen escala entera (`scaleX === scaleY`), **0 píxeles discrepantes**
  respecto al canvas fuente, proporción exacta 256:224 (`8:7`), sin recorte y sin scroll
  (`scrollWidth/Height` igual al viewport).
- Antes: las escalas físicas fraccionarias (3,75×, 4,5×, 2,5×) producen una rejilla
  irregular; el vecino más próximo no añade colores, pero algunas columnas/filas miden
  3 y otras 4 px físicos. En DPR 1 la escala se conserva idéntica; donde la escala CSS
  ya era entera y cabía una escala física mayor, la nueva opción la aprovecha sin perder
  nitidez (por ejemplo 1920 × 1080 a DPR 1,5 pasa de 6× a 7×). En 1920 × 1080 físico al
  150 %, 4,5× irregular pasa a 4× uniforme (máximo entero que cabe en 1080 px de alto).

## Evidencia reproducible (fuera del repositorio)

Todo en `%TEMP%/opencode/v39/`:

- `repro.cjs`: levanta Vite aislado (`hmr: false`, puerto 0), abre Chrome con
  `playwright-core` y, para cada escenario, congela el bucle, dibuja la escena de título,
  captura el estado actual (`despues-*.png`) y después aplica la fórmula CSS anterior sobre
  el mismo canvas (`antes-*.png`). Guarda `metricas-antes.json`, `metricas-despues.json` y
  los canvas fuente en `fuentes/`.
- `analyze.py`: recorta el lienzo renderizado en cada captura, comprueba la escala física
  entera, compara todos los píxeles con el canvas fuente, revisa recortes, scroll y
  proporción, y genera `analisis.json` y las comparativas lado a lado
  `comparativa-390-dpr2.png`, `comparativa-390-dpr3.png`,
  `comparativa-1366-dpr1.25.png`, `comparativa-1366-dpr1.5.png`,
  `comparativa-1920-dpr1.5.png`, `comparativa-1920-fisico-125.png` y
  `comparativa-1920-fisico-150.png`.
- Capturas individuales: `capturas/antes-<escenario>.png` y
  `capturas/despues-<escenario>.png`.
- Prueba unitaria reproducible en el repo: `bun test tests/v39.test.ts` (tabla de
  escalas, proporción, encaje sin recorte, origen entero, densidades inválidas y
  conservación en DPR 1).
- Reproducción de la comparativa: `node "%TEMP%/opencode/v39/repro.cjs"` y
  `python "%TEMP%/opencode/v39/analyze.py"`.

## Sin comprobar

- Monitor físico real con escalado de Windows/GPU (125 %, 150 %, 175 %): la densidad se
  emula con `deviceScaleFactor` de Chrome; no se probó en hardware ni en Firefox/Safari.
- Zoom del navegador (por ejemplo 110 %) y cambio de densidad en caliente al mover la
  ventana entre monitores: el código escucha `resize` y `matchMedia(resolution)`, pero la
  evidencia cubre carga inicial con viewport y DPR fijos.
- Viewports con menos de 256 px físicos de ancho o 224 px de alto: el mínimo de la escala
  entera es 1× y se mantiene el comportamiento previo de mínimo no encajado.
