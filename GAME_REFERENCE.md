# Referencia de juego: Hispania 210 a.C.

Reglas y valores tal como están **en el código** a 22-12-2026. Si una regla parece un error, está apuntada en [docs/REVISION_JUEGO.md](docs/REVISION_JUEGO.md); aquí se describe lo que pasa hoy, no lo que debería pasar.

Fuentes principales: `server/src/config/constants.js`, `server/src/logic/turn_engine.js`, `server/src/services/*`, y las tablas `terrain_types`, `unit_types`, `buildings` y `noble_ranks`.

---

## 1. Concepto

- Estrategia multijugador por turnos en la Península Ibérica del 210 a.C.
- Cuatro culturas: Roma (1), Cartago (2), Íberos (3) y Celtas (4).
- Mapa de hexágonos **H3 de resolución 7** generado a partir de ESA WorldCover y SRTM.
- **1 turno = 1 día de juego.** Los turnos se ejecutan solos, alineados con el reloj (`turn_duration_seconds` en `world_state`).
- **Ventana de campaña:** solo se puede atacar un ejército o conquistar un feudo de otro señor entre las 08:00 y las 24:00, hora de España. De 00:00 a 08:00 hay tregua (`gameCalendar.isCampaignSeason`); la tierra libre se puede ocupar a cualquier hora.

---

## 2. Inicio de partida

- **Oro inicial:** 1.000.000, o 2.000.000 si se elige un personaje aleatorio (`STARTING_GOLD`). Con `DEBUG_GOLD=true` (y fuera de producción) se multiplica por 100.
- **Territorio inicial:** el reino crece desde la capital hasta el `min_fiefs_required` del rango 2 de su cultura (unos 50 feudos) y se proclama una comarca inicial (`playerInit.js`). La comarca inicial se crea siempre, aunque ríos o vecinos dejen el reino por debajo del mínimo: sin comarca los feudos no pagan impuestos y el reino no podría crecer.
- **Ejército inicial y familia** según la cultura.
- Primera colonización manual (exilio o reinicio): gratis, sin adyacencia, e incluye el anillo 2 alrededor de la capital.

---

## 3. Terreno

| id | Terreno | Coste de movimiento | Comida | `defense_bonus`* |
|---|---|---|---|---|
| 1 | Mar | infranqueable (salvo flotas) | 0 | 0 |
| 2 | Costa | 1 | 90 | 0 |
| 4 | Río | infranqueable sin puente | 0 | 20 |
| 5 | Pantanos | 5 | 40 | 10 |
| 6 | Tierras de cultivo | 1 | 100 | 0 |
| 7 | Secano | 1 | 80 | 5 |
| 8 | Estepas | 1 | 60 | 0 |
| 9 | Bosque | 3 | 50 | 30 |
| 11 | Cerros | 3 | 50 | 40 |
| 12 | Colinas | 3 | 60 | 30 |
| 13 | Alta montaña | 10 | 30 | 80 |
| 15 | Puente | 1 | 0 | 200 |

\* `defense_bonus` **no se usa en combate** hoy. Los modificadores de terreno del combate salen de `unit_terrain_modifiers`.

Flotas: mar 1, costa 5, tierra infranqueable.

---

## 4. Unidades

Coste en oro, mantenimiento (`gold_upkeep`) en oro al mes y comida (`food_consumption`) como factor de consumo.

