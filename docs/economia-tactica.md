# Economía táctica: karma, tienda y recuperación entre encuentros (#135 · T86)

**Estado:** análisis hecho sobre los datos y reglas reales del repositorio. Se implementa
`src/game/tactics/rest.ts` (`rest`, `restGain`, `REST_FRACTION`, `REST_MIN_MP`) y sus pruebas.
No se modifican precios, recompensas ni mapas: ninguna ruta queda sin recursos. La integración de
`rest` en el menú táctico (`src/game/tactics/options.ts`) la cierra el hilo padre.

## Qué se mide

1. Cuánto karma y consumibles cuesta llegar al siguiente guardado.
2. Cuánto cuesta curar y reponer consumibles en la tienda real.
3. Si una ruta puede quedar bloqueada al llegar con pocos PM o sin karma.
4. Si repetir un acuerdo genera recursos infinitos.

Las cifras salen directamente de `src/game/state.ts`, `src/data/items.ts`, `src/data/enemies.ts`,
`src/data/party.ts`, `src/data/techs.ts`, `src/data/maps/*.ts`, `src/game/shop.ts`,
`src/game/field.ts`, `src/game/tactics/rewards.ts` y `src/game/tactics/bargain.ts`.

## Punto de partida y tienda real

- Inicio (`newGame`): **50 de karma**, `cafe: 3`, `cerveza: 1`.
- Guardado (`saveMenu`): al abrir el hilo con chincheta el grupo **descansa y recupera todos los PV
  y PM** (`restoreAll`), gratis y sin karma. No se gasta consumible para curar.
- Tienda (`ShopScene`): cobra `itemDef.price` en karma; no admite compra sin saldo, pero no es
  necesaria para avanzar. Se abre en Plaza (`plaza`), LAN (`lan`) y El Fin del Hilo (`fin`; añade
  Café Doble). No hay tienda en Oro, Mansión de Mafia, Futuro, Cueva ni Núcleo, pero todas esas
  salas tienen guardado y se puede volver a `fin`/`plaza`/`lan` por los portales.

| Objeto     | Karma | Efecto            | Karma por PV/PM | Dónde se vende  |
| ---------- | ----: | ----------------- | --------------: | --------------- |
| Café       |    10 | +60 PV            |        0,167/PV | plaza, lan, fin |
| Café Doble |    40 | +200 PV           |        0,200/PV | fin             |
| Cerveza    |    30 | +20 PM            |        1,500/PM | plaza, lan, fin |
| Desbaneo   |    80 | revive al 50 % PV |    efecto único | plaza, lan, fin |

Observación de precio: **Café Doble es un 20 % más caro por PV que Café** (200 PV con cafés cuestan
3,33 × 10 = 33,3 de karma, frente a 40). No bloquea ninguna ruta porque los guardados curan gratis
y los cofres dan Café Doble; si en otro ticket se revisan precios, 33–35 de karma igualaría la
tarifa de Café. No se ha tocado `src/data/items.ts` en este ticket.

## Karma disponible y coste de las rutas

Karma y XP por enemigo (`enemies.ts`): Spambot 4/6, Troll 9/14, Clon 10/15, Multicuenta 16/24,
Flamer 18/28, Cuenta Rara 22/36, Reportón 24/40, Alucinador 26/44, Captcha 28/46, Hilo Duplicado
30/52; jefes: Gran Troll 100/120, Banhammer 200/300, IA Suprema 400/700, Lagvos 0/0.

| Mapa   | Encuentros       | Karma total | XP total | Jefe           | Guardado | Cofres                                 | Tienda |
| ------ | ---------------- | ----------: | -------: | -------------- | -------- | -------------------------------------- | ------ |
| Plaza  | intro guionizada |           8 |       12 | no             | sí       | café ×2, cerveza ×1                    | sí     |
| LAN    | 5 + jefe         |         180 |      242 | Gran Troll 100 | sí       | café ×2, desbaneo ×1, cerveza ×1       | sí     |
| El Fin | 0                |           0 |        0 | no             | sí       | café doble ×1                          | sí     |
| Oro    | 5                |         207 |      328 | no             | sí       | cerveza ×2, café doble ×1, desbaneo ×1 | no     |
| Mafia  | 2 + jefe         |         302 |      464 | Banhammer 200  | sí       | desbaneo ×1, café doble ×2             | no     |
| Futuro | 5                |         280 |      465 | no             | sí       | café doble ×2, desbaneo ×1             | no     |
| Cueva  | 4 + jefe         |         674 |     1162 | IA Suprema 400 | sí       | café doble ×2, desbaneo ×2             | no     |
| Núcleo | jefe             |           0 |        0 | Lagvos 0       | sí       | ninguno                                | no     |

- **Ruta mínima** (intro de Plaza + jefes Gran Troll, Banhammer, IA Suprema y Lagvos):
  **708 de karma y 1 132 de XP**. Los demás encuentros son opcionales y evitables; con todos sale
  un total de 1 651 de karma.
