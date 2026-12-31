# Accesibilidad del tablero táctico (T66 · #76)

**Estado:** revisión técnica automatizada con pruebas sobre los dibujantes sueltos del tablero.
No sustituye la prueba visual humana ni una captura real en navegador.

**Alcance de esta entrega:** solo `tests/t066.test.ts` y este documento. No se modificó código
de producción.

## Qué se comprueba

### Cuatro temas

`tests/t066.test.ts` recorre los cuatro temas de `WINDOW_THEMES` (Mediavida, Clásico, Noche y
Bosque) con `setWindowTheme`. En cada uno comprueba que:

- `drawOrder` pinta el borde del chip activo con el acento del tema (`theme.tint`) y mantiene el
  texto activo blanco sobre `#3c2818`.
- El foco de selección (`#f8f8f8`), el borde de peligro (`#ff5a5a`), el aviso de golpe directo
  (`#ff8a5c`) y la zona peligrosa (`#ffd166`) conservan su geometría y su contraste sobre la
  parte superior e inferior de la ventana de cada tema.
- Las marcas de aliado y rival afectados por peligro siguen presentes y dentro del tablero.
- La ayuda de peligro y cobertura se dibuja y se lee en los cuatro temas.

Contraste WCAG calculado con los colores actuales (el test exige al menos 4.5:1 en cada tema):

| Elemento                           | Color                    | Peor contraste observado |
| ---------------------------------- | ------------------------ | ------------------------ |
| Foco y selección                   | `#f8f8f8`                | 13.17:1 (Clásico)        |
| Borde de peligro                   | `#ff5a5a`                | 4.57:1 (Clásico)         |
| Aviso de golpe directo             | `#ff8a5c`                | 6.02:1 (Clásico)         |
| Zona peligrosa                     | `#ffd166`                | 9.70:1 (Clásico)         |
| Texto activo sobre fondo activo    | `#ffffff` / `#3c2818`    | 13.92:1                  |
| Acento del tema sobre fondo activo | `theme.tint` / `#3c2818` | 5.66:1 (Mediavida)       |

Este contraste se mide contra `theme.top` y `theme.bottom`, no contra el fondo real del campo
que queda detrás del velo `#04062355` del tablero.

### Formas distintas

| Uso                         | Dibujante      | Geometría comprobada                                                                                     |
| --------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| Selección / foco del cursor | `drawPath`     | Ocho tiras en L de 1 px en las esquinas, sin cruz ni relleno central                                     |
| Alcance disponible          | `drawPath`     | Puntos de 4×4 px (`#5fd7ff`)                                                                             |
| Ruta activa                 | `drawPath`     | Relleno translúcido de 16×16 px                                                                          |
| Amenaza de golpe directo    | `drawWarnings` | Esquinas de 4×1 y 1×3 px más cruz central de 2×2 px (`#ff8a5c`) e icono en cabecera                      |
| Zona peligrosa anunciada    | `drawWarnings` | Borde punteado y trama diagonal de píxeles de 1×1 px (`#ffd166`) más icono de 5×5 px                     |
| Peligro en casilla          | `drawDanger`   | Relleno de 16×16 px y borde de 1 px; aliado afectado con `!` (2×5 y 2×2) y rival con rombo (fila de 8×2) |
| Cobertura                   | `drawShelter`  | Escudo de 7×8 px (42 píxeles) más porcentaje `35%` sobre fondo `#101828`                                 |

`src/game/tactics/shelter.ts` exporta `drawShelter(ctx, m)`: pinta en la esquina superior
izquierda de la casilla (origen del tablero en `y=32`) la insignia de escudo y el porcentaje
`Math.max(1, Math.round(cover * 100))` en cada unidad aliada viva con cobertura mayor que 0
frente a un rival vivo que la apunta con una intención directa o que está a una distancia
Manhattan menor o igual que `SHELTER_RADIUS` (4). Ignora ataques de área, caídos, rivales lejanos
que no apuntan y casillas fuera del tablero; no muta `m` ni usa azar. Si la casilla está pegada
al borde derecho, la insignia se desplaza a la izquierda para no salirse de los 256 px. El test
comprueba la geometría, el texto, los bordes del tablero, los casos con y sin cobertura y su
contraste en los cuatro temas. `scene.ts` todavía no llama a `drawShelter`; la integración y las
capturas del escenario completo quedan para el siguiente paso.

