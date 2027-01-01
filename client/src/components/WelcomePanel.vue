<template>
  <div class="wel-overlay">
    <main class="wel-sheet" role="dialog" aria-modal="true" aria-labelledby="wel-title">

      <header class="wel-head">
        <p class="wel-era">Hispania, 210 a.C.</p>
        <h1 id="wel-title" class="wel-title">Funda tu casa</h1>
        <p class="wel-intro">
          Antes de reclamar tierras tienes que decidir de qué pueblo desciendes y qué nombre
          llevará tu familia. Tu sangre decide qué guerreros te jurarán lealtad.
        </p>
      </header>

      <!-- 1. People -->
      <section class="wel-step" aria-labelledby="wel-s1">
        <h2 id="wel-s1" class="wel-step-title"><span class="wel-num" aria-hidden="true">I</span>Tu pueblo</h2>
        <div class="wel-peoples" role="radiogroup" aria-labelledby="wel-s1">
          <button
            v-for="(c, i) in cultures"
            :key="c.id"
            :ref="(el) => { if (i === 0) firstShield = el; }"
            type="button" role="radio"
            class="wel-people"
            :class="{ 'is-selected': selectedCulture?.id === c.id, 'is-random': c.id === 'random' }"
            :aria-checked="selectedCulture?.id === c.id"
            @click="selectedCulture = c"
          >
            <svg viewBox="0 0 60 72" class="wel-shield" aria-hidden="true">
              <path d="M4,4 L56,4 L56,50 Q56,58 30,69 Q4,58 4,50 Z" :fill="c.shieldBg" :stroke="c.shieldBorder" stroke-width="2.5" stroke-linejoin="round"/>
              <path d="M9,9 L51,9 L51,48 Q51,55 30,63.5 Q9,55 9,48 Z" fill="none" :stroke="c.shieldBorder" stroke-width="1" opacity="0.45"/>
              <g :fill="c.shieldSymbolColor" :stroke="c.shieldSymbolColor">
                <template v-if="c.device === 'sun'">
                  <circle cx="30" cy="34" r="7" stroke="none"/>
                  <g stroke-width="2.4" stroke-linecap="round">
                    <line x1="30" y1="19" x2="30" y2="23"/><line x1="30" y1="45" x2="30" y2="49"/>
                    <line x1="15" y1="34" x2="19" y2="34"/><line x1="41" y1="34" x2="45" y2="34"/>
                    <line x1="19.4" y1="23.4" x2="22.2" y2="26.2"/><line x1="37.8" y1="41.8" x2="40.6" y2="44.6"/>
                    <line x1="40.6" y1="23.4" x2="37.8" y2="26.2"/><line x1="22.2" y1="41.8" x2="19.4" y2="44.6"/>
                  </g>
                </template>
                <g v-else-if="c.device === 'triskele'" fill="none" stroke-width="2.6" stroke-linecap="round">
                  <path d="M30 34 C30 26 37 24 39 29 C41 34 35 37 33 33"/>
                  <path d="M30 34 C23 38 18 33 21 29 C24 25 29 28 27 32" />
                  <path d="M30 34 C37 38 36 45 31 46 C26 47 25 41 29 40" />
                </g>
                <g v-else-if="c.device === 'gladius'" stroke="none">
                  <path d="M30 17 L33 22 L33 41 L27 41 L27 22 Z"/>
                  <rect x="21" y="41" width="18" height="3.2" rx="1.2"/>
                  <rect x="28.4" y="44" width="3.2" height="6"/>
                  <circle cx="30" cy="51.5" r="2.6"/>
                </g>
                <g v-else-if="c.device === 'tanit'" stroke="none">
                  <circle cx="30" cy="22.5" r="5"/>
                  <rect x="18" y="29" width="24" height="3" rx="1.2"/>
                  <path d="M30 32 L41 50 L19 50 Z"/>
                </g>
                <text v-else x="30" y="45" text-anchor="middle" font-size="26" font-family="Cinzel, serif" stroke="none">?</text>
              </g>
            </svg>
            <span class="wel-people-name">{{ c.name }}</span>
          </button>
        </div>
        <p v-if="selectedCulture" class="wel-people-desc" aria-live="polite">
          <strong>{{ selectedCulture.name }}.</strong> {{ selectedCulture.description }}
        </p>
        <p v-else class="wel-people-desc wel-people-desc--empty">Elige un escudo para conocer a su pueblo.</p>
      </section>

      <!-- 2. Lord or lady -->
      <section class="wel-step" aria-labelledby="wel-s2">
        <h2 id="wel-s2" class="wel-step-title"><span class="wel-num" aria-hidden="true">II</span>Quién gobierna</h2>
        <div class="wel-seg" role="radiogroup" aria-labelledby="wel-s2">
          <button type="button" role="radio" class="wel-seg-btn" :class="{ 'is-selected': gender === 'M' }" :aria-checked="gender === 'M'" @click="gender = 'M'">Un señor</button>
          <button type="button" role="radio" class="wel-seg-btn" :class="{ 'is-selected': gender === 'F' }" :aria-checked="gender === 'F'" @click="gender = 'F'">Una señora</button>
        </div>
      </section>

      <!-- 3. Lineage name -->
      <section class="wel-step" aria-labelledby="wel-s3">
        <h2 class="wel-step-title"><span class="wel-num" aria-hidden="true">III</span><label id="wel-s3" for="wel-linaje">Nombre del linaje</label></h2>
        <input
          id="wel-linaje"
          v-model="linaje"
          class="wel-input"
          :class="{ 'is-bad': linajeError }"
          maxlength="30"
          placeholder="Por ejemplo, Barcino"
          autocomplete="off"
          aria-describedby="wel-linaje-hint"
          :aria-invalid="!!linajeError"
          @input="validateLinaje"
        />
        <p v-if="linajeError" id="wel-linaje-hint" class="wel-hint is-bad" role="alert">{{ linajeError }}</p>
        <p v-else id="wel-linaje-hint" class="wel-hint">Todos los miembros de tu familia llevarán este nombre.</p>
      </section>

      <!-- What you receive -->
      <section class="wel-grants" aria-labelledby="wel-grants-title">
        <h2 id="wel-grants-title" class="wel-grants-title">Al fundar tu casa recibirás</h2>
        <ul>
          <li v-for="g in grants" :key="g.icon">
            <span class="wel-grant-icon" aria-hidden="true" v-html="iconSvg(g.icon, 18)"></span>
            <span class="wel-grant-text">{{ g.text }}</span>
            <span v-if="g.bonus" class="wel-bonus">el doble</span>
          </li>
        </ul>
      </section>

      <label class="wel-legal">
        <input type="checkbox" v-model="termsAccepted" class="wel-check" />
        <span>
          He leído y acepto los
          <a href="/legal/terminos.html" target="_blank" rel="noopener">términos de uso</a>
          y la
          <a href="/legal/privacidad.html" target="_blank" rel="noopener">política de privacidad</a>.
          Tengo al menos 14 años.
        </span>
      </label>

      <p v-if="error" class="wel-error" role="alert">{{ error }}</p>

      <button
        type="button"
        class="wel-submit"
        :disabled="loading || !selectedCulture || !linajeValid || !termsAccepted"
        @click="begin"
      >
        <span v-if="loading" class="wel-spinner" aria-hidden="true"></span>
        {{ submitLabel }}
      </button>

    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue';
