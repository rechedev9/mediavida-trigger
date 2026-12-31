# Entrega táctica y vuelta segura al ATB (T100 · GitHub #145)

**Estado:** experimento local sobre `d787b48`. El ATB sigue activo por defecto. Quedan pendientes
las sesiones con jugadores (#84) y la decisión de Luis (#85).

## Modos y activación

Todos los modos se activan únicamente por parámetros de la URL; no hay ajuste en el menú ni estado
persistente. `mode.ts`, `campaign.ts`, `demo.ts`, `mafia.ts` y `state.ts` consultan la URL, así que
quitar el parámetro y recargar vuelve al comportamiento por defecto.

| URL                                | Modo                   | Combate y guion                                                                                                                                                                                                                                                                                                    | Clave de guardado                |
| ---------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Sin `tactics` o con valor distinto | **ATB** (por defecto)  | `tacticalEnabled()` es `false` y `tacticalCampaign()` es `false`. Se usa `BattleScene` (ATB) sin cambios de flujo.                                                                                                                                                                                                 | `mediavida-trigger.save.v1`      |
| `?tactics=1`                       | **Demo · jefe**        | `tacticalEnabled()` es `true`; solo es táctico el encuentro de `lan` cuyos enemigos incluyen `gran-troll` (`isTacticalEncounter`). El resto de encuentros sigue en ATB. Añade el puesto `registro-lan` y líneas nuevas en `lan.ts`. En el Gran Troll sí se abre `negotiate` (`witness`/`parley`).                  | `mediavida-trigger.save.v1`      |
| `?tactics=all`                     | **Campaña**            | `tacticalCampaign()` es `true`. Todos los encuentros pasan por `negotiate`; el combate usa `TacticalScene` si `prepareBattle` devuelve un `Match` (si devuelve `null`, `battle()` cae a `BattleScene`). Activa `visit`/`camp`, hitos, la prueba de voto en `mafia.ts` (`papeletas-125`) y las banderas de acuerdo. | `mediavida-trigger.save.v1`      |
| `?demo=lan`                        | **Partida desechable** | `main.ts` llama a `demoState()` y, si devuelve estado, entra directamente con `enterGame` sin pasar por título. `state.ts` redirige `saveGame`/`loadGame` a la clave `.demo`. Por sí solo **no** activa los modos tácticos.                                                                                        | `mediavida-trigger.save.v1.demo` |

Precisiones de activación:

- `tactics` solo vale `1` o `all` (comparación exacta y sensible a mayúsculas); `demo` solo vale
  `lan` (minúsculas). `?tactics=0`, `?tactics=true`, `?tactics=ALL` o `?demo=LAN` no activan nada.
- `?demo=lan&tactics=1` activa la demo desechable con turnos solo en el Gran Troll;
  `?demo=lan&tactics=all` activa la campaña táctica en esa demo. T100 verifica ambas claves.
  En Chrome aislado se restauró un guardado v1 generado con `serialize` y se comprobó que
  su contenido seguía idéntico tras recargar ambas URL y volver al ATB.
- `?tactics=1` no activa campaña (`visit`, `camp`, hitos ni la prueba de voto). `?tactics=all`
  incluye la LAN y el resto de mapas.
- Con `?demo=lan`, `state.ts` usa `mediavida-trigger.save.v1.demo`; nunca escribe la clave normal.
  Si se abre sin `?demo=lan`, la partida normal no ve el guardado `.demo` (y al revés).
- `localStorage` está aislado por origen (esquema, host y puerto): abrir el juego en `localhost` y en
  `127.0.0.1`, o en otro puerto, muestra almacenamientos distintos aunque sea la misma build.

`tests/t100.test.ts` guarda una partida de campaña, escribe en las tres variantes de demo y
recupera la partida original completa al quitar los parámetros. También comprueba el fallo
controlado cuando no hay almacenamiento disponible.

## Condiciones

### Para usar el experimento

- **ATB es la línea base y el valor por defecto:** sin `?tactics=1|all` no debe cambiar el combate,
  los diálogos, las recompensas ni el guardado respecto a la revisión ATB de referencia (`d787b48`).
- **Formato de guardado intacto:** `GameState` sigue en versión `1` con los mismos campos; no se
  añade migración ni se cambia la clave normal. Las banderas nuevas son números en
  `state.flags`, que `parseSave` conserva sin romper guardados anteriores.
- **Almacenamiento del demo separado:** toda escritura con `?demo=lan` debe ir a
  `mediavida-trigger.save.v1.demo`; la clave normal no debe leerse ni modificarse en ese modo.
- **Opt-in por URL:** el jugador que no añada parámetros nunca entra en tácticas; el experimento no
  debe activarse por una bandera guardada, una cookie ni una preferencia.

### Para dar la entrega por válida antes de publicar

Todas las condiciones siguientes son necesarias; si alguna falla o queda sin evidencia, la entrega
se queda en revisión y se anota el bloqueo:

1. Pasan tipos, lint, formato, pruebas, Knip y compilación (ver checklist).
2. La compatibilidad con guardados v1 y con el recorrido ATB está demostrada con evidencia
   reproducible, no solo por lectura del código.
3. Hay capturas y datos de rendimiento reunidos, con lo no probado declarado como límite.
4. Un revisor independiente distinto de quien implementó intenta reproducir regresiones reales con
   `tests/mv-025.test.ts`, `tests/v43.test.ts` y `scripts/captura-temporal.mjs`, cita línea y
   reproducción, y distingue un fallo del módulo de una integración pendiente. Si hay bloqueo, se
   repite tras corregirlo.
5. La decisión de #85 está registrada por Luis. Este documento no sustituye esa decisión.

## Vuelta segura al ATB (sin perder partidas)

### 1. Volver a ATB desde el jugador o desde una build con el experimento

- Abrir la URL **sin** `?tactics` ni `?demo` (o quitar esos parámetros de la URL guardada). El
  camino por defecto es ATB y sigue usando `mediavida-trigger.save.v1`; no hace falta borrar datos
  del navegador ni migrar la partida.
- No usar «borrar datos de sitio» ni `localStorage.clear()`: se perdería la partida normal. La
  partida guardada con `?tactics=1` o `?tactics=all` vive en la misma clave normal y se conserva al
  quitar el parámetro.
- Si la partida se guardó con `?demo=lan`, vive solo en `mediavida-trigger.save.v1.demo`; para
  volver a la partida normal basta abrir sin `?demo=lan`. Para eliminar únicamente el demo
  desechable, borrar esa clave concreta (DevTools → Application → Local Storage) y nunca la clave
  normal.

### 2. Retirar el experimento del código o del despliegue

- Mantener `SAVE_KEY = "mediavida-trigger.save.v1"`, la versión `1` y `parseSave` sin cambios de
  formato. No cambiar la clave ni añadir una limpieza de banderas: las banderas desconocidas son
  números inocuos para el código ATB anterior.
- Si la integración se publicó en commits dedicados, lo seguro es **revertir esos commits**
  (o desplegar la revisión ATB `d787b48`), sin reescribir historial. Los puntos de integración
  tocados son `src/main.ts`, `src/game/field.ts`, `src/game/state.ts`,
  `src/data/maps/lan.ts`, `src/data/maps/mafia.ts` y `src/data/maps/cueva.ts`, además de los
  módulos nuevos `src/game/tactics/**`, `scripts/**`, `tests/t*.test.ts` y documentación.
- Antes de desplegar, exportar el valor de `mediavida-trigger.save.v1` del mismo origen (por
  ejemplo con `copy(localStorage.getItem("mediavida-trigger.save.v1"))` en la consola) y guardarlo
  fuera del navegador. Para restaurar, escribir ese texto en la misma clave del mismo origen; no
  convertirlo a v2.
- Tras revertir, comprobar que la partida existente carga, que no aparecen los puestos opcionales
  `registro-lan`/`papeletas-125` y que el flujo ATB termina igual. La pérdida del guardado `.demo`
  es aceptable por ser desechable; la clave normal no debe tocarse.

### 3. Efectos residuales a comprobar en una partida táctica abierta en ATB

Según el código revisado, algunas banderas escritas por la campaña táctica se consultan sin
comprobar el modo:

- `field.ts` (`spawnVisible`) oculta cualquier `spawn` con bandera `agreement:<mapa>:<id>`.
- Los textos `after` de `lan.ts`, `mafia.ts` y `cueva.ts` cambian si existe `agreement:*`.
- `reward:*`, `lan-proof`, `vote-proof` y las banderas de especialización/negociación quedan en
  `state.flags` como números.

Al volver al ATB, los acuerdos siguen vigentes para evitar repetir el encuentro y cobrar dos
veces. `FieldScene.npcVisible` oculta los puestos de pruebas fuera de su modo. Conservan sus
índices en el mapa y no consumen números aleatorios al inicializarse ocultos.

## Firmas y puntos de integración

- `src/game/tactics/mode.ts`: `tacticalEnabled(): boolean`,
  `isTacticalEncounter(map: string, encounter: Encounter): boolean`.
- `src/game/tactics/campaign.ts`: `tacticalCampaign(): boolean`,
  `visit(api: ScriptApi): Promise<void>`, `camp(api: ScriptApi): Promise<void>`.
- `src/game/tactics/encounter.ts`: `negotiate(api, spawn): Promise<"fight" | "deal" | "leave">`,
  `prepareBattle(state, map, e, spawn?)`.
- `src/game/tactics/outcome.ts`: `writeBack(s: GameState, m: Match): void`.
- `src/game/tactics/rewards.ts`: `reward(s, encounter, key, result): string[]`.
- `src/game/state.ts`: `saveGame(s): boolean`, `loadGame(): GameState | null`; clave interna
  `saveKey()`.
- `src/main.ts`: si `demoState()` devuelve una partida, arranca con `enterGame(demo)`.

## Comprobaciones

Marcar solo con evidencia adjunta. Las casillas vacías no significan «correcto»: significan «sin
comprobar». No rellenar por inferencia.

### A. Calidad estática y compilación

- [x] `bun run tsc --noEmit` — tipos sin errores en todo el proyecto.
- [x] `bun run lint` (`oxlint src scripts art/src tests vite.config.ts`) — sin errores ni avisos.
- [x] `bun run fmt:check` — formato comprobado.
- [x] `bun run knip` — sin avisos.
- [x] `bun run build` — compilación de producción correcta, sin aviso de tamaño.

### B. Pruebas automáticas y recorridos

- [x] `bun test tests/mv-025.test.ts` — 4 pruebas ATB/legado sin parámetros.
- [x] `bun test tests/v43.test.ts` — 4 recorridos ATB con sus finales y recargas.
- [x] `bun test tests/t100.test.ts` — modos, almacenamiento separado y vuelta al ATB.
- [x] `bun test` — 1.080 pruebas en 178 archivos, 311.714 aserciones y cero fallos.
- [x] Sin parámetros: el Gran Troll de la LAN y la campaña usan ATB y la clave normal.
- [x] `?tactics=1`: solo el Gran Troll usa táctica; el resto de combates sigue en ATB; `registro-lan`
      se puede obtener y releer; sin la bandera, los textos de la LAN no cambian.
- [x] `?tactics=all`: T022 encontró una vuelta al ATB en `futuro/s5` con tres aliados y el
      héroe en (2,18). Se confirmó que `prepareBattle` devuelve `null` y deja el guardado
      idéntico. La prueba dedicada de T099 completa ese combate en ATB y verifica que la XP
      y el karma se conceden una sola vez.
- [x] `?demo=lan`: arranque directo en LAN, guardado únicamente en `.demo`, clave normal intacta,
      recarga con y sin el parámetro, y combinaciones con `?tactics=1`/`?tactics=all`.
- [x] Demo del Gran Troll: `tests/t093.test.ts` recorre fuerza, entorno, acuerdo, derrota,
      reintento y carga con entradas simuladas y resolución del juego.
- [x] [Matriz de campaña](rutas-tacticas.md): 12 recorridos, seis por modo, con ocho finales
      actuales y uno de legado por modo. En la campaña táctica se negocia con los jefes previos
      a Lagvos y se pasa una vez por la Mansión. El piloto no demuestra que todos los jefes se
      puedan vencer por la fuerza en una misma partida.

### C. Compatibilidad de partidas y de la vuelta

- [x] Un guardado v1 anterior a la táctica (incluidos los fixtures de `mv-025`) carga igual en ATB;
      la clave `mediavida-trigger.save.v1` no cambia y `version` sigue siendo `1`.
- [x] Guardar con `?tactics=1`/`?tactics=all` y recargar sin parámetros: la partida sigue ahí en
      ATB, sin perder nivel, objetos, mapa ni karma; documentar el efecto de las banderas
      residuales (`agreement:*`, `reward:*`, `lan-proof`, `vote-proof`) y decidir si es aceptable.
- [x] Volver a `?tactics=all` tras guardar en ATB: las banderas siguen disponibles y no se repiten
      recompensas ni acuerdos.
- [x] `tests/t100.test.ts` confirma que los puestos `registro-lan` y `papeletas-125` quedan
      invisibles y sin interacción fuera del modo correspondiente.
- [x] El lector `parseSave` extraído de `d787b48` acepta el guardado v1 actual con acuerdo,
      repetidor y especialización. Al serializar de nuevo se obtiene el mismo texto. Esta prueba
      cubre la lectura del guardado, no una partida completa en el ejecutable antiguo.
- [x] Copia y restauración de la clave normal con datos sintéticos en Chrome aislado:
      contenido idéntico al recargar en el mismo origen. T100 cubre `localStorage` ausente.

### D. Evidencia visual y rendimiento

- [x] `node scripts/captura-temporal.mjs <directorio>`: 46 PNG y manifiesto con semilla, grupo,
      cámara, ruta y movimiento; comprobar identidad entre ejecuciones si se compara con la línea
      base. El script usa partidas sintéticas y no toca `localStorage` ni cubre escenas tácticas.
- [x] `node scripts/captura-tactica.mjs <directorio>`: nueve escenas preparadas, 27 PNG a
      1×, 3× y en gris. El manifiesto confirma dos ejecuciones idénticas. Los cuatro temas muestran
      el escudo del 35 %. Se revisaron las marcas de área y la previsión de combo.
- [x] `bun scripts/medir-atb.ts --ref d787b48 --runs 2` y la misma orden sin `--ref`:
      coinciden los totales de los 78 encuentros comunes y los 16 jefes, incluidos los 47 ataques
      iniciados durante un menú.
- [x] Vite generó `index-DtXl1GzB.js` (393,35 kB; 128,95 kB gzip). En Chrome sin interfaz,
      con una página nueva por URL, desde la navegación hasta el primer `requestAnimationFrame`:
      título ATB 654 ms, demo ATB 49 ms, demo táctica 102 ms, título de campaña 89 ms. Memoria
      JS estimada en ese momento: 3,42–3,76 MB. Una muestra por URL en ese orden, con posible
      calentamiento de cachés. No mide la latencia de entrada ni el coste incremental frente al
      paquete antiguo. Sin errores de página ni respuestas HTTP de error. Véase [ritmo](ritmo-tactico.md).
- [ ] Escalado en monitor físico y cambios de pantalla con la partida abierta: pendiente según
      `docs/escalado.md`.

### E. Revisión adversarial independiente y decisión

- [x] Revisión independiente de compatibilidad: 8/8 en `mv-025` y `v43`. Dos ejecuciones
      de `scripts/captura-temporal.mjs` generaron los mismos 46 PNG y manifiesto por SHA-256.
- [ ] Prueba humana #84 conforme a `docs/prueba-tactica.md` (sin datos todavía).
- [ ] Decisión de #85 registrada por Luis en `docs/decision-tactica.md` (pendiente).
- [ ] Autorización de publicación; no publicar mientras quede algún punto sin marcar.

## Registro de resultados

Rellenar solo con evidencia real; si no se ejecutó, dejar `Pendiente`.

| Comprobación                   | Resultado / salida                    | Commit y build    | Fecha      | Notas                                                |
| ------------------------------ | ------------------------------------- | ----------------- | ---------- | ---------------------------------------------------- |
| `tsc --noEmit`                 | Correcto                              | Local             | 31/12/2026 | Sin errores                                          |
| `bun run lint`                 | Correcto                              | Local             | 31/12/2026 | Sin avisos                                           |
| `bun run fmt:check`            | Correcto                              | Local             | 31/12/2026 | 449 archivos                                         |
| `bun run knip`                 | Correcto                              | Local             | 31/12/2026 | Sin avisos                                           |
| `bun run build`                | Correcto                              | index-DtXl1GzB.js | 31/12/2026 | 162 módulos                                          |
| `tests/mv-025.test.ts`         | 4/4                                   | Local             | 31/12/2026 | Campaña y legado                                     |
| `tests/v43.test.ts`            | 4/4                                   | Local             | 31/12/2026 | Rutas ATB                                            |
| `tests/t100.test.ts`           | 2/2                                   | Local             | 31/12/2026 | Claves, recuperación y visibilidad                   |
| Suite completa `bun test`      | 1.080/1.080                           | Local             | 31/12/2026 | 178 archivos                                         |
| Modos URL y claves de guardado | Correcto                              | Local             | 31/12/2026 | T001, T073, T100                                     |
| Compatibilidad y vuelta ATB    | Correcto en la versión local          | Local             | 31/12/2026 | T096 y T100                                          |
| `captura-temporal.mjs`         | 46 PNG y manifiesto                   | Local             | 31/12/2026 | `%TEMP%/opencode/mv100-visual`                       |
| `medir-atb.ts`                 | 94 combates, 1.447 órdenes            | Local             | 31/12/2026 | Dos ejecuciones, 9 oportunidades de combo y 0 usados |
| Capturas tácticas (#83)        | 27 PNG                                | Local             | 31/12/2026 | `Documents/Mediavida Trigger - revision/Tactica`     |
| Revisión independiente         | Compatibilidad y capturas verificadas | Local             | 31/12/2026 | T066, T093, T094, T096, T099 y T100                  |
| Prueba humana (#84)            | Pendiente                             |                   |            |                                                      |
| Decisión (#85)                 | Pendiente                             |                   |            |                                                      |

## Límites del documento

- Los recorridos automáticos miden la política del piloto. La valoración de los jugadores sigue pendiente.
- El código táctico se importa estáticamente desde `field.ts`/`main.ts`: aunque la URL sin
  parámetros use ATB, el paquete desplegado contiene ambos caminos. «Apagar» por URL no reduce el
  bundle; retirarlo del paquete exige revertir la integración.
- Las cifras de `docs/medicion-atb.md` y `docs/validacion-visual.md` sirven de referencia, no son
  evidencia de esta entrega hasta repetirlas sobre el commit candidato.
