# Progresión sin repetir la Mansión de Mafia (T85 · #134)

**Fecha:** 31/12/2026. **Alcance:** simulación de XP con `reward` y `milestones` reales; **no** es
una partida recorrida ni una prueba humana. Solo se añaden `tests/t085.test.ts` y este documento.

**Aviso de milestones:** al empezar el ticket faltaba `src/game/tactics/milestone.ts` y se usó una
interfaz local `milestones(s: GameState): string[]`. El módulo real se integró durante el trabajo
(T84) y la prueba ya importa y usa `milestones` de `src/game/tactics/milestone.ts`, sin
sustituto. Las pruebas que cargan `field.ts` seguían sin poder ejecutarse mientras faltaba el
módulo; `tests/v43.test.ts` no se ejecutó en este ticket.

## Qué se simula

- `reward(s, encounter, key, result)` real de `src/game/tactics/rewards.ts`, con los encuentros
  reales de `src/data/maps/` y la semilla 25 para botas de objeto (misma que v43).
- `milestones(s)` real de `src/game/tactics/milestone.ts`: hitos únicos por bandera
  (`milestone:<id>`) y XP de acuerdos (`agreement:*`). Repetir la llamada no da XP.
- El estado parte de `newGame()` con Novato, STILES y tute07011988; Don_Verde y Cryoned se unen en
  2011 y xBoSS en 2036 mediante `joinParty`. Se registran nivel, consumibles (café, café doble,
  cerveza, desbaneo), karma, victorias, jefes y la pieza `maquina-bump`.
- **No se simulan** movimiento, tablero, ATB, combate real, curación, uso de consumibles, cofres,
  tienda ni compras. Los consumibles son inventario bruto inicial más botas de `reward`.

## Redistribución hacia objetivos de historia

La pasada natural activa 16 hitos del módulo real por **610 XP**:

| Tramo          | Hitos y XP                                                                    | Subtotal |
| -------------- | ----------------------------------------------------------------------------- | -------: |
| Plaza          | `stiles` 20, `tute` 20, `portal1` 60                                          |      100 |
| LAN            | `lan-intro` 20, `timeline` 60, `lan-proof` 50                                 |      130 |
| Fin y Oro      | `fin-intro` 50, `oro-intro` 20, `don_verde` 25, `cryoned` 25, `mafia-open` 25 |      145 |
| Mafia          | `vote-proof` 50                                                               |       50 |
| Futuro         | `futuro-intro` 60, `xboss` 40                                                 |      100 |
| Cueva y Núcleo | `cueva-intro` 25, `nucleo-intro` 60                                           |       85 |
| **Total**      |                                                                               |  **610** |

Sin las dos pistas opcionales (`lan-proof` y `vote-proof`) quedarían 510 XP y nivel 10; con ellas
se alcanzan 610 XP, que sustituyen a los 820 XP de repetir cinco veces `mafia:s1` y `mafia:s2`
(164 XP por visita extra) y bastan para el nivel 11. Los hitos `lan-boss`, `oro-boss` e
`ia-boss` no están en la tabla real de hitos y solo cuentan como banderas de progreso.

## Resultados por ruta simulada

| Ruta                           | Encuentros / victorias   | XP recompensa | XP hitos | XP total | Nivel activo (3) | Nivel reserva | Consumibles (café / doble / cerveza / desbaneo) | Karma | Jefes |
| ------------------------------ | ------------------------ | ------------: | -------: | -------: | ---------------- | ------------- | ----------------------------------------------- | ----: | ----- |
| Natural sin hitos              | 11 / 11                  |          1411 |        0 |     1411 | 9, 9, 9          | 9, 9, 9       | 7 / 2 / 1 / 2                                   |   936 | 4     |
| Natural con hitos              | 11 / 11                  |          1411 |      610 |     2021 | 11, 11, 11       | 11, 10, 10    | 7 / 2 / 1 / 2                                   |   936 | 4     |
| Exploración completa sin hitos | 26 / 26                  |          2673 |        0 |     2673 | 12, 12, 12       | 12, 12, 12    | 10 / 4 / 4 / 5                                  |  1701 | 4     |
| v43, 6 visitas (referencia)    | natural + 5 repeticiones |    1411 + 820 |        0 |     2231 | 11, 11, 11       | —             | no simulado                                     |     — | 4     |
| v43, 7 visitas (referencia)    | natural + 6 repeticiones |    1411 + 984 |        0 |     2395 | 12, 12, 12       | —             | no simulado                                     |     — | 4     |

