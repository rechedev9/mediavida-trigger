# Ritmo de los encuentros menores (GitHub #138 — T89)

Fecha: 31/12/2026. Medición definitiva con el piloto terminado y estable. Esta actualización toca
**solo** `docs/ritmo-tactico.md`; no se modificó `src/` ni `tests/t089.test.ts`. La medición es
automática y simulada: **no hay datos humanos ni participantes** y no se inventa ninguno.

## Qué se mide

`tests/t089.test.ts` ejecuta el encuentro real de guion de la Plaza del Pueblo con
`{ enemies: ["spambot", "spambot"] }` sobre `TacticalScene`:

- Grupo inicial de `newGame()` con STILES y tute07011988 unidos (novato, STILES y tute07011988 a
  nivel 1). Sin objetos gastados, sin especializaciones y con el estado de partida real.
- Tablero real de 16×9 obtenido con `prepareBattle` sobre `mapDef("plaza")`, centrado en la
  vitrina (14, 6), con el mismo `Encounter` de dos spambots.
- Piloto compartido `tacticalCommand(b)` de `tests/tactical-pilot.ts`
  (`tacticalCommand(b: TacticalScene, environment = false): Button | undefined`), llamado sin el
  modo de entorno. El piloto elige un botón por fotograma; el daño, los turnos, las esperas y la
  victoria son los de `TacticalScene`.
- Paso fijo `1/60 s`, el mismo de `src/main.ts`, y entradas sintéticas por los manejadores reales
  de teclado de `src/engine/input.ts`. Sin `Math.random` inyectado: dos ejecuciones dan el mismo
  informe.

`TacticalScene.update` se considera **contacto** al construir la escena y se ejecuta hasta que la
escena se resuelve con victoria; entonces el encuentro termina y el juego devuelve el control.
Métricas registradas por separado:

| Métrica                       | Cómo se cuenta                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Duración simulada             | Fotogramas hasta resolver la escena × `1/60 s`. No es reloj real ni tiempo humano.                                      |
| Tiempo muerto                 | Fotogramas sin control del jugador: `wait > 0`, animación `walk` activa, turno enemigo o transición sin actor.          |
| Espera / paseo / enemigo      | Subconjuntos de tiempo muerto por `wait`, `walk` y ausencia de actor aliado. Se solapan entre sí; no se suman.          |
| Pasos de menú / pulsaciones   | Botones distintos de `undefined` devueltos por el piloto: confirmaciones, direcciones y otras teclas.                   |
| Aperturas de grupo            | Transiciones de panel `menu → orders` (por ejemplo, abrir `Atacar / técnicas`).                                         |
| Acciones de jugador y enemigo | Ejecuciones que abren `wait`: ataques, técnicas, reacciones, objetos u órdenes de área; los desplazamientos van aparte. |
| Movimientos                   | Órdenes de movimiento que crean `Walk`.                                                                                 |
| Rondas y registro             | `match.round` final y número de líneas de `match.log`.                                                                  |

## Resultado definitivo (medido)

Salida reproducible de `bun test tests/t089.test.ts` con `MV_T89_REPORT=1` y el piloto estable:

| Variante                       | Resultado | Duración s | Muerto s | Espera s | Paseo s | Enemigo s | Pulsaciones | Confirm. | Direcciones | Otras | Grupos | Acciones jug. | Movim. | Acciones enem. | Rondas | Registro |
| ------------------------------ | --------- | ---------: | -------: | -------: | ------: | --------: | ----------: | -------: | ----------: | ----: | -----: | ------------: | -----: | -------------: | -----: | -------: |
| Base (`reducedMotion = false`) | victoria  |       9,02 |     7,65 |     4,20 |    3,40 |      0,05 |          82 |       35 |          47 |     0 |      7 |             7 |      8 |              2 |      2 |       11 |
| Movimiento reducido (`true`)   | victoria  |       2,75 |     1,38 |     1,20 |    0,13 |      0,05 |          82 |       35 |          47 |     0 |      7 |             7 |      8 |              2 |      2 |       11 |

- **Duración y tiempo muerto.** En la base, 7,65 s de 9,02 s son tiempo muerto (84,8 %); las 82
  pulsaciones ocupan 1,37 s simulados (una por fotograma). Espera (4,20 s), paseo (3,40 s) y
  turno enemigo (0,05 s) suman 7,65 s en esta ejecución. El registro tiene 11 líneas y las dos
  rondas terminan con victoria: Novato queda a 80/80 PV y 6 PM, STILES a 62/62 PV y 10 PM,
  tute07011988 a 110/110 PV y 2 PM; ambos spambots a 0 PV.
