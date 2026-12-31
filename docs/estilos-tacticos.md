# Validar la progresión con estilos de juego distintos (#144 · T90)

**Fecha:** 31/12/2026. **Estado:** simulación determinista de recompensas y diálogo; datos humanos
pendientes. No se ha aplicado ningún ajuste de balance y no se modifica `src/`, el ATB ni las
partidas guardadas. Solo se añaden `tests/t090.test.ts` y este documento.

## Qué se compara

Tres estilos sobre las cuatro rutas de la decisión de 2005:

- **Explorador:** habla con los NPC relevantes, lee el registro de la LAN y las papeletas, recluta a
  Mystee, completa la lista de Jastro en la ruta abierta, resuelve una vez cada encuentro opcional
  de los mapas visitados, combate a los jefes y usa la salida pacífica de la terminal cuando existe
  (copia e investigación). No repite encuentros para subir de nivel.
- **Negociador:** consigue las pruebas y prueba los acuerdos antes de pelear: `bargain` en `lan:s3`,
  `witness` con el Gran Troll, `trial` con Banhammer, `logic` con la IA Suprema y el repetidor de
  los CRT en la ruta abierta. Evita los encuentros opcionales y acepta la respuesta pacífica de la
  terminal en copia e investigación.
- **Directo:** recorre lo mínimo para avanzar; no coge pruebas opcionales, no completa la lista de
  Jastro, no usa la terminal y combate a todos los jefes. Solo recluta a Mystee en investigación
  (la opción de ruta lo exige) y consigue el registro de hda en copia e investigación (la reparación
  lo exige).

La simulación parte de `newGame()` con Novato, STILES y tute07011988 en el grupo. Ejecuta los
guiones reales de `src/data/timeline.ts` y de los mapas (`lan`, `oro`, `mafia`, `futuro`, `cueva`,
`nucleo`) con `?tactics=all`, y aplica `reward()` de `src/game/tactics/rewards.ts` para cada
encuentro. Los encuentros de `futuro` se leen de `campaignMap(mapDef("futuro"), state)` para
respetar los filtros de ruta, reparación y repetidor. `Math.random` se fija en `0,99` solo para
hacer deterministas las botas; no interviene en el nivel ni en el karma.

**Qué no simula:** movimiento, colisiones, tablero, ATB, tiempo real, daño, curación, objetos,
cofres, tienda, compras ni muertes. No es una partida recorrida ni una medición de dificultad. El
ATB sigue intacto y su progresión (`BattleScene.victory`) no pasa por `reward()`; este documento
mide la capa táctica de recompensas y diálogo.

## Nivel activo por ruta y estilo

Nivel de los tres miembros activos calculado por `gainXp` a través de `reward()`:

| Estilo     | closed | open | copy | trace |
| ---------- | -----: | ---: | ---: | ----: |
| Explorador |      8 |   12 |   12 |    12 |
| Negociador |      6 |    8 |    8 |     8 |
| Directo    |      5 |    8 |    8 |     8 |

## Resultados por ruta y estilo

`XP ganada` y `karma final` (incluye los 50 iniciales) salen de `reward()`. `Combates` cuenta
encuentros resueltos con `win`; `Acuerdos` cuenta `deal`/`paid` (incluido `lan:s3`); la salida
pacífica de la terminal no es un encuentro. `Reentradas` son visitas adicionales al mismo mapa en
el recorrido simulado (no repeticiones de encuentro). `Final` indica si la resolución modelada fue
paz en la terminal o combate.

| Ruta   | Estilo     | Nivel | XP ganada | Karma final | Combates | Acuerdos | Final   | Reentradas |
| ------ | ---------- | ----: | --------: | ----------: | -------: | -------: | ------- | ---------: |
| closed | Explorador |     8 |      1185 |         831 |       17 |        0 | combate |          1 |
| closed | Negociador |     6 |       455 |         373 |        1 |        3 | combate |          1 |
| closed | Directo    |     5 |       420 |         350 |        3 |        0 | combate |          1 |
| open   | Explorador |    12 |      2423 |        1553 |       23 |        0 | combate |          1 |
| open   | Negociador |     8 |      1155 |         773 |        1 |        4 | combate |          1 |
| open   | Directo    |     8 |      1147 |         768 |        5 |        0 | combate |          1 |
| copy   | Explorador |    12 |      2460 |        1573 |       22 |        0 | paz     |          3 |
| copy   | Negociador |     8 |      1155 |         773 |        0 |        4 | paz     |          3 |
| copy   | Directo    |     8 |      1120 |         750 |        4 |        0 | combate |          3 |
| trace  | Explorador |    12 |      2460 |        1573 |       22 |        0 | paz     |          3 |
| trace  | Negociador |     8 |      1155 |         773 |        0 |        4 | paz     |          3 |
| trace  | Directo    |     8 |      1120 |         750 |        4 |        0 | combate |          3 |