| Cultura | Unidad | Clase | Atq | Def | PV | Vel | Coste | Mant. | Comida |
|---|---|---|---|---|---|---|---|---|---|
| Roma | Hastati | INFANTRY_1 | 7 | 6 | 5 | 3 | 120 | 6 | 1 |
| Roma | Triarii | INFANTRY_2 | 6 | 9 | 7 | 2 | 300 | 15 | 1 |
| Roma | Equites | CAVALRY_1 | 4 | 4 | 6 | 5 | 100 | 5 | 2 |
| Roma | Auxilia | CAVALRY_2 | 7 | 6 | 7 | 4 | 180 | 9 | 2 |
| Roma | Velites | ARCHER_1 | 8 | 3 | 4 | 3 | 90 | 4 | 1 |
| Roma | Sagitarii | ARCHER_2 | 6 | 4 | 4 | 3 | 80 | 4 | 1 |
| Roma | Pretorianos | INFANTRY_ELITE | 10 | 9 | 10 | 2 | 1000 | 50 | 1 |
| Roma | Onagro | SIEGE | 1 | 1 | 1 | 1 | 1200 | 250 | 1 |
| Cartago | Infantería Libia | INFANTRY_1 | 7 | 7 | 5 | 3 | 150 | 7 | 1 |
| Cartago | Mercenarios Galos | INFANTRY_2 | 9 | 4 | 6 | 4 | 400 | 20 | 1 |
| Cartago | Caballería Numida | CAVALRY_1 | 5 | 3 | 6 | 7 | 100 | 5 | 2 |
| Cartago | Caballería Hispana | CAVALRY_2 | 7 | 6 | 7 | 4 | 450 | 22 | 2 |
| Cartago | Honderos Baleares | ARCHER_1 | 8 | 3 | 4 | 4 | 90 | 5 | 1 |
| Cartago | Arqueros Fenicios | ARCHER_2 | 6 | 6 | 4 | 3 | 200 | 10 | 1 |
| Cartago | Elefantes | INFANTRY_ELITE | 12 | 8 | 30 | 3 | 1200 | 50 | 4 |
| Cartago | Ariete | SIEGE | 1 | 1 | 1 | 1 | 1200 | 250 | 1 |
| Íberos | Caetrati | INFANTRY_1 | 6 | 5 | 5 | 5 | 100 | 5 | 1 |
| Íberos | Scutarii | INFANTRY_2 | 8 | 5 | 6 | 4 | 150 | 7 | 1 |
| Íberos | Jinetes con Lanza | CAVALRY_1 | 6 | 4 | 6 | 6 | 120 | 6 | 2 |
| Íberos | Jinetes de Élite | CAVALRY_2 | 8 | 6 | 7 | 4 | 400 | 20 | 2 |
| Íberos | Falarica | ARCHER_1 | 7 | 3 | 4 | 4 | 80 | 4 | 1 |
| Íberos | Honderos | ARCHER_2 | 6 | 4 | 4 | 5 | 120 | 6 | 1 |
| Íberos | Devotio | INFANTRY_ELITE | 8 | 8 | 7 | 4 | 900 | 0 | 1 |
| Íberos | Ariete | SIEGE | 1 | 1 | 1 | 1 | 1200 | 250 | 0 |
| Celtas | Celtíberos | INFANTRY_1 | 8 | 6 | 5 | 3 | 140 | 7 | 1 |
| Celtas | Lanceros del Norte | INFANTRY_2 | 5 | 8 | 6 | 2 | 150 | 7 | 1 |
| Celtas | Lanzahachas | INFANTRY_2 | 8 | 5 | 4 | 3 | 150 | 8 | 1 |
| Celtas | Cazadores | ARCHER_1 | 7 | 3 | 4 | 5 | 80 | 4 | 1 |
| Celtas | Caballería Exploración | CAVALRY_1 | 4 | 3 | 5 | 6 | 70 | 4 | 2 |
| Celtas | Nobles a Caballo | CAVALRY_2 | 9 | 7 | 7 | 4 | 550 | 25 | 2 |
| Celtas | Carros | INFANTRY_ELITE | 9 | 7 | 12 | 5 | 1200 | 60 | 2 |
| Celtas | Ariete | SIEGE | 1 | 1 | 1 | 1 | 1200 | 250 | 0 |

Las unidades de asedio no tienen ninguna regla especial: en combate valen lo que dicen sus estadísticas.

Multiplicador de estamina por clase: CAVALRY_1 ×0,5, CAVALRY_2 ×0,7, ELITE ×1,1, SIEGE ×1,2. El descuento de caballería se pierde en terreno con coste mayor que 1.

---

## 5. Reclutamiento

- **Dónde:** en la capital, o en un feudo con edificio militar completado (conservación por encima del 20 %).
- **Red de población:** búsqueda en anchura de hasta 10 hexágonos por feudos propios y puentes, **solo dentro de la misma comarca** (`recruitmentNetwork.js`).
- **Población disponible por feudo:** `min(15 % de la población, población − 500)`. Se recupera en 30 turnos. Primero se descuenta del feudo que recluta.
- **Límite de ejércitos:** `noble_ranks.army_limit` (3/4/5/7/9/11 según el rango; migración 122). Las guarniciones y las flotas no cuentan.
- El servidor **no comprueba la cultura** de la unidad (ver revisión).
- Se descuenta la población de la red al reclutar, también en los bots.
- **Reclutar en un ejército que ya existe** (reforzar, o reclutar con el mismo nombre en el mismo feudo): los reclutas se suman a la tropa de esa unidad, con experiencia, moral y estamina en media ponderada. Hay una sola fila por ejército y unidad (índice único, migración 123).

