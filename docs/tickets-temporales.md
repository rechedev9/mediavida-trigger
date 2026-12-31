# Mediavida Trigger · Tickets de implementación

[Diseño y decisiones narrativas](lineas-temporales.md) · [Arte](asset-contract.md) · [Diseño original](design.md)

**30/12/2026 · 46 de 46 tickets entregados.** Integración local: 247 pruebas superadas en 39 archivos, sin fallos. Pasan TypeScript, lint, formato, Knip y compilación. MV-046 es una propuesta de diseño; la Nueva partida+ no forma parte del código entregado.

## Registro de coordinación

Cada ID tiene su propio agente. D = DeepSeek V4.1 Flash (OpenCode Go); A = GPT-6.3 Astra (OpenAI). Los agentes trabajan sobre la misma base local, en archivos de propiedad exclusiva por tanda. Los informes y registros de ejecución se guardan en `%LOCALAPPDATA%/Temp/opencode/`.

| Tanda        | Agentes asignados                             | Estado                                                                                     |
| ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 0            | 001 D · 002 D · 003 A · 004 D                 | Revisada: informes MV-001 a MV-004. Corregidos tipos y formato.                            |
| 1            | 005 A · 006 D · 007 A · 008 D                 | Integrada: pruebas y capturas del selector y portales.                                     |
| 2            | 009 A · 010 A · 011 D · 012 D                 | Integrada: pruebas de persistencia, salida y recarga.                                      |
| 3            | 013 A · 014 A · 015 D · 016 D                 | Integrada: atajo, registro del PC 07, orientación y CRT.                                   |
| 4            | 017 A · 018 D · 019 A · 020 D                 | Integrada: reparación, pista, terminal y créditos.                                         |
| 5            | 021 A · 022 D · 023 A · 024 D                 | Integrada: firmas de Kaos y hda, testigos y terminal.                                      |
| 6            | 025 A · 026 A · 027 A · 028 D                 | Pruebas automáticas de nueve resultados. Alcance abajo.                                    |
| 7            | 029 A · 030 A · 031 D · 032 D                 | Integrada: quince tiles nuevos en cuatro escenarios.                                       |
| 8            | 033 A · 034 A · 035 D · 036 D                 | Exportación verificada, técnicas, selector y contraste integrados.                         |
| 9            | 037 A · 038 D · 039 A · 040 A                 | Integrada: escenarios, guardia, interacciones y despedida en la LAN.                       |
| Ampliaciones | 041 A · 042 D · 043 A · 044 A · 045 A · 046 D | Daño, derrota, Gran Troll, objetivos, Plaza y [diseño de rejugabilidad](rejugabilidad.md). |

### Evidencia de recorridos

Se asignaron **25 tickets a Astra y 21 a DeepSeek**. Los agentes de MV-025 y MV-038 revisaron juntos una regresión de combate. La solución conserva la duración original de la guardia y muestra un indicador mientras el personaje está vivo y protegido. No se modificaron la estrategia de la prueba, la semilla ni los niveles para compensar el fallo.

La comparativa local `~/Documents/Mediavida Trigger - revision/Rutas.png` muestra cuatro estados de cada uno de cinco mapas. Las escenas adicionales están en `Rutas/`. El candado de 2036 depende de Banhammer. Se activó en una sola columna para mostrar la diferencia.

| Prueba                 | Qué comprueba                                                                                      | Límite                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `tests/mv-025.test.ts` | Cierre desde el inicio y tres guardados previos. Atajo reversible, combate ATB, créditos y título. | Entradas y almacenamiento simulados, azar fijado. El grupo de cierre alcanza el nivel 8 en este recorrido. |
| `tests/mv-026.test.ts` | Abierto, sin firmas y con ellas, rechazo y cesión de la cuenta. Tres epílogos.                     | Guion y portales reales; victorias y desplazamientos simulados.                                            |
| `tests/mv-027.test.ts` | Copia e investigación, viaje de regreso, recarga, terminal y cuatro desenlaces.                    | Guion real; entradas, movimiento y victorias simulados.                                                    |
| `tests/mv-028.test.ts` | Los ocho epílogos y el final original. Filtrado del reparto en créditos.                           | Comprueba datos y condiciones, sin recorrer escenarios.                                                    |

La validación manual de todas las rutas sigue pendiente. En particular, el equilibrio de dificultad de cada trayectoria requiere partidas con jugadores.

## Cómo delegar