**Recargas de ruta previstas en el modelo (no humanas):** 0 en `closed`; 1 en `open`, `copy` y
`trace` para ver el otro desenlace desde el guardado del Núcleo. Son una propiedad de la ruta, no
una medición de lo que hace un jugador.

**Tiempos y muertes:** no se han medido ni simulado como tiempo/dificultad real. Quedan en la
plantilla humana. Las repeticiones de un jugador (reintentos, misma acción, mismo encuentro)
también quedan pendientes; aquí solo se registran las reentradas de mapa del recorrido.

## Qué dicen los datos

- **La ruta cerrada tiene una brecha de progresión medida.** Al saltarse la cueva y a la IA Suprema
  (700 XP) y tener menos encuentros disponibles, el explorador se queda en nivel 8 frente a 12 en
  las otras rutas; el negociador en 6 frente a 8; el directo en 5 frente a 8. Es una diferencia de
  XP comprobable, pero **no demuestra por sí sola un problema de dificultad**: falta medir con
  personas si esas peleas se pierden, cuánto se tarda y cuántas veces se recarga. Cualquier ajuste
  de nivel, XP o encuentros en la ruta cerrada debe justificarse con esa medición.
- **Negociar no retrasa la progresión.** `reward()` concede la misma XP y el mismo karma en `deal`,
  `paid` y `win`; por eso el negociador de `open` (1155 XP, nivel 8) queda a 8 XP del directo
  (1147 XP, nivel 8): la diferencia es el acuerdo de `lan:s3` (35 XP / 23 karma) frente al
  encuentro `flood` que el directo debe pelear sin firmas (27 XP / 18 karma). En `copy`/`trace` y
  `closed` la diferencia es solo el acuerdo de `lan:s3` (35 XP / 23 karma).
- **Explorar sube mucho los niveles, pero completar la lista de Jastro recorta encuentros.** El
  explorador de `open` completa la lista, evita `flood` y ve filtrados `futuro:s3` y `futuro:s4`;
  obtiene 2423 XP y 1553 de karma final, menos que en `copy`/`trace` (2460 XP, 1573 de karma) a
  pesar de visitar todas las salas. La exploración completa sin esa lista está cifrada aparte en
  [progresion-tactica.md](progresion-tactica.md) (T85). Es un efecto de progresión que conviene
  contrastar en la prueba humana antes de tocar recompensas o filtros.
- **Repetir no da XP en la capa táctica.** `reward()` marca `reward:<mapa>:<clave>` y devuelve `[]`
  si se repite el mismo encuentro, acuerdo o pago; la prueba lo comprueba con el Gran Troll. Por
  eso la simulación no gana niveles repitiendo salas: las reentradas de `copy`/`trace` a la LAN y a
  El Fin del Hilo no vuelven a premiar los mismos spawns. T85 propone hitos de historia para
  sustituir la repetición de la Mansión que usaba el recorrido ATB de `v43`; aquí no se aplican.
- **Falta de información frente a elección de estilo.** El directo no obtiene `lan-proof`,
  `vote-proof`, `relay` (lista de Jastro) ni `tactical-relay` (repetidor de CRT). En `open` eso le
  obliga a pelear `flood` y en `closed` no tiene forma de negociar con el Gran Troll ni con
  Banhammer. En cambio, en `copy`/`trace` el directo sí obtiene `record` y `repaired` por
  necesidad de la ruta: la opción de `logic` está disponible, pero su estilo elige combatir. Esa
  distinción (no tener la prueba frente a tenerla y decidir pelear) es la que debe separar la
  plantilla humana de la falta de información.
- **Señales de información existentes en los módulos.** El registro de la LAN (NPC invisible en
  `(2,12)`, se examina desde `(2,13)`) entrega `lan-proof` con `?tactics=1`/`all`; Mystee, STILES y
  el Gran Troll mencionan el PC del fondo cuando el modo táctico está activo. En `open`, Jastro
  pide las firmas y sus respuestas nombran a Kaos y hda; sin `relay` aparece `flood` en 2036. En
  `copy`/`trace`, hda entrega `record`; en `trace` la pregunta PC 06/07/08 da pista y respuesta a
  los fallos. Las papeletas manipuladas (`papeletas-125`, en `mafia`, con `?tactics=all`) dan
  `vote-proof` para `trial`. La terminal del Núcleo permite responder en paz en `copy`/`trace` y
  rechazar la oferta en `open`; el combate sigue disponible. Estas señales son la referencia para
  marcar en la plantilla si un participante no entendió una opción.

## Ajustes de balance