---

## 6. Movimiento y estamina

- **Orden de mover:** A* sobre el coste de terreno, con un máximo de 100 hexágonos de distancia. Las guarniciones no se mueven.
- **Avance por turno:** hasta la velocidad de la unidad más lenta.
- **Gasto de estamina por hexágono:** `max(1, coste del terreno) × 2 × multiplicador de clase`. El terreno **no reduce los hexágonos por turno**, solo la estamina.
- **Agotamiento:** si una unidad llega a 0, el ejército queda en `force_rest` y se detiene. Se libera al llegar a 25.
- **Recuperación:** +4 por turno parado, hasta 100. La moral sube +1 por turno en un feudo propio.
- **Moverse durante la recuperación tras una batalla:** −10 de moral y −5 % de tropas, una vez.
- **Trabajadores:** en línea recta, a su velocidad (el constructor, 1 por turno); pueden cruzar el mar.
- **Personajes:** en línea recta, 3 hexágonos por turno, sin comprobar el terreno.

Ejemplo con velocidad 3: en llano se avanzan unos 1,2 hexágonos por turno de media; en bosque, 0,55; en montaña, 0,19.

---

## 7. Combate

Archivo: `services/CombatService.js`.

### Cómo se inicia
- **Ataque a un ejército concreto** (`attackSpecificArmy`): exige la ventana de campaña y no haber actuado ese turno (cooldown de 1 turno).
- **Ataque manual** (`manualAttack`): exige lo mismo, la ventana de campaña y el cooldown.
- **Conquista de feudos:** ver la sección 8.
- **Atacan todos tus ejércitos de la casilla**, guarniciones incluidas, elijas el que elijas (`_getAttackStack`):
  - Hace falta que al menos uno no tenga enfriamiento de ataque. Ese ejército dirige el ataque y ocupa el puesto de atacante en la batalla: el de campo con más tropas; una guarnición solo si ningún ejército de campo puede.
  - Los demás, aunque estén en enfriamiento, combaten a su lado como coalición.
  - Después del ataque, todos los supervivientes reciben el enfriamiento, y cada uno que estuviera en recuperación paga la penalización de abandonar heridos.
- **Se ataca a un señor, no a un ejército:** el ejército que pulsas en el popup (o, desde el panel de tropas, el señor con más tropas en la casilla) solo indica a quién atacas. Combaten todos sus ejércitos de tierra de la casilla, guarniciones incluidas. Hace de defensor principal su ejército de campo con más tropas (`_getDefenseLead`); una guarnición solo si no tiene ejército de campo con tropas.
- **Declaración de guerra:** atacar a otro señor con el que no hay guerra la declara (ver sección 11).
- **Protección de recién llegados** (`logic/newbieProtection.js`): nadie, ni jugadores ni bots, puede atacar a un jugador nuevo (sus ejércitos, sus feudos ni sus personajes) hasta que pase lo primero de esto: `newbie_protection_years` años de juego desde que empezó (`players.started_turn`; 1 por defecto, 0 la desactiva), que reúna `newbie_protection_max_divisions` comarcas (2 por defecto, 0 = sin límite) o que él ataque a otro jugador humano (`players.protection_waived`; atacar a bots no cuenta). Los dos valores están en `game_config`, grupo `gameplay`. Los bots nunca tienen protección y no marchan contra feudos de señores protegidos. El jugador lo ve en la barra superior («Protegido»).
- **Coaliciones:** los ejércitos del mismo jugador en el hexágono se suman. Se suman también terceros con alianza, mercenariado, clientela o devotio con uno de los bandos.

