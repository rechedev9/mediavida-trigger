# Dificultad mediante decisiones enemigas (#143 · T40)

**Estado:** experimento aislado reproducible. No modifica `src/`, no decide la dificultad definitiva y
no sustituye la prueba con personas. Los resultados son simulados con un piloto automático; no hay
participantes humanos ni datos inventados. La comparación humana sigue pendiente en
[prueba-tactica.md](prueba-tactica.md).

## Qué prueba

Tres variantes de decisión enemiga sobre los módulos tácticos existentes, sin tocar `scene.ts`,
`battle.ts` ni los PV por defecto de `src/data/enemies.ts`. La misma formación, semilla (`143`) y
tablero 16×9 de la LAN se usan en las tres.

| Variante       | Decisión enemiga                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `base`         | Solo `declareIntent`: objetivo más cercano o zona 3×3 genérica.                                                                |
| `anticipacion` | `declareIntent` + `adapt`: el Troll ataca al aliado más aislado y el Spambot cubre un pasillo (`Aislar`, `Controlar pasillo`). |
| `coordinacion` | `anticipacion` + fuego concentrado: todos los ataques de objetivo único se redirigen al aliado vivo con menos PV.              |

Módulos existentes usados: `createMatch`, `placeUnits`, `makeBoard`, `startRound`, `declareIntent`,
`adapt`, `threatened`, `incoming`, `paths`, `Walk`, `resolve`, `outcome`, `finishTurn`, `strike`.
La previsión y la medida de respuestas no usan azar ni mutan `Match`; solo las acciones confirmadas
mutan el estado local. La resolución de golpes usa un LCG con semilla `143` desde `combat.ts`.

## Formación y condiciones

- Tablero: `makeBoard(mapDef("lan"), { x: 15, y: 3 })`, 16×9 en coordenadas de mundo.
- Formación fijada con `placeUnits`: anclas héroe `(11,7)` y jefe `(16,6)`.
  Quedan: Novato `(12,6)`, STILES `(13,7)`, Don_Verde `(13,6)`; Troll `(16,6)`,
  Spambot `(16,5)`, Clon `(15,6)`.
- Grupo: Novato, STILES y Don_Verde a nivel 4. Enemigos: Troll, Spambot y Clon.
- PV máximos por defecto sin cambios: 320 del grupo; 160 enemigos (Troll 70, Spambot 30, Clon 60).
- Límite de seguridad: 24 rondas. El piloto aliado ataca al enemigo con menos PV y se aparta a una
  casilla legal que reduzca el daño anunciado por las intenciones vigentes.
- **Duración:** rondas y turnos simulados hasta victoria, derrota o límite; no es tiempo de reloj.
- **Daño:** PV efectivamente perdidos por cada bando (`daño al grupo` / `daño a enemigos`).
- **Oportunidad de respuesta útil:** antes de actuar el grupo, un aliado amenazado tiene una celda
  alcanzable con `paths` donde el daño exacto de `incoming` baja estrictamente. `escape` = baja a 0;
  `cover` = baja pero sigue siendo mayor que 0. Un dirigido sin cobertura alcanzable no cuenta como
  respuesta en esta medida.

## Resultados simulados

Salida de `T40_REPORT=1 bun test tests/t040.test.ts` (reproducible, sin datos humanos):

| Variante       | Resultado | Rondas | Turnos | Intenciones | Respondibles / sin respuesta | Oportunidades (escape/cubrir) | Daño al grupo | Daño a enemigos | PV grupo | PV enemigos | Descartada |
| -------------- | --------- | -----: | -----: | ----------: | ---------------------------: | ----------------------------: | ------------: | --------------: | -------: | ----------: | ---------- |
| `base`         | victoria  |      4 |     16 |           8 |                        1 / 7 |                       3 (3/0) |           106 |             160 |  214/320 |       0/160 | no         |
| `anticipacion` | victoria  |      4 |     16 |           8 |                        2 / 6 |                       4 (4/0) |           111 |             160 |  209/320 |       0/160 | no         |
| `coordinacion` | victoria  |      4 |     16 |           8 |                        2 / 6 |                       4 (4/0) |            92 |             160 |  228/320 |       0/160 | no         |

