# Prueba de combate táctico frente al ATB (#84 · T095)

**Estado:** protocolo pendiente de ejecutar. No hay participantes, datos ni conclusiones. La prueba humana la harán jugadores nuevos; ningún bot ni recorrido automático la sustituye.

## Objetivo

Comparar en la LAN de 2005 el combate **ATB** (predeterminado) con el modo táctico experimental **`?tactics=1`** contra el Gran Troll, partiendo del mismo encuentro y condiciones equivalentes. Se registran comprensión de la amenaza, tiempo, acciones repetidas y preferencia, conservando opiniones contrarias.

## Preparación

- **Modo táctico:** comprobar que la build de prueba activa el modo táctico solo con `?tactics=1` y que sin parámetros se juega ATB; anotar commit y build antes de convocar sesiones.
- **Mismo encuentro:** Gran Troll de la LAN, mismo equipo, nivel y semilla, y una partida de prueba guardada justo antes del jefe, sin datos personales. Si no se puede garantizar la equivalencia, no iniciar la sesión y anotar el bloqueo.
- **Participantes nuevos:** sin experiencia previa en el juego ni en ninguna de las dos versiones. Anotar cualquier contacto previo.
- **Facilitador:** no explica estrategia ni resuelve acciones; solo indica controles, cronometra y registra.
- **Anonimato:** registro manual en la plantilla de abajo. Sin nombres, nicks, IP, audio, vídeo ni partidas guardadas personales; no transcribir nicks del juego.
- **Evidencia automática relacionada:** `tests/mv-025.test.ts`, `tests/v43.test.ts` y `scripts/captura-temporal.mjs` (#79, #82, #83). No sustituyen esta prueba humana.

## Procedimiento

1. Asignar un ID anónimo (`P01`, `P02`…) y alternar el orden: impares **ATB → `?tactics=1`**; pares **`?tactics=1` → ATB**. Anotar el orden real y equilibrar el número de participantes por orden si es posible; si no, indicarlo.
2. Antes de cada versión, reiniciar a la misma partida previa al Gran Troll. No avanzar mecánicas ni dar pistas durante el combate.
3. Iniciar el cronómetro al empezar el encuentro y pararlo al resolverse (victoria o derrota) o al abandonar. Anotar resultado, tiempo y reintentos; las derrotas no se ocultan.
4. Antes de confirmar la primera acción, y cuando el facilitador lo considere necesario, preguntar con formulación fija: «¿Qué crees que va a hacer el enemigo?» y «¿Por qué eliges esa respuesta?». Anotar la respuesta literal o resumida y valorar la comprensión: **2** = anticipa la amenaza y justifica la respuesta; **1** = acierta o justifica solo en parte; **0** = no anticipa ni justifica.
5. **Acción repetida:** contar cuántas veces el participante repite la misma acción sobre el mismo objetivo en la siguiente decisión.
6. Al terminar ambas versiones, preguntar: «¿Cuál prefieres y por qué?» y «¿Cambiarías algo?». Anotar también comentarios espontáneos y opiniones contrarias sin corregirlos.
7. Si hay abandono, interrupción o incumplimiento del protocolo (ayuda, partida distinta), anotar el motivo y marcar la sesión como no válida si corresponde. No completar huecos a posteriori.

## Plantilla vacía (rellenar a mano)

### Sesiones

| ID  | Orden | Sesión válida | Incidencias |
| --- | ----- | ------------- | ----------- |
| P__ |       |               |             |

### Registro por versión

| ID  | Versión    | Resultado | Tiempo (mm:ss) | Derrotas / reintentos | Comprensión (0–2) y respuesta | Acciones repetidas |
| --- | ---------- | --------- | -------------- | --------------------- | ----------------------------- | ------------------ |
| P__ | ATB        |           |                |                       |                               |                    |
| P__ | ?tactics=1 |           |                |                       |                               |                    |

### Preferencia y comentarios

| ID  | Preferencia (ATB / táctica / indiferente) | Motivo | Opinión contraria o comentario | ¿Cambiaría algo? |
| --- | ----------------------------------------- | ------ | ------------------------------ | ---------------- |
| P__ |                                           |        |                                |                  |

## Pendiente por comprobar

- Que la build de prueba active realmente `?tactics=1` sin alterar el ATB ni las partidas existentes.
- Ejecutar las sesiones humanas con jugadores nuevos y reunir la muestra; este protocolo no fija umbrales de decisión ni resultados.
- Revisión independiente que intente reproducir un fallo o una regresión y documente el resultado. La decisión de ampliar el modo táctico corresponde a #85.