- **Una fila por agente.** Asignar el ID, el contexto del diseño y las columnas de su fila. Cada ticket debe dejar un comportamiento verificable. Si exige cambiar otro módulo fuera de su alcance, devolver el bloqueo y proponer una división.
- **Hasta cuatro agentes en paralelo.** Las dependencias indican requisitos funcionales. Se pueden adelantar tareas independientes cuando no compartan archivos, recursos generados ni partidas con otro agente activo.
- **Antes de trabajar en paralelo:** el coordinador debe comprobar que cada copia aislada contiene el prototipo local completo, incluidos los archivos nuevos sin seguimiento. Un worktree creado desde `HEAD` puede carecer de esos cambios. Si falta la base, detener la escritura y resolverlo sin descartar el trabajo local.
- Las rutas de código son relativas a `src/`; `tests/`, `docs/`, `art/`, `scripts/` y `public/` parten de la raíz del juego. Cada agente puede añadir su propia prueba `tests/mv-NNN.test.ts`. Solo el coordinador actualiza esta lista e integra cambios compartidos.
- **Entrega:** cambios, prueba ejecutada y resultado, evidencia visual si aplica y riesgos. Distinguir lo simulado de una partida recorrida. Conservar capturas fuera del código, por ticket y ruta. No usar partidas personales, publicar, hacer commit, subir cambios ni regenerar el arte completo desde varios agentes.
- **Cierre de tanda:** el coordinador revisa el diff combinado, reproduce los criterios principales y ejecuta `bun run tsc --noEmit`, `bun run lint`, `bun run fmt:check`, `bun test` y `bun run build`. Registrar por separado fallos heredados. Si falla un requisito de progresión, bloquear los tickets dependientes hasta corregirlo.

### Tanda 0 · Conservar el punto de partida

Solo lectura sobre el juego. No corregir todavía. Guardar cada informe fuera del proyecto con el ID del ticket.

| ID     | Depende de | Trabajo y alcance                                                                                             | Aceptación                                                                                                                                      |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-001 | —          | Inventariar el prototipo frente a `HEAD`, incluidos archivos nuevos.                                          | Lista por archivo, huellas de contenido, cambios previos y comprobación de que la copia de trabajo que verá cada agente contiene la misma base. |
| MV-002 | —          | Medir el estado de compilación, tipos, lint, formato y pruebas.                                               | Resultados con comandos y errores reproducibles. Distinguir las 116 pruebas históricas de las que pasan hoy.                                    |
| MV-003 | —          | Reconstruir las condiciones de entrada y salida de los ocho mapas a partir de `data/maps/` y `game/field.ts`. | Tabla de rutas con requisitos, punto de retorno y riesgos. Incluir salida de la LAN, atajo y regreso del Núcleo.                                |
| MV-004 | —          | Revisar la galería original y definir cámaras repetibles para LAN, puente, portales y terminal.               | Por vista: coordenadas, orientación, grupo, progreso y captura de referencia disponible o ausencia explícita.                                   |

**Punto de control:** resolver cada error bloqueante de MV-002 como ticket independiente con un único responsable. No atribuir automáticamente al prototipo errores previos.

### Tanda 1 · Base de datos de partida y herramientas de prueba

| ID     | Depende de | Trabajo y alcance                                                                                           | Aceptación                                                                                                                                  |
| ------ | ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-005 | 001, 002   | Fijar los identificadores de ruta en `data/timeline.ts`. Separar el valor persistido del orden en pantalla. | Prueba de cuatro valores estables, ausencia y valor desconocido. Ocultar a Mystee no cambia los demás valores.                              |
| MV-006 | 001, 003   | Preparar partidas sintéticas de versión 1 en `tests/fixtures/temporal.ts`.                                  | Tres casos mínimos que acepta `parseSave`: antes de la LAN, después del Gran Troll y en el Núcleo. Sin tocar almacenamiento real.           |
| MV-007 | 002, 004   | Crear un capturador local mínimo en `scripts/captura-temporal.*` con perfil aislado.                        | Produce dos PNG 256 × 224 con la misma cámara y distinto estado. Documenta cómo ejecutarlo sin añadir dependencias de navegador al juego.   |
| MV-008 | 002        | Revisar ancho, paginación y cancelación del selector en `game/dialogue.ts`.                                 | «Investigar con Mystee» cabe; con cinco opciones el cursor no tapa texto. Cancelar selecciona la salida segura. Capturas con y sin retrato. |

