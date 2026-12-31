# Pausa táctica · tiempo real con pausa frente a turnos (#142 · T10)

**Estado:** experimento aislado ejecutable. **No decide** si compensa mantener el modo de tiempo real con pausa junto al táctico; la decisión es de Luis y sigue pendiente. No modifica el combate ATB, las partidas guardadas ni el código de producción.

## Qué prueba

Una escena mínima y determinista sirve para observar tres cosas antes de ampliar nada:

1. **Pausa, edición de órdenes y reanudación:** con la simulación en pausa se pueden sustituir o quitar órdenes previstas; la vista previa no altera el estado y solo confirmar modifica `Match`. Esperar mientras está en pausa no cambia reloj, PV, posiciones ni órdenes.
2. **Dos unidades disputan la misma casilla:** Vega e Ivo reciben una orden de movimiento a `(4,4)` al mismo tiempo. El desempate es estable por iniciativa (`match.order`): Vega actúa antes. En tiempo real la orden perdedora se cancela al resolverse; en turnos se rechaza al elegirla porque la casilla ya está ocupada.
3. **Un blanco cae antes de actuar:** Vega e Ivo atacan al mismo Ogro. Vega tarda 1 s simulado y lo derriba; el ataque de Ivo tarda 2 s y se cancela al resolver porque el blanco ya cayó. En turnos, la acción de Ivo se rechaza al elegirla.

Además se compara `parallel-orders` (dos desplazamientos independientes) para medir la diferencia de duración simulada entre ejecución simultánea y secuencial.

## Escena y reglas del modelo

- Tablero de **16×9** en coordenadas de mundo (`left: 0`, `top: 0`). Todo lo que queda fuera del tablero es `wall`; dentro todo es `floor`.
- Unidades: Vega (partido, `(3,4)`, velocidad 10), Ivo (partido, `(5,4)`, velocidad 5) y Ogro (enemigo, `(4,2)`, 10 PV, velocidad 5).
- Constantes: `MOVE_STEP_SECONDS = 1` (una celda por segundo simulado), `ATTACK_RANGE = 5`, `ATTACK_DAMAGE = 10`. El retardo de ataque sale de la velocidad: `min(3, 1 + max(0, 2 - floor(velocidad / 5)))` → Vega 1 s, Ivo 2 s.
- **Turnos:** ronda inicial 1, `order[0]` es la unidad activa, se quita al terminar su turno y al vaciarse `order` empieza la siguiente ronda con las unidades vivas. Previsualizar una orden no muta `Match`; `confirmTurn` sí.
- **Tiempo real con pausa:** empieza en pausa a los 0 s con el borrador vacío. `previewDraft` simula sobre una copia; `confirmDraft` sustituye las órdenes pendientes y escribe en `Match` solo al confirmar. `advanceRun` avanza segundos simulados enteros solo si está reanudado. Al reanudar se resuelven primero los movimientos (un paso por segundo) y después los ataques que vencen ese segundo, siempre por iniciativa.
- **Cero azar:** sin tiradas, semillas ni tiempo de pared. Dos ejecuciones producen el mismo informe.
- **Tiempo simulado ≠ tiempo humano:** los segundos de abajo son del modelo, no cronometrajes de personas. La sección de tiempo humano está vacía y pendiente.

## Resultados simulados

Salida de `bun scripts/pausa-tactica.ts` (reproducible, sin datos humanos):

| Escenario       | Modo     | Segundos simulados | Órdenes rechazadas | Órdenes canceladas | Errores |
| --------------- | -------- | -----------------: | -----------------: | -----------------: | ------: |
| cell-contest    | rt-pause |                  1 |                  0 |                  1 |       1 |
| cell-contest    | turns    |                  1 |                  1 |                  0 |       1 |
| target-falls    | rt-pause |                  2 |                  0 |                  1 |       1 |
| target-falls    | turns    |                  1 |                  1 |                  0 |       1 |
| parallel-orders | rt-pause |                  2 |                  0 |                  0 |       0 |
| parallel-orders | turns    |                  4 |                  0 |                  0 |       0 |

