# Validación visual de la primera entrega (V43 · GitHub #44)

Fecha: 31/12/2026. Base: commit `60277ea` más los cambios locales sin commit de la versión **Rutas**.

Los recorridos usan entradas sintéticas, `FieldScene.update`, colisiones del mapa, combates ATB
y guiones del juego. En paralelo se renderizaron escenas preparadas con Chrome tras integrar
los recursos exportados por Aseprite. La comparación visual usa cámara y tiempo fijos.

## Matriz ruta × escena

Leyenda:

- **RL**: escena recorrida en una prueba real con entradas sintéticas, movimiento, colisiones,
  encuentros y combates reales. `v43` = `tests/v43.test.ts`; `mv-025` = `tests/mv-025.test.ts`.
- **—**: esa ruta no visita la escena en el recorrido.
- **Captura**: muestra de escenas preparadas de cada ruta a 256 × 224. No se grabó el recorrido completo.

| Ruta               | Plaza 2026 | LAN 2005  | Fin del Hilo | Edad de Oro 2011 | Mansión de Mafia | Foro automático 2036 | Cueva  | Núcleo    | Créditos  | Versión                  | Escala lógica | Resultado automático | Captura                      |
| ------------------ | ---------- | --------- | ------------ | ---------------- | ---------------- | -------------------- | ------ | --------- | --------- | ------------------------ | ------------- | -------------------- | ---------------------------- |
| Cerrada            | RL mv-025  | RL mv-025 | RL mv-025    | RL mv-025        | RL mv-025        | RL mv-025            | —      | RL mv-025 | RL mv-025 | local Rutas (sin commit) | 256 × 224     | PASA (4/4 mv-025)    | `lan-cerrado`                |
| Abierta sin firmas | RL v43     | RL v43    | RL v43       | RL v43           | RL v43           | RL v43               | RL v43 | RL v43    | RL v43    | local Rutas (sin commit) | 256 × 224     | PASA (v43)           | `futuro-norte-abierta`       |
| Abierta con firmas | RL v43     | RL v43    | RL v43       | RL v43           | RL v43           | RL v43               | RL v43 | RL v43    | RL v43    | local Rutas (sin commit) | 256 × 224     | PASA (v43)           | `futuro-norte-abierta-relay` |
| Copia              | RL v43     | RL v43    | RL v43       | RL v43           | RL v43           | RL v43               | RL v43 | RL v43    | RL v43    | local Rutas (sin commit) | 256 × 224     | PASA (v43)           | `oro-copia-puesto-x20`       |
| Investigación      | RL v43     | RL v43    | RL v43       | RL v43           | RL v43           | RL v43               | RL v43 | RL v43    | RL v43    | local Rutas (sin commit) | 256 × 224     | PASA (v43)           | `lan-pc07-cerca`             |

La columna de créditos indica que se alcanzó `EndingScene`. El test V43 comprueba el título
y la última línea de los créditos. La duración y la omisión de despedidas se prueban aparte.

## Resultados de los recorridos reales de `tests/v43.test.ts`

Cada caso arranca con partida nueva, recorre a pie los mapas, abre la vitrina, elige la ruta con
el cursor del diálogo, recluta al grupo, combate jefes y normales con ATB real, guarda y recarga,
y termina en `EndingScene`. Semilla fija `25`, persistencia simulada en memoria y compras en
El Fin del Hilo. En tres casos los personajes activos alcanzan el nivel 11 tras seis visitas
a la mansión. En la ruta abierta sin firmas, al recargar en el Núcleo, el piloto perdió contra
Lagvos a nivel 11. Con una séptima visita llegó al nivel 12 y ganó. No se modificó el equilibrio
del combate; esta diferencia merece una prueba manual.

