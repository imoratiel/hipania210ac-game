<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Jugadores</h1>
        <p class="adm-sub">{{ total === 1 ? '1 cuenta registrada' : `${total} cuentas registradas` }}</p>
      </div>
      <div class="adm-head-actions">
        <label class="adm-sr" for="ply-search">Buscar jugador</label>
        <input id="ply-search" v-model="search" type="search" class="adm-input ply-search"
          placeholder="Buscar por nombre o usuario" @input="debouncedLoad" />
        <button type="button" class="adm-icon-btn" @click="load" :disabled="loading" aria-label="Actualizar" title="Actualizar">
          <span :class="{ 'adm-spin': loading }" v-html="iconSvg('refresh', 16)"></span>
        </button>
      </div>
    </header>

    <section class="adm-card adm-card--flush">
      <p v-if="loading && !players.length" class="adm-empty">Cargando jugadores…</p>
      <p v-else-if="players.length === 0" class="adm-empty">
        {{ search ? `Ningún jugador coincide con «${search}».` : 'Todavía no hay jugadores registrados.' }}
      </p>
      <div v-else class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <SortTh :sort="playerSort" col="name">Jugador</SortTh>
              <SortTh :sort="playerSort" col="culture">Cultura</SortTh>
              <SortTh :sort="playerSort" col="gold" num>Oro</SortTh>
              <SortTh :sort="playerSort" col="territory_count" num>Territorios</SortTh>
              <SortTh :sort="playerSort" col="division_count" num>Comarcas</SortTh>
              <SortTh :sort="playerSort" col="status">Estado</SortTh>
              <SortTh :sort="playerSort" col="created_at">Alta</SortTh>
              <th scope="col"><span class="adm-sr">Capital</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in players" :key="p.player_id" class="adm-row-link" :class="{ 'ply-blocked': p.is_blocked }"
              @click="openDetail(p)">
              <td>
                <button type="button" class="ply-who" @click.stop="openDetail(p)">
                  <span class="adm-swatch" :style="{ background: p.color || 'var(--stone)' }"></span>
                  <span>
                    <span class="adm-name ply-display">{{ p.display_name || p.username }}</span>
                    <span class="ply-user">{{ p.username }}<template v-if="p.role === 'admin'"> · administrador</template><template v-else-if="p.is_test_account"> · cuenta de prueba</template></span>
                  </span>
                </button>
              </td>
              <td>{{ p.culture_name || '—' }}</td>
              <td class="num adm-gold">{{ fmt(p.gold) }}</td>
              <td class="num">{{ p.territory_count }}</td>
              <td class="num">{{ p.division_count }}</td>
              <td>
                <span v-if="p.is_blocked" class="adm-tag adm-tag--bad">Bloqueado</span>
                <span v-else-if="!p.is_initialized" class="adm-tag">Sin empezar</span>
                <span v-else class="adm-tag adm-tag--ok">Activo</span>
              </td>
              <td class="muted">{{ fmtDate(p.created_at) }}</td>
              <td class="num">
                <a v-if="mapUrlFor(p.capital_h3)" :href="mapUrlFor(p.capital_h3)" target="_blank" rel="noopener"
                  class="adm-icon-btn ply-map" @click.stop
                  :aria-label="`Ver la capital de ${p.display_name || p.username} en el mapa`"
                  title="Ver su capital en el mapa (pestaña nueva)" v-html="iconSvg('locate', 16)"></a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <nav v-if="totalPages > 1" class="adm-pager" aria-label="Páginas">
        <button type="button" class="adm-icon-btn" :disabled="page === 1" @click="changePage(page - 1)" aria-label="Página anterior">
          <span class="ply-prev" v-html="iconSvg('chevron', 16)"></span>
        </button>
        <span>Página {{ page }} de {{ totalPages }}</span>
        <button type="button" class="adm-icon-btn" :disabled="page === totalPages" @click="changePage(page + 1)" aria-label="Página siguiente">
          <span class="ply-next" v-html="iconSvg('chevron', 16)"></span>
        </button>
      </nav>
    </section>

    <!-- Player drawer -->
    <div v-if="selected" class="ply-scrim" @click.self="selected = null">
      <aside class="ply-drawer" role="dialog" aria-modal="true" aria-labelledby="ply-drawer-title">
        <header class="ply-drawer-head" :style="{ '--faction': selected.color || 'var(--stone)' }">
          <div>
            <h2 id="ply-drawer-title" class="ply-drawer-name">{{ selected.display_name || selected.username }}</h2>
            <p class="adm-sub">{{ selected.username }} · {{ selected.culture_name || 'Sin cultura' }}</p>
          </div>
          <button type="button" class="adm-icon-btn" @click="selected = null" aria-label="Cerrar" v-html="iconSvg('close', 16)"></button>
        </header>

        <div class="ply-drawer-body">
          <dl class="adm-ledger ply-ledger">
            <div><dt>Oro</dt><dd class="adm-ledger-value adm-gold">{{ fmt(selected.gold) }}</dd></div>
            <div><dt>Territorios</dt><dd class="adm-ledger-value">{{ selected.territory_count }}</dd></div>
            <div><dt>Rol</dt><dd class="ply-ledger-text">{{ selected.role === 'admin' ? 'Administrador' : 'Jugador' }}</dd></div>
            <div>
              <dt>Estado</dt>
              <dd class="ply-ledger-text" :class="selected.is_blocked ? 'tone-bad' : 'tone-ok'">{{ selected.is_blocked ? 'Bloqueado' : 'Activo' }}</dd>
            </div>
          </dl>

          <p v-if="selected.is_blocked && selected.blocked_reason" class="adm-alert">
            <strong>Motivo del bloqueo:</strong> {{ selected.blocked_reason }}
          </p>

          <section class="ply-group">
            <h3 class="ply-group-title">Enviar un aviso</h3>
            <div class="adm-field">
              <label for="ply-subject">Asunto</label>
              <input id="ply-subject" v-model="msgSubject" class="adm-input" />
            </div>
            <div class="adm-field">
              <label for="ply-body">Mensaje</label>
              <textarea id="ply-body" v-model="msgBody" class="adm-textarea" rows="3"></textarea>
            </div>
            <div>
              <button type="button" class="adm-btn adm-btn--primary" @click="sendMessage" :disabled="acting || !msgSubject.trim() || !msgBody.trim()">
                Enviar aviso
              </button>
            </div>
          </section>

          <section class="ply-group">
            <h3 class="ply-group-title">Rol</h3>
            <div class="adm-seg" role="radiogroup" aria-label="Rol">
              <button type="button" role="radio" class="adm-seg-btn" :aria-checked="selected.role === 'player'"
                @click="changeRole('player')" :disabled="acting || selected.role === 'player'">Jugador</button>
              <button type="button" role="radio" class="adm-seg-btn" :aria-checked="selected.role === 'admin'"
                @click="changeRole('admin')" :disabled="acting || selected.role === 'admin'">Administrador</button>
            </div>
          </section>

          <section v-if="selected.role !== 'admin'" class="ply-group">
            <h3 class="ply-group-title">Cuenta de prueba</h3>
            <p class="adm-desc">Puedes entrar en una cuenta de prueba para jugar con ella. Lo que hagas queda registrado a tu nombre.</p>
            <div class="adm-seg" role="radiogroup" aria-label="Cuenta de prueba">
              <button type="button" role="radio" class="adm-seg-btn" :aria-checked="!selected.is_test_account"
                @click="setTestAccount(false)" :disabled="acting || !selected.is_test_account">Cuenta normal</button>
              <button type="button" role="radio" class="adm-seg-btn" :aria-checked="!!selected.is_test_account"
                @click="setTestAccount(true)" :disabled="acting || selected.is_test_account">Cuenta de prueba</button>
            </div>
            <div v-if="selected.is_test_account">
              <button type="button" class="adm-btn adm-btn--primary" @click="impersonate" :disabled="acting">Entrar como este jugador</button>
            </div>
          </section>

          <section class="ply-group">
            <h3 class="ply-group-title">{{ selected.is_blocked ? 'Desbloquear la cuenta' : 'Bloquear la cuenta' }}</h3>
            <div v-if="!selected.is_blocked" class="adm-field">
              <label for="ply-reason">Motivo (opcional, lo verá el jugador)</label>
              <input id="ply-reason" v-model="blockReason" class="adm-input" />
            </div>
            <div>
              <button type="button" class="adm-btn" :class="{ 'adm-btn--danger': !selected.is_blocked }" @click="toggleBlock" :disabled="acting">
                {{ selected.is_blocked ? 'Desbloquear la cuenta' : 'Bloquear la cuenta' }}
              </button>
            </div>
          </section>

          <section class="ply-group ply-group--danger">
            <h3 class="ply-group-title">Eliminar la cuenta</h3>
            <p class="adm-desc">Borra al jugador y libera su territorio. No se puede deshacer.</p>
            <div>
              <button type="button" class="adm-btn adm-btn--danger" @click="deletePlayer" :disabled="acting">Eliminar la cuenta</button>
            </div>
          </section>

          <p v-if="actionMsg" class="adm-msg" :class="actionMsgCls" role="status">{{ actionMsg }}</p>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../../utils/icons.js'
