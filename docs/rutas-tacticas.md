# Recorrido de las cuatro rutas y el legado en ambos modos (#141 · T099)

**Estado:** prueba escrita y verificada en `tests/t099.test.ts` frente a la última integración
táctica (recuerdos de Lagvos en las rondas 1, 4, 7…, catálogo con Error 500 en la ronda 2 y
«Fin de turno» preseleccionado tras actuar). Comprobación local:
`bun test tests/t099.test.ts` → **12 recorridos y una prueba de vuelta al ATB**. Sigue siendo evidencia automática, no
una partida humana en navegador.

## Qué recorre

`tests/t099.test.ts` lleva la campaña de principio a fin por las cuatro rutas (cierre, abierta,
copia e investigación) y por el legado (guardado anterior sin `timeline`) en los dos modos:

- **ATB** (`location.search` vacío): combate ATB predeterminado, ya cubierto también por
  `tests/v43.test.ts`, `tests/mv-025.test.ts`, `tests/mv-026.test.ts` y `tests/mv-027.test.ts`.
- **`?tactics=all`**: se usa `TacticalScene` cuando hay combate y el tablero admite al grupo. Si
  no hay espacio, se conserva el ATB. T022 detectó un caso en `futuro/s5` con tres aliados y
  el héroe en (2,18). Una prueba aparte inicia el encuentro con tres aliados de nivel 11,
  completa el combate clásico por entradas y comprueba la XP y el karma de una sola victoria.
  Los acuerdos evitan el combate. Las escenas
  de campaña (`tellLie`, `confrontLie`, `bond`), el campamento, la negociación previa a jefes y
  las pruebas opcionales se responden también con entradas reales. No se inyectan victorias ni
  estados finales: las banderas, XP, karma, objetos y finales los escriben los scripts y el
  combate reales.

## Entradas simuladas, estados preparados y juego real

| Pieza                                                   | Naturaleza en T099                                                                                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teclas y menús                                          | **Entradas simuladas**: un botón por fotograma (`input.wasPressed/wasRepeated/isHeld` espiados).                                                                                  |
| Movimiento y colisiones                                 | **Juego real**: `FieldScene.update`, celdas y sólidos de los tiles publicados, NPCs, cofres y portales.                                                                           |
| Combates ATB                                            | **Juego real**: `BattleScene` con el piloto de menús de `v43`; no se sustituye el resultado de la batalla.                                                                        |
| Combates tácticos                                       | **Juego real**: `TacticalScene` con `tacticalCommand(scene)` (T093); incluye «Fin de turno» preseleccionado y los recuerdos/catálogo de Lagvos. El test no modifica la escena.    |
| Jefes y encuentros                                      | `FieldScene.battle` solo se envuelve para **registrar** composición y jefes combatidos; no altera victoria, derrota ni acuerdo.                                                   |
| Guardado y recarga                                      | **Serialización real** (`serialize`/`parseSave`) con almacenamiento en memoria espiado; sin `localStorage`.                                                                       |
| Azar                                                    | Semilla fija `25` con `Math.random` espiado para reproducir la partida.                                                                                                           |
| Partidas nuevas (cierre, abierta, copia, investigación) | **Estado inicial generado** por `newGame()` en memoria; la ruta se gana con diálogos, cofres y combates reales.                                                                   |
| Legado                                                  | **Estado preparado**: fixture sintético `SAVE_AFTER_GRAN_TROLL` de `tests/fixtures/temporal.ts` (v1, LAN tras el Gran Troll, sin `timeline`). No procede de una partida personal. |
| Desenlaces y banderas                                   | No se fijan por código: se obtienen al recorrer mapas, hablar, vencer, acordar y recargar.                                                                                        |

En **ATB** se conservan las visitas de `v43`/`mv-025` y se combaten todos los jefes de la ruta.
En **`?tactics=all`** se hace **una sola pasada por la mansión** y se usan los recursos reales
del juego para superar los jefes sin grind, verificando al final las banderas y acuerdos:

