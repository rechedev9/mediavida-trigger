# Decisión sobre el combate táctico tras la demo (GitHub #85)

**Estado:** pendiente de decisión de Luis. Este documento es una plantilla: no elige entre
continuar, iterar o descartar y no sustituye la prueba con personas. Depende de #82, #83 y #84.

## Qué se decide

Si el combate táctico por turnos de la demo se **amplía**, se **itera** o se **descarta**,
contrastando la experiencia del Gran Troll con el combate ATB actual antes de mantener dos
modos en producción. El ATB y las partidas existentes son la línea base y deben seguir
operativos elija lo que elija Luis.

## Evidencia de partida

- [prueba-tactica.md](prueba-tactica.md): resultados de la prueba con jugadores nuevos y
  comparación con el ATB (pendiente de completar).
- #82: los tres recorridos de la demo (fuerza, entorno y acuerdo) y derrota, reintento y carga.
- #83: capturas reproducibles de tableros y secuencias a 1×, 3× y en gris.
- Punto de partida técnico: `tests/mv-025.test.ts`, `tests/v43.test.ts` y
  `scripts/captura-temporal.mjs`.

## Criterios concretos

| Criterio    | Qué se mira                                                    | Listo para decidir cuando                                            |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------------------------- |
| Comprensión | Anticipa la amenaza y explica por qué elige su respuesta       | Todos los participantes lo consiguen sin ayuda; se anotan los que no |
| Libertad    | Respuestas distintas y válidas ante el mismo estado            | El tablero admite más de una solución real y el jugador la percibe   |
| Legibilidad | Tablero a 1×, 3× y en gris, sin escenas preparadas que engañen | Cobertura, amenaza y objetivo se distinguen sin explicación externa  |
| Duración    | Tiempo por combate frente al ATB                               | Diferencia registrada y juzgada por Luis, no estimada por el bot     |
| Repetición  | Acciones repetidas y pasos muertos                             | Se conocen los puntos donde el jugador repite o se atasca            |
| Preferencia | Elección declarada tras alternar el orden de las dos versiones | Se conservan también las opiniones contrarias                        |
| Coste       | Horas y piezas a mantener para que ATB y táctica convivan      | Estimación concreta y compatibilidad con guardados comprobada        |

Un participante o una partida no bastan para cerrar el criterio de comprensión o preferencia.
Los datos que falten se marcan como pendientes; no se rellenan por inferencia.

## Opciones

- **Continuar / ampliar:** extender el combate táctico a más encuentros o jefes, con el coste
  de mantener dos modos y sus pruebas.
- **Iterar:** corregir los criterios fallidos (legibilidad, duración, comprensión) y repetir
  la prueba antes de extender nada.
- **Descartar:** retirar el modo táctico de la demo. El ATB, las rutas y las partidas
  existentes siguen funcionando sin cambios.

## Registro de la decisión

- **Decide:** Luis.
- **Fecha:** pendiente.
- **Decisión:** pendiente de datos humanos.
- **Motivos:** pendiente.
- **Condiciones o siguientes pasos:** pendiente.
- **Qué falta por comprobar:** pendiente de completar [prueba-tactica.md](prueba-tactica.md) y
  de la revisión independiente de #85.
- **Revisor independiente:** pendiente. Debe intentar reproducir un fallo o regresión con
  `tests/mv-025.test.ts`, `tests/v43.test.ts` y `scripts/captura-temporal.mjs`, y documentar
  el resultado; si hay bloqueo, se repite tras corregirlo.
