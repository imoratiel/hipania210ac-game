<template>
  <div class="hlp-overlay" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <div class="hlp" role="dialog" aria-modal="true" aria-labelledby="hlp-title">

      <header class="hlp-head">
        <h1 id="hlp-title" class="hlp-title">Manual</h1>
        <button type="button" class="hlp-close" ref="closeBtn" @click="$emit('close')" aria-label="Cerrar el manual" v-html="iconSvg('close', 18)"></button>
      </header>

      <div class="hlp-body">
        <nav class="hlp-nav" aria-label="Capítulos">
          <button
            v-for="page in pages"
            :key="page.id"
            type="button"
            class="hlp-nav-item"
            :class="{ active: currentPage === page.id }"
            :aria-current="currentPage === page.id ? 'page' : null"
            @click="currentPage = page.id"
          >
            <span class="hlp-nav-icon" v-html="iconSvg(page.icon, 18)"></span>
            <span>{{ page.title }}</span>
          </button>
        </nav>

        <article class="hlp-content" ref="contentEl">
          <div
            v-for="page in pages"
            :key="page.id"
            v-show="currentPage === page.id"
            class="hlp-page"
            v-html="page.content"
          />
          <footer class="hlp-pager">
            <button v-if="prevPage" type="button" class="hlp-pager-btn" @click="currentPage = prevPage.id">
              <span class="hlp-pager-label">Anterior</span>{{ prevPage.title }}
            </button>
            <span v-else></span>
            <button v-if="nextPage" type="button" class="hlp-pager-btn hlp-pager-next" @click="currentPage = nextPage.id">
              <span class="hlp-pager-label">Siguiente</span>{{ nextPage.title }}
            </button>
          </footer>
        </article>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { iconSvg } from '../utils/icons.js';

defineEmits(['close']);

const currentPage = ref('intro');
const contentEl   = ref(null);
const closeBtn    = ref(null);
onMounted(() => closeBtn.value?.focus());

watch(currentPage, () => {
  if (contentEl.value) contentEl.value.scrollTop = 0;
});

const pageIndex = computed(() => pages.findIndex(p => p.id === currentPage.value));
const prevPage  = computed(() => pages[pageIndex.value - 1] ?? null);
const nextPage  = computed(() => pages[pageIndex.value + 1] ?? null);