import { initializePlayer } from '../services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const emit = defineEmits(['done']);

const loading         = ref(false);
const error           = ref('');
const selectedCulture = ref(null);
const linaje          = ref('');
const linajeError     = ref('');
const termsAccepted   = ref(false);
const gender          = ref('M');
const firstShield     = ref(null);

onMounted(async () => {
  await nextTick();
  firstShield.value?.focus?.();
});

const grants = computed(() => {
  const doubled = selectedCulture.value?.id === 'random';
  return [
    { icon: 'realm',    text: 'Una capital y las tierras que la rodean', bonus: false },
    { icon: 'troops',   text: 'Guardia personal propia de tu linaje', bonus: doubled },
    { icon: 'economy',  text: 'Oro para empezar a crecer', bonus: doubled },
    { icon: 'garrison', text: 'Un acuartelamiento ya levantado en la capital', bonus: false },
  ];
});

const submitLabel = computed(() => {
  if (loading.value) return 'Fundando tu casa…';
  if (!selectedCulture.value) return 'Elige un pueblo para empezar';
  if (!linajeValid.value) return 'Escribe el nombre de tu linaje';
  if (!termsAccepted.value) return 'Acepta los términos para continuar';
  return `Fundar la casa ${linaje.value.trim()}`;
});

function validateLinaje() {
  const val = linaje.value.trim();
  if (!val) {
    linajeError.value = '';
    return false;
  }
  if (val.length < 3 || val.length > 30) {
    linajeError.value = 'Debe tener entre 3 y 30 caracteres.';
    return false;
  }
  // Same rule as the server (server/src/utils/nameValidator.js)
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '.\-_]*$/u.test(val)) {
    linajeError.value = 'Usa letras, números, espacios y - _ \' . (empezando por letra o número).';
    return false;
  }
  linajeError.value = '';
  return true;
}

