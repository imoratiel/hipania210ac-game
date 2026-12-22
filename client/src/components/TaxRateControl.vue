<template>
  <div class="trc" :class="`trc-${band.key}`">
    <div class="trc-head">
      <label class="trc-label" :for="inputId">{{ label }}</label>
      <output class="trc-value" :for="inputId">{{ modelValue }}%</output>
    </div>
    <input
      :id="inputId"
      class="trc-range"
      type="range"
      :min="MIN"
      :max="MAX"
      step="1"
      :value="modelValue"
      :disabled="disabled"
      :aria-valuetext="`${modelValue}%, ${band.text}`"
      @input="emit('update:modelValue', Number($event.target.value))"
    />
    <div class="trc-scale" aria-hidden="true">
      <span>{{ MIN }}%</span><span>5%</span><span>10%</span><span>{{ MAX }}%</span>
    </div>
    <p class="trc-effect">{{ band.text }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';

// Rate bands follow FiefService.calculateHappiness: 1–5 +4/month, 6–10 stable, 11–15 −4/month
const MIN = 1;
const MAX = 15;

const props = defineProps({
  modelValue: { type: Number, required: true },
  label:      { type: String, required: true },
  disabled:   { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);

let uid = 0;
const inputId = `trc-${Date.now().toString(36)}-${uid++}-${Math.random().toString(36).slice(2, 6)}`;

const band = computed(() => {
  const r = props.modelValue;
  if (r <= 5)  return { key: 'low',  text: 'La felicidad sube 4 puntos al mes' };
  if (r <= 10) return { key: 'mid',  text: 'La felicidad no cambia' };
  return            { key: 'high', text: 'La felicidad baja 4 puntos al mes' };
});
</script>

<style scoped>
.trc { display: flex; flex-direction: column; gap: 6px; }

.trc-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.trc-label { font-size: 0.92rem; color: var(--stone); }
.trc-value {
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--bone);
  font-variant-numeric: tabular-nums;
}

/* Track shows the three happiness bands: 1–5, 6–10, 11–15 */
.trc-range {
  --band-a: calc((5.5 - 1) / 14 * 100%);
  --band-b: calc((10.5 - 1) / 14 * 100%);
  width: 100%;
  height: 22px;
  margin: 0;
  background: transparent;
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
}
.trc-range:disabled { cursor: not-allowed; opacity: 0.5; }
.trc-range::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(to right,
    var(--verdigris) 0 var(--band-a),
    var(--umbra-line) var(--band-a) var(--band-b),
    var(--minium) var(--band-b) 100%);
}
.trc-range::-moz-range-track {
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(to right,
    var(--verdigris) 0 var(--band-a),
    var(--umbra-line) var(--band-a) var(--band-b),
    var(--minium) var(--band-b) 100%);
}
.trc-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  margin-top: -6px;
  border-radius: 50%;
  border: 2px solid var(--umbra-deep);
  background: var(--bronze-light);
}
.trc-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--umbra-deep);
  background: var(--bronze-light);
}

.trc-scale {
  position: relative;
  height: 1em;
  font-size: 0.78rem;
  color: var(--stone);
}
.trc-scale span { position: absolute; transform: translateX(-50%); }
.trc-scale span:nth-child(1) { left: 9px; }
.trc-scale span:nth-child(2) { left: calc((5 - 1) / 14 * (100% - 18px) + 9px); }
.trc-scale span:nth-child(3) { left: calc((10 - 1) / 14 * (100% - 18px) + 9px); }
.trc-scale span:nth-child(4) { left: calc(100% - 9px); }

.trc-effect { margin: 2px 0 0; font-size: 0.88rem; color: var(--stone); }
.trc-low  .trc-effect { color: var(--verdigris-text); }
.trc-high .trc-effect { color: var(--minium-text); }
</style>
