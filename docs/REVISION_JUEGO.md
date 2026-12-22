# Revisión del juego: lista priorizada

Auditoría del código del servidor (`server/src`) a fecha 22-12-2026. Cada punto indica **qué pasa**, **dónde** (archivo:línea aproximada) y **qué proponemos**. Los números de balance son una primera propuesta para discutir, no valores cerrados.

Prioridades:
- **P0**: agujero de seguridad o exploit que rompe la partida. Arreglar ya.
- **P1**: bug que hace que una mecánica no funcione como se anuncia.
- **P2**: balance. El juego funciona, pero la mecánica no genera decisiones interesantes.
- **P3**: limpieza, código muerto, documentación.

Las referencias de reglas actuales están en [GAME_REFERENCE.md](../GAME_REFERENCE.md).

---

## 0. Seguridad y bugs críticos (P0)

> **Estado (22-12-2026): los ocho puntos están corregidos en `feature/panel-batalla`.** Cambio de balance asociado: sin la cosecha doble, el oro de la cosecha llega al tesoro solo por impuestos, así que los ingresos directos bajan hasta que se acumulan las reservas de los feudos. Los bots vuelven a reclutar (antes el `NaN` se lo impedía).

| # | Problema | Dónde | Propuesta |
|---|---|---|---|
| 0.1 | **Inyección SQL.** `POST /territory/upgrade` mete `req.body.building_type` directamente en `UPDATE territory_details SET ${building_type}_level = $1`. `validateUpgrade` devuelve `null` para tipos desconocidos y no se rechaza. Cualquier jugador con sesión puede escribir columnas arbitrarias de sus feudos. | `models/KingdomModel.js:80` (`ApplyUpgrade`), `services/KingdomService.js:~143`, `logic/infrastructure.js:24-51` | Lista blanca de tipos (`farm`, …). Rechazar con 400 todo lo demás. Comprobar el oro dentro de la transacción. |
| 0.2 | **Reclutar no gasta población.** `executeRecruitment` llama a `calcRecruitablePool` y `deductFromNetwork` sin `currentTurn`. `fiefAvailable` da `NaN`, la comprobación pasa y no se resta nadie. Afecta al reclutamiento simple, al masivo y a los bots. | `logic/gameActions.js:140,187`, `services/ArmyService.js:89`, `services/AIManagerService.js:766,993,1309` | Pasar `currentTurn` en todas las llamadas. Si el valor no es numérico, lanzar error en vez de dejar pasar. |
| 0.3 | **La cosecha paga dos veces.** Se suma a `territory_details.gold_stored` **y** a `players.gold`. Después `gold_stored` vuelve a tributar y el recaudador lo descuenta. | `logic/turn_engine.js:171-199` | Elegir un único destino. Recomendado: solo `gold_stored` y que llegue al tesoro por impuestos. Así la comarca y la tasa importan. |
| 0.4 | **Bomba de oro en el mercado.** Toda la orden se valora al precio de antes de operar. Ejemplo: comprar 40k de comida a 11, la reserva baja, el precio sube a 50, vender a 45. Ganancia: +1,36 M por ciclo. | `services/MarketService.js:11-26, 204-205, 326-327` | Valorar por tramos (integral del precio) o limitar cada orden a un % de la reserva. Diferencia compra/venta de al menos un 10 %. |
| 0.5 | **Hijos gratis bajo demanda.** `POST /characters/:id/procreate` crea un hijo sin coste, sin comprobaciones y sin respetar el tope de familia. Es la única forma de conseguir habilidades. | `routes/api.js:521`, `services/CharacterService.js:317` | Quitar la ruta o protegerla como herramienta de admin. |
| 0.6 | **Adoptar es gratis.** La interfaz anuncia 100.000 de oro, pero `Adopt` no cobra nada. | `services/CharacterService.js:375`; UI en `CharacterPanel.vue:106,111` y `DynastyNode.vue:53` | Cobrar 100.000 dentro de la transacción, o cambiar el texto. |
| 0.7 | **El recaudador puede tumbar el turno.** `processTaxCollection` devuelve `undefined` en las ramas de salida. `incomeByPlayer.get` lanza una excepción y se deshace el turno entero. | `logic/tax_collector.js:29,43` | Devolver siempre un `Map` vacío. |
| 0.8 | **Oro ×100 fuera de producción.** Si `NODE_ENV` no es `production`, el oro inicial se multiplica por 100. Un despliegue mal configurado regala 100 M. | `config/constants.js:9-10`, `logic/playerInit.js:440-441` | Controlarlo con una variable explícita (`DEBUG_GOLD=1`), no con `NODE_ENV`. |