### Fórmula
- **Ataque total:**
  `ATK = Σ cantidad · ataque · (1 + mod. terreno de ataque) · peso de counter · max(0,1, moral/100) · max(0,1, estamina/100)`
  - ×1,05 con devotio.
  - ×(1 + 0,02 · floor(nivel/10)) por el mejor personaje.
  - ×0,5 en ataque y defensa si el ejército no tiene suministro. Lo tiene si está a 3 casillas o menos, por tierra, de su red: la capital, los almacenes (feudos propios con cuartel o fortaleza terminados y al menos 1.000 de comida) y los feudos propios o aliados (alianza, mercenariado) unidos a ellos sin cortes, más los puentes. El mar y los ríos sin puente cortan el camino; los feudos enemigos no. Un enclave separado de la capital no abastece. Sin capital, basta con tener tierra propia o libre en la casilla o al lado. Los rebeldes nunca sufren esta penalización.
- **Defensa media** del bando contrario: `avgDEF = Σ cantidad · defensa · (1 + mod. terreno de defensa) · edificio · moral · estamina / cantidad total`.
  - **Edificio:** fortificación de nivel 1, ×1,10 para infantería y ×1,25 para arqueros; fortaleza, ×1,20 / ×1,50. Ambos escalan con la conservación.
  - **Defensor:** ×1,15.
- **Tasa de bajas:** `rate = min(1, (ATK / cantidad enemiga) · (1 − avgDEF/(avgDEF + 3)) · 0,10 / PV medio enemigo)`.
- **Resultado:** **empate** si la diferencia absoluta entre las dos tasas es menor que 0,02; si no, gana la tasa mayor. **No hay aleatoriedad.**

### Consecuencias
- **Bajas:** `ceil(cantidad · rate)` por pila. Todas son muertes, no hay heridos. Entre fuerzas parecidas muere un 4–10 %.
- **Umbrales entre tropas iguales:** el atacante gana con al menos 1,31:1; el defensor gana por debajo de 0,84:1; entre medias, empate.
- **Botín:** entre el 25 y el 75 % de las provisiones del perdedor, según el ratio de fuerzas.
- **Moral:** +5 el ganador, −5 el perdedor.
- **XP de tropa:** se acumula, pero no afecta al combate.
- **Estamina según el ratio de fuerzas:**
  - ratio ≤ 1,5 (gran batalla): la estamina de cada tropa baja hasta 20, pero nunca pierde más del 40 % (con 100 queda en 60; con 30, en 20; por debajo de 20 no cambia). Lo perdido se recupera en 4 turnos;
  - ratio ≥ 50 (matanza): sin cambios;
  - resto (escaramuza): −20, recuperado en 1 turno.
  - **Abandonar heridos** (`CombatService.abandonWounded`): si un ejército en recuperación de batalla se mueve o ataca, pierde el 5 % de sus tropas y 10 de moral, y se cancela la recuperación rápida. Su dueño recibe una notificación militar. Al moverse, además, ese turno no recupera estamina.
  - El cansancio no impide atacar: se puede atacar en recuperación pagando la penalización, que se aplica antes del combate.
- **Retirada:**
  - El atacante derrotado se queda donde está y pierde su ruta.
  - El defensor derrotado se mueve a un hexágono adyacente libre, el más cercano a su capital.
  - Si está en la capital, la mantiene.
  - Si no tiene ninguna casilla transitable, se queda donde está (no se destruye).
- **Personajes:**
  - Comandante del ejército perdedor:
    - si el ejército se destruye, 25 % de captura;
    - si no, huye a la capital.
  - Personaje solo con su guardia: unidad virtual con ATK 22, DEF 9 y PV 10.
  - XP de personaje: +5 al ganar, +2 al perder o empatar.

### Milicia
Los feudos sin ejército se defienden con una milicia (`calcMilitiaPower`, ±15 % aleatorio). La milicia no tiene en cuenta el terreno ni las fortificaciones.

---

## 8. Conquista y territorio