- **Pulsaciones.** 82 pulsaciones para 7 acciones de jugador equivalen a 11,71 pulsaciones por
  acción: 35 confirmaciones y 47 direcciones (57,3 % direcciones), 7 aperturas de grupo y 8
  movimientos. Es el resultado de la política concreta del piloto descrita abajo; no se promete
  ni se extrapola una reducción de pulsaciones.
- **Tiempo muerto reducido.** Activar `reducedMotion` mantiene exactamente las mismas decisiones,
  pulsaciones (82), acciones, movimientos, rondas y resultado, y baja el tiempo muerto de 7,65 s
  a 1,38 s (−6,27 s; −81,9 %) y la duración total de 9,02 s a 2,75 s (−6,27 s; −69,5 %). No se
  tocó el código de producción: es la preferencia de accesibilidad ya existente.
- **Repetibilidad.** Dos ejecuciones consecutivas con `MV_T89_REPORT=1` producen el mismo
  informe (resultado, tiempos, pulsaciones, unidades finales y registro). `bun test
  tests/t089.test.ts` sin la variable mantiene las 4 pruebas y 23 aserciones en verde.

### Control histórico anterior

Se conserva como trazabilidad, no como resultado vigente: antes de los últimos cambios de escena
y del piloto, el test registró **43 pulsaciones** (17 confirmaciones y 26 direcciones), 4
acciones de jugador, 5,37 s base y 1,62 s con movimiento reducido. Aquella medición no es
comparable de forma aislada con la definitiva: el piloto actual ejecuta más acciones (incluye
reacciones y movimientos) y la escena preselecciona Fin de turno al gastar la acción. El total de
43 no se usa para prometer que el resultado actual o futuro baje de 82.

### Obtener las cifras con variable de entorno

El test imprime el informe JSON de base y movimiento reducido sin cambiar sus aserciones cuando
se define `MV_T89_REPORT=1`:

```powershell
$env:MV_T89_REPORT="1"; bun test tests/t089.test.ts
```

```bash
MV_T89_REPORT=1 bun test tests/t089.test.ts
```

La salida incluye una línea `T89_REPORT { "base": ..., "reduced": ... }` con todos los campos de
la tabla (fotogramas, segundos, tiempos muertos, pulsaciones, grupos, acciones y unidades
finales). Sin la variable, el test no imprime el informe. Las cifras definitivas de este documento
son las del informe obtenido con `MV_T89_REPORT=1`.

### Política del piloto frente a política de la escena

- **Escena (`src/game/tactics/scene.ts`).** Preselecciona **Fin de turno** cuando la acción
  principal se ha gastado, sin forzar el fin de turno: el jugador o el piloto todavía debe
  confirmar. Es una regla de interfaz y de turnos; no cambia el daño ni la duración de las
  animaciones y no garantiza menos pulsaciones totales.
- **Piloto (`tests/tactical-pilot.ts`).** Es una política de prueba, no una regla del juego ni
  una predicción de lo que hará una persona. `tacticalCommand(b, environment)` elige un botón por
  fotograma según el estado de la escena; con `environment = false` (la llamada de este test) no
  prioriza el modo entorno, pero sí decide acciones adicionales, reacciones, movimientos y el
  orden de objetivos según su política. Las 82 pulsaciones, 7 acciones, 8 movimientos y 7 grupos
  abiertos son el comportamiento de esa política estable en este encuentro, no una propiedad
  general del menú táctico.
- **Atribución.** La diferencia frente al control histórico de 43 pulsaciones no se atribuye
  solo a la preselección de Fin de turno: mezcla cambios de escena y, sobre todo, la política y
  el conjunto de acciones que ejecuta el piloto actual. No se promete una bajada de pulsaciones
  por cambiar la escena o el menú sin volver a medir.

### Comparación con la referencia ATB y el objetivo de un minuto

