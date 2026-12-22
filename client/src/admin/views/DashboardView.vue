<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Resumen</h1>
        <p class="adm-sub">Actualizado a las {{ lastRefreshed }}. Se refresca cada 30 segundos.</p>
      </div>
      <button type="button" class="adm-btn adm-btn--quiet" @click="load" :disabled="loading">
        <span :class="{ 'adm-spin': loading }" v-html="iconSvg('refresh', 16)"></span> Actualizar
      </button>
    </header>

    <p v-if="loading && !data" class="adm-empty">Cargando el estado de la partida…</p>

    <template v-else-if="data">
      <!-- The world: turn, date, next turn -->
      <section class="dsh-now" aria-label="Estado de la partida">
        <div class="dsh-date">
          <span class="dsh-date-label">Fecha de la partida</span>
          <span class="dsh-date-value">{{ fmtGameDate(data.world.game_date) }}</span>
          <span class="dsh-date-note">Turno {{ fmt(data.world.current_turn) }}</span>
        </div>
        <div class="dsh-next" :class="{ 'is-paused': data.world.is_paused }">
          <span class="dsh-date-label">{{ data.world.is_paused ? 'Partida en pausa' : 'Próximo turno en' }}</span>
          <span class="dsh-clock">{{ data.world.is_paused ? '—' : countdown }}</span>
          <span class="dsh-date-note">Un turno cada {{ Math.round(data.turn.duration_seconds / 60) }} min</span>
        </div>
      </section>

      <dl class="adm-ledger">
        <div>
          <dt>Motor de turnos</dt>
          <dd>
            <span class="dsh-state">
              <span class="adm-dot" :class="data.engine.running ? 'adm-dot--ok' : 'adm-dot--bad'"></span>
              <span class="adm-ledger-value dsh-state-text">{{ data.engine.running ? 'En marcha' : 'Detenido' }}</span>
            </span>
            <span class="adm-ledger-note">{{ data.engine.running ? uptime(data.engine.uptime_ms) : 'No se procesan turnos' }}</span>
          </dd>
        </div>
        <div>
          <dt>Combate</dt>
          <dd>
            <span class="adm-ledger-value" :class="data.season.is_campaign ? 'tone-bad' : 'tone-ok'">{{ data.season.is_campaign ? 'Campaña' : 'Tregua' }}</span>
            <span class="adm-ledger-note">Son las {{ data.season.spain_hour }}:00 en España</span>
          </dd>
        </div>
        <div>
          <dt>Jugadores</dt>
          <dd><span class="adm-ledger-value">{{ fmt(data.players.total) }}</span></dd>
        </div>
        <div>
          <dt>Territorios ocupados</dt>
          <dd><span class="adm-ledger-value">{{ fmt(data.territories.total) }}</span></dd>
        </div>
        <div>
          <dt>Reportes nuevos</dt>
          <dd>
            <span class="adm-ledger-value" :class="{ 'tone-bad': data.bugs.nuevo > 0 }">{{ data.bugs.nuevo }}</span>
            <span class="adm-ledger-note">{{ data.bugs.pendiente }} pendientes de arreglo</span>
          </dd>
        </div>
      </dl>

      <section class="adm-card">
        <h2 class="adm-card-title">Acciones rápidas</h2>
        <div class="dsh-actions">
          <button type="button" class="adm-btn adm-btn--primary" @click="forceTurn" :disabled="acting">Forzar turno</button>
          <button type="button" class="adm-btn" @click="togglePause" :disabled="acting">
            {{ data.world.is_paused ? 'Reanudar la partida' : 'Pausar la partida' }}
          </button>
          <button type="button" class="adm-btn adm-btn--quiet" @click="$emit('navigate', 'turns')">
            <span v-html="iconSvg('settings', 16)"></span> Configurar el motor
          </button>
        </div>
        <p v-if="actionMsg" class="adm-msg" :class="actionMsgCls" role="status">{{ actionMsg }}</p>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../../utils/icons.js'

const emit = defineEmits(['navigate'])

const data        = ref(null)
const loading     = ref(false)
const acting      = ref(false)
const actionMsg   = ref('')
const actionMsgCls = ref('')
const lastRefreshed = ref('—')