const pages = [
  {
    id: 'intro',
    icon: 'help',
    title: 'Introducción',
    content: `
      <h2>Bienvenido a Hispania 210</h2>
      <p>Es el año 210 a.C. La Península Ibérica es un tablero de guerra en el que cuatro culturas pugnan por la supremacía: <strong>Roma</strong>, <strong>Cartago</strong>, <strong>los Íberos</strong> y <strong>los Celtas</strong>.</p>
      <p>Tu objetivo es expandir tu territorio, construir un imperio próspero y superar a los demás jugadores mediante la diplomacia, la guerra o la gestión superior de tus recursos.</p>

      <h3>Conceptos clave</h3>
      <div class="help-cards">
        <div class="help-card">
          <div><strong>Mapa hexagonal</strong><br>El mundo está dividido en hexágonos. Cada uno tiene un tipo de terreno con propiedades únicas.</div>
        </div>
        <div class="help-card">
          <div><strong>Turnos de 10 minutos</strong><br>El juego avanza automáticamente. No es necesario estar conectado todo el tiempo.</div>
        </div>
        <div class="help-card">
          <div><strong>Campaña y tregua</strong><br>Solo se puede combatir entre las 08:00 y las 00:00, hora de España. El resto del día es tregua, tiempo de construir.</div>
        </div>
        <div class="help-card">
          <div><strong>Tu capital</strong><br>El primer territorio que colonices será tu capital. No puede ser conquistada directamente.</div>
        </div>
      </div>

      <h3>Primeros pasos</h3>
      <ol>
        <li>Coloniza tu primer hexágono: se convierte en tu capital automáticamente.</li>
        <li>Expande a los hexágonos adyacentes para ganar población y recursos.</li>
        <li>Recluta tu primer ejército desde la capital.</li>
        <li>Crea una comarca (señorío) para organizar tu territorio.</li>
        <li>Gestiona los impuestos para financiar tu expansión.</li>
      </ol>
    `
  },
  {
    id: 'mapa',
    icon: 'map',
    title: 'El mapa',
    content: `
      <h2>El mapa hexagonal</h2>
      <p>El mundo de Hispania 210 está dividido en hexágonos. Cada hexágono tiene un tipo de terreno que afecta al movimiento, la producción y el combate.</p>

      <h3>Tipos de terreno</h3>
      <table class="help-table">
        <thead><tr><th>Terreno</th><th>Movimiento</th><th>Estamina por casilla</th><th>Notas</th></tr></thead>
        <tbody>
          <tr><td>Llanura, cultivo, costa</td><td>Normal</td><td>2</td><td>Ideal para colonizar</td></tr>
          <tr><td>Cerros, bosque, colinas</td><td>Lento (×3)</td><td>6</td><td>Buen terreno defensivo</td></tr>
          <tr><td>Pantano</td><td>Muy lento (×5)</td><td>10</td><td>Difícil de atravesar</td></tr>
          <tr><td>Alta montaña</td><td>Extremo (×10)</td><td>20</td><td>Casi infranqueable</td></tr>
          <tr><td>Río, mar</td><td>Bloqueado</td><td>—</td><td>Solo cruzable por puentes o flotas</td></tr>
        </tbody>
      </table>

      <h3>Navegación</h3>
      <ul>
        <li><strong>Rueda del ratón:</strong> acercar y alejar</li>
        <li><strong>Clic y arrastrar:</strong> mover el mapa</li>
        <li><strong>Clic en un hexágono:</strong> ver los detalles del territorio</li>
        <li><strong>Barra de búsqueda:</strong> ir a un hexágono por sus coordenadas</li>
      </ul>

      <h3>Iconos en el mapa</h3>
      <div class="help-cards">
        <div class="help-card"><div><strong>Corona</strong><br>Capital de un jugador</div></div>
        <div class="help-card"><div><strong>Insignia redonda</strong><br>Ejército en campaña</div></div>
        <div class="help-card"><div><strong>Insignia cuadrada</strong><br>Guarnición acuartelada</div></div>
        <div class="help-card"><div><strong>Martillo</strong><br>Edificio en construcción</div></div>
        <div class="help-card"><div><strong>Ojo</strong><br>Trabajador explorador</div></div>
      </div>
    `
  },
  {
    id: 'territorios',
    icon: 'garrison',
    title: 'Territorios',
    content: `
      <h2>Territorios y colonización</h2>

      <h3>Colonizar un hexágono</h3>
      <p>Para reclamar un territorio haz clic en un hexágono adyacente a tu dominio y selecciona <em>Colonizar</em>. El coste depende del tipo de terreno y la distancia a tu capital.</p>
      <ul>
        <li>El <strong>primer feudo</strong> siempre es colonizable sin adyacencia (es tu capital).</li>
        <li>Los siguientes requieren adyacencia a territorio ya controlado.</li>
        <li>Los hexágonos con otro propietario deben ser <strong>conquistados</strong> militarmente.</li>
      </ul>

      <h3>Edificios</h3>
      <table class="help-table">
        <thead><tr><th>Edificio</th><th>Efecto</th></tr></thead>
        <tbody>
          <tr><td>Granja</td><td>Aumenta producción de comida</td></tr>
          <tr><td>Cuartel</td><td>Permite reclutar tropas fuera de la capital</td></tr>
          <tr><td>Mercado</td><td>+15% de recaudación en la comarca y +3% de cosecha</td></tr>
          <tr><td>Templo</td><td>Aumenta la felicidad de la comarca</td></tr>
          <tr><td>Muralla</td><td>Bonus defensivo a ejércitos guarnicionados</td></tr>
        </tbody>
      </table>

      <h3>Población y felicidad</h3>
      <p>Cada feudo tiene una <strong>población</strong> que crece lentamente y produce recursos. La <strong>felicidad</strong> (0–100) determina cuánto rinde ese feudo y el riesgo de rebelión.</p>
      <div class="help-tip">Mantén los impuestos bajos y las reservas de comida altas para tener una población feliz.</div>
    `
  },
  {
    id: 'ejercitos',
    icon: 'troops',
    title: 'Ejércitos',
    content: `
      <h2>Ejércitos y movimiento</h2>

      <h3>Reclutamiento</h3>
      <p>Solo puedes reclutar tropas en tu <strong>capital</strong> o en feudos con <strong>cuartel completado</strong>. La cantidad de reclutas disponibles depende de la población cercana.</p>

      <h3>Velocidad de movimiento</h3>
      <p>Un ejército se mueve tantos hexágonos por turno como la <strong>velocidad mínima</strong> de todas sus unidades. Si mezclas caballería con artillería de asedio, el ejército irá al ritmo del más lento.</p>

      <table class="help-table">
        <thead><tr><th>Clase</th><th>Velocidad</th><th>Ejemplos</th></tr></thead>
        <tbody>
          <tr><td>Caballería ligera</td><td>6–7 casillas/turno</td><td>Caballería Numida, Jinetes con Lanza</td></tr>
          <tr><td>Caballería pesada</td><td>4 casillas/turno</td><td>Jinetes de Élite, Caballería Hispana</td></tr>
          <tr><td>Infantería ligera</td><td>3–5 casillas/turno</td><td>Caetrati, Hastati</td></tr>
          <tr><td>Infantería pesada</td><td>2–4 casillas/turno</td><td>Triarii, Lanceros del Norte</td></tr>
          <tr><td>Asedio</td><td>1 casilla/turno</td><td>Ariete, Onagro</td></tr>
        </tbody>
      </table>

      <h3>Estamina y fatiga</h3>
      <p>Cada unidad tiene <strong>100 puntos de estamina</strong>. Moverse consume estamina según el terreno. Si llega a 0, la unidad entra en <em>descanso forzoso</em> y el ejército no puede moverse hasta recuperar al menos 25.</p>
      <ul>
        <li>Recuperación: <strong>+4 de estamina por turno</strong> cuando el ejército no se mueve.</li>
        <li>La <strong>caballería</strong> consume la mitad de estamina en terreno abierto (llanura, costa).</li>
        <li>En bosque, montaña y pantano, todos pagan el coste completo.</li>
      </ul>

      <h3>Guarniciones</h3>
      <p>Un ejército <em>acuartelado</em> en un feudo propio actúa como guarnición: defiende el territorio y reduce la resistencia de la comarca. No cuenta para el límite de ejércitos en campo.</p>
    `
  },
  {
    id: 'combate',
    icon: 'attack',
    title: 'Combate',
    content: `
      <h2>Sistema de combate</h2>

      <h3>Cómo atacar</h3>
      <p>Mueve tu ejército al mismo hexágono que un ejército enemigo. Aparecerá el botón <em>Atacar</em> en el panel de tropas. El combate es <strong>manual</strong>: solo ocurre cuando tú pulsas atacar.</p>

      <div class="help-tip">Solo puedes atacar durante la <strong>campaña</strong> (de 08:00 a 00:00, hora de España).</div>

      <h3>Resolución de batalla</h3>
      <ol>
        <li>Se calcula el <strong>Poder de Combate (PC)</strong> de cada ejército:<br>
          <code>PC = Σ (cantidad × ataque × terreno × contador × moral × estamina)</code></li>
        <li>El defensor recibe un <strong>+15% de bonus defensivo</strong>.</li>
        <li>Un ejército <strong>sin suministro</strong> lucha con la mitad de ataque y de defensa.</li>
        <li>Se calcula el ratio R = PC_mayor / PC_menor:<br>
          Si R &lt; 1,1 hay <strong>empate</strong>: ambos pierden un 5–10% y nadie retrocede.<br>
          Si R ≥ 1,1 hay <strong>victoria</strong>: el ganador pierde un 0–10% y el perdedor un 5–20% y huye.</li>
        <li>El perdedor huye al hex adyacente más cercano sin enemigos. Si no hay salida, el ejército es destruido.</li>
        <li>El ganador saquea entre 25% y 75% de las provisiones del perdedor.</li>
      </ol>

      <h3>Línea de suministro</h3>
      <p>Tu ejército tiene suministro si está a <strong>3 casillas o menos</strong> de tu red: tu capital, tus cuarteles y fortalezas con al menos 1.000 de comida en el feudo, y los feudos unidos a ellos sin cortes, incluidos los de tus aliados y los puentes. Puedes adentrarte en tierra enemiga mientras no te alejes más de eso.</p>
      <ul>
        <li>El mar y los ríos sin puente cortan el camino.</li>
        <li>Un feudo tuyo que el enemigo ha separado de tu capital y de tus cuarteles no abastece. Cortar las líneas del rival le debilita.</li>
        <li>Con suministro, tras conquistar un feudo enemigo solo esperas 1 turno para volver a conquistar; sin suministro, 3.</li>
        <li>Si no tienes capital, basta con tener tierra tuya o libre en la casilla o al lado.</li>
      </ul>
      <div class="help-tip">El popup del ejército avisa con «Sin suministro» antes de que ataques.</div>

      <h3>Ventajas entre unidades</h3>
      <p>Algunas unidades tienen ventaja contra otras. Elegir bien contra quién luchas puede multiplicar tu poder de combate efectivo. Revisa las estadísticas de cada unidad en el panel de reclutamiento.</p>

      <h3>Conquista de territorio</h3>
      <p>Al vencer en combate en un hexágono enemigo, el territorio pasa a ser tuyo. La comarca del propietario anterior acumula <strong>resistencia</strong> — cuanta más resistencia, mayor riesgo de rebelión futura.</p>
    `
  },
  {
    id: 'economia',
    icon: 'economy',
    title: 'Economía',
    content: `
      <h2>Economía e impuestos</h2>

      <h3>Recursos</h3>
      <div class="help-cards">
        <div class="help-card"><div><strong>Oro</strong><br>La moneda principal. Se usa para reclutar, construir y pagar soldadas.</div></div>
        <div class="help-card"><div><strong>Comida</strong><br>Alimenta a tu población y a tus ejércitos. Sin comida hay hambruna y deserciones.</div></div>
        <div class="help-card"><div><strong>Población</strong><br>Determina cuántos reclutas tienes y cuánto produce cada feudo.</div></div>
      </div>

      <h3>Impuestos</h3>
      <p>Puedes ajustar el impuesto de cada <strong>comarca</strong> por separado (del 1% al 15%) o emitir un edicto fiscal que fija la misma tasa para todo el reino. Se recauda el <strong>día 10 de cada mes</strong>.</p>
      <table class="help-table">
        <thead><tr><th>Tasa</th><th>Efecto en la felicidad</th></tr></thead>
        <tbody>
          <tr><td>1%–5%</td><td class="positive">+4 al mes</td></tr>
          <tr><td>6%–10%</td><td>Sin cambio</td></tr>
          <tr><td>11%–15%</td><td class="negative">−4 al mes</td></tr>
        </tbody>
      </table>

      <h3>Soldadas</h3>
      <p>Cada turno, todos tus ejércitos cobran una <strong>soldada</strong> automática. Si no tienes oro suficiente, recibirás avisos de reservas bajas y los ejércitos pueden desintegrarse.</p>

      <h3>Cosecha</h3>
      <p>Dos veces al año (primavera y verano) se procesa la cosecha global. La producción depende del número de granjas y la población de cada feudo.</p>
    `
  },
  {
    id: 'comarcas',
    icon: 'realm',
    title: 'Comarcas',
    content: `
      <h2>Comarcas y señoríos</h2>

      <h3>¿Qué es una comarca?</h3>
      <p>Una comarca (señorío) agrupa varios feudos bajo una misma administración. Tiene su propia <strong>capital de comarca</strong>, su <strong>tasa impositiva</strong> y su nivel de <strong>resistencia</strong>.</p>

      <h3>Resistencia</h3>
      <p>Cada vez que conquistas un territorio, la comarca anterior acumula <strong>resistencia</strong> (0–100). Cuanto mayor sea, más cerca está de rebelarse.</p>
      <ul>
        <li>La resistencia sube con cada conquista y disminuye de forma natural cada turno.</li>
        <li>Tener ejércitos estacionados en la comarca reduce la resistencia más rápido.</li>
        <li>El <strong>desajuste cultural</strong> mantiene la resistencia alta aunque conquistes poco.</li>
      </ul>

      <h3>Rebeliones</h3>
      <p>Si la resistencia de una comarca alcanza 100, o si la felicidad cae por debajo de 10, puede producirse una rebelión durante la <strong>campaña</strong>:</p>
      <ol>
        <li>Algunos feudos se liberan del control del jugador.</li>
        <li>Aparece un ejército rebelde ("Rebeldes") que intentará recuperar el territorio.</li>
        <li>Si derrota a los rebeldes, puede generar hasta 2 ejércitos por ciclo.</li>
      </ol>
      <div class="help-tip">Las rebeliones <strong>no ocurren durante la tregua</strong> (de 00:00 a 08:00). Aprovéchala para asentar las conquistas recientes.</div>

      <h3>Territorios sin comarca</h3>
      <p>Los feudos que no pertenecen a ninguna comarca no pagan impuestos, pero su felicidad depende de la tasa del último edicto fiscal del reino.</p>
    `
  },
  {
    id: 'temporadas',
    icon: 'calendar',
    title: 'Tiempo y campaña',
    content: `
      <h2>El tiempo en el juego</h2>
      <p>El juego tiene dos relojes distintos: la <strong>fecha del juego</strong>, que marca la economía, y la <strong>campaña</strong>, que marca cuándo se puede guerrear.</p>

      <h3>La fecha del juego</h3>
      <p>Cada turno es <strong>un día</strong> del calendario del juego. Se procesa un turno cada <strong>10 minutos</strong>, en los minutos :00, :10, :20, :30, :40 y :50 de cada hora, así que un día real son 144 días de juego y un año pasa en unos dos días y medio reales.</p>
      <p>De la fecha dependen la recaudación y el diezmo (el <strong>día 10 de cada mes</strong>), las dos cosechas del año (primavera y verano) y la edad de tu familia. La fecha aparece en la barra superior.</p>

      <h3>Campaña y tregua</h3>
      <p>La guerra no sigue la fecha del juego sino la <strong>hora real de España</strong>. La barra superior indica en todo momento si es campaña o tregua y cuánto falta para el cambio.</p>

      <div class="season-blocks">
        <div class="season-block campaign">
          <div class="sb-header">Campaña</div>
          <div class="sb-time">De 08:00 a 00:00, hora de España</div>
          <ul>
            <li class="ok">Atacar ejércitos enemigos</li>
            <li class="ok">Conquistar territorios</li>
            <li class="ok">Construir y reclutar</li>
            <li class="warn">Riesgo de rebeliones</li>
          </ul>
        </div>
        <div class="season-block winter">
          <div class="sb-header">Tregua</div>
          <div class="sb-time">De 00:00 a 08:00, hora de España</div>
          <ul>
            <li class="no">Sin combate</li>
            <li class="no">Sin conquistar feudos de otros señores</li>
            <li class="no">Sin rebeliones</li>
            <li class="ok">Construir y reclutar</li>
            <li class="ok">Mover ejércitos</li>
          </ul>
        </div>
      </div>

      <h3>Cómo aprovecharlo</h3>
      <ul>
        <li>Usa la <strong>tregua</strong> para construir cuarteles, consolidar conquistas y asentar comarcas recién tomadas.</li>
        <li>La resistencia sigue acumulándose durante la tregua, pero ninguna rebelión estalla hasta que empieza la campaña a las 08:00.</li>
        <li>Mueve y deja descansar a tus ejércitos de madrugada para llegar a las 08:00 con la estamina llena.</li>
      </ul>
    `
  }
];
</script>

