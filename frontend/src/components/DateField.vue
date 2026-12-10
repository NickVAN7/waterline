<script setup lang="ts">
// A labelled date (DL-438): PrimeVue's DatePicker, typed as YYYY-MM-DD or picked from its
// calendar (opened by its button only, named for the field, not on every focus as the user tabs
// through a form), the model the API's date string (or null). The string and the picker's `Date`
// are both the local calendar day: never through `toISOString()`, a day off east or west of UTC
// (as UI-SVR-8). Text that isn't a date (`2026-13-01`) is kept, shown, and sent as typed, so the
// server's 422 says so at the field (UI-FRM-4, UI-FRM-5): PrimeVue would put back the last good
// date without a word. The calendar is in the field's own fixed layer, as `PersonPicker`'s list:
// never clipped by a dialog or a scrolling pane, inside a modal in the dialog's subtree, and its
// Esc stays there (traps).
import DatePicker from 'primevue/datepicker'
import { computed, nextTick, ref, watch } from 'vue'

import FormField from './FormField.vue'

const props = withDefaults(
  /** `pick` names the calendar button when "Choose the <label>" doesn't read (From, To). */
  defineProps<{ id: string; label: string; help?: string; error?: string; pick?: string }>(),
  { help: undefined, error: undefined, pick: undefined },
)
const model = defineModel<string | null>({ required: true })

const two = (n: number) => String(n).padStart(2, '0')
const format = (day: Date) =>
  `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
/** The calendar day a `YYYY-MM-DD` names, or null for one that isn't (a month 13 doesn't roll). */
function parse(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(year!, month! - 1, day!)
  return format(date) === text ? date : null
}
const asDate = computed<Date | null>({
  get: () => (model.value ? parse(model.value) : null),
  set: (value) => (model.value = value ? format(value) : null),
})

// The text typed that isn't a date, while it's the model: put back after every render of the
// picker's (its own on focus, or the field's as an error arrives), since PrimeVue writes the
// last date into the input on each. Taken on blur, and on an Enter that submits the form without
// one, before the form reads the model.
const kept = ref('')
watch(model, (value) => {
  if (value !== kept.value) kept.value = ''
})
function showKept() {
  const input = document.getElementById(props.id) as HTMLInputElement | null
  if (kept.value && input && input.value !== kept.value) input.value = kept.value
}
async function blurred(event: { value: string }) {
  const typed = event.value.trim()
  if (!typed || parse(typed)) return
  kept.value = typed
  model.value = typed
  await nextTick()
  showKept()
}

const layerId = `${props.id}-layer`
// PrimeVue places a calendar it doesn't hold itself in document coordinates: the layer's corner
// is kept at the document's.
function placed() {
  const layer = document.getElementById(layerId)!
  layer.style.top = `${-window.scrollY}px`
  layer.style.left = `${-window.scrollX}px`
}

defineExpose({ focus: () => document.getElementById(props.id)?.focus() })
</script>

<template>
  <!-- Placed as the field is reached, before PrimeVue positions the calendar on opening. -->
  <div
    class="flex flex-col gap-2"
    @focusin="placed"
    @pointerdown.capture="placed"
    @keydown.capture="placed"
  >
    <div :id="layerId" class="fixed z-(--z-popover)" @keydown.esc.prevent />
    <FormField :id="id" :label="label" :help="help" :error="error">
      <template #default="{ describedBy, invalid }">
        <DatePicker
          v-model="asDate"
          :input-id="id"
          date-format="yy-mm-dd"
          show-icon
          icon-display="button"
          :manual-input="true"
          :show-on-focus="false"
          :append-to="`#${layerId}`"
          :invalid="invalid"
          :pt="{
            // PrimeVue's day is a `span` with `aria-selected` and `aria-disabled`, which a plain
            // span may not carry (axe): the focusable span is the grid's cell, named by its day,
            // and its `td` only lays it out.
            dayCell: { role: 'presentation', 'aria-label': undefined },
            day: { role: 'gridcell' },
            // Named for its field: two dates on a form never share one name.
            dropdown: { 'aria-label': pick ?? `Choose the ${label.toLowerCase()}` },
            pcInputText: {
              root: {
                'aria-invalid': invalid ? 'true' : undefined,
                'aria-describedby': describedBy,
                autocomplete: 'off',
              },
            },
          }"
          :input-class="[
            'min-h-(--control-height) w-full',
            invalid ? 'border-2 border-tone-danger-edge' : '',
          ]"
          class="w-full max-w-80"
          @blur="blurred"
          @keydown.enter="blurred({ value: ($event.target as HTMLInputElement).value })"
          @vue:updated="showKept"
        />
      </template>
    </FormField>
  </div>
</template>