---

## 1. Motor de turnos y movimiento

### Bugs (P1)
- **Movimiento fuera de la transacción del turno.** El movimiento de ejércitos, la recuperación y el movimiento de personajes usan su propia conexión. Si el turno falla y se deshace, los ejércitos ya se han movido y se moverán otra vez. También puede haber bloqueos con la destrucción de puentes. `turn_engine.js:1293-1296, 1905-1912`, `ArmySimulationService.js:593-821`. **Propuesta:** pasar el `client` del turno, con un savepoint por ejército.
- **(Corregido 22-12-2026) Los turnos saltados se saltan eventos.** Los disparadores comparan por igualdad de fecha: día 1, 2, 10 y 25; días del año 75 y 180. Si el servidor estuvo parado, se pierden cosechas, impuestos y soldadas. El censo (`(turn-1)%30`) y la cosecha (`turn%365`) se van desalineando. `turn_engine.js:1774`, `gameCalendar.js:110-123`. **Propuesta:** disparar por intervalo ("se cruzó el día X desde el último turno procesado").
- **Rutas que nunca se revalidan.** Si se demuele un puente, el ejército se queda atascado. Si otro código mueve un ejército (retirada, rebeldes), salta siguiendo la ruta vieja. `resistance_system.js:487,532,571`.
- **Ejércitos embarcados rotos.**
  - `MoveArmy` ignora `transported_by`.
  - Embarcar no borra la ruta (`NavalModel.js:267-274`).
  - El ejército sigue en el hexágono donde embarcó y cobra, come y se recupera como si estuviera en casa.
  - Los trabajadores dentro de una flota siguen moviéndose (`WorkerModel.js:210-215`).
- **Personajes que atraviesan todo.** Van en línea recta a 3 hexágonos por turno, sin mirar el terreno. Los cautivos pueden irse andando porque `MoveCharacter` y `getMoving` ignoran `army_id`, `is_captive` y `transported_by`. `CharacterService.js:584`, `CharacterModel.js:105`.
- **Ejércitos en hexágonos neutrales no pagan soldada.** Una comparación con `NULL` falla. `turn_engine.js:312,325`.
- **La escaramuza quita `force_rest` aunque la estamina sea 0.** `CombatService.js:1181`.
- **Resolución H3 incorrecta.** `MAP.H3_RESOLUTION = 8`, pero el mapa es de resolución 7. `BotService.js:14` usa 8 para el spawn.

### Balance (P2)
- **El terreno no reduce los hexágonos por turno, solo gasta estamina.** Velocidad 3, avance sostenido en hexágonos por turno:

  | Terreno | Avance |
  |---|---|
  | Llano | 1,2 |
  | Bosque | 0,55 |
  | Pantano | 0,36 |
  | Montaña | 0,19 |

  La velocidad apenas importa a largo plazo: 1,2 a velocidad 3 frente a 1,43 a velocidad 5. **Propuesta:** puntos de movimiento por turno igual a la velocidad, y cada hexágono cuesta su `movement_cost`. Estamina = 1 por punto gastado. La estamina pasa a ser fatiga de marcha forzada, no el límite principal.
- **El colapso es muy duro.** Con estamina 0 hay 7 turnos de bloqueo (se libera a 25 recuperando +4 por turno). Propuesta: liberar a 15 o recuperar +6.
- **Las unidades de velocidad 1 y 2 lastran al ejército entero.** Asedio a velocidad 1; Triarii, Pretorianos y Lanceros del Norte a velocidad 2. Propuesta: asedio a velocidad 2 y nada por debajo de 2.
- **La comida no importa al lado del oro.** 1000 Hastati comen unos 30 de comida al mes y cuestan 6000 de oro al mes. Propuesta: subir el factor de comida militar de 0,03 a 0,15–0,2, o bajar el oro.
- **Las flotas no tienen mantenimiento ni estamina.** `upkeep_gold` nunca se cobra (`NavalModel.js:10`).
- **Rendimiento de A\*.** Hace una consulta SQL por nodo y la lista abierta es un array ordenado. Propuesta: precargar el terreno del área y usar un montículo binario.