### Tanda 2 · Una decisión que sobrevive a la recarga

| ID     | Depende de    | Trabajo y alcance                                                                            | Aceptación                                                                                                                                                           |
| ------ | ------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-009 | 005, 006, 008 | Distinguir decisión pendiente y campaña anterior en `data/timeline.ts` y `data/maps/lan.ts`. | Una partida nueva puede aplazar, guardar, reclutar y decidir al volver. Una antigua avanzada puede salir sin elegir. Cancelar en la confirmación no compromete ruta. |
| MV-010 | 003, 005      | Revisar carga de variantes y comprobación de salidas en `game/field.ts`.                     | Se refleja una elección sin recargar la LAN. No se recrea el mapa en cada fotograma. Reingresar no duplica NPC ni altera el mapa base.                               |
| MV-011 | 005, 006      | Probar persistencia en `tests/mv-011.test.ts`, sin cambiar producción.                       | `serialize` y `parseSave` conservan las cuatro rutas, inventario, grupo y coordenadas. Las tres partidas anteriores siguen siendo legibles.                          |
| MV-012 | 004, 007      | Rotular y bloquear visualmente los portales en `game/timeline-art.ts`.                       | Años correctos en los cuatro destinos. Comparativa antes/después de Banhammer. Candado y textos legibles sin tapar la ruta del jugador.                              |

**Hito A:** se puede elegir en 2005, guardar, volver y reconocer el destino de cada portal. Para aceptar el hito hay que probar también la partida antigua.

### Tanda 3 · Primera pareja de recorridos: cerrar e investigar

| ID     | Depende de | Trabajo y alcance                                                                                         | Aceptación                                                                                                                                                                   |
| ------ | ---------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-013 | 009, 010   | Revisar cierre, población, enemigos y atajo en `data/timeline.ts`.                                        | En 2011 siguen accesibles ambos reclutas. En 2036 xBoSS sigue siendo necesario. El viaje Núcleo → futuro no aterriza encima de otra salida.                                  |
| MV-014 | 009        | Dar a Mystee una acción propia en `data/maps/oro.ts`: identificar el PC correcto con una pista de la LAN. | El jugador decide qué registro examinar. Un error da una pista y deja reintentar. Copia conserva el procedimiento del disquete. Documentar la pista para el guion de la LAN. |
| MV-015 | 009, 010   | Adaptar las pistas del Viejo Mod en `data/maps/fin.ts` y `data/maps/cueva.ts`.                            | Distingue guardiana desconectada, registro pendiente, pieza pendiente y reparación terminada. No manda a un destino inaccesible ni anuncia un punto sin retorno inexistente. |
| MV-016 | 007, 009   | Revisar los CRT de la LAN en `game/timeline-art.ts`.                                                      | Capturas de la misma fila antes del jefe, al cerrar y tras reparar. Los píxeles coinciden con el monitor; se distingue el estado en imagen fija.                             |

### Tanda 4 · La reparación y la alternativa a combatir

| ID     | Depende de | Trabajo y alcance                                                                                  | Aceptación                                                                                                                                                                                         |
| ------ | ---------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-017 | 013, 014   | Revisar la instalación de la pieza en `data/timeline.ts`.                                          | El registro y la pieza se pueden obtener en cualquier orden. Cancelar conserva ambos. Confirmar consume exactamente una pieza. Una segunda visita no repite la entrega.                            |
| MV-018 | 014        | Introducir la pista de Mystee en `data/maps/lan.ts` y recordar el regreso en `data/maps/mafia.ts`. | La pista se oye antes del acertijo y puede volver a consultarse. El texto tras Banhammer distingue si ya se habló con hda.                                                                         |
| MV-019 | 010, 013   | Probar el acceso a la terminal en `data/maps/nucleo.ts`.                                           | Desde la entrada se llega al punto de interacción sin activar al jefe. Desconectar permite guardar, regresar o luchar. Hay una pista al volver tras reparar, incluso si ya se vio la introducción. |
| MV-020 | 005, 006   | Ajustar reparto y desplazamiento de créditos en `game/ending.ts`.                                  | Solo aparecen personajes reclutados. Nombres y títulos caben; «FIN» y el regreso al título funcionan con y sin Mystee.                                                                             |

**Hito B:** completar cierre e investigación desde la LAN con una recarga, un regreso temporal y un final por recorrido. Comparar decisiones, combates y escenas. Registrar nivel del grupo antes de Lagvos con y sin IA Suprema.

