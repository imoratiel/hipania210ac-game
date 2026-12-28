<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Bots</h1>
        <p class="adm-sub">{{ agents.length === 1 ? '1 bot en la partida' : `${agents.length} bots en la partida` }}</p>
      </div>
      <button type="button" class="adm-btn adm-btn--quiet" @click="loadAll" :disabled="loadingAgents">
        <span :class="{ 'adm-spin': loadingAgents }" v-html="iconSvg('refresh', 16)"></span> Actualizar
      </button>
    </header>

    <section class="adm-card adm-card--flush">
      <p v-if="loadingAgents && !agents.length" class="adm-empty">Cargando bots…</p>
      <p v-else-if="agents.length === 0" class="adm-empty">No hay bots en la partida. Crea uno más abajo.</p>
      <div v-else class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <SortTh :sort="agentSort" col="display_name">Nombre</SortTh>
              <SortTh :sort="agentSort" col="profile">Perfil</SortTh>
              <SortTh :sort="agentSort" col="gold" num>Oro</SortTh>
              <SortTh :sort="agentSort" col="territory_count" num>Territorios</SortTh>
              <SortTh :sort="agentSort" col="division_count" num>Comarcas</SortTh>
              <th scope="col"><span class="adm-sr">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in agentSort.sorted.value" :key="a.player_id">
              <td>
                <span class="bts-name">
                  <span class="adm-swatch" :style="{ background: a.color || 'var(--stone)' }"></span>
                  <span class="adm-name">{{ a.display_name }}</span>
                </span>
              </td>
              <td><span class="adm-tag">{{ PROFILE_LABEL[a.ai_profile] || a.ai_profile || 'Sin perfil' }}</span></td>
              <td class="num adm-gold">{{ fmt(a.gold) }}</td>
              <td class="num">{{ a.territory_count }}</td>
              <td class="num">{{ a.division_count }}</td>
              <td class="num">
                <span class="bts-actions">
                <a v-if="mapUrlFor(a.capital_h3)" :href="mapUrlFor(a.capital_h3)" target="_blank" rel="noopener"
                  class="adm-icon-btn" :aria-label="`Ver la capital de ${a.display_name} en el mapa`"
                  title="Ver su capital en el mapa (pestaña nueva)" v-html="iconSvg('locate', 16)"></a>
                <button type="button" class="adm-icon-btn bts-del" @click="deleteBot(a)" :disabled="acting"
                  :aria-label="`Eliminar ${a.display_name}`" title="Eliminar bot" v-html="iconSvg('close', 16)"></button>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="bts-cols">
      <section class="adm-card">
        <h2 class="adm-card-title">Crear bots</h2>
        <div class="adm-field">
          <span class="adm-label" id="bts-type-label">Perfil</span>
          <div class="adm-seg" role="radiogroup" aria-labelledby="bts-type-label">
            <button v-for="t in BOT_TYPES" :key="t.id" type="button" role="radio" class="adm-seg-btn"
              :aria-checked="spawnType === t.id" @click="spawnType = t.id">{{ t.label }}</button>
          </div>
          <p class="adm-desc">{{ currentTypeDesc }}</p>
        </div>
        <div class="adm-field" v-if="spawnType !== 'dummy'">
          <label for="bts-count">Cuántos (de 1 a 10)</label>
          <input id="bts-count" v-model.number="spawnCount" type="number" min="1" max="10" class="adm-input adm-input--num" />
        </div>
        <div class="bts-row">
          <button type="button" class="adm-btn adm-btn--primary" @click="spawnBot" :disabled="acting">
            {{ acting ? 'Creando…' : (spawnType !== 'dummy' && spawnCount > 1 ? `Crear ${spawnCount} bots` : 'Crear bot') }}
          </button>
          <p v-if="spawnMsg" class="adm-msg" :class="spawnMsgCls" role="status">{{ spawnMsg }}</p>
        </div>
      </section>

      <section class="adm-card" v-if="settings">
        <h2 class="adm-card-title">Inteligencia artificial</h2>
        <label class="adm-switch">
          <input type="checkbox" :checked="aiEnabled" @change="toggleAI" :disabled="acting" />
          <span class="adm-switch-track"></span>
          <span>{{ aiEnabled ? 'Los bots toman decisiones' : 'Los bots están parados' }}</span>
        </label>
        <div class="bts-fields">
          <div class="adm-field">
            <label for="bts-provider">Proveedor</label>
            <select id="bts-provider" v-model="selectedProvider" class="adm-select" @change="saveProvider" :disabled="acting">
              <option value="procedural">Procedural (sin coste)</option>
              <option value="gemini">Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </div>
          <div class="adm-field">
            <label for="bts-budget">Límite de tokens</label>
            <div class="bts-row">
              <input id="bts-budget" v-model.number="tokenBudget" type="number" min="1000" step="1000" class="adm-input adm-input--num" />
              <button type="button" class="adm-btn adm-btn--sm" @click="saveBudget" :disabled="acting">Guardar</button>
            </div>
          </div>
        </div>
        <p v-if="lastError" class="adm-alert">
          <strong>Último error{{ lastError.provider ? ` de ${lastError.provider}` : '' }}:</strong> {{ lastError.message }}
          <span v-if="lastError.timestamp" class="bts-when">({{ fmtWhen(lastError.timestamp) }})</span>
        </p>
        <div class="bts-row">
          <button type="button" class="adm-btn adm-btn--quiet" @click="testConnection" :disabled="acting">Probar la conexión</button>
          <button type="button" class="adm-btn" @click="forceAITurn" :disabled="acting">Forzar turno de los bots</button>
        </div>
        <p v-if="configMsg" class="adm-msg" :class="configMsgCls" role="status">{{ configMsg }}</p>
      </section>
    </div>

    <section class="adm-card" v-if="usageStats">
      <div class="adm-card-head">
        <h2 class="adm-card-title">Uso de tokens</h2>
        <button type="button" class="adm-btn adm-btn--quiet adm-btn--sm" @click="resetUsage" :disabled="acting">Poner a cero</button>
      </div>
      <dl class="adm-ledger bts-ledger">
        <div><dt>Tokens</dt><dd class="adm-ledger-value">{{ fmt(usageTotals.total_tokens) }}</dd></div>
        <div><dt>Llamadas</dt><dd class="adm-ledger-value">{{ fmt(usageTotals.total_calls) }}</dd></div>
        <div><dt>Coste estimado</dt><dd class="adm-ledger-value">{{ fmtCost(usageTotals.total_cost) }}</dd></div>
      </dl>
      <div v-if="usageRows.length" class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <SortTh :sort="usageSort" col="bot">Bot</SortTh>
              <SortTh :sort="usageSort" col="model_name">Modelo</SortTh>
              <SortTh :sort="usageSort" col="total_tokens" num>Tokens</SortTh>
              <SortTh :sort="usageSort" col="calls_count" num>Llamadas</SortTh>
              <SortTh :sort="usageSort" col="estimated_cost" num>Coste</SortTh>
              <SortTh :sort="usageSort" col="last_call_at">Última llamada</SortTh>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in usageSort.sorted.value" :key="`${b.player_id}-${b.model_name}`">
              <td class="adm-name">{{ b.display_name || b.player_id }}</td>
              <td class="muted">{{ b.model_name || '—' }}</td>
              <td class="num">{{ fmt(b.total_tokens) }}</td>
              <td class="num">{{ fmt(b.calls_count) }}</td>
              <td class="num">{{ fmtCost(b.estimated_cost) }}</td>
              <td class="muted">{{ fmtWhen(b.last_call_at) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-empty">Ningún bot ha llamado todavía a un proveedor de IA.</p>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../../utils/icons.js'
import SortTh from '../SortTh.vue'
import { mapUrlFor } from '../mapLink.js'
import { useTableSort } from '../useTableSort.js'

const BOT_TYPES = [
  { id: 'farmer',       label: 'Granjero',      desc: 'Prioriza las cosechas y un crecimiento económico estable.' },
  { id: 'balanced',     label: 'Equilibrado',   desc: 'Reparte el esfuerzo entre expansión, economía y ejército.' },
  { id: 'expansionist', label: 'Expansionista', desc: 'Agresivo: busca conquistar territorio cuanto antes.' },
  { id: 'dummy',        label: 'De prueba',     desc: 'Bot mínimo que aparece junto a tu territorio, para probar combates.' },
]
const PROFILE_LABEL = Object.fromEntries(BOT_TYPES.map(t => [t.id, t.label]))

const agents        = ref([])
const settings      = ref(null)
const usageStats    = ref(null)
const loadingAgents = ref(false)
const acting        = ref(false)
const spawnType     = ref('farmer')
const spawnCount    = ref(1)
const selectedProvider = ref('procedural')
const tokenBudget   = ref(10000)

const spawnMsg     = ref(''); const spawnMsgCls  = ref('')
const configMsg    = ref(''); const configMsgCls = ref('')

const aiEnabled = computed(() => {
  const v = settings.value?.settings?.ai_enabled
  return v === 'true' || v === true
})
const lastError = computed(() => {
  const e = settings.value?.lastError
  if (!e) return null
  return typeof e === 'string' ? { message: e } : e
})
const usageTotals = computed(() => usageStats.value?.totals ?? { total_calls: 0, total_tokens: 0, total_cost: 0 })
const usageRows   = computed(() => usageStats.value?.rows ?? [])

const agentSort = useTableSort({
  rows: agents,
  columns: { profile: { get: a => PROFILE_LABEL[a.ai_profile] || a.ai_profile } },
})
const usageSort = useTableSort({
  rows: usageRows,
  columns: {
    bot:          { get: b => b.display_name || String(b.player_id) },
    last_call_at: { get: b => b.last_call_at ? new Date(b.last_call_at) : null, first: 'desc' },
  },
})

const currentTypeDesc = computed(() => BOT_TYPES.find(t => t.id === spawnType.value)?.desc ?? '')

async function loadAll() {
  loadingAgents.value = true
  const [agentsRes, settingsRes, usageRes] = await Promise.allSettled([
    axios.get('/api/admin/ai/agents',     { withCredentials: true }),
    axios.get('/api/admin/ai/settings',   { withCredentials: true }),
    axios.get('/api/admin/ai/usage-stats',{ withCredentials: true }),
  ])
  loadingAgents.value = false

  if (agentsRes.status === 'fulfilled' && agentsRes.value.data.success)
    agents.value = agentsRes.value.data.agents

  if (settingsRes.status === 'fulfilled' && settingsRes.value.data.success) {
    settings.value = settingsRes.value.data
    selectedProvider.value = settingsRes.value.data.settings?.ai_provider || 'procedural'
    tokenBudget.value = parseInt(settingsRes.value.data.settings?.max_token_budget) || 10000
  }

  if (usageRes.status === 'fulfilled' && usageRes.value.data.success)
    usageStats.value = usageRes.value.data
}

async function spawnBot() {
  acting.value = true; spawnMsg.value = ''
  try {
    const { data } = await axios.post('/api/admin/ai/spawn', {
      type: spawnType.value,
      count: spawnCount.value,
    }, { withCredentials: true })
    spawnMsg.value   = data.success ? data.message || 'Bot creado.' : data.message
    spawnMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
    if (data.success) loadAll()
  } catch { spawnMsg.value = 'No se pudo crear el bot.'; spawnMsgCls.value = 'adm-msg--err' }
  finally { acting.value = false; setTimeout(() => spawnMsg.value = '', 5000) }
}

async function deleteBot(a) {
  if (!confirm(`¿Eliminar el bot «${a.display_name}»? Su territorio quedará libre.`)) return
  acting.value = true
  try {
    const { data } = await axios.delete(`/api/admin/bots/${a.player_id}`, { withCredentials: true })
    if (data.success) loadAll()
  } finally { acting.value = false }
}

async function toggleAI() {
  if (!settings.value) return
  await saveSetting('ai_enabled', String(!aiEnabled.value))
  await loadAll()
}

async function saveProvider() {
  await saveSetting('ai_provider', selectedProvider.value)
}

async function saveBudget() {
  await saveSetting('max_token_budget', String(tokenBudget.value))
}

async function saveSetting(key, value) {
  acting.value = true; configMsg.value = ''
  try {
    const { data } = await axios.post('/api/admin/ai/settings', { key, value }, { withCredentials: true })
    configMsg.value   = data.success ? 'Configuración guardada.' : data.message
    configMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
    if (data.success) await loadAll()
  } catch { configMsg.value = 'No se pudo guardar la configuración.'; configMsgCls.value = 'adm-msg--err' }
  finally { acting.value = false; setTimeout(() => configMsg.value = '', 4000) }
}

async function testConnection() {
  acting.value = true; configMsg.value = ''
  try {
    const { data } = await axios.post('/api/admin/ai/test', {}, { withCredentials: true })
    configMsg.value   = data.success ? `Conexión correcta con ${data.provider}.` : data.message
    configMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
  } finally { acting.value = false; setTimeout(() => configMsg.value = '', 6000) }
}

async function forceAITurn() {
  acting.value = true; configMsg.value = ''
  try {
    const { data } = await axios.post('/api/admin/ai/force-turn', {}, { withCredentials: true })
    configMsg.value   = data.message
    configMsgCls.value = data.success ? 'adm-msg--ok' : 'adm-msg--err'
  } finally { acting.value = false; setTimeout(() => configMsg.value = '', 5000) }
}

async function resetUsage() {
  if (!confirm('¿Poner a cero los contadores de uso de tokens?')) return
  acting.value = true
  try {
    await axios.delete('/api/admin/ai/usage-stats', { withCredentials: true })
    await loadAll()
  } finally { acting.value = false }
}

function fmt(n) { return Number(n).toLocaleString('es-ES', { useGrouping: 'always' }) }

function fmtCost(n) { return `${Number(n || 0).toLocaleString('es-ES', { useGrouping: 'always', minimumFractionDigits: 4, maximumFractionDigits: 4 })} $` }

function fmtWhen(ts) {
  if (!ts) return ''
  return new Date(ts).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

onMounted(loadAll)
</script>

<style scoped>
.bts-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 22px; align-items: start; }
.bts-actions { display: inline-flex; vertical-align: middle; gap: 6px; justify-content: flex-end; }
.bts-name { display: inline-flex; align-items: center; gap: 10px; }
.bts-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.bts-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
.bts-del:hover:not(:disabled) { color: var(--minium-text); border-color: var(--minium); }
.bts-when { color: var(--stone); font-size: 0.88rem; }
.bts-ledger { background: var(--umbra-deep); }
</style>