---

## 2. Combate

### Bugs (P1)
- **Las treguas y la ventana de campaña se saltan.**
  - `manualAttack` comprueba el cooldown, pero no la ventana de campaña (`CombatService.js:45`).
  - Las rutas de conquista (`KingdomService.js:520,793`, bots) no la comprueban.
  - Nunca se consulta `player_relations`: se puede atacar a un aliado.
- **(Corregido 22-12-2026) `conquerFief` no comprobaba su propio cooldown.** Ahora el enfriamiento de 3 turnos se comprueba y se aplica, pero solo contra feudos de otro jugador; la tierra sin dueño no tiene espera. El popup del ejército muestra los turnos que faltan.
- **`grace_turns` no protege de la conquista.** Solo bloquea los refuerzos (`ArmyService.js:1043`).
- **Caída de capital desproporcionada.** Conquistar la capital transfiere **todas** las comarcas y feudos (`conquest_system.js:131-158`). La capital de un señorío transfiere la comarca entera (`KingdomService.js:730,1020`; `AIManagerService.js:1637`).
- **`terrain_types.defense_bonus` no se usa.** Bosque 30, Cerros 40, Montaña 80, Puente 200: nada de eso entra en el cálculo. `CombatModel.js:49`.
- **La milicia ignora el terreno, las fortificaciones y las guarniciones.** `defense_level` nunca se escribe salvo al resetear.
- **Las unidades de asedio no hacen nada.** Onagro y Ariete tienen ataque 1, defensa 1 y PV 1, cuestan 1200 y su mantenimiento es de 250 al mes. No hay ninguna regla de asedio que las use.
- **Cautivos en limbo.**
  - `getCommanderForArmy` no filtra `is_captive`.
  - Si el ejército captor se destruye, `captured_by_army_id` pasa a `NULL` pero `is_captive` sigue `TRUE` (`sql/039`).
- **El bono de comandante no coincide entre interfaz y combate.** La interfaz muestra un 10 % fijo (`constants.js:110`, `ArmyModel.js:48`). En combate se aplica 2 % × floor(nivel/10).
- **La experiencia de tropa se acumula pero no hace nada.** `initial_experience` tampoco se usa.

### Balance de resultados (P2)
- **Combate 100 % determinista, con una franja de empate absoluta de 0,02.** Entre tropas iguales, el atacante necesita al menos 1,31:1 para ganar. Por debajo de 0,84:1 gana el defensor. Entre medias, empate. 100 contra 100 Hastati en llano: empate, con 5 bajas por bando.
  **Propuesta:** franja de empate relativa (±10 % del ratio) y aleatoriedad de ±10–15 % por bando.
- **El aislamiento ×0,5 y la estamina mínima ×0,1 son castigos enormes.** Un ejército con estamina 20 rinde una décima parte. Propuesta: aislamiento ×0,75 y mínimo de estamina 0,5.

### Bajas (P2)
- **Las batallas apenas matan.** Muere entre el 4 y el 10 % por batalla. Aniquilar un ejército exige una ventaja de 24:1. Cada soldado mata unos 0,04 enemigos por batalla. Las bajas son `ceil(qty·rate)` por pila y todas son muertes: no hay heridos.
  **Propuesta:**
  - subir `SCALE` de 0,10 a ~0,25;
  - persecución: el perdedor pierde un 10–20 % extra si el ganador tiene caballería;
  - que el 30–50 % de las bajas sean heridos que se recuperan en territorio propio.
- **El botín por ratio está bien acotado** (25–75 % de las provisiones). Revisar después de cambiar la letalidad.

### Experiencia y comandantes (P2)
- **Subir de nivel es prácticamente imposible.** Pasar de nivel 10 a 11 cuesta 100 XP, unas 20 victorias. El bono sube un 2 % cada 10 niveles, más de 200 batallas. Propuesta: bono por nivel (1 % por nivel, máximo 20 %) y una curva de XP más corta.
- **Una sola fórmula de bono de comandante.** Compartida por la interfaz y el combate.
- **XP de tropa → veteranía:** +1 % de ataque y defensa por cada 10 puntos de XP, con un máximo de +10 %.