<style scoped>
.hlp-overlay {
  position: fixed;
  inset: 0;
  z-index: 9000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(20, 15, 11, 0.7);
}
.hlp {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1080px;
  height: min(90vh, 900px);
  background: var(--umbra);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  overflow: hidden;
  font-family: var(--font-text);
  color: var(--bone);
}

.hlp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 22px;
  border-bottom: 1px solid var(--umbra-line);
  flex-shrink: 0;
}
.hlp-title { margin: 0; font-family: var(--font-display); font-size: 1.35rem; font-weight: 600; color: var(--bone); }
.hlp-close {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  background: none;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  color: var(--stone);
  cursor: pointer;
}
.hlp-close:hover { color: var(--bone); border-color: var(--bronze); }

.hlp-body { display: flex; flex: 1; min-height: 0; }

/* Chapters */
.hlp-nav {
  width: 220px;
  flex-shrink: 0;
  padding: 12px 0;
  background: var(--umbra-deep);
  border-right: 1px solid var(--umbra-line);
  overflow-y: auto;
}
.hlp-nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 20px;
  background: none;
  border: 0;
  border-left: 3px solid transparent;
  font-family: var(--font-text);
  font-size: 1rem;
  color: var(--stone);
  text-align: left;
  cursor: pointer;
}
.hlp-nav-item > span { color: inherit; }
.hlp-nav-icon { display: inline-flex; flex-shrink: 0; }
.hlp-nav-item:hover { color: var(--bone); background: rgba(58, 46, 36, 0.5); }
.hlp-nav-item.active { color: var(--bone); font-weight: 700; background: var(--umbra); border-left-color: var(--bronze); }
.hlp-nav-item.active .hlp-nav-icon { color: var(--bronze-light); }

