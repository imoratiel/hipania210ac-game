<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">Acciones peligrosas</h1>
        <p class="adm-sub">Ninguna se puede deshacer. Están ordenadas de menos a más destructiva.</p>
      </div>
    </header>

    <section v-for="a in ORDER" :key="a" class="adm-card act-card" :class="`act-${ACTIONS[a].level}`">
      <div class="act-body">
        <div class="act-text">
          <h2 class="adm-card-title">{{ ACTIONS[a].name }}</h2>
          <p class="adm-desc">{{ ACTIONS[a].desc }}</p>
          <p class="act-impact"><span class="adm-dot" :class="ACTIONS[a].dot"></span>{{ ACTIONS[a].impact }}</p>
        </div>
        <button type="button" class="adm-btn" :class="ACTIONS[a].btn" @click="run(a)" :disabled="acting">{{ ACTIONS[a].name }}</button>
      </div>
      <p v-if="msgs[a]" class="adm-msg" :class="cls[a]" role="status">{{ msgs[a] }}</p>
    </section>

    <div v-if="confirm" class="adm-overlay" @click.self="confirm = null" @keydown.esc="confirm = null">
      <div class="adm-dialog" :class="{ 'adm-dialog--danger': confirm.level === 'high' }"
        role="alertdialog" aria-modal="true" aria-labelledby="act-dlg-title" aria-describedby="act-dlg-msg">
        <h2 id="act-dlg-title" class="adm-dialog-title">{{ confirm.title }}</h2>
        <p id="act-dlg-msg" class="adm-desc">{{ confirm.message }}</p>
        <div v-if="confirm.typeToConfirm" class="adm-field">
          <label for="act-typed">Escribe <strong class="act-word">{{ confirm.typeToConfirm }}</strong> para confirmar</label>
          <input id="act-typed" v-model="typed" class="adm-input" autocomplete="off" spellcheck="false" />
        </div>
        <div class="adm-dialog-actions">
          <button ref="cancelBtn" type="button" class="adm-btn adm-btn--quiet" @click="confirm = null">Cancelar</button>
          <button type="button" class="adm-btn" :class="confirm.level === 'high' ? 'adm-btn--danger-solid' : 'adm-btn--danger'"
            @click="execConfirmed" :disabled="acting || !canConfirm">
            {{ acting ? 'Ejecutando…' : confirm.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import axios from 'axios'

const acting    = ref(false)
const confirm   = ref(null)
const typed     = ref('')
const cancelBtn = ref(null)
const msgs = ref({ explorations: '', world: '', game: '' })
const cls  = ref({ explorations: '', world: '', game: '' })

const ORDER = ['explorations', 'world', 'game']

const ACTIONS = {
  explorations: {
    level: 'low', dot: '', btn: '',
    name: 'Borrar las exploraciones',
    desc: 'Todos los territorios vuelven a estar sin explorar. Los recursos siguen en la base de datos, pero nadie los ve hasta explorar de nuevo.',
    impact: 'No borra datos permanentes.',
    title: '¿Borrar las exploraciones?',
    message: 'Todos los territorios volverán a estar sin explorar. Los recursos se conservan.',
    label: 'Borrar las exploraciones',
    endpoint: '/api/admin/reset-explorations',
    method: 'post',
  },
  world: {
    level: 'mid', dot: 'adm-dot--warn', btn: 'adm-btn--danger',
    name: 'Reiniciar el calendario',
    desc: 'El turno vuelve a 0 y la fecha de la partida al día de inicio. Jugadores, territorios y recursos no se tocan.',
    impact: 'Reinicia el tiempo de la partida.',
    title: '¿Reiniciar el calendario?',
    message: 'El turno volverá a 0 y la fecha de la partida al día de inicio. No se elimina ningún jugador ni territorio.',
    label: 'Reiniciar el calendario',
    endpoint: '/api/admin/reset',
    method: 'post',
  },
  game: {
    level: 'high', dot: 'adm-dot--bad', btn: 'adm-btn--danger',
    name: 'Reiniciar la partida',
    desc: 'Elimina todos los bots, libera todos los territorios y deja a cada jugador como recién registrado, listo para empezar de cero.',
    impact: 'Destruye la partida entera.',
    title: '¿Reiniciar la partida entera?',
    message: 'Se eliminarán los bots, se liberarán todos los territorios y todos los jugadores empezarán de cero. No se puede deshacer.',
    label: 'Reiniciar la partida',
    typeToConfirm: 'reiniciar',
    endpoint: '/api/admin/reset-game',
    method: 'post',
  },
}

const canConfirm = computed(() =>
  !confirm.value?.typeToConfirm || typed.value.trim().toLowerCase() === confirm.value.typeToConfirm
)

async function run(key) {
  typed.value = ''
  confirm.value = { ...ACTIONS[key], key }
  await nextTick()
  cancelBtn.value?.focus()
}

async function execConfirmed() {
  if (!canConfirm.value) return
  const key = confirm.value.key
  const action = ACTIONS[key]
  acting.value = true
  try {
    const { data } = await axios[action.method](action.endpoint, {}, { withCredentials: true })
    msgs.value[key] = data.message || (data.success ? 'Hecho.' : 'No se pudo completar.')
    cls.value[key]  = data.success ? 'adm-msg--ok' : 'adm-msg--err'
    confirm.value = null
  } catch (e) {
    msgs.value[key] = `No se pudo completar: ${e.response?.data?.message || e.message}`
    cls.value[key]  = 'adm-msg--err'
    confirm.value = null
  } finally {
    acting.value = false
    setTimeout(() => { msgs.value[key] = '' }, 8000)
  }
}
</script>

<style scoped>
.act-card { border-left: 3px solid var(--umbra-line); }
.act-mid  { border-left-color: var(--bronze); }
.act-high { border-left-color: var(--minium); }
.act-body { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
.act-text { display: flex; flex-direction: column; gap: 6px; }
.act-impact { display: flex; align-items: center; gap: 8px; font-size: 0.92rem; color: var(--stone); }
.act-mid  .act-impact { color: var(--bronze-light); }
.act-high .act-impact { color: var(--minium-text); font-weight: 700; }
.act-word { color: var(--bone); font-family: ui-monospace, Consolas, monospace; }

@media (max-width: 760px) {
  .act-body { flex-direction: column; align-items: flex-start; gap: 14px; }
}
</style>