---

## 3. Economía

### Bugs (P1)
- Cosecha doble (0.3) y recaudador que tumba el turno (0.7): corregidos.
- **La cosecha de emergencia nunca se dispara.** `turn_engine.js:150`.
- **El deterioro está desactivado** (`building_decay.js:46-57`). Por eso:
  - el acceso a cantera (20.000 al mes) no sirve para nada;
  - `CONSERVATION_DECAY_PERCENT` no se usa.
- **La exploración está desactivada y rota.** El código busca los terrenos `'Mountains'` y `'Hills'` en inglés (`discovery.js:7`). Está desactivada en `turn_engine.js:911` y `KingdomService.js:72`. La producción de madera, piedra y hierro está comentada.
- **`players.tax_percentage` solo se registra en el log.** El resumen de economía estima los ingresos aplicando la tasa del jugador a todo el oro (`EconomyService.js:42`).
- **Los tributos ignoran el oro de la cosecha.** Solo se calculan sobre los impuestos.
- **El oro se comprueba fuera de la transacción** en `UpgradeBuilding` y `UpgradeFiefBuilding` (`KingdomService.js:145-151, 289-309`).

### Balance (P2)

Modelo actual: 19 feudos, unos 22.800 habitantes.
- Ingresos de unos 228.000 al mes, de los que la mitad viene de la cosecha doble.
- Con 50 feudos, unos 600.000 al mes.
- El ejército inicial cuesta un 5 % de los ingresos. **Nunca se llega a la bancarrota.**

- **El multiplicador de oro de la cosecha (300) lo tapa todo.** Cada feudo cosecha `pop × 30` dos veces al año. **Propuesta:** bajarlo a ~100 y, sobre todo, quitar el doble abono. El objetivo: que un ejército de 10.000 hombres (~60.000 al mes) cueste el 40–60 % de los ingresos de un reino de 50 feudos.
- **Colonizar cuesta 100 de oro, sin tope.** Cada colonia devuelve unos 4.000 al mes más 36.000 por cosecha: bola de nieve. **Propuesta:** coste creciente, `1000 × (1 + feudos/20)²`, o un tope blando por rango.
- **Las granjas no compensan.** Recuperar la inversión lleva más de 100 años. Propuesta: +25 % de comida por nivel, o un coste base de 1000.
- **Los edificios no tienen mantenimiento.** Valen lo que se ingresa en 2–7 días. Propuesta: mantenimiento mensual del 1–2 % del coste, o reactivar el deterioro.
- **Comida civil: déficit estructural, pero la semilla inicial dura más de 30 años.** Revisar las reservas iniciales o el consumo para que la comida importe antes.
- **Penalización por hambruna en el mercado.** Cuesta el 15 % del tesoro entero (`turn_engine.js:204-217`), un castigo desproporcionado con tesoros grandes. Propuesta: proporcional al déficit.
- **La felicidad solo influye en las rebeliones.** Propuesta: que module la recaudación (±10 %) y el crecimiento de la población.

---

## 4. Reclutamiento

- **(P0) No se gasta población.** Ver 0.2.
- **(P1) No se comprueba la cultura en el servidor.** Se puede reclutar cualquier unidad por API. `gameActions.executeRecruitment`, `ArmyService.BulkRecruit`.
- **(P2) Límite de ejércitos.** Ahora es `noble_ranks.army_limit` 2/3/4/6/8/10. En la práctica casi nadie pasa del rango 2. Revisar junto con los rangos (sección 7).

---

## 5. Personajes y dinastía

- **(P1) No hay sucesión al ejecutar o al morir en captura.** `killCharacter` en `CharacterService.js:1055` y `:917` no llama a `handleSuccession`. El líder muerto sigue siendo el principal.
- **(P1) `AttemptCapture` ignora `army_id`.** Se puede capturar a un comandante que está dentro de su ejército.
- **(P2) La captura es demasiado fácil.** 25 guardias (ataque 22 fijo) caen ante unos 46 soldados. Además hay un 3 % de muerte antes de comprobar las tropas. Propuesta: que la guardia escale con el rango y que la muerte solo pueda ocurrir si la captura tiene éxito.
- **(P2) Rescate y ejecución sin coste ni consecuencias** de reputación.
- **(Corregido 22-12-2026) Los personajes de los bots quedaban fuera del ciclo de vida.** Ahora envejecen, tienen hijos y mueren.