**No se ha aplicado ningún ajuste de balance.** No se modifican `combat.ts`, `state.ts`, `party.ts`,
mapas, recompensas, etiquetas de diálogo ni el ATB. Los datos anteriores miden progresión
determinista de XP, karma y decisiones; no miden daño, supervivencia, tiempo humano ni dificultad
percibida. Cualquier ajuste futuro (por ejemplo, compensar la ruta cerrada o revisar el filtro de
Jastro) deberá justificarse con mediciones antes/después, misma ruta, mismo estilo y semilla fija,
y con la prueba humana rellenada. No se deduce ningún ajuste de esta simulación por sí sola.

## Plantilla humana pendiente

No hay participantes todavía. Ninguna celda de datos está rellena; no sustituir huecos por las
cifras simuladas. Registrar una fila por sesión de ruta y estilo. Definiciones:

- **Tiempo (mm:ss):** cronómetro real desde el inicio del recorrido hasta los créditos o abandono.
- **Nivel:** nivel de los tres activos al llegar al Núcleo (anotar también si es antes de Lagvos).
- **Muertes:** derrotas del grupo o pantallas de derrota; no ocultar reintentos.
- **Recargas:** veces que carga una partida guardada.
- **Repeticiones:** veces que repite un mismo combate, una misma acción o un mismo tramo tras
  recargar; anotar cuál.
- **Información (0-2):** 2 = entiende el objetivo y las opciones sin ayuda; 1 = acierta o entiende
  solo en parte; 0 = no sabe qué hacer o no vio la pista.
- **Dificultad (0-2):** 2 = le resulta injusto o muy duro; 1 = duro pero asumible; 0 = adecuado.
- **Problema:** `I` si es de información, `D` si es de dificultad, `I+D` si no se puede separar;
  explicar en notas con palabras del participante.

| ID  | Ruta   | Estilo     | Tiempo (mm:ss) | Nivel | Muertes | Recargas | Repeticiones | Información (0-2) | Dificultad (0-2) | Problema | Notas |
| --- | ------ | ---------- | -------------- | ----- | ------- | -------- | ------------ | ----------------- | ---------------- | -------- | ----- |
| P__ | closed | Explorador |                |       |         |          |              |                   |                  |          |       |
| P__ | closed | Negociador |                |       |         |          |              |                   |                  |          |       |
| P__ | closed | Directo    |                |       |         |          |              |                   |                  |          |       |
| P__ | open   | Explorador |                |       |         |          |              |                   |                  |          |       |
| P__ | open   | Negociador |                |       |         |          |              |                   |                  |          |       |
| P__ | open   | Directo    |                |       |         |          |              |                   |                  |          |       |
| P__ | copy   | Explorador |                |       |         |          |              |                   |                  |          |       |
| P__ | copy   | Negociador |                |       |         |          |              |                   |                  |          |       |
| P__ | copy   | Directo    |                |       |         |          |              |                   |                  |          |       |
| P__ | trace  | Explorador |                |       |         |          |              |                   |                  |          |       |
| P__ | trace  | Negociador |                |       |         |          |              |                   |                  |          |       |
| P__ | trace  | Directo    |                |       |         |          |              |                   |                  |          |       |

Sesiones e incidencias:

| ID  | Fecha | Build/commit | Orden de la sesión | Sesión válida | Incidencias |
| --- | ----- | ------------ | ------------------ | ------------- | ----------- |
| P__ |       |              |                    |               |             |

## Evidencia reproducible

- `bun test tests/t090.test.ts`: simula 3 estilos × 4 rutas con `reward()` y los guiones reales;
  comprueba determinismo, niveles, XP, karma, combates/acuerdos, estado pacífico, banderas de
  información, filtros de mapa y la idempotencia de `reward()`. También comprueba que este
  documento conserva los estilos, rutas, métricas y la plantilla vacía.
- `bunx oxfmt tests/t090.test.ts docs/estilos-tacticos.md` y `bunx oxlint tests/t090.test.ts` se
  ejecutan solo sobre los archivos de este ticket.

## Límites e integración pendiente

- Es una simulación de progresión, no una partida: no prueba combate, tablero, tiempo real,
  movimiento, inventario, curación ni equilibrio de daño. Los niveles son cotas de XP, no una
  garantía de que esas peleas se ganen.
- Usa la capa `reward()` de la campaña táctica (`?tactics=all`); la progresión ATB de `battle.ts`
  no se toca ni se compara aquí. La equivalencia entre ambos recorridos no está medida.
- No aplica los hitos de T85 ni la integración de otros módulos tácticos; si cambian textos,
  etiquetas de elección o filtros de mapa, hay que actualizar la simulación y la prueba.
- La revisión independiente del ticket y la prueba con personas siguen pendientes; no hay
  tiempos, muertes, recargas ni repeticiones humanas registradas.