- **Campamento**: especialización «Daño +15%» para Novato y STILES en el punto de guardado,
  puzle del **Repetidor** resuelto en el guardado de 2036 (`Cuadrado []`, `Triángulo /\`,
  `Círculo O`) y descanso/guardado real que restaura PV y PM.
- **Vínculo de la mansión**: `bond` activa `fire-shield`, que mitiga el fuego de Error 500 y
  del resto de ataques ígneos de Lagvos.
- **Equipamiento y recursos**: compras con karma real en El Fin del Hilo (café doble, cerveza y
  café), más cofres abiertos con interacción real en el Fin, la mansión, 2036 y la cueva.
- **Diálogos y pruebas reales**: registro del PC de la LAN (`lan-proof`), papeletas del voto 125
  (`vote-proof`), testimonio de Tute/Mystee o cita de prueba con el Gran Troll, pacto del
  Troll del escenario en cierre y retirada del apoyo al Banhammer o presentación del registro/
  repetidor ante la IA Suprema. En tácticas solo se combate a Lagvos; los acuerdos marcan las
  banderas de jefe y se comprueban en la matriz.

## Matriz por ruta, modo y final

Cada fila se ejecuta dos veces (ATB y `?tactics=all`). Entre los dos modos se comprueban los
nueve finales previstos en cada uno.

| Ruta / caso             | Entrada                 | Final en ATB                              | Final en `?tactics=all`                   | Resolución de jefes en ATB                     | Resolución de jefes en `?tactics=all`                                                                                             |
| ----------------------- | ----------------------- | ----------------------------------------- | ----------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Cierre (`closed`)       | `newGame()`             | El último usuario                         | El último usuario                         | Gran Troll, Banhammer, Lagvos (sin IA Suprema) | Acuerdos con Gran Troll, Troll del escenario y Banhammer; combate con Lagvos (sin IA Suprema)                                     |
| Abierta sin firmas      | `newGame()`             | Después del ruido                         | Después del ruido                         | Gran Troll, Banhammer, IA Suprema, Lagvos      | Acuerdos con Gran Troll, Banhammer e IA Suprema; combate con Lagvos                                                               |
| Abierta con firmas      | `newGame()`             | La quedada y Lagvos eterno                | La quedada y Lagvos eterno                | Gran Troll, Banhammer, IA Suprema, Lagvos      | Acuerdos con Gran Troll, Banhammer e IA Suprema; combate con Lagvos en «La quedada»; «Lagvos eterno» cede la cuenta tras recargar |
| Copia (`copy`)          | `newGame()`             | Renacimiento y La última copia            | Renacimiento y La última copia            | Gran Troll, Banhammer, IA Suprema, Lagvos      | Acuerdos con Gran Troll, Banhammer e IA Suprema; combate con Lagvos                                                               |
| Investigación (`trace`) | `newGame()`             | Una silla más y La silla vacía            | Una silla más y La silla vacía            | Gran Troll, Banhammer, IA Suprema, Lagvos      | Acuerdos con Gran Troll, Banhammer e IA Suprema; combate con Lagvos                                                               |
| Legado                  | `SAVE_AFTER_GRAN_TROLL` | Lagvos ha caído. El foro vuelve a cargar. | Lagvos ha caído. El foro vuelve a cargar. | Banhammer, IA Suprema, Lagvos                  | Acuerdos con Banhammer e IA Suprema; combate con Lagvos                                                                           |

Comprobaciones comunes por caso y modo: jefe final marcado, `timeline` esperado (cierre 1,
abierta 2, copia 3, investigación 4, legado 0), `oro-boss`/`ia-boss` (0 en cierre), serialización
y recarga reales, compras/cofres y pistas de texto. En `?tactics=all` se comprueban además
`fire-shield`, `spec:novato`, `spec:stiles`, `tactical-relay`, `vote-proof` y los acuerdos
`agreement:*` de cada ruta; en ATB se comprueba la lista completa de jefes combatidos.

## Cómo ejecutar

```bash
bun test tests/t099.test.ts
bunx oxfmt --check tests/t099.test.ts docs/rutas-tacticas.md
bunx oxlint tests/t099.test.ts
```

El test consume `tacticalCommand` de `tests/tactical-pilot.ts` (T093), que lee la escena real y
devuelve solo un botón simulado. T099 no modifica el piloto ni la lógica táctica.

## Cobertura manual pendiente

- **Partida humana en navegador**: teclado real, render de `TacticalScene`/`BattleScene`, audio,
  transiciones y tiempos de decisión. Las entradas sintéticas no sustituyen la prueba con personas.
- **Persistencia real en navegador**: `localStorage` verdadero y recarga de pestaña; aquí se prueba
  `serialize`/`parseSave` con el almacén espiado en memoria.
- **`?tactics=1`** (solo Gran Troll en la LAN): no forma parte de esta matriz; la campaña completa
  se prueba con `?tactics=all`.
- **Ramas no elegidas por el bot**: combatir a Gran Troll/Banhammer/IA Suprema en tácticas,
  mentir y afrontar la contradicción, pagar o presionar en el pacto del Troll del escenario,
  retirarse o huir, aceptar/rechazar otros testimonios, derrota/reintento, compras o formaciones
  alternativas. Tienen pruebas unitarias propias; aquí se fija una ruta determinista con acuerdos.
- **Otras semillas y modos**: solo semilla `25` y modo de batalla Espera. No se mide equilibrio,
  duración humana ni jugabilidad fuera de los recorridos automatizados.
- **Otros guardados antiguos**: el legado parte de `SAVE_AFTER_GRAN_TROLL`; variantes como
  `SAVE_BEFORE_LAN` o `SAVE_IN_NUCLEO` quedan en `tests/mv-025.test.ts`.