La reserva en la ruta natural con hitos es Don_Verde 11, Cryoned 10 y xBoSS 10. Los cuatro jefes
son Gran Troll, Banhammer, IA Suprema y Lagvos; `lagvos` da 0 XP y aun así cuenta como victoria.
La ruta natural usa: plaza intro, `lan:s4`, `lan:s5`, `lan:s2`, `lan:boss`, `oro:s1`,
`mafia:s1`, `mafia:s2`, `mafia:boss`, `cueva:boss` y `nucleo:boss`, además de las banderas de
historia simuladas. La exploración completa añade una sola vez el resto de salas de LAN, Oro,
Futuro y Cueva (26 claves únicas).

La ruta de v43 se contrasta con sus expectativas vigentes en `tests/v43.test.ts`: 7 visitas para
la ruta sin firmas con niveles 12,12,12 y 6 visitas para el resto con 11,11,11. La prueba lee esas
líneas y comprueba que aplicar 5 o 6 visitas extra de Mafia (164 XP cada una) reproduce esos
niveles sobre la pasada natural. No se simulan los objetos de esas visitas repetidas.

## Estrategia viable sin repetir salas

1. Recorrer una vez cada encuentro de la ruta natural y activar los hitos de historia al resolver
   sus banderas. Cada `key` de `reward` y cada hito se premian una sola vez.
2. Con los hitos reales se llega al nivel 11 y a los mismos consumibles que sin hitos, sin
   repetir ninguna sala; es el mismo nivel con el que v43 encara los jefes tras seis visitas.
3. Si se prefiere no depender de hitos, una pasada completa por las 26 salas únicas llega al
   nivel 12, igual que v43 con siete visitas, también sin repetir ninguna sala.
4. Repetir la ruta completa sobre el mismo estado devuelve 0 victorias, 0 XP, 0 karma y ningún
   objeto nuevo. `reward` también ignora repetir el mismo encuentro alternando `win`, `deal` y
   `paid`.

## Pruebas

- `bun test tests/t085.test.ts`: 6 pruebas, 60 expectativas, PASA.
- `bunx oxlint tests/t085.test.ts`: sin errores.
- `bunx oxfmt tests/t085.test.ts docs/progresion-tactica.md`: formato aplicado.

## Límites

- Es una simulación determinista con semilla 25, no una partida real ni una medición de
  dificultad. No demuestra que el grupo sobreviva a los combates al nivel 11/12, ni mide daño,
  PM, curación, tiempo de ATB ni uso de consumibles.
- Los hitos son los reales del módulo, pero la ruta solo activa las banderas enumeradas arriba;
  no se cubren acuerdos, Mystee, lista de Jastro, reparación del servidor ni otros hitos.
- `field.ts` solo llama a `milestones` en campaña táctica (`?tactics=all`), no en la campaña
  normal; conectar los hitos a la campaña normal queda pendiente de integración.
- No incluye cofres, tienda, ventas ni compras de karma: el inventario registrado es bruto.
- Las rutas son listas de encuentros, no recorridos de navegación; la geometría y los spawns
  reales de cada mapa se usan para leer enemigos y XP, no para validar colisiones ni rutas.
- `tests/v43.test.ts` no se ejecutó en este ticket; solo se contrastan sus expectativas de visitas
  y niveles leídas de la fuente.
