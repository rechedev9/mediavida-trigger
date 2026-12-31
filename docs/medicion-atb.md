# Medición del coste del ATB (GitHub #79 · T083)

Fecha: 31/12/2026. Base medida: commit local `d787b48` (versión **Rutas**). No se modifica
ningún archivo de `src/` ni de `tests/`: la instrumentación se aplica solo a una copia temporal.

## Qué mide

`scripts/medir-atb.ts` ejecuta los cuatro recorridos automáticos de `tests/v43.test.ts` sobre una
copia temporal de `src/`, `public/` y `tests/`, instrumenta `BattleScene` en esa copia y agrega los
recuentos por caso y por grupo (**común** o **jefe**). Cada recorrido usa la semilla fija `25` y el
piloto de `tests/v43.test.ts` (modo **Espera**, el predeterminado).

| Métrica                | Punto exacto de medida                                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Órdenes                | `enqueue(a)` al confirmar una orden de jugador en el menú: ataque, técnica u objeto. Órdenes A/T/O = ataque/técnica/objeto.                                                                                                 |
| Duración               | `battle.t` en el instante de entrar en `victory()`, `defeat()` o `leave()`. Es tiempo de juego simulado a 1/36 s; incluye la intro de 0,5 s y las animaciones de acción, y excluye diálogos, recompensas y subida de nivel. |
| Combos disponibles     | Opciones de técnica con más de un usuario que el actor recibe al abrirse su menú de comando.                                                                                                                                |
| Combos utilizables     | Opciones de combo con `enabled === true` **en la instantánea de apertura del menú** (`openNextCommand`, tras asignar `actor` y `ui = "command"`, antes de leer la primera tecla).                                           |
| Bloqueo por ATB        | Opciones de combo cuyo motivo es `ATB incompleto` en esa misma instantánea. `Menús (bloq. ATB)` cuenta aperturas con al menos una opción así.                                                                               |
| Combos usados          | Técnicas resueltas con más de un usuario (`doTech`, `partners.length > 0`).                                                                                                                                                 |
| Curas                  | Técnicas de tipo `heal`, objetos de tipo `hp` y `revive`/resurrección resueltos en `doTech`/`doItem`. `PV curados` es la variación real de PV del grupo tras aplicar topes.                                                 |
| Enemigos durante menús | `exec`: acciones `enemy` que empiezan a ejecutarse con `ui !== "idle"`. `cola`: gauges enemigos completados en `tickGauges` con menú abierto. En modo Espera los gauges se pausan al elegir; en modo Activo no.             |

**Cuándo se mide la disponibilidad.** Los combos se miden al abrir el menú, no al confirmar ni al
ejecutar. En modo Espera el ATB queda pausado mientras se elige, así que la instantánea de apertura
es estable durante todo el menú. En modo Activo la disponibilidad podría cambiar con el menú
abierto; eso no se mide aquí.

## Evidencia reproducible

```bash
bun scripts/medir-atb.ts --ref d787b48 --runs 2
bun scripts/medir-atb.ts --ref d787b48 --runs 1 --json
```

`--ref` exporta con `git archive` la revisión indicada (solo lectura); sin `--ref` se mide el árbol
de trabajo actual. `--runs` repite la medición completa y el script falla si los resúmenes no son
idénticos. Las dos pasadas con la semilla `25` y la misma estrategia dieron **resúmenes idénticos**
en los cuatro casos.

### Resultados (salida de `--runs 2`, base `d787b48`)

| Caso                 | Grupo | Luchas | Órdenes A/T/O    | Dur. s | Menús (bloq. ATB) | Combos disp. | Usables | Bloq. ATB | Usados | Curas téc/obj/rev | PV curados | Enem. menú exec/cola |
| -------------------- | ----- | ------ | ---------------- | ------ | ----------------- | ------------ | ------- | --------- | ------ | ----------------- | ---------- | -------------------- |
| `abierta-sin-firmas` | común | 21     | 161 (15/139/7)   | 351,4  | 161 (95)          | 773          | 2       | 116       | 0      | 29/6/1            | 3222       | 8/0                  |
| `abierta-sin-firmas` | jefe  | 4      | 194 (74/107/13)  | 357,7  | 194 (35)          | 880          | 1       | 41        | 0      | 49/9/0            | 6279       | 3/0                  |
| `abierta-con-firmas` | común | 19     | 161 (15/139/7)   | 347,5  | 161 (94)          | 771          | 1       | 111       | 0      | 30/7/0            | 3535       | 10/0                 |
| `abierta-con-firmas` | jefe  | 4      | 202 (86/101/15)  | 371,2  | 202 (34)          | 920          | 1       | 39        | 0      | 46/9/2            | 6442       | 4/0                  |
| `copia`              | común | 19     | 162 (20/136/6)   | 349,6  | 162 (85)          | 780          | 1       | 100       | 0      | 30/6/0            | 2819       | 10/0                 |
| `copia`              | jefe  | 4      | 210 (88/104/18)  | 386,7  | 210 (35)          | 955          | 1       | 40        | 0      | 49/12/2           | 7308       | 3/0                  |
| `investigacion`      | común | 19     | 146 (12/128/6)   | 316,7  | 146 (81)          | 701          | 2       | 96        | 0      | 26/6/0            | 2973       | 7/0                  |
| `investigacion`      | jefe  | 4      | 211 (94/103/14)  | 388,6  | 211 (36)          | 957          | 0       | 42        | 0      | 51/9/1            | 6145       | 2/0                  |
| **TOTAL**            | común | 78     | 630 (62/542/26)  | 1365,2 | 630 (355)         | 3025         | 6       | 423       | 0      | 115/25/1          | 12549      | 35/0                 |
| **TOTAL**            | jefe  | 16     | 817 (342/415/60) | 1504,1 | 817 (140)         | 3712         | 3       | 162       | 0      | 195/39/5          | 26174      | 12/0                 |

