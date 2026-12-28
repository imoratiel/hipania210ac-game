<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Auditoría</h1>
        <p class="adm-sub">Registra lo que hacen los jugadores y avisa cuando algo parece automatizado o abusivo.</p>
      </div>
    </header>

    <section class="adm-card" v-if="auditStatus">
      <div class="adm-card-head">
        <div class="adm-status">
          <span class="adm-dot" :class="auditStatus.enabled ? 'adm-dot--ok' : 'adm-dot--bad'"></span>
          <div>
            <div class="adm-status-main">{{ auditStatus.enabled ? 'La auditoría está activa' : 'La auditoría está apagada' }}</div>
            <div class="adm-status-sub">
              {{ auditStatus.enabled ? 'Se registran todas las acciones de los jugadores.' : 'No se registra nada ni se generan alertas.' }}
              <template v-if="auditStatus.log_size_kb != null"> El registro ocupa {{ Number(auditStatus.log_size_kb).toLocaleString('es-ES', { useGrouping: 'always' }) }} KB.</template>
            </div>
          </div>
        </div>
        <button type="button" class="adm-btn" v-if="!auditStatus.enabled" @click="enableAudit" :disabled="acting">Activar la auditoría</button>
        <button type="button" class="adm-btn adm-btn--danger" v-else @click="disableAudit" :disabled="acting">Apagar la auditoría</button>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h2 class="adm-card-title">
          Alertas
          <span v-if="unreviewed" class="adm-tag adm-tag--bad">{{ unreviewed }} sin revisar</span>
        </h2>
        <div class="aud-tools">
          <label class="adm-check">
            <input type="checkbox" v-model="showReviewed" @change="loadAlerts" /> Incluir las revisadas
          </label>
          <button type="button" class="adm-icon-btn" @click="loadAlerts" :disabled="loadingAlerts" aria-label="Actualizar alertas" title="Actualizar">
            <span :class="{ 'adm-spin': loadingAlerts }" v-html="iconSvg('refresh', 16)"></span>
          </button>
        </div>
      </div>

      <p v-if="loadingAlerts && !alerts.length" class="adm-empty">Cargando alertas…</p>
      <p v-else-if="alerts.length === 0" class="adm-empty">
        {{ showReviewed ? 'No hay ninguna alerta.' : 'No hay alertas pendientes de revisar.' }}
      </p>
      <div v-else class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <SortTh :sort="alertSort" col="created_at">Fecha</SortTh>
              <SortTh :sort="alertSort" col="player">Jugador</SortTh>
              <SortTh :sort="alertSort" col="rule">Motivo</SortTh>
              <SortTh :sort="alertSort" col="severity">Gravedad</SortTh>
              <th scope="col"><span class="adm-sr">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="a in alertSort.sorted.value" :key="a.id">
              <tr :class="{ 'adm-row-dim': a.reviewed_at }">
                <td class="muted">{{ fmtDate(a.created_at) }}</td>
                <td class="adm-name">{{ a.display_name || a.username || a.player_id }}</td>
                <td>
                  <button type="button" class="aud-rule" @click="toggleDetail(a)" :aria-expanded="expandedAlert?.id === a.id">
                    <span class="aud-chev" :class="{ open: expandedAlert?.id === a.id }" v-html="iconSvg('chevron', 14)"></span>
                    {{ ruleLabel(a.rule) }}
                  </button>
                </td>
                <td><span class="adm-tag" :class="sev(a.severity).tag">{{ sev(a.severity).label }}</span></td>
                <td class="num">
                  <span v-if="a.reviewed_at" class="aud-done">Revisada</span>
                  <button v-else type="button" class="adm-btn adm-btn--sm" @click="reviewAlert(a)" :disabled="acting">Marcar como revisada</button>
                </td>
              </tr>
              <tr v-if="expandedAlert?.id === a.id" class="aud-detail-row">
                <td colspan="5">
                  <pre class="aud-detail">{{ JSON.stringify(a.details, null, 2) }}</pre>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h2 class="adm-card-title">Actividad reciente</h2>
        <div class="aud-tools">
          <label class="adm-label" for="aud-minutes">En los últimos</label>
          <select id="aud-minutes" v-model.number="statsMinutes" class="adm-select" @change="loadStats">
            <option :value="5">5 minutos</option>
            <option :value="10">10 minutos</option>
            <option :value="30">30 minutos</option>
            <option :value="60">60 minutos</option>
          </select>
          <button type="button" class="adm-icon-btn" @click="loadStats" :disabled="loadingStats" aria-label="Actualizar actividad" title="Actualizar">
            <span :class="{ 'adm-spin': loadingStats }" v-html="iconSvg('refresh', 16)"></span>
          </button>
        </div>
      </div>
      <p v-if="statsData" class="adm-desc">{{ Number(statsData.total_entries || 0).toLocaleString('es-ES', { useGrouping: 'always' }) }} acciones registradas en ese periodo.</p>

      <p v-if="loadingStats && !statsData" class="adm-empty">Cargando actividad…</p>
      <p v-else-if="!statsData?.top_players?.length" class="adm-empty">Nadie ha hecho nada en este periodo.</p>
      <div v-else class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <SortTh :sort="statsSort" col="un">Jugador</SortTh>
              <SortTh :sort="statsSort" col="total" num>Acciones</SortTh>
              <SortTh :sort="statsSort" col="top">La más repetida</SortTh>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in statsSort.sorted.value" :key="p.pid">
              <td class="adm-name">{{ p.un || p.pid }}</td>
              <td class="num">{{ p.total }}</td>
              <td class="aud-code">{{ topAction(p.by_action) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../../utils/icons.js'
import SortTh from '../SortTh.vue'
import { useTableSort } from '../useTableSort.js'

const RULE_LABEL = {
  FAST_ACTIONS:     'Acciones demasiado seguidas',
  HIGH_4XX_RATE:    'Muchas peticiones rechazadas',
  INHUMAN_TIMING:   'Ritmo demasiado regular',
  REPEATED_PAYLOAD: 'La misma petición repetida',
  LOGIN_BRUTE_WIN:  'Entrada tras muchos intentos fallidos',
}
const SEVERITY = {
  HIGH:   { label: 'Alta',  tag: 'adm-tag--bad'  },
  MEDIUM: { label: 'Media', tag: 'adm-tag--warn' },
  LOW:    { label: 'Baja',  tag: ''              },
}

const auditStatus   = ref(null)
const alerts        = ref([])
const statsData     = ref(null)
const loadingAlerts = ref(false)
const loadingStats  = ref(false)
const acting        = ref(false)
const showReviewed  = ref(false)
const statsMinutes  = ref(10)
const expandedAlert = ref(null)

const SEVERITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 }
const alertSort = useTableSort({
  rows: alerts,
  columns: {
    created_at: { get: a => new Date(a.created_at), first: 'desc' },
    player:     { get: a => a.display_name || a.username || String(a.player_id) },
    rule:       { get: a => ruleLabel(a.rule) },
    severity:   { get: a => SEVERITY_RANK[a.severity?.toUpperCase()] ?? 0, first: 'desc' },
  },
})
const statsSort = useTableSort({
  rows: computed(() => statsData.value?.top_players ?? []),
  columns: {
    un:  { get: p => p.un || String(p.pid) },
    top: { get: p => topAction(p.by_action) },
  },
})

async function loadAll() {
  await Promise.allSettled([loadStatus(), loadAlerts(), loadStats()])
}

async function loadStatus() {
  try {
    const { data } = await axios.get('/api/admin/player-audit/status', { withCredentials: true })
    if (data.success) auditStatus.value = data
  } catch {}
}

async function loadAlerts() {
  loadingAlerts.value = true
  try {
    const { data } = await axios.get('/api/admin/player-audit/alerts', {
      params: { reviewed: showReviewed.value },
      withCredentials: true,
    })
    if (data.success) alerts.value = data.alerts
  } finally { loadingAlerts.value = false }
}

async function loadStats() {
  loadingStats.value = true
  try {
    const { data } = await axios.get('/api/admin/player-audit/stats', {
      params: { minutes: statsMinutes.value },
      withCredentials: true,
    })
    if (data.success) statsData.value = data
  } finally { loadingStats.value = false }
}

async function enableAudit() {
  acting.value = true
  try {
    await axios.post('/api/admin/player-audit/enable', {}, { withCredentials: true })
    await loadStatus()
  } finally { acting.value = false }
}

async function disableAudit() {
  acting.value = true
  try {
    await axios.post('/api/admin/player-audit/disable', {}, { withCredentials: true })
    await loadStatus()
  } finally { acting.value = false }
}

async function reviewAlert(a) {
  acting.value = true
  try {
    const { data } = await axios.put(`/api/admin/player-audit/alerts/${a.id}/review`, {}, { withCredentials: true })
    if (data.success) { a.reviewed_at = new Date().toISOString() }
  } finally { acting.value = false }
}

const unreviewed = computed(() => alerts.value.filter(a => !a.reviewed_at).length)

function fmtDate(iso) {
  const d = new Date(iso)
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
    + ', ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

function sev(s) { return SEVERITY[s?.toUpperCase()] ?? { label: s || '—', tag: '' } }
function ruleLabel(r) { return RULE_LABEL[r] || r }
function toggleDetail(a) { expandedAlert.value = expandedAlert.value?.id === a.id ? null : a }

function topAction(byAction) {
  if (!byAction) return '—'
  return Object.entries(byAction).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—'
}

onMounted(loadAll)
</script>

<style scoped>
.aud-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.aud-rule { display: inline-flex; align-items: center; gap: 6px; padding: 0; background: none; border: 0; cursor: pointer; text-align: left; }
.aud-rule:hover { color: var(--bronze-light); }
.aud-chev { display: inline-flex; color: var(--stone); transition: transform 0.15s; }
.aud-chev.open { transform: rotate(90deg); }
.aud-done { color: var(--stone); font-size: 0.9rem; }
.aud-detail-row:hover { background: none !important; }
.aud-detail {
  margin: 0; padding: 12px 14px; max-height: 260px; overflow: auto;
  background: var(--umbra-deep); border-left: 3px solid var(--umbra-line);
  font-family: ui-monospace, Consolas, monospace; font-size: 0.82rem; color: var(--stone); white-space: pre-wrap;
}
.aud-code { font-family: ui-monospace, Consolas, monospace; font-size: 0.86rem; color: var(--stone); }
@media (prefers-reduced-motion: reduce) { .aud-chev { transition: none; } }
</style>