let countdownMs  = ref(0)
let countdownTimer = null
let refreshTimer   = null

const countdown = computed(() => {
  const s = Math.ceil(countdownMs.value / 1000)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
})


async function load() {
  loading.value = true
  try {
    const { data: d } = await axios.get('/api/admin/dashboard', { withCredentials: true })
    if (d.success) {
      data.value = d
      countdownMs.value = d.turn.next_turn_ms
      lastRefreshed.value = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }
  } finally {
    loading.value = false
  }
}

async function forceTurn() {
  acting.value = true
  actionMsg.value = ''
  try {
    const { data: d } = await axios.post('/api/admin/engine/force-turn', {}, { withCredentials: true })
    showAction(d.success ? 'Turno forzado.' : d.message, d.success)
    if (d.success) load()
  } catch (e) {
    showAction('No se pudo forzar el turno. Revisa el registro del servidor.', false)
  } finally {
    acting.value = false
  }
}

async function togglePause() {
  if (!data.value) return
  acting.value = true
  const ep = data.value.world.is_paused ? '/api/admin/engine/resume' : '/api/admin/engine/pause'
  try {
    const { data: d } = await axios.post(ep, {}, { withCredentials: true })
    showAction(d.success ? data.value.world.is_paused ? 'Partida reanudada.' : 'Partida en pausa.' : d.message, d.success)
    if (d.success) load()
  } catch {
    showAction('No se pudo cambiar el estado de la partida.', false)
  } finally {
    acting.value = false
  }
}

function showAction(msg, ok) {
  actionMsg.value   = msg
  actionMsgCls.value = ok ? 'adm-msg--ok' : 'adm-msg--err'
  setTimeout(() => { actionMsg.value = '' }, 4000)
}

function uptime(ms) {
  if (!ms) return ''
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `Activo desde hace ${h} h ${m} min` : `Activo desde hace ${m} min`
}

function fmt(n) { return Number(n).toLocaleString('es-ES', { useGrouping: 'always' }) }

const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']

/** DB date with astronomical year ("-000050-11-20") → "20 de noviembre de 50 a.C." */
function fmtGameDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d)) return String(iso)
  const y = d.getUTCFullYear()
  const era = y < 0 ? 'a.C.' : 'd.C.'
  return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]} de ${Math.abs(y)} ${era}`
}

onMounted(() => {
  load()
  countdownTimer = setInterval(() => {
    if (countdownMs.value > 0) countdownMs.value -= 1000
  }, 1000)
  refreshTimer = setInterval(load, 30000)
})

onUnmounted(() => {
  clearInterval(countdownTimer)
  clearInterval(refreshTimer)
})
</script>

<style scoped>
.dsh-now {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 1px;
  background: var(--umbra-line);
  border: 1px solid var(--umbra-line);
  border-top: 3px solid var(--bronze);
  border-radius: 4px;
  overflow: hidden;
}
.dsh-date, .dsh-next { display: flex; flex-direction: column; gap: 4px; padding: 22px 26px; background: var(--umbra); }
.dsh-next { min-width: 230px; }
.dsh-date-label { color: var(--stone); }
.dsh-date-value { font-family: var(--font-display); font-size: 2rem; font-weight: 600; line-height: 1.15; }
.dsh-date-note { color: var(--stone); font-size: 0.92rem; }
.dsh-clock { font-family: var(--font-display); font-size: 2rem; font-weight: 600; line-height: 1.15; font-variant-numeric: tabular-nums; color: var(--bronze-light); }
.dsh-next.is-paused .dsh-date-label { color: var(--bronze-light); font-weight: 700; }
.dsh-next.is-paused .dsh-clock { color: var(--stone); }

.dsh-state { display: flex; align-items: center; gap: 8px; }
.dsh-state-text { font-size: 1.25rem; }
.adm-ledger dd { display: flex; flex-direction: column; }
.tone-ok  { color: var(--verdigris-text); }
.tone-bad { color: var(--minium-text); }

.dsh-actions { display: flex; flex-wrap: wrap; gap: 10px; }

@media (max-width: 760px) {
  .dsh-now { grid-template-columns: 1fr; }
  .dsh-date-value, .dsh-clock { font-size: 1.6rem; }
}
</style>