### Tanda 5 · Copia y abierto

| ID     | Depende de | Trabajo y alcance                                                                | Aceptación                                                                                                                                                                                 |
| ------ | ---------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MV-021 | 014, 017   | Hacer jugable la lista de Jastro en `data/maps/oro.ts`.                          | Tras aceptar, localizar a dos asistentes concretos y volver a Jastro. Cada firma cuenta una vez. Guardar entre ambas mantiene el avance. Se puede ignorar la misión.                       |
| MV-022 | 013, 017   | Mostrar la consecuencia de la lista y de la reparación en `data/maps/futuro.ts`. | Al regresar tras ayudar se reconoce a una persona salvada. Cambia la reacción de xBoSS o un testigo aunque la introducción ya se haya reproducido.                                         |
| MV-023 | 017, 019   | Revisar las respuestas de Lagvos y el cierre pacífico en `data/timeline.ts`.     | Ceder la cuenta requiere confirmación explícita. Cancelar no termina. Copia e investigación reparadas permiten responder o combatir. Ninguna otra ruta obtiene por error el final secreto. |
| MV-024 | 014, 017   | Cubrir el recorrido de copia en `tests/mv-024.test.ts`.                          | Sin Mystee y con él, copiar lleva al mismo registro de disquete. Probar ambos órdenes de obtención y recarga tras reparar.                                                                 |

### Tanda 6 · Validar las cuatro rutas

| ID     | Depende de              | Trabajo y alcance                                             | Aceptación                                                                                                                                 |
| ------ | ----------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| MV-025 | 013, 015, 019           | Recorrer cierre y campaña antigua. Solo pruebas de recorrido. | Evidencia del atajo en ambos sentidos, grupo viable, acceso al jefe y final original desde guardado anterior.                              |
| MV-026 | 021, 022, 023           | Recorrer abierto con y sin firmas. Solo pruebas de recorrido. | Se ven los cambios al volver. Verificar La quedada, Después del ruido y Lagvos eterno, incluida cancelación antes de ceder.                |
| MV-027 | 017, 018, 019, 023, 024 | Recorrer copia e investigación. Solo pruebas de recorrido.    | Verificar Renacimiento, La última copia, Una silla más y La silla vacía. La acción de Mystee se distingue de la recuperación del disquete. |
| MV-028 | 020, 023                | Automatizar la tabla de epílogos en `tests/mv-028.test.ts`.   | Ocho resultados propuestos y el original, sin contradicciones entre créditos, ruta, grupo y resolución.                                    |

**Hito C:** publicar internamente la matriz de resultados y separar defectos jugables de tareas de acabado. Un salto de escena mediante herramientas de prueba no acredita un recorrido completo.

### Tanda 7 · Arte por época

Editar únicamente fuentes específicas de `art/src/tiles/`. No ejecutar la regeneración global en cada agente. Respetar paletas y colisiones originales. Acordar nombres de tiles antes de producirlos.

| ID     | Depende de | Trabajo y alcance                                                            | Aceptación                                                                                  |
| ------ | ---------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| MV-029 | 016, 027   | LAN: monitor dormido, activo y conectado; silla de la última fila. `lan.ts`. | Variantes con la misma base y silueta. Se reconoce la señal de Mystee sin texto.            |
| MV-030 | 021, 026   | Edad de Oro: puesto cerrado, mesa de firmas y disquetera. `oro.ts`.          | Los objetos permiten distinguir las actividades sin bloquear el puente.                     |
| MV-031 | 022, 025   | Futuro: rack apagado, tráfico automático y señal humana. `futuro.ts`.        | Los tres estados se distinguen en una captura estática y mantienen el tamaño de las celdas. |
| MV-032 | 012        | Portales: pad bloqueado y pad disponible. `fin.ts`.                          | Las siluetas se distinguen a escala nativa. El año sigue legible sobre ambos fondos.        |

### Tanda 8 · Integrar arte y mejorar la lectura