/* Reading column */
.hlp-content { flex: 1; overflow-y: auto; padding: 36px 48px 28px; }
.hlp-page { max-width: 68ch; font-size: 1.04rem; line-height: 1.65; color: var(--bone); }

.hlp-page :deep(h2) {
  margin: 0 0 18px;
  font-family: var(--font-display);
  font-size: 1.6rem;
  font-weight: 600;
  line-height: 1.25;
  color: var(--bone);
}
.hlp-page :deep(h3) {
  margin: 30px 0 8px;
  font-family: var(--font-text);
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--bronze-light);
}
.hlp-page :deep(p) { margin: 0 0 12px; color: var(--bone); }
.hlp-page :deep(ul), .hlp-page :deep(ol) { margin: 0 0 14px; padding-left: 22px; color: var(--bone); }
.hlp-page :deep(li) { margin-bottom: 6px; }
.hlp-page :deep(li::marker) { color: var(--bronze); }
.hlp-page :deep(strong) { color: var(--bone); font-weight: 700; }
.hlp-page :deep(em) { color: var(--bone); }
.hlp-page :deep(code) {
  display: inline-block;
  margin: 4px 0;
  padding: 2px 8px;
  background: var(--umbra-deep);
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 0.95rem;
  color: var(--bone);
}

.hlp-page :deep(.help-table) { width: 100%; margin: 10px 0 22px; border-collapse: collapse; font-size: 0.95rem; }
.hlp-page :deep(.help-table th) {
  padding: 8px 12px;
  text-align: left;
  font-weight: 500;
  color: var(--stone);
  border-bottom: 1px solid var(--umbra-line);
}
.hlp-page :deep(.help-table td) { padding: 9px 12px; border-bottom: 1px solid rgba(90, 72, 56, 0.45); }
.hlp-page :deep(.help-table tr:last-child td) { border-bottom: 0; }
.hlp-page :deep(.positive) { color: var(--verdigris-text); font-weight: 700; }
.hlp-page :deep(.negative) { color: var(--minium-text); font-weight: 700; }