- **Colonizar un feudo libre:** 100 de oro. Tiene que ser adyacente a territorio propio; no hay tope.
- **Conquistar:** con un ejército en el feudo enemigo, contra su guarnición o su milicia. `executeFiefConquest` aplica un enfriamiento solo al conquistar (o intentarlo) el feudo de otro jugador: 1 turno si el ejército tiene suministro en esa casilla tras el combate, 3 si no; la tierra sin dueño se puede tomar turno tras turno. El popup del ejército muestra los turnos que faltan.
- **Adyacencia de la conquista:** el feudo de otro señor solo se puede conquistar si linda con uno propio o con tierra libre (los ríos no cuentan), para que un dominio se vaya tomando desde el borde. La tierra libre no tiene esta regla: un ejército puede tomarla aunque esté rodeada por otro señor.
- **Periodo de gracia (`grace_turns`):** hoy solo impide reforzar en ese feudo; no protege de la conquista.
- **Capital:**
  - Conquistar la capital de un reino transfiere todas sus comarcas y feudos.
  - Conquistar la capital de una comarca transfiere la comarca entera.
  - Tras caer la capital, el feudo más poblado que le quede al derrotado pasa a ser su capital. Ocurre también si la capital estaba aislada.
- **Exilio:** quien se queda sin feudos pasa al exilio (`is_exiled`), sin capital.
  - Sus ejércitos siguen en pie, pagan las soldadas de sus provisiones y comen de ellas; no puede reclutar.
  - Sus personajes no envejecen, no mueren y no tienen hijos mientras dure el exilio.
  - Sale del exilio colonizando cualquier tierra libre (gratis, sin adyacencia, con el anillo 2) o conquistando un feudo con sus ejércitos. Ese feudo pasa a ser la capital y, si no le queda ninguna comarca, recibe una comarca inicial (`refoundRealm`).
  - Los bots exiliados hacen lo mismo: colonizan la tierra libre más cercana a su mayor ejército o, si no hay, un sitio con espacio.
- **Comarcas (señoríos):**
  - Para proclamar hace falta una fortaleza terminada en la capital (el edificio militar de nivel 2 de la cultura: Castellum, Ciudadela Púnica, Oppida o Castro) y entre 50 y 100 feudos contiguos libres (`min_fiefs_required` y `max_fiefs_limit` del rango 2; migración 113). Si el máximo falta, se usa el doble del mínimo.
  - La comarca fija su tasa de impuestos (1–15 %).
  - Los feudos fuera de una comarca no pagan impuestos.
  - Un feudo colonizado, o uno conquistado que no tenía comarca, entra en una comarca tuya que ya lo toque y tenga sitio (menos del máximo); si hay varias, la de capital más cercana. Si ninguna tiene sitio, queda libre para fundar otra comarca (`joinAdjacentDivision`).
  - Las comarcas no cambian con las conquistas. Un feudo conquistado sale de la comarca del antiguo dueño pero la recuerda (`origin_division_id`) y no entra en las del conquistador. Cuando el señor de esa comarca lo recupera, vuelve a ella. La capital de una comarca es la excepción: se lleva la comarca entera.
- **Rangos nobiliarios:** se recalculan el día 25 según el número de comarcas (0/3/6/9/14/20). Se sube como mucho un nivel al mes; la degradación es inmediata. Solo afectan a `army_limit` (3/4/5/7/9/11) y `fleet_limit` (2/2/2/3/3/4).

---

## 9. Economía

### Calendario (por fecha del juego)

Cada evento se dispara cuando el turno llega a su fecha. Cada turno avanza exactamente un día: si el servidor se cae, se apaga o un turno se atasca, el tiempo de juego se detiene y continúa donde estaba. Un turno que falla o tarda demasiado (una consulta de más de 120 s o una espera de bloqueo de más de 30 s) se deshace entero y se repite en el siguiente intervalo.


| Cuándo | Qué |
|---|---|
| Cada turno | Construcciones, obras de trabajadores, exploraciones, movimiento, recuperación, cooldowns, movimiento de personajes, resistencia |
| Día 1 | Reparto de comida en la comarca, comida civil, felicidad, rebelión, producción mensual, mercado, irradiación cultural |
| Día 2 | Soldadas y consumo militar de comida |
| Día 5 | Deterioro de edificios (**desactivado**) |
| Día 10 | Impuestos y tributos |
| Día 25 | Rangos nobiliarios |
| Días 75 y 180 del año natural (16 de marzo y 29 de junio) | Cosecha |
| Cada 30 turnos | Censo |
| Cada 5 turnos | Bots (tras el COMMIT) |