| ID     | Depende de | Trabajo y alcance                                                                                      | Aceptación                                                                                                                              |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| MV-033 | 029–032    | Un único responsable genera recursos con `bun run art` y comprueba `art/aseprite/` y `public/assets/`. | Aseprite disponible, hojas y metadatos válidos, sin cambios ajenos. Si falta Aseprite, declarar el bloqueo y no sustituir recursos.     |
| MV-034 | 026, 027   | Explicar técnicas bloqueadas en `game/battle.ts`.                                                      | Distinguir PM insuficientes, aliado ausente o sin ATB y requisitos de aprendizaje cuando correspondan. Una prueba por motivo aplicable. |
| MV-035 | 008        | Mejorar contexto del selector en `game/menu.ts`.                                                       | Al elegir destinatario se ve el objeto o técnica. Cancelar devuelve al elemento anterior sin gastar recursos.                           |
| MV-036 | 008        | Revisar contraste en `game/ui.ts`.                                                                     | Acciones deshabilitadas distinguibles en todos los temas; medir contraste sobre la ventana real y usar una señal adicional al color.    |

### Tanda 9 · Acabado del primer lanzamiento

| ID     | Depende de | Trabajo y alcance                                                                                                      | Aceptación                                                                                                                                   |
| ------ | ---------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-037 | 033        | Conectar variantes en `game/timeline-art.ts` y `data/timeline.ts`; retirar superposiciones provisionales equivalentes. | Comparar las cuatro cámaras de MV-004. No hay doble dibujo, cambios de colisión ni variantes que sobrevivan a otra partida.                  |
| MV-038 | 034, 036   | Mostrar guardia persistente en `game/battle.ts`.                                                                       | Aparece al aplicar guardia y desaparece al expirar o caer KO. No oculta PV, PM ni ATB.                                                       |
| MV-039 | 010, 019   | Indicar interacción contextual en `game/field.ts`.                                                                     | La señal coincide con la acción real de hablar, guardar, abrir o usar terminal. No aparece durante diálogos ni junto a cofres abiertos.      |
| MV-040 | 020, 028   | Añadir una escena breve de despedida a Una silla más en `game/ending.ts`.                                              | La silla vacía se ocupa antes de los créditos. Puede omitirse y solo aparece en ese final. Preparar la conexión con MV-029 sin generar arte. |

## Siguientes tickets, fuera de la primera entrega

Activarlos al cerrar el hito C y revisar prioridades. Cada fila es independiente salvo las dependencias indicadas. Los tickets que comparten `battle.ts` o `ending.ts` se ejecutan en serie.

| ID     | Depende de | Trabajo y alcance                                                                          | Aceptación                                                                                                                                                      |
| ------ | ---------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-041 | 038        | Añadir texto de debilidad, resistencia, crítico y absorción en `game/battle.ts`.           | Se distingue cada resultado en escala de grises; los números no se solapan.                                                                                     |
| MV-042 | 041        | Dar feedback de derrota en `game/battle.ts`.                                               | La transición muestra la derrota y conserva la opción de continuar con guardado válido.                                                                         |
| MV-043 | 037        | Probar una presentación de jefe con Gran Troll en `data/maps/lan.ts` y `data/speakers.ts`. | Nombre en cabecera, escenario reconocible, transición al ATB sin cortar el diálogo. Evaluar antes de repetir con los otros tres jefes.                          |
| MV-044 | 035, 028   | Mostrar el último paso descubierto en `game/menu.ts`.                                      | El objetivo sobrevive a una recarga, desaparece al completarse y no revela rutas desconocidas.                                                                  |
| MV-045 | 040        | Dar a El último usuario un regreso breve a la Plaza en `game/ending.ts`.                   | El cursor de un hilo nuevo responde al jugador antes de créditos. Omitir la escena sigue siendo posible.                                                        |
| MV-046 | 025–028    | Diseñar política de guardado y Nueva partida+ en `docs/rejugabilidad.md`. Solo diseño.     | Especificar ranuras, protección de la partida anterior, qué se hereda, acceso temprano al jefe y desbloqueo de galería. Requiere aprobación antes de programar. |

## Plantilla para encargar un ticket

> Trabaja en Mediavida Trigger, ticket MV-___ de `docs/tickets-temporales.md`. Lee su fila y la sección correspondiente de `docs/lineas-temporales.md`. Verifica la base local y las dependencias. Respeta el alcance y conserva los cambios previos. Añade o ejecuta la prueba más pequeña que demuestre el criterio de aceptación. No delegues, no edites el tablero ni publiques cambios. Si necesitas otro archivo compartido, informa del bloqueo. Devuelve archivos, prueba, resultado, evidencia y dudas pendientes.

**Registro del coordinador:** por cada ticket activado anotar `ID · responsable · estado · evidencia · bloqueo`. Estados: pendiente, en curso, bloqueado, en revisión, aceptado. Una entrega sin revisar permanece en revisión.