.hlp-page :deep(.help-cards) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 12px 0 22px; }
.hlp-page :deep(.help-card) {
  padding: 12px 14px;
  background: var(--umbra-deep);
  border: 1px solid var(--umbra-line);
  border-radius: 4px;
  font-size: 0.95rem;
  line-height: 1.5;
}

.hlp-page :deep(.help-tip) {
  margin: 14px 0;
  padding: 10px 14px;
  border-left: 3px solid var(--bronze);
  background: var(--umbra-deep);
  font-size: 0.98rem;
}

.hlp-page :deep(.season-blocks) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 14px 0 22px; }
.hlp-page :deep(.season-block) { padding: 14px 16px; background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 4px; }
.hlp-page :deep(.season-block.campaign) { border-top: 3px solid var(--minium); }
.hlp-page :deep(.season-block.winter) { border-top: 3px solid var(--stone); }
.hlp-page :deep(.sb-header) { font-weight: 700; color: var(--bone); }
.hlp-page :deep(.sb-time) { margin-bottom: 10px; font-size: 0.9rem; color: var(--stone); }
.hlp-page :deep(.season-block ul) { list-style: none; margin: 0; padding: 0; }
.hlp-page :deep(.season-block li) { position: relative; padding-left: 22px; margin-bottom: 4px; }
.hlp-page :deep(.season-block li::before) { position: absolute; left: 0; font-weight: 700; }
.hlp-page :deep(.ok::before)   { content: '✓'; color: var(--verdigris-text); }
.hlp-page :deep(.no::before)   { content: '✕'; color: var(--minium-text); }
.hlp-page :deep(.warn::before) { content: '!'; color: var(--bronze-light); left: 4px; }

