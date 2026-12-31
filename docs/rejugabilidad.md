# Rejugabilidad y Nueva partida+

**Estado:** propuesta de diseño para MV-046. Requiere aprobación antes de programar. No describe cambios implementados.

## Punto de partida real

Hoy `src/game/state.ts` usa una única clave local (`mediavida-trigger.save.v1`), versión 1, con un solo `GameState`. `saveGame` sobrescribe sin aviso y el título solo ofrece «Nueva partida» y «Continuar». `timeline(s)` deriva la ruta de `flags.timeline` (1 cierre, 2 abierto, 3 copia, 4 investigación); sin ese flag, la partida es la original. `epilogue` reconoce nueve resultados: el original y ocho propuestos. Una partida antigua sin ruta no debe recibir una ruta nueva.

## Ranuras y protección

- **Tres ranuras manuales** más una automática. Guardar elige destino y muestra mapa, tiempo, nivel y ruta conocida. Nunca se sobrescribe sin confirmación explícita que identifique la partida que se pierde.
- **Copia anterior:** cada ranura conserva su último guardado previo como respaldo de una sola generación. La automática no pisa la última manual.
- **Migración:** el guardado actual pasa a la ranura 1 sin cambios de contenido. Las partidas de versión 1 siguen cargando. El formato nuevo guarda la ranura y la versión por separado; una ranura corrupta no inutiliza las demás.
- **Nueva partida+** crea una partida nueva en una ranura libre o confirmada. No reescribe la partida completada, que sigue disponible en «Continuar». Cancelar en cualquier confirmación no modifica archivos.

## Qué se hereda

La Nueva partida+ se ofrece solo si existe una partida terminada. Hereda:

- Los ajustes (modo de batalla, tema, música y sonido).
- El registro persistente de finales y recuerdos desbloqueados.
- La marca de Nueva partida+ y las pistas de ruta ya descubiertas, sin revelar rutas desconocidas.

No hereda nivel, experiencia, objetos, karma, dinero, compañeros, banderas de ruta, reparación ni posición. Se empieza en la Plaza de 2026 con el equipamiento inicial. No hay bonificación de combate obligatoria. Las consecuencias adicionales en la Plaza serán cosméticas o informativas y nunca bloquearán el recorrido ni alterarán condiciones de mapas.

## Acceso temprano al jefe

Reservado a partidas Nueva partida+ y desactivado por defecto. Al llegar a El Fin del Hilo, el Viejo Mod ofrece «Recordar el camino»: un atajo explícito al Núcleo con un grupo de nivel y equipo fijos, suficiente para completar ese combate. No fija `timeline`, no activa finales propuestos y conduce al final original; las rutas cerrada, abierta, copia e investigación siguen exigiendo su recorrido completo. Puede rechazarse y no se puede volver atrás una vez iniciado el combate. Las partidas antiguas y la primera partida no lo ven. Si el jugador completa el atajo, se registra solo el final original.

## Galería y desbloqueo

El registro de galería vive en una clave local independiente de las ranuras (`meta`), porque sobrescribir o borrar una partida no debe borrar lo descubierto. Cada final tiene un identificador estable, separado de `flags.timeline` y del orden del menú.

- Un final se desbloquea al alcanzarlo por primera vez, antes de los créditos. El atajo desbloquea únicamente el original.
- La galería muestra nueve entradas: el original y los ocho epílogos. Las bloqueadas usan silueta y una pista sin argumento; las abiertas permiten releer título y texto del epílogo.
- Una partida antigua terminada antes de existir la galería no desbloquea nada por inferencia: debe volver a completarse. Borrar el progreso de galería exige confirmación aparte y no toca las ranuras.

## Pendiente de aprobación

Confirmar tres ranuras, respaldo de una generación, herencia sin ventajas, atajo solo al final original y galería independiente. Después podrán definirse pruebas de migración, sobrescritura cancelada, herencia, atajo y desbloqueo.