import SortTh from '../SortTh.vue'
import { mapUrlFor } from '../mapLink.js'
import { useTableSort } from '../useTableSort.js'

const players   = ref([])
const total     = ref(0)
const page      = ref(1)
const loading   = ref(false)
const acting    = ref(false)
const search    = ref('')
const selected  = ref(null)
const blockReason = ref('')
const msgSubject  = ref('')
const msgBody     = ref('')
const actionMsg   = ref('')
const actionMsgCls = ref('')

const PER_PAGE   = 30
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PER_PAGE)))

// Sorted by the server (the list is paginated): a click reloads from page 1
const playerSort = useTableSort({
  initial: { key: 'created_at', dir: 'desc' },
  columns: {
    gold:            { first: 'desc' },
    territory_count: { first: 'desc' },
    division_count:  { first: 'desc' },
    created_at:      { first: 'desc' },
  },
  onChange: () => { page.value = 1; load() },
})

let debounceTimer = null
function debouncedLoad() {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => { page.value = 1; load() }, 300)
}

async function load() {
  loading.value = true
  try {
    const { data } = await axios.get('/api/admin/players', {
      params: {
        search: search.value, page: page.value, per_page: PER_PAGE,
        sort: playerSort.key.value, dir: playerSort.dir.value,
      },
      withCredentials: true,
    })
    if (data.success) { players.value = data.players; total.value = data.total }
  } finally { loading.value = false }
}