### Ingresos
- **Cosecha:** `floor(población · 0,1 · 300)` = población × 30 por feudo, dos veces al año. Se guarda en el almacén del feudo (`gold_stored`) y llega al tesoro solo con los impuestos.
- **Impuestos (día 10):** `floor(gold_stored · tasa de la comarca / 100)`, solo en feudos dentro de una comarca. Tasa por defecto 10 %, ajustable entre 1 y 15. +15 % con mercado.
- **Mercado de comida:**
  - Precio medio `10 · 50.000 / reserva`, acotado entre 0,5 y 50, con ±10 %.
  - Cada orden se cobra integrando el precio mientras cambia la reserva (deslizamiento, `logic/marketPricing.js`).
- **Botín de conquista:**
  - Se toma entre el 10 y el 30 % de la comida y el oro del feudo.
  - De lo tomado, entre el 40 y el 60 % va a las provisiones del ejército.

### Gastos
- **Soldadas (día 2):** Σ cantidad · `gold_upkeep`.
  - En casa se pagan desde el tesoro; fuera, desde las provisiones de oro del ejército.
  - Sin pagar (solo fuera de casa): −1 % de tropas, con un mínimo de 10–20 soldados.
- **Comida militar:** cantidad · `food_consumption` · 0,03 al mes.
  - En casa come de la comarca; fuera, de sus provisiones.
  - Con hambre: −2 % de tropas, con un mínimo de 20–30 soldados (nunca más del ejército).
- **Comida civil (día 1):** floor(población/100) · 3, después de repartir la comida dentro de la comarca.
- **Reclutar:** el coste de la unidad (tabla de la sección 4).
- **Hambruna en el mercado:** −15 % del tesoro.

### Edificios

Los costes son en oro y los tiempos en turnos.

| Tipo | Coste | Tiempo | Requisito |
|---|---|---|---|
| Militar (Castrum, Cuartel de Mercenarios, Escuela de Guerreros, Campo Tribal) | 50.000 | 15 | — |
| Militar nivel 2 (Castellum, Ciudadela Púnica, Oppida, Castro) | 100.000 | 45 | Militar de nivel 1 + constructor |
| Templo (Juno, Baal, Neton, Claro Sagrado) | 30.000 | 15 | — |
| Económico (Foro, Factoría Comercial, Lonja de Metales, Feria de Ganado) | 30.000 | 20 | — |
| Puerto (Portus, Cothon, Emporio, Embarcadero) | 150.000 | 60 | Costa |

- **Dónde:** todos los edificios se pueden levantar en cualquier feudo propio, esté o no en una comarca. Dentro de una comarca solo cabe un templo, un edificio económico y un puerto.
- **Distancia mínima:** no puedes tener otro edificio tuyo del mismo tipo a 5 feudos o menos; los militares, a 3 o menos. Los edificios de otros jugadores no cuentan. Los puertos no tienen distancia: uno por comarca.
- **Mantenimiento:** los edificios no tienen.
- **Reparar:** cuesta `(100 − conservación) %` del coste.
- **Granja:** cuesta `3000 · 2^nivel`, hasta el nivel 5, y da +10 % de comida por nivel.
- **Trabajador:** 1000.
- **Puente:** 50.000 y 30 turnos; consume a los trabajadores.
- **Acceso a cantera:** 20.000 al mes.

### Población y felicidad
- **Censo (cada 30 turnos):** +1 % de población; −5 % si la comida está a 0 o menos (mínimo 500).
- **Topes:** 6 M / 2 M / 1 M (`constants.js:163`).
- **Variación mensual de la felicidad:**

  | Condición | Efecto |
  |---|---|
  | Tasa ≤ 5 % | +4 |
  | Tasa > 10 % | −4 |
  | Sin comida | −15 |
  | Comida para menos de 6 meses | −3 |
  | Comida para más de 24 meses | +2 |
  | Guarnición | +1 |
  | Zona de guerra | −10 |

  Solo influye en el riesgo de rebelión.

---

## 10. Personajes y dinastía

Archivos: `logic/character_lifecycle.js` y `services/CharacterService.js`. El ciclo de vida es mensual y solo afecta a los humanos.

- **Edad:** se cumple años en el mes de nacimiento.
- **Probabilidad anual de muerte por edad:**

  | Edad | Probabilidad |
  |---|---|
  | 50 o más | 2 % |
  | 60 o más | 8 % |
  | 70 o más | 20 % |
  | 80 o más | 40 % |
  | 90 o más | 65 % |