---

## 6. Diplomacia

- **(P1) Tributo y mercenariado van al revés.** Paga quien propone (`RelationService.js:10-12`).
- **(P1) Un devotio pendiente no se puede rechazar** (`:399`). Rechazar cualquier propuesta cuesta −10 de reputación. No se bloquean las propuestas duplicadas.
- **(P1) Efectos prometidos que no existen:**
  - **Alianza:** ni pacto de no agresión ni comprobación de guerra antes de atacar o conquistar.
  - **Guerra:** solo bloquea nuevos tratados.
  - **Devotio:**
    - no hay cascada (`killInCombat` nunca se llama y los personajes no mueren en combate);
    - falta el bono de defensa que anuncia la interfaz (`DiplomacyPanel.vue:456`);
    - `DEVOTIO_ATTACK/DEFENSE_BONUS` no se usa.
  - **Hospitium y rehenes:** sin efecto.
  - **Reputación:** se escribe pero nunca se lee. El mensaje de `tax_collector.js:348` dice otra cosa.
- **Decisión necesaria:** qué tratados se mantienen y qué hace cada uno. Propuesta mínima:
  - **alianza** = no agresión + combate conjunto;
  - **guerra** = requisito para atacar a un humano;
  - **tributo y clientela** = pagos con la dirección corregida;
  - quitar de la interfaz lo que no se implemente.

---

## 7. Territorio, comarcas y rangos

- **(Corregido 22-12-2026, `sql/113` + `senorioMaxFiefs`) No se podía proclamar una comarca a mano, y los bots tampoco.** El rango Señorío exige `min_fiefs_required = 50`, pero `max_fiefs_limit` es `NULL` y el código usa 40 por defecto. La búsqueda de feudos contiguos se corta en 40 (`can_found = false`) y la proclamación rechaza más de 40. Verificado en `DivisionService.js:95,107,208-224` y en la BD. **Propuesta:** `max_fiefs_limit` del Señorío a 80, o un valor por defecto mayor que el mínimo.
- **(Corregido 22-12-2026) Los bots se asignaban el rango 2 al fundar un señorío** y al mes los degradaba el cálculo de rangos. Ya no se lo asignan: el rango lo decide el cálculo mensual.
- **(P2) Los rangos solo suben el límite de ejércitos.** Propuesta: que cada rango dé además otro beneficio, por ejemplo +5 % de impuestos o un edificio extra.
- **(P2) Fuera de una comarca no se cobran impuestos.** Hace que proclamar sea obligatorio, y ahora mismo está roto (ver arriba).

---

## 8. Bots

> **Corregido (22-12-2026):** los bots usan las mismas funciones que el jugador (`services/territoryActions.js` y `services/gameActions.js`). Ya no se teletransportan, pagan por colonizar, necesitan constructor, respetan los cooldowns, nacen con `initializePlayer`, entran en el ciclo de vida de los personajes y el spawn usa la resolución H3 correcta (7). Al hacerlo aparecieron tres fallos que afectaban también a los jugadores:
> - `DivisionModel.HasFortress` buscaba un edificio llamado 'Fortaleza', que no existe, así que nadie podía proclamar comarcas. Ahora la fortaleza es el edificio militar con requisito previo.
> - El botón de Edictos del popup tampoco salía nunca, por el mismo nombre. Ahora el servidor envía `is_fortress`.
> - `/military/conquer-fief` no comprobaba el cooldown de conquista. Las dos rutas de conquista usan ahora la misma función.

- **(P1) Los empates cuentan como conquista**, para todos. Es una regla compartida: decidir si se mantiene.
- **(P1) Cualquiera puede conquistar feudos de humanos sin estar en guerra.** Pendiente con las reglas de guerra (sección 2).
- **(P2) Son explotables:** su defensa fija es de 50 tropas y nunca aceptan diplomacia. No atacan ejércitos.

