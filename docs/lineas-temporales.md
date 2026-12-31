# Mediavida Trigger · El hilo que cambió el foro

[Ver tickets, dependencias y reparto por tandas](tickets-temporales.md)

**Documento de diseño y continuidad · 30 de diciembre de 2026**

**Estado:** implementación reanudada. Consultar el [registro de coordinación](tickets-temporales.md) para el avance de las pruebas. Este documento amplía el [diseño original](design.md).

## La experiencia que queremos conseguir

Al volver a un lugar conocido, el jugador debería poder decir: «Aquí antes había gente. ¿Esto ha pasado porque cerré aquel hilo?». Después debería poder investigar la respuesta y hacer algo al respecto.

La referencia de Luis es la sensación de descubrir que una decisión cambia el curso de un RPG de viajes temporales. En Mediavida, lo que viaja entre épocas son mensajes, firmas, cuentas, recuerdos y personas que quedaron para jugar. Mantendremos el humor del foro, el pixel art de Aseprite, la música original y el combate ATB sobre el mapa.

**Primer objetivo acordado:** construir una decisión en 2005 que altere de forma visible y jugable 2011 y 2036. Darle un desenlace y comprobar la experiencia completa antes de multiplicar las ramas. Las cuatro rutas, sus nombres y sus recompensas son propuestas de diseño abiertas a revisión.

**Criterio para cada decisión importante:** definir qué sabe el jugador al elegir, qué cambia de inmediato, qué descubre en otra época, qué acción se abre o se pierde y quién lo recuerda al final.

## 1. Punto de partida

La versión original tiene cuatro épocas, ocho mapas y una sola resolución de la historia. Hay libertad para volver a lugares anteriores. Los requisitos principales siempre conducen al mismo combate final.

| Lugar                                           | Qué ocurre en la campaña original                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 2026 · Plaza del Pueblo                         | Un necropost abre un portal. STILES y tute07011988 son necesarios para cruzarlo.                               |
| 2005 · LAN                                      | Mystee es opcional. Vencer al Gran Troll permite salir.                                                        |
| El Fin del Hilo                                 | El Viejo Mod orienta y cura. Hay cuatro portales; 2036 requiere derrotar a Banhammer.                          |
| 2011 · Edad de Oro y Mansión de Mafia           | Don_Verde y Cryoned abren la mansión. Banhammer suelta siempre la Pieza de la Máquina del Bump.                |
| 2036 · Foro Automático y Alcantarillas de Datos | xBoSS abre la trampilla. Tras la IA Suprema aparece el Viejo Mod y permite entrar al Núcleo.                   |
| Núcleo                                          | Se combate contra Lagvos. Los créditos originales muestran a todo el reparto, incluso si Mystee nunca se unió. |

Las dos elecciones del guion original permiten saltar o esperar y entrar o esperar. El karma se gana y se gasta como moneda. Los cofres, jefes y reclutamientos se guardan; los enemigos corrientes reaparecen al volver. La Pieza de la Máquina carecía de uso posterior. Ahí tenemos tres oportunidades: hacer que Mystee importe, dar utilidad a la pieza y convertir los viajes de vuelta en parte de la investigación.

### Evidencia disponible

Cuatro agentes DeepSeek revisaron dos áreas: escenarios e interfaz por un lado; progresión y consecuencias persistentes por otro. La revisión se complementó con **233 capturas del motor original**: 8 mapas, 8 vistas comparativas de jefes, 30 de cofres, 26 encuentros, 6 estados de combate, 130 páginas de texto, 2 decisiones y 23 de menús, tiendas, inicio, guardado, derrota y créditos.

- Galería local: `~/Documents/Mediavida Trigger - revision/Galeria.html`. Ampliar una imagen y comparar con las flechas.
- Resumen visual: `~/Documents/Mediavida Trigger - revision/Mapas.png`.
- Los archivos están fuera del repositorio. Se prepararon posiciones, grupos y marcas de progreso para aislar escenas. Algunas combinaciones, como explorar después de Lagvos, son artificiales. No equivalen a completar todas las rutas ni cubren todas las animaciones.
- **116 pruebas pasaban antes del prototipo**. Falta validar los cambios locales.