- **Nacimientos:** en el mes 1, con un 60 % de probabilidad.
  - Padres de entre 18 y 45 años, con menos de 2 hijos menores.
  - Nacimiento forzado a los 40 años.
  - Familia máxima de 7 + nivel del rango.
- **Sucesión:** cualquier muerte (natural, ejecución, muerte durante una captura o devotio) pasa el liderazgo al heredero y nombra uno nuevo. Un personaje muerto desaparece del mapa.
- **Bono de combate:** floor(nivel/10) · 2 %, hasta un 20 %.
- **Subir de nivel:** cuesta nivel · 10 XP.
- **Captura:**
  - Solo de un personaje suelto: no se puede capturar a quien manda un ejército o va embarcado (hay que derrotar a sus tropas).
  - Cualquier ejército de su señor con tropas en la misma casilla lo protege, aunque no lo mande (también la guarnición).
  - 3 % de muerte en el intento.
  - Combate contra la guardia: tropas · ataque frente a guardia · 22.
  - Probabilidad de captura según las tropas atacantes: 40 % con más de 100, 10 % con más de 10.
  - Fuga: 0,4 % por turno; desde prisión, nunca.
  - El rescate es libre y la ejecución, gratis.
- **Adopción:** 100.000 de oro, solo con menos de 3 adultos; el adoptado tiene entre 16 y 35 años y nivel 10.
- **Procrear a demanda** (`POST /characters/:id/procreate`): solo administradores.

---

## 11. Diplomacia

Tratados en `sql/062`. Los pagos se hacen el día 10, de `from` a `to`.

| Tratado | Pago | Efecto real hoy |
|---|---|---|
| Alianza | — | +5 de moral y entrada en coalición |
| Mercenariado | mínimo 100 fijo | +5 de moral y coalición. Paga quien propone (invertido) |
| Clientela | 10 % de los impuestos | +5 de moral y coalición |
| Devotio (solo Íberos y Celtas, irrompible) | 5 % | +5 % de ataque y coalición |
| Rehenes | 2 % | coalición en un solo sentido |
| Tributo | 5–10 % de los impuestos | paga quien propone (invertido) |
| Hospitium | — | ninguno |
| Guerra | — | bloquea nuevos tratados. Se declara por propuesta o atacando. No se puede romper |

- Romper un tratado cuesta −10 de reputación; la reputación no se usa para nada.
- **La guerra solo termina con la paz.** Cualquiera de los dos bandos propone la paz desde la tarjeta de la guerra (relación `paz`, que solo existe como propuesta) y el otro la acepta o la rechaza en Propuestas. Al aceptarla (`RelationService._signPeace`) la guerra termina (`end_reason = 'peace'`), sin coste de reputación y sin tregua: se puede volver a atacar, con la penalización normal. Quien la propuso puede retirarla mientras no tenga respuesta.
- Declarar la guerra por propuesta a un señor que ya está en guerra con un protegido tuyo da +10 de reputación al aceptarse. La reputación va de −100 a 100.
- **Atacar es declarar la guerra.** Si no hay guerra activa entre los dos señores, atacar a un ejército (`attackSpecificArmy`, `manualAttack`), conquistar un feudo (`executeFiefConquest`) o intentar capturar un personaje (`AttemptCapture`) hace esto antes del combate (`RelationService.declareWarOnAttack`):
  - se terminan todos los tratados y propuestas entre ambos (`end_reason = 'war_declared'`);
  - el atacante pierde 10 de reputación, o 30 si tenía algún tratado activo con el atacado (una propuesta pendiente no cuenta);
  - excepción: si el atacado ya está en guerra con un protegido del atacante (clientela en la que el atacante es el patrón), el atacante **gana** 10 de reputación, haya o no tratados;
  - empieza una relación de guerra activa, del atacante al atacado;
  - los dos reciben una notificación militar.
  Como los tratados terminan antes del combate, un antiguo aliado no entra en coalición. Los rebeldes y la tierra libre no declaran guerra. Los aliados no entran solos: declaran la guerra a mano si quieren.

---

## 12. Flotas, trabajadores y mercado

