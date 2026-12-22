<template>
  <Teleport to="body">
    <div v-if="show" class="cpm-backdrop" @click.self="$emit('close')">
      <div class="cpm" role="dialog" aria-modal="true" :aria-label="profile ? `Ficha de ${profile.name}` : 'Ficha de personaje'">

        <button type="button" class="cpm-close" @click="$emit('close')" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>

        <p v-if="loading" class="cpm-state">Consultando los archivos…</p>
        <p v-else-if="error" class="cpm-state cpm-state--err">{{ error }}</p>

        <template v-else-if="profile">
          <header class="cpm-hero">
            <div class="cpm-portrait" :class="{ 'is-leader': profile.is_main_character, 'is-heir': profile.is_heir }" aria-hidden="true">{{ initial }}</div>
            <div class="cpm-id">
              <h2 class="cpm-name">{{ profile.name }}</h2>
              <p class="cpm-meta">
                <template v-if="profile.noble_rank_title">{{ profile.noble_rank_title }}</template>
                <template v-if="profile.noble_rank_title && profile.dynasty"> de la </template>
                <template v-if="profile.dynasty">dinastía {{ profile.dynasty }}</template>
                <template v-if="profile.culture_name"> · {{ profile.culture_name }}</template>
              </p>
              <span v-if="roleLabel" class="cpm-role" :class="{ 'is-leader': profile.is_main_character }">{{ roleLabel }}</span>
            </div>
          </header>

          <dl class="cpm-stats">
            <div><dt>Edad</dt><dd>{{ profile.age }} años</dd></div>
            <div><dt>Nivel</dt><dd>{{ profile.display_level ?? '—' }}</dd></div>
            <div><dt>Salud</dt><dd :class="profile.health != null ? healthClass(profile.health) : ''">{{ profile.health == null ? '—' : profile.health + '%' }}</dd></div>
            <div><dt>Comarcas</dt><dd>{{ profile.division_count }}</dd></div>
            <div><dt>Territorios</dt><dd>{{ profile.fief_count }}</dd></div>
            <div v-if="profile.combat_buff_pct > 0"><dt>Bono en combate</dt><dd class="lvl-good">+{{ profile.combat_buff_pct }}%</dd></div>
            <div v-if="profile.personal_guard != null"><dt>Guardia personal</dt><dd>{{ profile.personal_guard }} de 25</dd></div>
          </dl>

          <section v-if="profile.abilities && profile.abilities.length" class="cpm-section">
            <h3 class="cpm-section-title">Habilidades</h3>
            <ul class="cpm-abilities">
              <li v-for="ab in profile.abilities" :key="ab.ability_key" class="cpm-ability">
                <span class="cpm-ability-icon" v-html="iconSvg(abilityIcon(ab.ability_key), 16)"></span>
                {{ abilityLabel(ab.ability_key) }}
                <span class="cpm-ability-level">nivel {{ ab.level }}</span>
              </li>
            </ul>
          </section>

          <div class="cpm-cols">
            <section v-if="profile.is_own_character !== false" class="cpm-section">
              <h3 class="cpm-section-title">Hijos <span class="cpm-count">{{ profile.children.length }}</span></h3>
              <p v-if="!profile.children.length" class="cpm-empty">Sin descendencia.</p>
              <ul v-else class="cpm-people">
                <li v-for="child in profile.children" :key="child.id">
                  <button v-if="child.is_alive !== false" type="button" class="cpm-person cpm-person--link" @click="$emit('open-profile', child.id)">
                    <span class="cpm-person-name">{{ child.name }}</span>
                    <span class="cpm-person-note">{{ child.age }} años<template v-if="child.is_heir"> · heredero</template></span>
                  </button>
                  <div v-else class="cpm-person is-dead">
                    <span class="cpm-person-name">{{ child.name }}</span>
                    <span class="cpm-person-note">Fallecido</span>
                  </div>
                </li>
              </ul>
            </section>

            <section class="cpm-section">
              <h3 class="cpm-section-title">Linaje</h3>
              <p v-if="!profile.ancestors.length" class="cpm-empty">No hay registros de sus antepasados.</p>
              <ol v-else class="cpm-people">
                <li v-for="(anc, i) in profile.ancestors" :key="anc.id">
                  <div class="cpm-person" :class="{ 'is-dead': !anc.is_alive }">
                    <span class="cpm-person-name">{{ anc.name }}</span>
                    <span class="cpm-person-note">{{ ancestorLabel(i, profile.ancestors.length) }}<template v-if="!anc.is_alive"> · fallecido</template></span>
                  </div>
                </li>
              </ol>
            </section>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, watch, computed } from 'vue';
import { getCharacterProfile } from '@/services/mapApi.js';
import { iconSvg } from '../utils/icons.js';

const props = defineProps({
  show:        { type: Boolean, default: false },
  characterId: { type: Number,  default: null },
});

const emit = defineEmits(['close', 'open-profile']);

const profile = ref(null);
const loading = ref(false);
const error   = ref(null);

watch(() => [props.show, props.characterId], async ([show, id]) => {
  if (!show || !id) { profile.value = null; return; }
  loading.value = true;
  error.value   = null;
  try {
    const data = await getCharacterProfile(id);
    profile.value = data.character ?? null;
  } catch (e) {
    error.value = e?.response?.data?.message ?? 'No se pudo cargar la ficha del personaje.';
  } finally {
    loading.value = false;
  }
}, { immediate: true });