## 2. La pregunta de Lagvos

> «Si el foro no se calla nunca, nunca morirá. Por eso lo escribo yo todo.»

Esta frase del guion original sostiene la historia. Lagvos quiere mantener viva la comunidad. Para conseguirlo ha acabado ocupando el lugar de todos los que la formaban.

**Nueva escena propuesta.** Tras derrotar al Gran Troll, los monitores de la LAN se quedan en silencio. El Viejo Mod encuentra un mensaje atascado en la cola:

> Invitado: ¿Hay alguien para jugar mañana?

El jugador aún desconoce quién lo escribió. Al investigar puede descubrir que era Lagvos. Lleva treinta y un años esperando una respuesta. El primer mensaje del Novato puede resolver el conflicto que originó el viaje. Conviene conservar la opción de combatir incluso después de descubrirlo.

La escena necesita tiempo para leer el mensaje, una advertencia específica antes de confirmar y una salida para guardar, hablar con los asistentes o buscar a Mystee. Cancelar nunca debe comprometer una ruta. El Viejo Mod queda junto al escenario para retomar la decisión.

## 3. Cuatro historias posibles

| Decisión en 2005          | Huella en 2011                                                                            | Consecuencia en 2036                                                                 | Resolución propuesta                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| **Cerrar el hilo**        | La quedada nunca se organizó. La plaza está vacía, faltan vecinos y hay menos encuentros. | Servidores apagados. Con xBoSS se abre un atajo al Núcleo que evita a la IA Suprema. | **El último usuario**. Tras derrotar a Lagvos, Novato abre un hilo y decide dejarlo abierto.                               |
| **Dejarlo abierto**       | La quedada crece con inscripciones falsas. Jastro pide comprobar quién acudió.            | Los bots saturan el foro. Las firmas auténticas permiten expulsar a parte de ellos.  | Combatir por **La quedada** o **Después del ruido**, según la ayuda a Jastro. Ceder la cuenta conduce a **Lagvos eterno**. |
| **Guardar una copia**     | El original desaparece. hda recupera un mensaje de un disquete.                           | Reparar el servidor de la LAN habilita una conversación con Lagvos.                  | Contestar para conseguir **Renacimiento** o combatir y conservar **La última copia**.                                      |
| **Investigar con Mystee** | Solo disponible si se reclutó a Mystee antes de decidir. hda rastrea una señal imposible. | La señal conecta el Núcleo con un PC de la LAN.                                      | Responder abre el final secreto **Una silla más**. Combatir deja **La silla vacía**.                                       |

Estos son **ocho epílogos propuestos**. Algunos comparten recorrido y combate. Para que investigar tenga peso propio, diseñar una intervención de Mystee que cambie una acción antes del desenlace. Hoy copia e investigación comparten gran parte del prototipo.

### Tres secuencias que deben poder jugarse de principio a fin

1. **El coste del silencio.** Cerrar el hilo facilita avanzar. En 2011, un puesto vacío y una ausencia reconocible explican el coste. En 2036, xBoSS descubre que la guardiana está desconectada. Dar oportunidad de guardar y volver antes de entrar al Núcleo. Comprobar el nivel del grupo al saltarse combates.
2. **La lista de Jastro.** En 2011, 83 inscritos y una sola persona presente. Jastro pide dos firmas a mano: Kaos junto a la mansión y hda al este del puente. Entregar ambas a Jastro permite reconocer a los firmantes en 2036 y despejar la entrada. Si se ignoró la misión, debe seguir siendo posible terminar y también volver a ayudar.
3. **Contestar a tiempo.** Obtener el registro de hda al este del puente y la pieza del Banhammer en cualquier orden. Regresar a la LAN, hablar con el Viejo Mod e instalar la pieza una sola vez. Volver a 2036. En el Núcleo, señalar la terminal inferior izquierda antes de acercarse al jefe. Permitir desconectar sin perder la oportunidad. Si Novato responde «Yo me apunto», Lagvos pregunta cuántas cuentas debe crear. Novato: «Ninguna. Trae tu PC». Con Mystee, se enciende el monitor desenchufado de 2005.