- **Errores** = órdenes rechazadas al validarlas + órdenes canceladas después de confirmarlas. En `cell-contest` y `target-falls` ambos modos suman 1 error, pero el origen y el momento son distintos: en tiempo real la orden parecía válida al encolarse y falla al ejecutarse; en turnos se rechaza antes de gastar tiempo simulado.
- **Pausa, edición y reanudación** (`runPauseExperiment`): órdenes iniciales de movimiento para Vega e Ivo; a los 1 s se pausa; avanzar 60 s en pausa no cambia nada; se edita la orden de Ivo para atacar al Ogro; la vista previa original deja al Ogro con 10 PV y la editada con 0 PV sin mutar `Match`; al confirmar no avanza el reloj y sí se registra el cambio; al reanudar termina a los 3 s simulados con 0 errores y el Ogro derribado.
- **Lectura limitada:** en este modelo, la ventaja de duración del tiempo real aparece cuando hay órdenes independientes en paralelo (`2 s` frente a `4 s`), mientras que la disputa de casilla y el blanco caído producen un error en ambos modos con distinta fase y distinto coste simulado. No prueba diversión, comprensión ni carga de interfaz; eso requiere la prueba humana.

## Tiempo humano (pendiente)

El script no mide ni estima tiempos humanos: `humanTime.status` es `"pending"` y `humanTime.measured` es `null`. La comparación con personas sigue el protocolo de [prueba-tactica.md](prueba-tactica.md), añadiendo esta variante en pausa:

| ID  | Orden (ATB / táctica / pausa) | Modo        | Resultado | Tiempo humano (mm:ss) | Errores observados | Comprensión (0–2) |
| --- | ----------------------------- | ----------- | --------- | --------------------- | ------------------ | ----------------- |
| P__ |                               | tiempo real |           |                       |                    |                   |
| P__ |                               | turnos      |           |                       |                    |                   |

Ninguna celda está rellenada por el momento. No sustituir estos huecos por los segundos simulados.

## Criterios para decidir si compensa mantenerlo junto al táctico

Preguntas para Luis, sin respuesta en este ticket:

- ¿La pausa y la edición de órdenes se entienden sin explicación externa en una primera partida?
- ¿La duración real por combate mejora lo suficiente frente a turnos como para justificar otro modo?
- ¿Los errores por órdenes que se cancelan al ejecutarse (casilla disputada, blanco caído) se comprenden como regla o se perciben como fallos?
- ¿Compensa el coste de mantener tres experiencias (ATB, táctica y tiempo real con pausa) y sus pruebas?

## Límites e integración pendiente

- Es una escena aislada: no está conectada a `src/game/battle.ts`, `combat.ts` ni `state.ts`; no hay interfaz, controles, animaciones, sonido ni guardado.
- Solo modela movimiento ortogonal por celda, ataques fijos y desempate por iniciativa. No cubre paredes interiores, mesas, dispositivos, reacciones, reservas ni otras técnicas.
- El ATB existente no se toca y sigue siendo la línea base.
- La integración en el juego y la decisión de producto quedan fuera de este ticket.

## Firmas principales (`scripts/pausa-tactica.ts`)

```ts
createScene(): Match
startRealTime(scenario?: string): RealTimeRun
startTurns(scenario?: string): TurnsRun
createDraft(run: RealTimeRun): Order[]
upsertOrder(draft: readonly Order[], order: Order): Order[]
removeOrder(draft: readonly Order[], orderId: string): Order[]
previewDraft(run: RealTimeRun, draft: readonly Order[]): DraftPreview
confirmDraft(run: RealTimeRun, draft: readonly Order[]): ConfirmResult
pauseRun(run: RealTimeRun): void
resumeRun(run: RealTimeRun): void
advanceRun(run: RealTimeRun, seconds: number): void
previewTurn(run: TurnsRun, order: Order): TurnPreview
confirmTurn(run: TurnsRun, order: Order): TurnConfirm
passTurn(run: TurnsRun): void
runRealTimeScenario(name: ComparableScenario): ScenarioResult
runTurnsScenario(name: ComparableScenario): ScenarioResult
runPauseExperiment(): PauseExperiment
buildReport(): Report
formatReport(report: Report): string
```

## Pruebas

- `bun test tests/t010.test.ts`: 9 pruebas, 157 aserciones; cubren escena aislada, orden de turnos y ronda, congelación en pausa, edición de borrador, vista previa sin mutación, confirmación, disputa de casilla, blanco caído, comparación de duración, determinismo y ejecución real del script con `--json`.
- `bun scripts/pausa-tactica.ts` imprime el informe; `--json` devuelve el mismo informe en JSON.
- `bunx oxfmt scripts/pausa-tactica.ts tests/t010.test.ts docs/pausa-tactica.md` y `bunx oxlint scripts/pausa-tactica.ts tests/t010.test.ts` se ejecutan solo sobre los archivos de este ticket.
