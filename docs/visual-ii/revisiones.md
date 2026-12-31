# Visual II · Revisiones independientes

## Comparación después de optimizar

Las 15 comparaciones específicas de V59 dieron imágenes idénticas. Al repetir las 73 capturas de integración de `0d161d6` en `14eba64`, 65 archivos coincidieron byte por byte, incluidos los 27 tácticos. En las ocho imágenes del Núcleo se observaron diferencias máximas de dos niveles por canal RGB sobre 255 y ninguna en alfa. En el diálogo de Lagvos cambiaron 8.311 píxeles en un nivel como máximo. No se apreciaron cambios de geometría ni de texto.

## Segunda fase

- **V54 · #157 — Astra / DeepSeek · PASS tras corrección.** Se retiraron cinco losas sobre el empedrado. La prueba comprueba la superficie completa de cada losa. Tute, la vitrina y el héroe se distinguen con cartel y bajo las copas.

- **V55 · #158 — DeepSeek / Astra · PASS tras corrección.** Los reflejos se limitan al agua. Once pruebas verifican los límites del puesto, la protección de los NPC y el movimiento de cada región en ambas rutas.

- **V56 · #159 — Astra / DeepSeek · PASS.** Papeletas y salida visibles en gris. Tras corregir también el movimiento residual de V53, el decorado de la LAN y la Mansión en reducido conserva todos sus píxeles entre 1 y 1,45 s. En modo normal coincide con el control.

- **V57 · #160 — Astra / DeepSeek · PASS.** Siete estados, cuatro rutas y cinco siluetas de terminal. El jefe oculta parcialmente la terminal norte de columna 14, como en la base. El repetidor de entrada muestra su estado. Las 13 pruebas de la sala y sus variantes pasaron.

- **V58 · #161 — DeepSeek / Astra · PASS tras corrección.** [Canales de datos](v58.md). F2 verificado en Chrome: el tablero reducido conserva la intención y los peligros sin cambios de píxeles entre las dos capturas.

- **V59 · #162 — Astra / DeepSeek · PASS.** Cinco motivos en el CRT y el suelo para las cuatro rutas y el legado. La flecha se detiene con movimiento reducido. El hexágono del suelo es transitable, aunque puede parecer un panel sólido.
  La revisión posterior de la caché confirmó 15 capturas idénticas a `0d161d6` en cinco variantes, incluida la cámara desplazada. Tras el primer dibujo, la ruta abierta pasa de 2.875 a 17 llamadas a `fillRect` y añade una a `drawImage`.

- **V60 · #163 — Astra / DeepSeek · PASS tras corrección.** Cinco poses nuevas por compañero, con cansancio por debajo de un cuarto de PV. Los siete juegos de recursos coinciden con la exportación. La prueba V19 comprueba 489 cuadros y conserva las exigencias de los NPC.

- **V61 · #164 — DeepSeek / Astra · PASS.** Las parejas de la LAN y la Plaza interrumpen sus gestos al hablar y retoman la fase vigente al cerrar el diálogo. Ciclos de 5,4 y 6,4 segundos, estáticos con movimiento reducido.

- **V62 · #165 — Astra / DeepSeek · PASS.** Se revisaron las tres actuaciones con sus ramas, paginación, cancelación y lectura F2. La exportación de los retratos de Tute y Mystee coincide con los recursos del juego.

- **V63 · #166 — Astra / DeepSeek · PASS.** Por debajo de la mitad de PV los cuatro jefes cambian de pose o aspecto. El revisor comprobó 48 casos, el reinicio, los tiempos de ataque y la exportación de las cinco hojas.

- **V64 · #167 — Astra / DeepSeek · PASS tras corrección.** Cámara y control coinciden en ida, vuelta y omisión. El corte reducido y la omisión se comprobaron por prueba automática. Las simulaciones de retorno ahora avanzan el reloj de la transición y lo restauran al terminar.

- **V65 · #168 — Astra / DeepSeek · PASS tras corrección.** Los cuatro símbolos se seleccionan por identificador de ruta. El aliado requiere una bandera de acuerdo activa. Se verificaron los ocho epílogos, los saltos y la vuelta sin decidir.

- **V66 · #169 — DeepSeek / Astra · PASS tras corrección.** [Auditoría final](v66.md). El revisor recalculó los tiempos y verificó las 40 escenas. El Núcleo recupera la mediana y el p95 de la base. Se documentan el coste adicional de cinco zonas y las pruebas físicas pendientes.

## Referencia de la LAN

En la optimización posterior de V46 se compararon 49 PNG, 17.664 bordes y 736 sombras con `0d161d6`, sin diferencias. La mediana del coste de dibujar el borde bajó un 58,2 %; la de la escena junto al monitor, un 3,1 %. El dibujo agrupa rectángulos con `beginPath()`, por lo que debe ejecutarse fuera de trazados pendientes.

Base de comparación: `ecb5620`. [Plan de trabajo #146](https://github.com/rechedev9/mediavida-trigger/issues/146).
Cada fila recoge el resultado de la revisión del ticket. La validación integrada de la LAN corresponde a V53 y la de campaña a V66.

| Ticket     | Implementación / revisión | Resultado            | Evidencia y límites                                                                                                                                                         |
| ---------- | ------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V44 · #147 | Astra / DeepSeek          | PASS tras corrección | [Dirección B](v44.md). Se incorporaron las fuentes y el script solicitados. El revisor reprodujo los 72 PNG.                                                                |
| V46 · #149 | DeepSeek / Astra          | PASS                 | [Reflejos](v46.md). Sin cambios con el CRT apagado. Medir el coste de las máscaras en V66.                                                                                  |
| V48 · #151 | Astra / DeepSeek          | PASS                 | Seis familias de dispositivos, 14 estados en la lámina de color y gris, foco en panel y F2. La prueba automática de siluetas cubre diez; el resto se comprobó en la lámina. |
| V45 · #148 | Astra / DeepSeek          | PASS tras corrección | Pruebas añadidas para siete bancadas, cuatro asientos vacíos y el camino al registro. Reexportación idéntica de los cuatro recursos.                                        |
| V51 · #154 | Astra / DeepSeek          | PASS tras corrección | Cinco pruebas nuevas: reserva fallida, cancelación, orden caducada y éxito con ambas preferencias de movimiento. 126 de daño y 4 PM por participante.                       |
| V47 · #150 | Astra / DeepSeek          | PASS tras corrección | Hoja táctica de 32×32 independiente de la clásica de 64×64. Reexportación y carga alternativa verificadas por el revisor, además de barras y selección.                     |
| V50 · #153 | Astra / DeepSeek          | PASS                 | La onda de Flame afecta solo al área anunciada. El aliado exterior permanece intacto y los tres fotogramas reducidos coinciden.                                             |
| V52 · #155 | Astra / DeepSeek          | PASS                 | Cuatro temas y F2: daño base 44 y previsión 22/22/44. Las teclas de confirmación se verificaron por prueba automática.                                                      |
| V49 · #152 | DeepSeek / Astra          | PASS tras corrección | El enlace y el anillo permanecen visibles bajo la cruz. La prueba comprueba los píxeles finales de la escena, con y sin movimiento reducido.                                |
| V53 · #156 | DeepSeek / Astra          | PASS                 | [Validación de la LAN](v53.md). Continuar con P2. Salida preparada y movimiento residual documentados.                                                                      |
