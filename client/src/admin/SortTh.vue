<template>
  <th scope="col" :class="{ num }" :aria-sort="ariaSort">
    <button type="button" class="adm-sort" :class="{ 'adm-sort--on': active }" @click="sort.toggle(col)"
      :title="active ? (sort.dir.value === 'asc' ? 'Ordenado de menor a mayor. Pulsa para invertir.' : 'Ordenado de mayor a menor. Pulsa para invertir.') : 'Ordenar por esta columna'">
      <slot />
      <span class="adm-sort-mark" aria-hidden="true">{{ active ? (sort.dir.value === 'asc' ? '▲' : '▼') : '▲' }}</span>
    </button>
  </th>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  sort: { type: Object, required: true },   // from useTableSort
  col:  { type: String, required: true },
  num:  { type: Boolean, default: false },
})

const active = computed(() => props.sort.key.value === props.col)
const ariaSort = computed(() => !active.value ? 'none' : props.sort.dir.value === 'asc' ? 'ascending' : 'descending')
</script>