/* Previous / next */
.hlp-pager {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  max-width: 68ch;
  margin-top: 36px;
  padding-top: 18px;
  border-top: 1px solid var(--umbra-line);
}
.hlp-pager-btn {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  background: none;
  border: 1px solid var(--umbra-line);
  border-radius: 3px;
  font-family: var(--font-text);
  font-size: 1rem;
  font-weight: 700;
  color: var(--bronze-light);
  text-align: left;
  cursor: pointer;
}
.hlp-pager-btn:hover { border-color: var(--bronze); background: var(--umbra-light); }
.hlp-pager-next { text-align: right; align-items: flex-end; }
.hlp-pager-label { font-size: 0.82rem; font-weight: 400; color: var(--stone); }

@media (max-width: 720px) {
  .hlp-overlay { padding: 0; }
  .hlp { height: 100%; max-width: none; border-radius: 0; }
  .hlp-body { flex-direction: column; }
  .hlp-nav {
    display: flex;
    width: 100%;
    padding: 0 8px;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--umbra-line);
    flex-shrink: 0;
    scrollbar-width: none;
  }
  .hlp-nav::-webkit-scrollbar { display: none; }
  .hlp-nav-item { width: auto; padding: 12px 10px; white-space: nowrap; border-left: 0; border-bottom: 2px solid transparent; }
  .hlp-nav-item.active { border-bottom-color: var(--bronze); background: none; }
  .hlp-nav-icon { display: none; }
  .hlp-content { padding: 22px 18px; }
  .hlp-page :deep(.help-cards),
  .hlp-page :deep(.season-blocks) { grid-template-columns: 1fr; }
  .hlp-page :deep(.help-table) { font-size: 0.88rem; }
  .hlp-page :deep(.help-table th), .hlp-page :deep(.help-table td) { padding: 7px 8px; }
}
</style>