const linajeValid = computed(() => {
  const val = linaje.value.trim();
  return val.length >= 3 && /^[\p{L}\s\-']+$/u.test(val);
});

const cultures = [
  {
    id:               4,
    name:             'Celtas',
    device:           'triskele',
    shieldBg:         '#162b16',
    shieldBorder:     '#4a9e4e',
    shieldSymbolColor:'#8fde74',
    description:      'Guerreros del norte y el oeste. Maestros de la emboscada y la guerra en bosques y ríos, sus caudillos inspiran una lealtad feroz. Sus tropas son rápidas y resistentes, forjadas en el frío del Cantábrico.',
  },
  {
    id:               3,
    name:             'Íberos',
    device:           'sun',
    shieldBg:         '#11213e',
    shieldBorder:     '#4a78c8',
    shieldSymbolColor:'#e8c830',
    description:      'Pueblo antiguo del levante peninsular. Expertos en escaramuza y arquería, sus ciudades controlan las rutas del Mediterráneo occidental. Sus guerreros son ágiles y letales desde la distancia.',
  },
  {
    id:               1,
    name:             'Roma',
    device:           'gladius',
    shieldBg:         '#2e0e0e',
    shieldBorder:     '#c04040',
    shieldSymbolColor:'#f0c070',
    description:      'Herederos del orden y la disciplina. Sus legiones son imbatibles en campo abierto y sus ingenieros levantan fortalezas que desafían los siglos. La formación cerrada es su mayor fortaleza.',
  },
  {
    id:               2,
    name:             'Cartago',
    device:           'tanit',
    shieldBg:         '#1e0e33',
    shieldBorder:     '#8040c0',
    shieldSymbolColor:'#d4a020',
    description:      'Señores del comercio y el Mediterráneo. Sus mercenarios son los más temidos de cada tierra y su oro compra lo que la espada no puede. Maestros de la guerra naval y el asedio.',
  },
  {
    id:               'random',
    name:             'Que decida el azar',
    device:           'unknown',
    shieldBg:         '#1a1a22',
    shieldBorder:     '#666688',
    shieldSymbolColor:'#aaaacc',
    description:      'Que el destino decida tu sangre. A cambio de la incertidumbre sobre tu linaje, recibirás el doble de tropas y el doble de oro al inicio de tu partida. Un arma poderosa para quien acepte el azar.',
  },
];

async function begin() {
  if (loading.value || !selectedCulture.value || !linajeValid.value) return;
  loading.value = true;
  error.value   = '';
  try {
    const isRandom  = selectedCulture.value.id === 'random';
    const cultureId = isRandom ? null : selectedCulture.value.id;
    const data = await initializePlayer(cultureId, isRandom, linaje.value.trim(), gender.value);
    if (data.success || data.message?.includes('inicializado')) {
      emit('done', { capital_h3: data.capital_h3 });
    } else {
      error.value   = data.message || 'No se pudo fundar tu casa. Inténtalo de nuevo.';
      loading.value = false;
    }
  } catch (err) {
    if (err.response?.status === 409 && err.response?.data?.linaje_taken) {
      linajeError.value = err.response.data.message;
      loading.value = false;
    } else if (err.response?.status === 409) {
      emit('done', {});
    } else {
      error.value   = err?.response?.data?.message || 'No hay conexión con el servidor. Inténtalo de nuevo en unos segundos.';
      loading.value = false;
    }
  }
}
</script>

<style scoped>
.wel-overlay {
  position: fixed; inset: 0; z-index: 9999; overflow-y: auto;
  display: flex; justify-content: center; align-items: flex-start; padding: 40px 20px;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(184, 134, 59, 0.12), transparent 60%),
    rgba(20, 15, 11, 0.95);
}
.wel-sheet {
  width: 100%; max-width: 620px; padding: 36px 40px 32px; display: flex; flex-direction: column; gap: 26px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
  color: var(--bone); font-family: var(--font-text); font-variant-numeric: lining-nums;
  animation: wel-rise 0.6s ease-out;
}
@keyframes wel-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .wel-sheet { animation: none; } }