const healthClass = (h) => h > 66 ? 'lvl-good' : h > 33 ? 'lvl-fair' : 'lvl-poor';

const initial = computed(() => (profile.value?.name || '?').trim().charAt(0).toUpperCase());
const roleLabel = computed(() => {
  const p = profile.value;
  if (!p) return '';
  if (p.is_main_character) return 'Cabeza de la dinastía';
  if (p.is_heir) return 'Heredero';
  if (p.age < 16) return 'Menor de edad';
  return '';
});

const ANCESTOR_LABELS = ['Bisabuelo', 'Abuelo', 'Padre'];
const ancestorLabel = (i, total) => {
  const fromEnd = total - 1 - i;
  return ANCESTOR_LABELS[fromEnd] ?? 'Antepasado';
};

const ABILITY_META = {
  estrategia: { label: 'Estrategia', icon: 'attack'    },
  logistica:  { label: 'Logística',  icon: 'supply'    },
  diplomacia: { label: 'Diplomacia', icon: 'diplomacy' },
};
const abilityLabel = (key) => ABILITY_META[key]?.label ?? key;
const abilityIcon  = (key) => ABILITY_META[key]?.icon  ?? 'dynasty';
</script>

<style scoped>
.cpm-backdrop {
  position: fixed; inset: 0; z-index: 9700;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.cpm {
  position: relative; width: 100%; max-width: 620px; max-height: min(90vh, 880px); overflow-y: auto;
  padding: 26px 28px 28px; display: flex; flex-direction: column; gap: 20px;
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.cpm-close {
  position: absolute; top: 14px; right: 14px;
  display: grid; place-items: center; width: 34px; height: 34px; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.cpm-close:hover { color: var(--bone); border-color: var(--bronze); }
.cpm-close:focus-visible, .cpm-person--link:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.cpm-state { margin: 20px 0; color: var(--stone); }
.cpm-state--err { color: var(--minium-text); }

/* Hero */
.cpm-hero { display: flex; align-items: center; gap: 18px; padding-right: 40px; }
.cpm-portrait {
  display: grid; place-items: center; flex-shrink: 0; width: 76px; height: 76px; border-radius: 50%;
  background: var(--umbra-deep); border: 2px solid var(--umbra-line);
  font-family: var(--font-display); font-size: 2.2rem; font-weight: 600; color: var(--stone);
}
.cpm-portrait.is-heir { border-color: var(--bronze); color: var(--bronze-light); }
.cpm-portrait.is-leader { border-color: var(--gold); color: var(--gold); box-shadow: 0 0 0 4px rgba(226, 181, 74, 0.12); }
.cpm-id { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.cpm-name { margin: 0; font-family: var(--font-display); font-size: 1.6rem; font-weight: 600; line-height: 1.15; color: var(--bone); }
.cpm-meta { margin: 0; color: var(--stone); }
.cpm-role { padding: 1px 10px; border: 1px solid var(--bronze); border-radius: 10px; font-size: 0.85rem; color: var(--bronze-light); }
.cpm-role.is-leader { border-color: var(--gold); color: var(--gold); }

/* Stats */
.cpm-stats {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); margin: 0;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 4px; overflow: hidden;
}
.cpm-stats > div { padding: 10px 14px; border-right: 1px solid var(--umbra-line); border-bottom: 1px solid var(--umbra-line); margin: 0 -1px -1px 0; }
.cpm-stats dt { font-size: 0.86rem; color: var(--stone); }
.cpm-stats dd { margin: 2px 0 0; font-size: 1.15rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.lvl-good { color: var(--verdigris-text); }
.lvl-fair { color: var(--bronze-light); }
.lvl-poor { color: var(--minium-text); }

/* Sections */
.cpm-section { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cpm-section-title { margin: 0; display: flex; align-items: baseline; gap: 8px; font-family: var(--font-text); font-size: 1.02rem; font-weight: 700; color: var(--bone); }
.cpm-count { font-weight: 500; color: var(--stone); }
.cpm-empty { margin: 0; color: var(--stone); }
.cpm-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }

.cpm-abilities { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.cpm-ability {
  display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px; font-weight: 700;
}
.cpm-ability-icon { display: inline-flex; color: var(--bronze-light); }
.cpm-ability-level { font-weight: 500; font-size: 0.88rem; color: var(--stone); }

.cpm-people { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.cpm-people li + li { border-top: 1px solid rgba(90, 72, 56, 0.45); }
.cpm-person { display: flex; flex-direction: column; width: 100%; padding: 8px 0; text-align: left; }
.cpm-person--link { background: none; border: 0; cursor: pointer; font: inherit; color: inherit; }
.cpm-person--link:hover .cpm-person-name { color: var(--bronze-light); }
.cpm-person-name { font-family: var(--font-display); font-weight: 600; color: var(--bone); }
.cpm-person-note { font-size: 0.86rem; color: var(--stone); }
.cpm-person.is-dead .cpm-person-name { color: var(--stone); }

@media (max-width: 560px) {
  .cpm-backdrop { padding: 0; }
  .cpm { max-height: 100%; height: 100%; border-radius: 0; padding: 20px 16px 24px; }
  .cpm-portrait { width: 60px; height: 60px; font-size: 1.7rem; }
  .cpm-name { font-size: 1.35rem; }
  .cpm-cols { grid-template-columns: 1fr; }
}
</style>
