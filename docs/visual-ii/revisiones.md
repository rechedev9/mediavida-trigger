# Visual II · Revisiones independientes

## Segunda fase

- **V54 · #157 — Astra / DeepSeek · PASS tras corrección.** Se retiraron cinco losas sobre el empedrado. La prueba comprueba la superficie completa de cada losa. Tute, la vitrina y el héroe se distinguen con cartel y bajo las copas.

- **V55 · #158 — DeepSeek / Astra · PASS tras corrección.** Los reflejos se limitan al agua. Once pruebas verifican los límites del puesto, la protección de los NPC y el movimiento de cada región en ambas rutas.

- **V56 · #159 — Astra / DeepSeek · PASS.** Papeletas y salida visibles en gris. La chimenea queda fija con movimiento reducido; persiste la animación previa de otros tiles.

- **V57 · #160 — Astra / DeepSeek · PASS.** Siete estados, cuatro rutas y cinco siluetas de terminal. El jefe oculta parcialmente la terminal norte de columna 14, como en la base. El repetidor de entrada muestra su estado. Las 13 pruebas de la sala y sus variantes pasaron.

- **V59 · #162 — Astra / DeepSeek · PASS.** Cinco motivos en el CRT y el suelo para las cuatro rutas y el legado. La flecha se detiene con movimiento reducido. El hexágono del suelo es transitable, aunque puede parecer un panel sólido.

- **V60 · #163 — Astra / DeepSeek · PASS tras corrección.** Cinco poses nuevas por compañero, con cansancio por debajo de un cuarto de PV. Los siete juegos de recursos coinciden con la exportación. La prueba V19 comprueba 489 cuadros y conserva las exigencias de los NPC.

- **V64 · #167 — Astra / DeepSeek · PASS tras corrección.** Cámara y control coinciden en ida, vuelta y omisión. El corte reducido y la omisión se comprobaron por prueba automática. Las simulaciones de retorno ahora avanzan el reloj de la transición y lo restauran al terminar.

## Referencia de la LAN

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