Los totales suman los cuatro casos; los casos comparten tramos iniciales del recorrido, así que no
son muestras independientes ni una estimación estadística. Los encuentros comunes repetidos en la
Mansión de Mafia se cuentan cada vez que el recorrido los juega.

### Lectura de los datos

- **Duración y órdenes.** Los 78 combates comunes suman 1365,2 s (media 17,5 s) y 630 órdenes
  (8,1 por combate). Los 16 combates de jefe suman 1504,1 s (media 94,0 s) y 817 órdenes
  (51,1 por combate). Los jefes concentran casi la misma duración total que los comunes con una
  quinta parte de encuentros.
- **Combos.** Se ofrecieron 6737 opciones de combo en 1447 aperturas de menú, pero solo 9 eran
  utilizables en el instante de apertura (6 en comunes, 3 en jefes) y **0 se usaron** con la
  estrategia automatizada. 585 opciones estaban bloqueadas por `ATB incompleto` y 495 aperturas
  tenían al menos un combo en ese estado. La estrategia del piloto decide sin esperar a sincronizar
  barras; el dato mide disponibilidad, no que los combos sean inútiles en manos de una persona.
- **Curas.** 310 técnicas de cura, 64 objetos de PV y 6 revivals en total; 12549 PV curados en
  comunes y 26174 en jefes. El piloto automatizado cura de forma constante en ambos grupos.
- **Enemigos durante menús.** 47 acciones enemigas empezaron con un menú abierto (35 en comunes,
  12 en jefes) en modo Espera; 0 gauges se completaron con menú abierto. Es decir, el modo Espera
  no impide que una acción enemiga ya encolada se ejecute mientras el jugador elige.

## Pruebas y comprobaciones

- `bun scripts/medir-atb.ts --ref d787b48 --runs 2`: los 4 casos de `tests/v43.test.ts` pasan en
  ambas pasadas y producen resúmenes idénticos (repetibilidad OK).
- `bunx oxlint scripts/medir-atb.ts` y `bunx oxfmt --check scripts/medir-atb.ts docs/medicion-atb.md`:
  sin errores.
- No hay cambios en `src/`, `tests/` ni en el formato de guardado; el ATB y las partidas existentes
  conservan su comportamiento. La copia temporal se elimina al terminar (salvo `--keep`).

## Límites y qué falta por comprobar

- **Automatizado frente a humano.** Los datos son de un piloto automático que pulsa una tecla por
  fotograma; no incluye tiempo de reacción, duda, lectura de menús ni preferencia de jugadores.
  Falta la prueba con personas y la comparación frente al modo táctico (#84/#85).
- **Modo Activo.** Solo se mide el modo Espera por defecto. El modo Activo (gauges que siguen
  corriendo durante los menús) no está medido; allí la disponibilidad de combos podría cambiar
  entre abrir y confirmar.
- **Una semilla y una estrategia.** Semilla `25` y piloto de `v43`; no hay otras semillas,
  composiciones de grupo ni estilos (curar/atacar/combo). No se puede generalizar a dificultad o
  equilibrio sin más pruebas (#140, #144).
- **Duración.** Es tiempo de juego simulado; no mide reloj real, carga, render, audio ni tiempo
  humano. La duración termina al entrar en victoria/derrota/huida y no cuenta los diálogos
  posteriores.
- **Revisión independiente.** Pendiente de que un revisor independiente intente reproducir la
  medición o una regresión y documente el resultado (criterio de aceptación de #79).