### Movimiento reducido y preferencia guardada

- La preferencia `settings.reducedMotion` se conserva al guardar y cargar (`serialize` y
  `parseSave`). Una partida con `false` guardado sigue en `false` aunque el sistema pida
  movimiento reducido, y viceversa.
- Con la preferencia activa, `fadeTo` limita un destello de color a un máximo de 0.25 de alfa y
  `shake` no agita la cámara. Los dibujantes tácticos no producen destellos propios.
- `drawUnits` con tiempo `0` (la llamada que hace el tablero con movimiento reducido) no parpadea
  ni balancea el marcador activo; la cifra de daño sigue visible. Con tiempo `0.3` sí aparece el
  parpadeo y el balanceo, y el test comprueba que ambos resultados difieren.
- `Walk` con movimiento reducido completa el desplazamiento al construirse: actualiza la
  posición, gasta los pasos y queda en animación `idle-side`; `update(0)` devuelve `true`.
  `finishTurn` quita al actor activo de `order` y `drawOrder` muestra al siguiente. Sin movimiento
  reducido, el mismo recorrido sigue esperando animación.
- Un turno se comprende sin animaciones: la cola, el foco, el alcance, la ruta, las amenazas, el
  peligro, el escudo de cobertura y la cifra de daño se dibujan igual con movimiento reducido.

## Evidencia reproducible

- `bun test tests/t066.test.ts`: **8 pruebas, 395 aserciones, PASA**.
- `bunx oxlint tests/t066.test.ts src/game/tactics/shelter.ts`: sin avisos.
- `bunx oxfmt tests/t066.test.ts docs/accesibilidad-tactica.md src/game/tactics/shelter.ts`:
  formateado.

Los tests usan un contexto 2D simulado que registra `fillRect`, `fillText` y el alfa. No cargan
fuente ni hojas de sprites reales: `drawUnits` se prueba con las formas de respaldo.

## Límites y pendientes

- **Integración pendiente de `scene.ts`:** `drawShelter` está probado como módulo suelto, pero
  el escenario táctico todavía no lo llama. Las pruebas usan módulos sueltos (`actors`,
  `budget`, `cursor`, `danger`, `help`, `ribbon`, `shelter`, `warnings`, `walk`, `game` y
  `state`) y no cubren `TacticalScene.update`, la espera entre acción y menú, la entrada real de
  teclado ni una captura del tablero completo; eso queda para la integración y las pruebas de
  escena posteriores.
- **Cobertura:** el escudo y el porcentaje ya tienen dibujante propio y forma verificada
  (`drawShelter`), pero no se ha comprobado su legibilidad junto a sprites reales, marcas de
  peligro y avisos superpuestos en una captura. El porcentaje usa el ancho de fuente simulado
  de los tests; con la fuente real de 12 px el ancho puede variar.
- **Sin render real:** no se ha abierto el juego en Chrome, no se han probado monitores, escalas
  ni daltonismo, y el contraste del tablero se calculó sobre los colores de la ventana, no sobre
  el fondo del campo. El movimiento reducido se probó en los dibujantes y en `Walk`, no en una
  partida completa con aciertos y fallos reales.
- **Guardado del tema:** se comprueban los cuatro temas con `setWindowTheme`, pero no que la
  preferencia de tema del menú se guarde y restablezca en la misma prueba.
- **Prueba humana pendiente:** estas pruebas no sustituyen la observación de legibilidad con
  jugadores nuevos ni la prueba de accesibilidad visual descrita en `validacion-visual.md`.