/* ── Head: the one loud moment ── */
.wel-head { text-align: center; }
.wel-era { margin: 0; color: var(--bronze-light); font-family: var(--font-display); font-size: 0.95rem; letter-spacing: 0.08em; }
.wel-title {
  margin: 6px 0 12px; font-family: var(--font-display); font-weight: 700; font-size: clamp(2.2rem, 6vw, 3rem); line-height: 1.05;
  color: var(--bone); letter-spacing: 0.02em;
}
.wel-intro { margin: 0 auto; max-width: 48ch; color: var(--stone); font-size: 1.05rem; line-height: 1.6; }

/* ── Steps ── */
.wel-step { display: flex; flex-direction: column; gap: 12px; }
.wel-step-title { margin: 0; display: flex; align-items: baseline; gap: 12px; font-family: var(--font-text); font-size: 1.12rem; font-weight: 700; color: var(--bone); }
.wel-step-title label { cursor: pointer; }
.wel-num { min-width: 1.8em; font-family: var(--font-display); font-weight: 600; color: var(--bronze-light); }

.wel-peoples { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.wel-people {
  display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 4px 10px;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px; cursor: pointer;
  font-family: var(--font-text); color: var(--stone);
  transition: border-color 0.15s, background 0.15s;
}
.wel-people:hover { border-color: var(--bronze); color: var(--bone); }
.wel-people.is-random { border-style: dashed; }
.wel-people.is-selected { border-color: var(--bronze-light); border-style: solid; background: var(--umbra-light); color: var(--bone); box-shadow: inset 0 -3px 0 var(--bronze); }
.wel-people:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.wel-shield { width: 50px; height: 60px; display: block; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.5)); }
.wel-people-name { font-size: 0.92rem; font-weight: 700; line-height: 1.15; text-align: center; }
.wel-people.is-random .wel-people-name { font-weight: 500; font-size: 0.85rem; }
.wel-people-desc { margin: 0; padding: 12px 14px; border-left: 3px solid var(--bronze); background: var(--umbra-deep); line-height: 1.55; color: var(--bone); min-height: 4.6em; }
.wel-people-desc strong { font-family: var(--font-display); font-weight: 600; }
.wel-people-desc--empty { color: var(--stone); border-left-color: var(--umbra-line); display: flex; align-items: center; }