| Caso v43                     | Decisiones y final                                                                                                                   | Jefes derrotados                          | Recarga / terminal                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| Abierta sin firmas           | Desconectar en terminal y luchar contra Lagvos → **Después del ruido**                                                               | Gran Troll, Banhammer, IA Suprema, Lagvos | Guardado en LAN, mansión y Núcleo; recarga en el Núcleo antes del final          |
| Abierta con firmas de Jastro | Pasar lista, firmas de Kaos y hda; rechazar oferta y luchar → **La quedada**; recargar y ceder cuenta → **Lagvos eterno**            | Gran Troll, Banhammer, IA Suprema, Lagvos | Recarga desde el guardado del Núcleo entre ambos desenlaces                      |
| Copia                        | Disquete de hda, reparación en LAN, `Yo me apunto` → **Renacimiento**; recargar y desconectar/luchar → **La última copia**           | Gran Troll, Banhammer, IA Suprema, Lagvos | Recarga tras la respuesta pacífica; terminal accesible sin activar antes al jefe |
| Investigación con Mystee     | Reclutar a Mystee, examinar PC 06 y luego PC 07, reparar; `Yo me apunto` → **Una silla más**; recargar y luchar → **La silla vacía** | Gran Troll, Banhammer, IA Suprema, Lagvos | Recarga tras el final pacífico; terminal validada antes de la lucha              |

Comprobaciones relacionadas dentro de esos recorridos:

- **Recarga y continuidad**: los guardados conservan ruta, piezas, banderas de reparación,
  registro y grupo; el guardado del Núcleo permite separar los dos desenlaces sin repetir el
  trayecto. Los guardados anteriores (antes de LAN, tras Gran Troll y en Núcleo) siguen cubiertos
  por `tests/mv-025.test.ts`.
- **Acceso a terminales**: se llega a pie desde la entrada del Núcleo y desde el guardado;
  desconectar o rechazar no termina la partida y permite volver a guardar o luchar. La trampilla
  sellada antes de reclutar a xBoSS muestra su aviso y no cambia de mapa.
- **Combate real**: ATB, daño, botín, XP y subidas de nivel son del juego; el piloto automático
  solo elige órdenes (curar, revivir, usar objetos comprados y atacar por debilidad).
- **Límite de las pruebas**: las entradas son sintéticas y no se dibuja el canvas; no se prueba
  teclado físico, audio, navegador real ni la legibilidad en gris de las capturas. Las pruebas
  `mv-026` y `mv-027` anteriores siguen siendo recorridos de guion con desplazamientos y victorias
  simulados; no se presentan como recorridos a pie.

## Evidencia reproducible

- `bun test tests/v43.test.ts`: **4 pruebas, PASA**; cubre abierta sin firmas,
  abierta con firmas (rechazo y cesión), copia e investigación, con sus finales y recargas.
- `bun test tests/mv-025.test.ts`: **4 pruebas, PASA**; cierre desde partida nueva y continuidad
  de los tres guardados heredados.
- `bun test tests/v43.test.ts tests/mv-025.test.ts tests/mv-026.test.ts tests/mv-027.test.ts`:
  **13 pruebas, PASA**.
- `bunx tsc --noEmit` y `bunx oxlint tests/v43.test.ts`: sin errores.
- Recorridos y aserciones: [tests/v43.test.ts](../tests/v43.test.ts).
- `node scripts/captura-temporal.mjs <directorio>` genera 46 PNG y un manifiesto con semilla,
  grupo, cámara, ruta y opción de movimiento. Se comprobó la identidad de los 47 archivos
  entre ejecuciones con los mismos recursos. Las comparativas locales están en
  `Documentos/Mediavida Trigger - revision/Visual`, fuera del repositorio.
- `Gris.png`: 12 vistas a escala nativa. Se distinguen los símbolos de los monitores y
  servidores, el candado, los puestos de la quedada y los avisos de combate sin depender del tono.
- `Secuencias.png`: muestras de tres secuencias preparadas de 60 fotogramas a 20 fps.
  Se comprobó que el rótulo deja libre la cabeza de Lagvos, que la presentación del combate
  se retira y que al regresar a la LAN sigue visible el estado del PC 07.

## Sin comprobar (pendiente)

- **Escalado real en pantalla**: se probaron resoluciones y densidades emuladas en Chrome.
  Falta verificar monitores físicos y cambios de pantalla con la partida abierta. Véase [escalado.md](escalado.md).
- **Equilibrio y dificultad**: los recorridos validan que las rutas son completables con una
  política de combate concreta, semilla fija y seis o siete visitas de nivelación; no certifican que el
  balance sea el deseado ni cubren todas las ramas opcionales o partidas de jugadores.
- **Partida manual**: quedan por valorar el ritmo de los diálogos, el audio y el manejo con teclado físico.
