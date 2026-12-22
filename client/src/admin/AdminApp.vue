<template>
  <div class="shell">

    <div v-if="authState !== 'ok'" class="splash">
      <p v-if="authState === 'loading'" class="splash-msg">Comprobando tus permisos…</p>
      <div v-else class="splash-denied">
        <h1 class="adm-title">Acceso restringido</h1>
        <p class="adm-sub">Esta zona es solo para administradores. Entra con una cuenta de administrador o vuelve al juego.</p>
        <a href="/" class="adm-btn">Volver al inicio</a>
      </div>
    </div>

    <template v-else>
      <nav class="side" aria-label="Secciones de administración">
        <div class="brand">
          <span class="brand-title">Hispania 210</span>
          <span class="brand-sub">Administración</span>
        </div>

        <ul class="side-nav">
          <li v-for="item in navItems" :key="item.id">
            <button type="button" class="side-item" :class="{ active: current === item.id }"
              :aria-current="current === item.id ? 'page' : null" @click="current = item.id">
              <span class="side-icon" v-html="iconSvg(item.icon, 18)"></span>
              {{ item.label }}
            </button>
          </li>
        </ul>

        <div class="side-foot">
          <span class="side-user">{{ userName }}</span>
          <a href="/map" class="side-link">Volver al mapa</a>
        </div>
      </nav>

      <main class="content">
        <component :is="currentView" @navigate="current = $event" />
      </main>
    </template>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'
import { iconSvg } from '../utils/icons.js'
import DashboardView  from './views/DashboardView.vue'
import TurnConfigView from './views/TurnConfigView.vue'
import BugReportsView from './views/BugReportsView.vue'
import BotsView       from './views/BotsView.vue'
import ActionsView    from './views/ActionsView.vue'
import AuditoriaView  from './views/AuditoriaView.vue'
import PlayersView    from './views/PlayersView.vue'

const authState = ref('loading')
const userName  = ref('')
const current   = ref('dashboard')

const navItems = [
  { id: 'dashboard', icon: 'realm',     label: 'Resumen' },
  { id: 'turns',     icon: 'settings',  label: 'Motor de turno' },
  { id: 'bots',      icon: 'commander', label: 'Bots' },
  { id: 'players',   icon: 'users',     label: 'Jugadores' },
  { id: 'bugs',      icon: 'bug',       label: 'Reportes de error' },
  { id: 'auditoria', icon: 'scout',     label: 'Auditoría' },
  { id: 'actions',   icon: 'stop',      label: 'Acciones peligrosas' },
]

const viewMap = {
  dashboard: DashboardView,
  turns:     TurnConfigView,
  bots:      BotsView,
  players:   PlayersView,
  bugs:      BugReportsView,
  auditoria: AuditoriaView,
  actions:   ActionsView,
}
const currentView = computed(() => viewMap[current.value] ?? DashboardView)

onMounted(async () => {
  try {
    const { data } = await axios.get('/api/auth/me', { withCredentials: true })
    if (data.success && data.user?.role === 'admin') {
      authState.value = 'ok'
      userName.value  = data.user.display_name || data.user.username
    } else {
      authState.value = 'denied'
    }
  } catch {
    authState.value = 'denied'
  }
})
</script>

<style scoped>
.shell { display: flex; min-height: 100vh; }

.splash { flex: 1; display: grid; place-items: center; padding: 24px; }
.splash-msg { color: var(--stone); }
.splash-denied { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; max-width: 46ch; }

.side {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  width: 236px;
  height: 100vh;
  flex-shrink: 0;
  background: var(--umbra);
  border-right: 1px solid var(--umbra-line);
}
.brand { display: flex; flex-direction: column; padding: 22px 20px 18px; border-bottom: 1px solid var(--umbra-line); }
.brand-title { font-family: var(--font-display); font-size: 1.15rem; font-weight: 600; }
.brand-sub { font-size: 0.9rem; color: var(--stone); }

.side-nav { list-style: none; margin: 0; padding: 12px 0; flex: 1; overflow-y: auto; }
.side-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 20px;
  background: none;
  border: 0;
  border-left: 3px solid transparent;
  color: var(--stone);
  text-align: left;
  cursor: pointer;
}
.side-icon { display: inline-flex; }
.side-item:hover { color: var(--bone); background: rgba(58, 46, 36, 0.55); }
.side-item.active { color: var(--bone); font-weight: 700; border-left-color: var(--bronze); background: var(--umbra-light); }
.side-item.active .side-icon { color: var(--bronze-light); }

.side-foot { display: flex; flex-direction: column; gap: 6px; padding: 16px 20px; border-top: 1px solid var(--umbra-line); }
.side-user { font-family: var(--font-display); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.side-link { color: var(--bronze-light); text-decoration: none; }
.side-link:hover { text-decoration: underline; }

.content { flex: 1; min-width: 0; }

@media (max-width: 760px) {
  .shell { flex-direction: column; }
  .side { position: static; width: 100%; height: auto; }
  .brand { padding: 14px 16px; flex-direction: row; align-items: baseline; gap: 10px; }
  .side-nav { display: flex; overflow-x: auto; padding: 0 8px; border-bottom: 1px solid var(--umbra-line); scrollbar-width: thin; scrollbar-color: var(--umbra-line) transparent; }
  .side-item { padding: 12px 10px; border-left: 0; border-bottom: 2px solid transparent; white-space: nowrap; }
  .side-item.active { border-bottom-color: var(--bronze); background: none; }
  .side-icon { display: none; }
  .side-foot { display: none; }
}
</style>