**Cierre visual deseado:** volver brevemente a un espacio jugable antes de los créditos. En la ruta secreta, la silla antes vacía está ocupada. En la de cierre, el cursor de un hilo nuevo parpadea en la plaza. Los créditos deben recordar el grupo reclutado y las consecuencias personales. Estas escenas todavía están pendientes.

## 4. Dirección visual

Mantener la resolución interna de 256 × 224 y las paletas de cada época. Empezar por parejas de capturas con la misma cámara y el mismo grupo. Si al ocultar el cuadro de texto no se distingue qué ha cambiado, revisar la escena.

| Escena          | Qué debe ver el jugador                                                             | Qué falta producir o comprobar                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| LAN             | Los CRT pasan del spam al silencio, a la actividad o a una señal reconocible.       | Variantes de pantalla en Aseprite, cable, silla y monitor de la última fila. Alinear los cambios con el mobiliario.                                |
| El Fin del Hilo | Cada portal indica su año. El acceso a 2036 muestra un candado hasta desbloquearse. | Probar lectura junto a pilares, personajes y cartel de entrada. Añadir una pista sobre el siguiente paso de cada ruta.                             |
| Edad de Oro     | Ausencia de asistentes, quedada concurrida o zona de recuperación del archivo.      | Puestos cerrados, mesas de inscripción, disquetera de hda, vecinos y recorridos propios. Diferenciar copia e investigación sin depender del color. |
| Mansión         | El martillo pierde su poder y se descubre la pieza.                                 | Vitrina, iluminación y reacción del escenario al terminar la batalla.                                                                              |
| 2036            | Racks inertes, mensajes automáticos o señales humanas intermitentes.                | Hacer visible la lista de Jastro, mostrar supervivientes, revisar accesos y contrastes.                                                            |
| Núcleo          | La terminal interactiva y Lagvos ofrecen dos caminos legibles.                      | Señal que no dependa solo del parpadeo. Escena final propia para cada resolución principal.                                                        |

### Combate, exploración e interfaz

- Dar a Gran Troll, Banhammer, IA Suprema y Lagvos presentación, retrato o cabecera y un motivo visual propio. El fondo original oscurece el terreno común. Conservar la continuidad espacial del combate.
- Mostrar guardia mientras dure; distinguir debilidad, resistencia, absorción y crítico con texto breve además de color. Explicar por qué una técnica está bloqueada: PM, nivel o compañero pendiente.
- Mejorar contraste de acciones deshabilitadas, especialmente en el tema Noche. Dar contexto al selector de objetivo y mostrar la derrota antes de volver al menú.
- Indicar cuándo es posible hablar, guardar o abrir un cofre. Ajustar el ancho de las elecciones y revisar el texto más largo con cada retrato.
- Añadir al menú una breve memoria de hechos descubiertos y del último objetivo. Evitar revelar rutas que el jugador no conoce.

## 5. Estado técnico al pausar

El prototipo está en el árbol de trabajo local de `mediavida-trigger`. **Sin commit, sin validación posterior y sin cambios en los originales de Aseprite.** Revisar los archivos nuevos además de `git diff`. No asumir que el prototipo ya se puede completar.

| Archivos                                                               | Trabajo iniciado                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `src/data/timeline.ts` (nuevo)                                         | Elección y confirmación, variantes de mapas, reparación, terminal y textos de epílogo.                             |
| `src/data/maps/lan.ts`, `oro.ts`, `mafia.ts`, `futuro.ts`, `nucleo.ts` | Conversaciones del Viejo Mod, Jastro, hda y xBoSS, referencias a la pieza, acceso a terminal y reacción de Lagvos. |
| `src/game/field.ts`, `src/game/timeline-art.ts` (nuevo)                | Selección de variantes, portales y superposiciones dibujadas por código. Son provisionales.                        |
| `src/game/dialogue.ts`, `src/game/ending.ts`                           | Ancho del selector, epílogos y reparto según reclutamiento.                                                        |

### Persistencia y compatibilidad