function changePage(p) { page.value = p; load() }

function openDetail(p) {
  selected.value  = { ...p }
  blockReason.value = ''
  msgSubject.value  = ''
  msgBody.value     = ''
  actionMsg.value   = ''
}

async function toggleBlock() {
  const newBlock = !selected.value.is_blocked
  acting.value = true
  try {
    const { data } = await axios.patch(
      `/api/admin/players/${selected.value.player_id}/block`,
      { block: newBlock, reason: blockReason.value },
      { withCredentials: true }
    )
    if (data.success) {
      selected.value.is_blocked = newBlock
      selected.value.blocked_reason = newBlock ? blockReason.value : ''
      syncList(selected.value)
      showMsg(newBlock ? 'Cuenta bloqueada.' : 'Cuenta desbloqueada.', true)
      blockReason.value = ''
    } else showMsg(data.message, false)
  } catch { showMsg('No se pudo completar la acción.', false) }
  finally { acting.value = false }
}

async function changeRole(role) {
  acting.value = true
  try {
    const { data } = await axios.patch(
      `/api/admin/players/${selected.value.player_id}/role`,
      { role },
      { withCredentials: true }
    )
    if (data.success) {
      selected.value.role = role
      syncList(selected.value)
      showMsg(role === 'admin' ? 'Ahora es administrador.' : 'Ahora es jugador.', true)
    } else showMsg(data.message, false)
  } catch { showMsg('No se pudo completar la acción.', false) }
  finally { acting.value = false }
}

async function setTestAccount(isTest) {
  acting.value = true
  try {
    const { data } = await axios.patch(
      `/api/admin/players/${selected.value.player_id}/test-account`,
      { is_test_account: isTest },
      { withCredentials: true }
    )
    if (data.success) {
      selected.value.is_test_account = isTest
      syncList(selected.value)
      showMsg(isTest ? 'Ahora es una cuenta de prueba.' : 'Ya no es una cuenta de prueba.', true)
    } else showMsg(data.message, false)
  } catch (err) { showMsg(err.response?.data?.message || 'No se pudo completar la acción.', false) }
  finally { acting.value = false }
}