- **Flotas:** hace falta un puerto. El máximo lo marca `fleet_limit` del rango y se comprueba la cultura. No tienen mantenimiento ni estamina. Pueden embarcar ejércitos, personajes y trabajadores.
- **Trabajadores:** construyen puentes. Destruir un puente lleva 15 turnos y exige más de 1000 tropas. Demoler un edificio propio también exige más de 1000 tropas.
- **Mercado:** compraventa de comida contra una reserva común (ver la sección 9).

---

## 13. Bots

Archivo: `services/AIManagerService.js`. Actúan cada 5 turnos, una acción por ciclo. Usan un proxy LLM o un perfil fijo (agricultor, expansionista o equilibrado).

**Los bots siguen exactamente las mismas reglas que el jugador.** Todas sus acciones pasan por las mismas funciones que usan las rutas HTTP (`services/gameActions.js` y `services/territoryActions.js`); no hay lógica de juego exclusiva de los bots.

- **Nacen** con `initializePlayer`, igual que un jugador (territorio, comarca, ejército, guarnición, personajes y oro inicial). Solo eligen la casilla de la capital, cerca de un jugador (17–33 hexágonos, unos 40–80 km). Prueban hasta 8 sitios y se quedan con el primero que tenga espacio para el reino inicial completo (o con el de más espacio).
- **Tierra libre:** la colonizan pagando oro (`executeClaim`).
- **Tierra ajena:** envían su mayor ejército libre con una orden de marcha normal (`executeMoveOrder`). El motor lo mueve turno a turno, gastando estamina, y cuando llega conquistan contra la milicia (`executeFiefConquest`, con el mismo enfriamiento que el jugador).
  - Sin derecho de conquista (el feudo no linda con uno suyo ni con tierra libre), descartan ese objetivo durante 50 turnos y buscan otro (`hasConquestRight`).
  - Si hay un ejército enemigo en el feudo, hacen un reconocimiento (`executeColocatedScout`, solo da el tamaño aproximado) y deciden si atacan (`CombatService.executeAttack`, con las reglas del jugador: tregua, protección, guerra al atacar).
  - Expansionista: ataca salvo que el reconocimiento vea un ejército mayor que el suyo; si el reconocimiento falla, ataca igual. Equilibrado: solo ataca si el reconocimiento ve un ejército al que dobla (contra el máximo de su tramo de tamaño). Si no ataca, descarta el objetivo durante 50 turnos.
  - Un ejército derrotado (contra un ejército o contra la milicia) vuelve a la capital a rearmarse.
  - No envían un ejército que se recupera de una batalla, ni uno pequeño: el expansionista necesita 300 hombres y el equilibrado 500.
- **Reserva en la capital:** los ejércitos de campo que están quietos en la capital se fusionan en uno (`executeMergeArmies`). El expansionista recluta en el ejército que haya en la casilla, así que los reclutas se suman a esa reserva sin gastar límite de ejércitos.
- **Granjero:** solo coloniza tierra libre. **Equilibrado:** coloniza tierra libre y, cuando no le queda ninguna alrededor, conquista feudos vecinos con prudencia.
- **Construir:** necesitan un constructor en el feudo. Lo contratan en la capital y lo envían andando (`buyWorker`, `executeWorkerDestination`).
- **Granjas, fortaleza y comarcas:** `executeFarmUpgrade`, `executeBuildingUpgrade` y `executeProclaimDivision`. El rango lo decide el cálculo mensual, como a todos.
- **Segunda comarca y siguientes:** cuando reúnen 35 feudos libres contiguos, levantan el edificio militar y luego la fortaleza en el centro de ese bloque (`_botBuildPagusFortress`), y proclaman la comarca al llegar a 50.
- **Sus personajes** envejecen, tienen hijos y mueren como los de cualquier jugador.
- **Paz:** al empezar su ciclo responden a las propuestas de paz que han recibido (`RelationService.answerPeaceProposals`), con las mismas funciones que el jugador. Aceptan salvo que sus tropas superen en más de 1,5 veces (`PEACE_BOT_REJECT_RATIO`) a las del señor que la propone. Nunca proponen la paz.
- No atacan ejércitos enemigos. Como el jugador, pueden conquistar feudos de humanos sin estar en guerra previa; al hacerlo la declaran, igual que el jugador.

---

## 14. Herramientas de administración

```bash
node server/admin_tools.js forceTurn
node server/admin_tools.js forceHarvest
node server/admin_tools.js forceExploration
node server/admin_tools.js forceMonthlyProduction
```
