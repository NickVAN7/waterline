<script setup lang="ts">
// A sortable column's header (UI-TBL-2, S4-C15): one button, the column's name once and an icon
// always shown (both arrows, muted, while unsorted; one arrow, its direction, while sorted). A
// click sorts by `values[0]`, again by `values[1]`, a third time back to Manual (''). The `th`'s
// `aria-sort` is the host's (`sortState`): the button is inside it.
import { computed } from 'vue'

import Icon from './Icon.vue'

const props = defineProps<{
  label: string
  /** The column's two sorts, ascending then descending (`priority`, `-priority`). */
  values: [string, string]
  /** The list's sort, '' for Manual. */
  sort: string
}>()
const emit = defineEmits<{ sort: [value: string] }>()

const state = computed(() => props.values.indexOf(props.sort))
const next = () =>
  emit('sort', state.value === 0 ? props.values[1] : state.value === 1 ? '' : props.values[0])

// Focus scrolls only the list's region to a button in its sticky header: with the page scrolled,
// the header can stay under the app's sticky one (UI-SHL-3, WCAG 2.4.11). Once the browser has
// scrolled, the page moves by whatever is left above its scroll padding, the line every other
// focus target clears.
function clearStickyHeader(event: FocusEvent) {
  const button = event.currentTarget as HTMLElement
  requestAnimationFrame(() => {
    const clearance = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
    const overlap = clearance - button.getBoundingClientRect().top
    if (overlap > 0) window.scrollBy({ top: -overlap })
  })
}
</script>

<script lang="ts">
/** A `th`'s `aria-sort` for a column sorted by `values` while the list's sort is `sort`. */
export function sortState(values: [string, string], sort: string) {
  return sort === values[0] ? 'ascending' : sort === values[1] ? 'descending' : 'none'
}
</script>

<template>
  <button
    type="button"
    :data-sort="values[0]"
    class="-mx-1 inline-flex min-h-(--target-min) items-center gap-1 rounded-md px-1 font-semibold text-text hover:bg-hover"
    @click="next"
    @focus="clearStickyHeader"
  >
    {{ label
    }}<Icon
      :name="state === 0 ? 'arrow-up' : state === 1 ? 'arrow-down' : 'arrows-up-down'"
      :class="state < 0 ? 'text-text-muted' : undefined"
    />
  </button>
</template>