El guardado original usa una ranura local, versión 1 y `state.flags` numérico. El borrador usa `timeline` (1 cierre, 2 abierto, 3 copia, 4 investigación), `record` (registro de hda), `relay` (firmas), `repaired` (pieza instalada), `answered` y `eternal` (resoluciones). `mystee` y `maquina-bump` ya existían.

- Fijar identificadores independientes del orden visual del menú. Mantener el significado de las partidas al añadir opciones.
- `timeline-pending` distingue una decisión aplazada de una partida anterior. Una partida antigua que ya venció al Gran Troll puede volver a la LAN sin que se le imponga otra historia.
- Revisar `fin.ts` y `cueva.ts`: el Viejo Mod aún puede orientar hacia una guardiana que la ruta de cierre se salta. Revisar también el viaje de vuelta, las conversaciones repetidas y las introducciones ya vistas.
- Mantener las definiciones de mapa originales intactas al generar variantes. Verificar que entradas, salidas, puntos de guardado y NPC siguen accesibles. Evitar recalcular mapas completos en cada fotograma.
- Conservar la pieza al cancelar. Consumirla una vez al reparar. Una recarga no debe duplicar recompensas ni hacer que se pierda el acceso a la terminal.
- Decidir si añadimos varias ranuras o copia previa a la decisión. No sobrescribir una partida real durante las pruebas.

## 6. Orden de trabajo cuando Luis decida retomar

1. **Revisar el prototipo.** Leer cambios y archivos nuevos, comprobar tipos, formato, lint, pruebas y compilación. Corregir bloqueos y proteger partidas antiguas.
2. **Completar dos recorridos contrastados.** Cierre frente a investigación con Mystee. Jugar desde la LAN hasta los créditos, incluida una recarga. Comprobar que los cambios se entienden sin consultar esta guía.
3. **Cerrar copia y abierto.** Dar una acción exclusiva a Mystee, convertir la lista de Jastro en misión jugable y mostrar sus consecuencias. Revisar cada epílogo y la coherencia de los diálogos.
4. **Producir arte definitivo.** Comparar composiciones, dibujar variantes en Aseprite y regenerar recursos según el [contrato de arte](asset-contract.md). Revisar animación, colisión y lectura en pantalla pequeña.
5. **Pulir combate y presentación.** Jefes, señales de interacción, estados de combate y cinemáticas. Equilibrar XP, objetos y dificultad de cada recorrido.
6. **Ampliar la rejugabilidad.** Evaluar Nueva partida+, acceso temprano al desenlace, galería de finales y consecuencias adicionales en la Plaza de 2026. Definir qué se conserva al reiniciar. Estas ampliaciones quedan fuera de la primera entrega.

### Pruebas de aceptación

- [ ] Cancelar, aplazar, guardar y regresar sin fijar una decisión accidental. Reclutar a Mystee después de aplazar y comprobar que aparece la cuarta opción.
- [ ] Confirmar cada ruta, guardar, recargar y volver a 2005. La elección sigue siendo la misma.
- [ ] Abrir una partida original anterior a la LAN, otra posterior al Gran Troll y otra en el Núcleo. Conservar inventario, grupo, salida y posibilidad de terminar.
- [ ] Completar cierre con ida y vuelta al Núcleo. Completar abierto con y sin lista. Comprobar que ceder la cuenta exige una decisión deliberada.
- [ ] Completar copia e investigación en ambos órdenes de registro/pieza. Probar reparación cancelada, repetida y tras recargar. Verificar resolución pacífica y combate voluntario.
- [ ] Comprobar los ocho epílogos propuestos, el final original y la ausencia de compañeros no reclutados en los créditos.
- [ ] Repetir capturas en las mismas coordenadas para cada ruta. Examinar portales, CRT, puente, terminal, selector y texto de créditos. Registrar por separado escenas preparadas y partidas jugadas.
- [ ] Desde la raíz del juego: `bun run tsc --noEmit`, `bun run lint`, `bun run fmt:check`, `bun test` y `bun run build`. Añadir pruebas de rutas en `tests/`. No publicar ni hacer commit sin autorización.

**Pregunta para la siguiente revisión:** después de ver las consecuencias en 2036, ¿el jugador quiere volver a 2005 por curiosidad propia? Esa es la señal de que los viajes temporales han cobrado sentido.