async function impersonate() {
  acting.value = true
  try {
    const { data } = await axios.post(
      `/api/admin/players/${selected.value.player_id}/impersonate`,
      {},
      { withCredentials: true }
    )
    if (data.success) {
      localStorage.removeItem('user')
      window.location.href = '/map'
      return
    }
    showMsg(data.message, false)
  } catch (err) { showMsg(err.response?.data?.message || 'No se pudo entrar en la cuenta.', false) }
  acting.value = false
}

async function sendMessage() {
  acting.value = true
  try {
    const { data } = await axios.post(
      `/api/admin/players/${selected.value.player_id}/message`,
      { subject: msgSubject.value, body: msgBody.value },
      { withCredentials: true }
    )
    if (data.success) {
      msgSubject.value = ''
      msgBody.value    = ''
      showMsg('Aviso enviado.', true)
    } else showMsg(data.message, false)
  } catch { showMsg('No se pudo enviar el aviso.', false) }
  finally { acting.value = false }
}

async function deletePlayer() {
  if (!confirm(`¿Eliminar la cuenta de «${selected.value.display_name || selected.value.username}»? No se puede deshacer.`)) return
  acting.value = true
  try {
    const { data } = await axios.delete(
      `/api/admin/players/${selected.value.player_id}`,
      { withCredentials: true }
    )
    if (data.success) {
      players.value = players.value.filter(p => p.player_id !== selected.value.player_id)
      total.value--
      selected.value = null
    } else showMsg(data.message, false)
  } catch { showMsg('No se pudo completar la acción.', false) }
  finally { acting.value = false }
}

function syncList(updated) {
  const idx = players.value.findIndex(p => p.player_id === updated.player_id)
  if (idx >= 0) players.value[idx] = { ...players.value[idx], ...updated }
}

function showMsg(msg, ok) {
  actionMsg.value    = msg
  actionMsgCls.value = ok ? 'adm-msg--ok' : 'adm-msg--err'
  setTimeout(() => { actionMsg.value = '' }, 5000)
}

function fmt(n) { return Number(n).toLocaleString('es-ES', { useGrouping: 'always' }) }

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
}

function onKey(e) { if (e.key === 'Escape' && selected.value) selected.value = null }

onMounted(() => { load(); window.addEventListener('keydown', onKey) })
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.ply-map { display: inline-grid; margin-left: auto; }
.ply-search { width: 260px; }
.ply-who { display: flex; align-items: center; gap: 10px; padding: 0; background: none; border: 0; text-align: left; cursor: pointer; }
.ply-display { display: block; }
.ply-user { display: block; font-size: 0.86rem; color: var(--stone); }
.ply-blocked td { opacity: 0.6; }
.ply-prev { display: inline-flex; transform: rotate(180deg); }
.ply-next { display: inline-flex; }

.ply-scrim { position: fixed; inset: 0; z-index: 9000; display: flex; justify-content: flex-end; background: rgba(20, 15, 11, 0.6); }
.ply-drawer {
  display: flex; flex-direction: column;
  width: 440px; max-width: 100%; height: 100%;
  background: var(--umbra); border-left: 1px solid var(--umbra-line);
  box-shadow: -16px 0 48px rgba(0, 0, 0, 0.5);
}
.ply-drawer-head {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
  padding: 22px 24px 18px; border-bottom: 1px solid var(--umbra-line); border-top: 4px solid var(--faction);
}
.ply-drawer-name { font-family: var(--font-display); font-size: 1.45rem; font-weight: 600; line-height: 1.2; }
.ply-drawer-body { flex: 1; overflow-y: auto; padding: 20px 24px 28px; display: flex; flex-direction: column; gap: 22px; }
.ply-ledger { grid-template-columns: 1fr 1fr; background: var(--umbra-deep); }
.ply-ledger > div { padding: 12px 16px; }
.ply-ledger .adm-ledger-value { font-size: 1.3rem; }
.ply-ledger-text { font-weight: 700; font-size: 1.05rem; padding-top: 3px; }
.tone-ok  { color: var(--verdigris-text); }
.tone-bad { color: var(--minium-text); }

.ply-group { display: flex; flex-direction: column; gap: 10px; padding-top: 18px; border-top: 1px solid var(--umbra-line); }
.ply-group-title { font-size: 1rem; font-weight: 700; }
.ply-group--danger .ply-group-title { color: var(--minium-text); }

@media (max-width: 760px) {
  .ply-search { width: 100%; }
  .adm-head-actions { width: 100%; flex-wrap: nowrap; }
}
</style>