- **Referencia ATB.** [docs/medicion-atb.md](medicion-atb.md) (#79, base `d787b48`) registra 78
  combates comunes con una media de 17,5 s simulados y 8,1 órdenes por combate, con el piloto
  automático del ATB y la semilla 25. Es una referencia agregada de otro sistema, otro piloto y
  otros encuentros; no es una comparación cabeza a cabeza ni tiempo humano. Sirve solo como orden
  de magnitud: el encuentro táctico medido aquí dura 9,02 s simulados frente a esos 17,5 s de
  media ATB, sin concluir superioridad por ello.
- **Objetivo inicial de un minuto en pruebas humanas.** Sigue **pendiente**. No hay sesiones con
  personas, tiempos de reacción, lectura de menús ni errores humanos en esta medición; el test no
  rellena ni estima esa tabla. El protocolo humano es el de [prueba-tactica.md](prueba-tactica.md).

## Decisiones registradas (separadas de la duración)

1. **No se cambia el combate ATB** ni las partidas guardadas. La referencia ATB permanece
   operativa y sin tocar; esta medición no modifica producción.
2. **Preselección de Fin de turno.** Se mantiene la regla de escena: preselecciona Fin de turno
   al gastar la acción y exige confirmación; no fuerza el turno. No se presenta como una promesa
   de menos pulsaciones: el resultado medido con el piloto estable es de 82 pulsaciones.
3. **Política del piloto.** Las cifras definitivas describen al piloto estable en este encuentro;
   no se usan para prometer que una persona pulsará 82 veces ni que el menú necesite menos pasos.
   Cualquier cambio de política del piloto o de escena debe volver a medirse con
   `MV_T89_REPORT=1`.
4. **Tiempos muertos.** `reducedMotion` reduce de forma reproducible la espera y el paseo sin
   cambiar decisiones, pero es una preferencia de accesibilidad y no se activa por defecto en
   este ticket. Acortar por defecto las esperas de 0,45 s/0,12 s o permitir saltarlas exigiría
   cambio de producción y validación humana; queda como propuesta, no como decisión cerrada.
5. **Pasos de menú.** No se promete reducir las 82 pulsaciones ni las 47 direcciones. Cualquier
   atajo o menú más plano debería medirse de nuevo y validarse con personas; no se implementa en
   este ticket porque no es uno de los archivos asignados.
6. **Objetivo de un minuto.** El objetivo inicial de un minuto en pruebas humanas no se declara
   cumplido ni incumplido: falta la prueba humana. No se sustituye por los segundos simulados
   del bot.
7. **Una sola medición automática no decide equilibrio ni ritmo general.** Se conserva como
   línea base reproducible para comparar futuros cambios de menú, piloto o esperas.

## Límites y pendientes

- Un solo encuentro (dos spambots de la Plaza), una composición y nivel de grupo, una posición
  de tablero y un piloto (`tacticalCommand`). No cubre otros encuentros menores, jefes, mapas,
  objetos curativos, especializaciones ni composiciones distintas.
- El tiempo es simulado a paso fijo `1/60 s`; no incluye render, audio, carga, entrada física ni
  tiempo de reacción o duda de una persona. `wait` y `walk` se miden como fotogramas del bucle.
- El control histórico de 43 pulsaciones corresponde a una versión anterior de escena y piloto;
  la diferencia con las 82 actuales mezcla cambios de ambos y no aísla el efecto de la
  preselección de Fin de turno ni es una mejora medida con humanos.
- `reducedMotion` es una preferencia global de accesibilidad; la medición con ella activa no
  prueba que el valor por defecto deba ser ese.
- La comparación con ATB usa datos agregados de otro ticket y otra fecha; no es el mismo
  encuentro ni el mismo piloto. La prueba con personas sigue pendiente y no se ha inventado
  ningún participante ni duración humana.

## Firmas y pruebas

Firma usada del piloto compartido (`tests/tactical-pilot.ts`):

```ts
tacticalCommand(b: TacticalScene, environment = false): Button | undefined
```

Comprobaciones ejecutadas:

- `bun test tests/t089.test.ts`: **4 pruebas, 23 aserciones, PASA**. Cubre el encuentro real de
  dos spambots hasta victoria, la repetibilidad sin azar, la bajada de tiempos muertos con
  movimiento reducido sin cambiar decisiones y la separación entre pasos de menú, turnos y
  registro final.
- `$env:MV_T89_REPORT="1"; bun test tests/t089.test.ts`: imprime el informe JSON reproducible con
  las cifras definitivas de la tabla; dos ejecuciones dan el mismo resultado.
- `bunx oxlint tests/t089.test.ts`: sin avisos.
- `bunx oxfmt --check tests/t089.test.ts docs/ritmo-tactico.md`: formato correcto; esta
  actualización solo editó `docs/ritmo-tactico.md`.
