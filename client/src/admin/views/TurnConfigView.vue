<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Motor de turno</h1>
        <p class="adm-sub">Arranca o detén el motor, pausa la partida y ajusta cada cuánto pasa un turno.</p>
      </div>
    </header>

    <p v-if="loading" class="adm-empty">Cargando el estado del motor…</p>

    <template v-else-if="status">
      <section class="adm-card">
        <h2 class="adm-card-title">Estado</h2>
        <div class="tcf-status">
          <div class="adm-status">
            <span class="adm-dot" :class="status.engine.isRunning ? 'adm-dot--ok' : 'adm-dot--bad'"></span>
            <div>
              <div class="adm-status-main">{{ status.engine.isRunning ? 'Motor en marcha' : 'Motor detenido' }}</div>
              <div class="adm-status-sub">{{ status.engine.isRunning && status.engine.uptimeMs ? uptime(status.engine.uptimeMs) : 'No se procesan turnos' }}</div>
            </div>
          </div>
          <div class="adm-status">
            <span class="adm-dot" :class="status.game.isPaused ? 'adm-dot--warn' : 'adm-dot--ok'"></span>
            <div>
              <div class="adm-status-main">{{ status.game.isPaused ? 'Partida en pausa' : 'Partida en curso' }}</div>
              <div class="adm-status-sub">Turno {{ status.game.currentTurn.toLocaleString('es-ES', { useGrouping: 'always' }) }}</div>
            </div>
          </div>
          <div class="adm-status">
            <span class="adm-dot"></span>
            <div>
              <div class="adm-status-main">Un turno cada {{ currentDurationMin }} min</div>
              <div class="adm-status-sub">{{ status.config.turnDurationSeconds }} segundos</div>
            </div>
          </div>
        </div>

        <div class="tcf-row">
          <button type="button" class="adm-btn" v-if="!status.engine.isRunning" @click="startEngine" :disabled="acting">Arrancar el motor</button>
          <button type="button" class="adm-btn adm-btn--danger" v-else @click="stopEngine" :disabled="acting">Detener el motor</button>
          <button type="button" class="adm-btn" v-if="!status.game.isPaused" @click="pauseGame" :disabled="acting">Pausar la partida</button>
          <button type="button" class="adm-btn" v-else @click="resumeGame" :disabled="acting">Reanudar la partida</button>
        </div>
      </section>

      <section class="adm-card">
        <h2 class="adm-card-title">Duración del turno</h2>
        <p class="adm-desc">
          Los turnos caen en minutos fijos del reloj: con 10 minutos, a las :00, :10, :20…
          Al guardar, el turno que ya está en espera llega a su hora y los siguientes usan la nueva duración. La numeración de los turnos continúa.
        </p>

        <div class="tcf-duration">
          <div class="adm-field">
            <label for="tcf-minutes">Minutos por turno</label>
            <input id="tcf-minutes" v-model.number="newDuration" type="number" min="1" max="60" step="1"
              class="adm-input adm-input--num" :disabled="saving" />
          </div>
          <div class="adm-field">
            <span class="adm-label">Los turnos caerán a las</span>
            <span class="tcf-slots">{{ alignmentPreview }}</span>
          </div>
        </div>

        <div class="tcf-row">
          <button type="button" class="adm-btn adm-btn--primary" @click="saveDuration" :disabled="saving || newDuration === currentDurationMin">
            {{ saving ? 'Guardando…' : 'Guardar duración' }}
          </button>
          <p v-if="saveMsg" class="adm-msg" :class="saveMsgCls" role="status">{{ saveMsg }}</p>
        </div>
      </section>

      <section class="adm-card">
        <h2 class="adm-card-title">Ejecutar ahora</h2>
        <p class="adm-desc">Lanza un proceso del motor sin esperar a que le toque.</p>
        <div class="tcf-row">
          <button type="button" class="adm-btn" @click="forceAction('force-turn')" :disabled="acting">Forzar turno</button>
          <button type="button" class="adm-btn" @click="forceAction('force-harvest')" :disabled="acting">Forzar cosecha</button>
          <p v-if="actionMsg" class="adm-msg" :class="actionMsgCls" role="status">{{ actionMsg }}</p>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'

const status           = ref(null)
const loading          = ref(false)
const acting           = ref(false)
const saving           = ref(false)
const newDuration      = ref(10)
const saveMsg          = ref('')
const saveMsgCls       = ref('')
const actionMsg        = ref('')
const actionMsgCls     = ref('')

const currentDurationMin = computed(() =>
  status.value ? Math.round(status.value.config.turnDurationSeconds / 60) : 10
)

const alignmentPreview = computed(() => {
  const m = newDuration.value
  if (!m || m <= 0) return '—'
  const slots = []
  for (let i = 0; i < 60; i += m) slots.push(`:${String(i).padStart(2, '0')}`)
  return slots.slice(0, 6).join('   ') + (slots.length > 6 ? '   …' : '')
})

async function loadStatus() {
  loading.value = true
  try {
    const { data } = await axios.get('/api/admin/engine/status', { withCredentials: true })
    if (data.success) {
      status.value  = data
      newDuration.value = Math.round(data.config.turnDurationSeconds / 60)
    }
  } finally {
    loading.value = false
  }
}

async function startEngine()  { await engineCmd('start')  }
async function stopEngine()   { await engineCmd('stop')   }
async function pauseGame()    { await engineCmd('pause')  }
async function resumeGame()   { await engineCmd('resume') }

async function engineCmd(cmd) {
  acting.value = true
  try {
    const { data } = await axios.post(`/api/admin/engine/${cmd}`, {}, { withCredentials: true })
    if (data.success) loadStatus()
  } finally {
    acting.value = false
  }
}

async function saveDuration() {
  if (!newDuration.value || newDuration.value < 1) return
  saving.value = true
  saveMsg.value = ''
  try {
    const { data } = await axios.post('/api/admin/config', {
      turn_interval_seconds: newDuration.value * 60,
    }, { withCredentials: true })
    saveMsg.value   = data.message || (data.success ? 'Duración guardada.' : 'No se pudo guardar la duración.')
    saveMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
    if (data.success) loadStatus()
  } catch {
    saveMsg.value    = 'No se pudo guardar la duración.'
    saveMsgCls.value = 'adm-msg--err'
  } finally {
    saving.value = false
    setTimeout(() => { saveMsg.value = '' }, 5000)
  }
}

async function forceAction(endpoint) {
  acting.value = true
  actionMsg.value = ''
  try {
    const { data } = await axios.post(`/api/admin/engine/${endpoint}`, {}, { withCredentials: true })
    actionMsg.value   = data.success ? endpoint === 'force-harvest' ? 'Cosecha forzada.' : 'Turno forzado.' : data.message
    actionMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
  } catch {
    actionMsg.value    = 'No se pudo ejecutar. Revisa el registro del servidor.'
    actionMsgCls.value = 'adm-msg--err'
  } finally {
    acting.value = false
    setTimeout(() => { actionMsg.value = '' }, 5000)
  }
}

function uptime(ms) {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `Activo desde hace ${h} h ${m} min` : `Activo desde hace ${m} min`
}

onMounted(loadStatus)
</script>

<style scoped>
.tcf-status { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
.tcf-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.tcf-duration { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-end; }
.tcf-slots { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--bronze-light); padding: 8px 0; white-space: pre; }
</style>