### Lectura de los datos

- **PV por defecto.** Las tres variantes parten de los mismos 160 PV enemigos y conservan las
  definiciones de `enemies.ts`; ninguna aumentó PV ni estadísticas.
- **Duración y daño.** Las tres terminan en 4 rondas y 16 turnos con victoria. El daño recibido varía
  poco: `base` 106, `anticipacion` 111 y `coordinacion` 92. Concentrar el fuego en el aliado con menos
  PV (STILES, con más evasión) no aumentó el daño recibido en esta muestra; no hay evidencia de que
  `coordinacion` sea más difícil.
- **Respuestas útiles.** `base` deja 3 oportunidades en 1 intención; `anticipacion` y `coordinacion`
  dejan 4 oportunidades en 2 intenciones. Todas son `escape`; `cover` no aparece en esta formación.
  Ninguna variante eliminó todas las respuestas útiles, por lo que **ninguna se descarta** con este
  criterio. La regla queda programada: una variante con `opportunities === 0` se marca `discarded` y
  sale de `retained`.
- **Determinismo.** Repetir cada variante con la misma semilla produce el mismo informe; la prueba lo
  comprueba por igualdad profunda.

## Tiempo humano (pendiente)

El experimento no mide tiempos humanos, comprensión ni preferencia. No hay sesiones ni participantes
inventados. La plantilla humana permanece vacía y se remite a [prueba-tactica.md](prueba-tactica.md).

| ID  | Variante | Resultado | Tiempo humano | Comprensión (0-2) |
| --- | -------- | --------- | ------------- | ----------------- |
| —   | —        | —         | pendiente     | pendiente         |

## Reproducción y comprobaciones

```bash
bun test tests/t040.test.ts
T40_REPORT=1 bun test tests/t040.test.ts
bunx oxfmt --check tests/t040.test.ts docs/dificultad-tactica.md
bunx oxlint tests/t040.test.ts
```

En PowerShell, la impresión del informe JSON es `$env:T40_REPORT="1"; bun test tests/t040.test.ts`.

Pruebas de `tests/t040.test.ts`: 5 pruebas y 95 aserciones. Cubren la formación y semilla idénticas,
los PV por defecto, el determinismo de las tres variantes, la inmutabilidad de la planificación y de
la medida de respuestas, las decisiones propias de cada variante, la regla de descarte y el registro
de duración, daño y oportunidades.

## Firmas principales (`tests/t040.test.ts`)

```ts
createExperimentMatch(): Match
planIntents(m: Match, variant: EnemyVariant): Intent[]
responseOpportunities(m: Match, intent: Intent): ResponseOpportunity[]
runVariant(variant: EnemyVariant, seed?: number): VariantReport
runExperiment(): ExperimentReport
```

## Límites e integración pendiente

- Es un experimento aislado: no modifica `src/`, no conecta variantes a `scene.ts` o `battle.ts` ni
  afecta al ATB, al guardado o a la interfaz. La integración de cualquier variante en producción
  queda fuera de este ticket.
- El piloto aliado es simple: solo ataque físico básico al rival con menos PV y desplazamiento para
  evitar daño anunciado. No usa técnicas, objetos, guardia, curación, reanimación, reacciones, combos,
  alcance, dispositivos ni flanqueo.
- La oportunidad de respuesta mide solo evitación por movimiento/cobertura con `paths` e `incoming`;
  respuestas ofensivas, curativas o de guardia no se cuentan. Un dirigido sin cobertura alcanzable
  queda como intención sin respuesta.
- Solo se comparan una formación, una semilla y una composición enemiga; los resultados no son una
  estimación estadística ni una decisión de equilibrio. Falta la prueba con personas y la revisión
  independiente.