---

## 9. Interfaz pendiente (rediseño "Tabula aenea")

- Popup de ejército (`generateArmyPopup`, todavía con el estilo pergamino).
- Popups de personaje y flota generados en `MapViewer.vue`.
- Marcadores del mapa con emojis: edificios (`getBuildingIcon`, ~línea 3009), ejércitos y personajes.
- Emojis en `console.log`. No los ven los jugadores, prioridad baja.

---

## 10. Código muerto y documentación (P3)

- **Código muerto:**
  - `ArmySimulationService.processMovementStep` (`:830`);
  - `armies.recovering` y `armies.movement_points`;
  - `STAMINA_MIN_FOR_MOVE`, `TURNS.RECOVERING_TURNS_PENALTY`;
  - `economy.js` `calculateProduction` y `calculateFoodConsumption`;
  - `getArmyLimit`, `ARMY_LIMITS`, `FLEET_LIMITS`;
  - `TRIBUTE_RATE_*`, `DIVISIONS.HAPPINESS_BONUS`, `COMBAT_BUFF_BASE`, `DEATH_AGE_THRESHOLD`, `processAging`;
  - `logic/conquest.js`, `CombatModel.getConflictHexes`.
- **(Corregido) Conquista duplicada:** las dos rutas usan `executeFiefConquest`.
- **Comentarios obsoletos:** cabecera de `CombatService` (líneas 8-18 y 222), el ciclo de vida "anual" y las tasas de fuga antiguas.
- **Documentación:**
  - `GAME_REFERENCE.md` reescrito el 22-12-2026.
  - Los documentos `docs/*_algorithm.md` y `docs/movement_system.md` están marcados como obsoletos.

---

## Orden de trabajo sugerido

1. **P0 completo** (0.1–0.8). Son cambios pequeños y aislados.
2. **Integridad del turno:** transacción única, disparadores por intervalo y recaudador seguro.
3. **Reglas de guerra:** ventana de campaña en todas las rutas, guerra obligatoria contra humanos, periodo de gracia, cooldown de conquista y bots por rutas normales.
4. **Rebalanceo de la economía** (sin cosecha doble, multiplicador, coste de colonizar) y **del combate** (letalidad, franja de empate, aleatoriedad, `defense_bonus`), probados juntos en una partida de prueba.
5. **Movimiento por puntos** según el terreno.
6. Diplomacia, personajes y rangos.
7. Limpieza.

---

## Para retomar (estado a 22-12-2026)

Hecho hoy, ya en `main` (release 0.23.0): los bots siguen las mismas reglas que el jugador, los puentes son una capa propia del mapa (tablero de cerca, sello de lejos), el enfriamiento de conquista solo cuenta contra feudos de otro jugador y el popup de constructores da órdenes a cada uno por separado.

**Decisiones pendientes del usuario**
- Oro que se queda en los feudos que no están en ninguna comarca: ¿impuesto mínimo o va directo al tesoro?
- ¿Los empates siguen contando como conquista? (regla compartida por jugadores y bots)

**Siguiente trabajo propuesto**
1. Reglas de guerra: ventana de campaña en todas las rutas de ataque y conquista, periodo de gracia que proteja de la conquista y guerra obligatoria para atacar a humanos.
2. Cosecha de emergencia (`turn_engine` `processHarvest`) y castigo por hambruna (15 % del tesoro).
3. Balance de economía y combate, diplomacia y sucesión de personajes.
4. Interfaz: rediseño del panel de constructor y de los popups de ejército, personaje y flota; quitar los emojis de los marcadores del mapa.

**Aplazado: niebla de guerra para los puentes**
- Tres estados por puente: a la vista, recordado (apagado, con "Visto en el turno X" y el estado de la última vez) y desconocido (no se dibuja). Necesita una tabla `player_known_bridges` que actualice el motor de turnos.
- Filtrar los puentes por lo que conoce cada jugador en `/api/map/bridges`, en el popup del terreno y en el A* de las rutas.
- Sacar el cálculo de visión, repetido en ArmyService, CharacterService y WorkerService, a una sola función `computeVisibleHexes(playerId)`.
- Abierto: memoria frente a solo lo que se ve ahora, y si las rutas usan solo los puentes conocidos.