.wel-seg { display: inline-flex; width: fit-content; border: 1px solid var(--umbra-line); border-radius: 3px; overflow: hidden; }
.wel-seg-btn {
  padding: 9px 22px; background: var(--umbra-deep); border: none; cursor: pointer;
  font-family: var(--font-text); font-size: 1rem; color: var(--stone);
}
.wel-seg-btn + .wel-seg-btn { border-left: 1px solid var(--umbra-line); }
.wel-seg-btn:hover { color: var(--bone); }
.wel-seg-btn.is-selected { background: var(--bronze); color: var(--umbra-deep); font-weight: 700; }
.wel-seg-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: -2px; }

.wel-input {
  width: 100%; box-sizing: border-box; padding: 11px 14px;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-display); font-size: 1.2rem; color: var(--bone);
}
.wel-input::placeholder { color: var(--stone); opacity: 0.7; font-family: var(--font-text); font-size: 1rem; }
.wel-input:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.wel-input.is-bad { border-color: var(--minium); }
.wel-hint { margin: -4px 0 0; color: var(--stone); font-size: 0.92rem; }
.wel-hint.is-bad { color: var(--minium-text); }

/* ── Grants ── */
.wel-grants { padding: 14px 16px; border: 1px solid var(--umbra-line); border-radius: 3px; background: var(--umbra-deep); }
.wel-grants-title { margin: 0 0 8px; font-family: var(--font-text); font-size: 1rem; font-weight: 700; color: var(--bone); }
.wel-grants ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.wel-grants li { display: flex; align-items: center; gap: 10px; }
.wel-grant-icon { display: inline-flex; color: var(--bronze-light); flex-shrink: 0; }
.wel-grant-text { flex: 1; color: var(--bone); }
.wel-bonus { padding: 0 8px; border: 1px solid var(--verdigris); border-radius: 10px; color: var(--verdigris-text); font-size: 0.85rem; font-weight: 700; }

/* ── Legal + submit ── */
.wel-legal { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; color: var(--stone); font-size: 0.92rem; line-height: 1.5; }
.wel-check { flex-shrink: 0; width: 17px; height: 17px; margin-top: 2px; accent-color: var(--bronze); cursor: pointer; }
.wel-legal a { color: var(--bronze-light); text-underline-offset: 2px; }
.wel-legal a:hover { color: var(--bone); }
.wel-error { margin: 0; padding: 8px 14px; border-left: 3px solid var(--minium); background: var(--umbra-deep); color: var(--minium-text); }

.wel-submit {
  display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; padding: 14px 20px;
  background: var(--bronze); border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer;
  font-family: var(--font-display); font-size: 1.1rem; font-weight: 700; color: var(--umbra-deep);
}
.wel-submit:hover:not(:disabled) { background: var(--bronze-light); }
.wel-submit:disabled { background: var(--umbra-deep); border-color: var(--umbra-line); color: var(--stone); cursor: not-allowed; font-family: var(--font-text); font-weight: 500; font-size: 1rem; }
.wel-submit:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 3px; }
.wel-spinner { width: 16px; height: 16px; border: 2px solid currentColor; border-top-color: transparent; border-radius: 50%; animation: wel-spin 0.8s linear infinite; }
@keyframes wel-spin { to { transform: rotate(360deg); } }

@media (max-width: 600px) {
  .wel-overlay { padding: 0; }
  .wel-sheet { min-height: 100%; padding: 28px 18px 24px; border-radius: 0; border-left: none; border-right: none; gap: 22px; }
  .wel-peoples { grid-template-columns: repeat(3, 1fr); }
  .wel-seg { width: 100%; }
  .wel-seg-btn { flex: 1; }
}
</style>
