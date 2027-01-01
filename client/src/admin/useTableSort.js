import { ref, computed, unref } from 'vue'

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })

/**
 * Sort state for an admin table, shared by <SortTh>.
 *
 * columns: { [key]: { get?: row => value, first?: 'asc'|'desc' } }
 *   get    value to sort by (default: row[key]); numbers, dates and numeric strings
 *          compare as numbers, everything else alphabetically (Spanish collation).
 *   first  direction of the first click (default: 'desc' for numbers, 'asc' otherwise;
 *          set it for dates, where the newest first is the natural order).
 *
 * rows:     ref/computed with the rows to sort in the browser; leave it out when the
 *           server sorts (paginated tables) and react to onChange instead.
 * onChange: called with { key, dir } after each click.
 */
export function useTableSort({ rows = null, columns = {}, initial = null, onChange = null } = {}) {
  const key = ref(initial?.key ?? null)
  const dir = ref(initial?.dir ?? 'asc')

  const valueOf = (row, k) => {
    const v = columns[k]?.get ? columns[k].get(row) : row?.[k]
    if (v === null || v === undefined || v === '') return null
    if (typeof v === 'number') return v
    if (typeof v === 'boolean') return v ? 1 : 0
    if (v instanceof Date) return v.getTime()
    if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) return Number(v)
    return String(v)
  }

  function toggle(k) {
    if (key.value === k) {
      dir.value = dir.value === 'asc' ? 'desc' : 'asc'
    } else {
      key.value = k
      const first = columns[k]?.first
      if (first) dir.value = first
      else {
        const sample = (unref(rows) ?? []).map(r => valueOf(r, k)).find(v => v !== null)
        dir.value = typeof sample === 'number' ? 'desc' : 'asc'
      }
    }
    onChange?.({ key: key.value, dir: dir.value })
  }

  const sorted = computed(() => {
    const list = unref(rows) ?? []
    if (!key.value) return list
    const k = key.value
    const sign = dir.value === 'asc' ? 1 : -1
    return list
      .map((row, i) => ({ row, i, v: valueOf(row, k) }))
      .sort((a, b) => {
        // Empty values always last, whatever the direction
        if (a.v === null && b.v === null) return a.i - b.i
        if (a.v === null) return 1
        if (b.v === null) return -1
        const c = typeof a.v === 'number' && typeof b.v === 'number'
          ? a.v - b.v
          : collator.compare(String(a.v), String(b.v))
        return c !== 0 ? c * sign : a.i - b.i
      })
      .map(x => x.row)
  })

  return { key, dir, toggle, sorted }
}