- **Cofres** en total: café ×4, cerveza ×4, café doble ×8, desbaneo ×6. Sumados al inicio quedan
  café ×7, cerveza ×5, café doble ×8, desbaneo ×6 antes de comprar nada. Además Gran Troll e IA
  Suprema sueltan Desbaneo con probabilidad 1 y Banhammer la pieza `maquina-bump`.
- **Coste de llegar al siguiente guardado**: 0 de karma. Todos los mapas tienen al menos una
  chincheta que restaura PV y PM; el gasto real es solo el desgaste de PV/PM de los combates que
  se decidan afrontar. No hay tienda en cinco salas, pero no hace falta comprar nada para cruzar
  hasta la siguiente chincheta.

Conclusión de recursos: ni siquiera la ruta mínima gasta karma en curarse ni en reponerse; con
708 de karma se podrían comprar 70 cafés (4 200 PV), 23 cervezas (460 PM) o 8 desbaneos. **No
procede ajustar precios ni recompensas** para evitar bloqueos.

## Descansar: recuperar PM a cambio de la acción

`rest(m, u)` devuelve una orden «Descansar» para la unidad activa del grupo:

- Recupera `restGain(u) = max(2, ceil(floor(maxMp) × 0,25))` PM, sin pasar del máximo.
- Gasta la acción principal (`spendAction`); no toca pasos, acción adicional, reacción, reserva,
  PV, karma ni consumibles. No usa azar y previsualizar no muta `Match`.
- Aplicar revalida unidad participante, lado grupo, turno activo, vida, acción, PM válidos y que
  falten PM; si falla devuelve `false` sin mutar. Al aplicar registra una línea en el historial.
- Queda deshabilitada con el motivo en `hint` cuando no es la unidad activa, está caída, no tiene
  acción o ya tiene los PM llenos.

| Miembro (nivel 1 / 5 / 10) | maxMp        | PM por Descansar |
| -------------------------- | ------------ | ---------------- |
| Novato                     | 8 / 16 / 26  | 2 / 4 / 7        |
| STILES                     | 14 / 26 / 41 | 4 / 7 / 11       |
| tute07011988               | 4 / 8 / 13   | 2 / 2 / 4        |
| Don_Verde                  | 16 / 28 / 43 | 4 / 7 / 11       |
| Cryoned                    | 12 / 24 / 39 | 3 / 6 / 10       |
| Mystee                     | 6 / 10 / 15  | 2 / 3 / 4        |
| xBoSS                      | 18 / 30 / 45 | 5 / 8 / 12       |

Así, llegar con 0 PM nunca bloquea: cualquier miembro puede gastar una acción para recuperar al
menos una técnica básica (2 PM) sin karma ni consumibles, y `writeBack` devuelve los PM al guardado
al acabar el encuentro. La Cerveza (30 de karma por 20 PM) sigue siendo útil como recarga rápida,
pero no es obligatoria. Descansar no genera recursos infinitos porque consume la acción y el
siguiente turno lo juegan los rivales.

## Acuerdos repetidos

`reward()` en `rewards.ts` marca `reward:${mapa}:${clave}` y, si ya existe, devuelve `[]` sin dar
karma, XP ni objetos. `bargain()` en `bargain.ts` cobra los 30 de karma una sola vez con la bandera
`s3-bargain-paid` (y `s3-bargain` cierra el trato); `run` no concede nada. Repetir un acuerdo no
duplica recursos. Los acuerdos con `deal` sí conceden la misma recompensa que la victoria, pero una
sola vez.

## Límites e integración pendiente

- `rest` es un módulo táctico aislado; `options.ts` ya lo importa y lo agrupa en «Cooperar». No se
  ha integrado en el menú de campo, en la escena ATB ni en el guardado (los PM se llevan al
  guardado mediante `writeBack` al terminar el encuentro táctico).
- Las cifras de karma, XP y cofres son estáticas de los datos; no se ha simulado el daño real de
  cada ruta ni el tiempo humano. La recomendación de no tocar precios es de recursos, no de
  dificultad percibida.
- No se modifica el ATB ni las partidas guardadas.

## Pruebas

- `bun test tests/t086.test.ts`: cubre vista previa sin mutación, gasto de acción, tope en maxMp,
  aviso del PM real, todas las unidades y niveles con 0 PM, casos deshabilitados (no activa,
  caída, sin acción, enemiga, fuera del encuentro, sin PM o PM corruptos), determinismo y datos
  reales de economía (guardados en los 8 mapas, precios, ruta mínima 708 y PM por miembro).
- `bunx oxfmt src/game/tactics/rest.ts tests/t086.test.ts docs/economia-tactica.md` y
  `bunx oxlint src/game/tactics/rest.ts tests/t086.test.ts` se ejecutan solo sobre los archivos de
  este ticket.
