<script setup lang="ts">
// A list's settings menu (S4-C15, UI-TBL-10): an icon button ("List settings") at the right end of
// its filters' line, opening PrimeVue's Menu (UI-STY-3) with the list's toggle ("Show deactivated",
// "Show archived") as a checkbox item. The toggle widens the list, so it isn't a filter (DL-420).
// Choosing it emits the new state and puts focus back on the button (a click closes the menu without).
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { computed, ref, useId } from 'vue'

import Icon from './Icon.vue'

const props = defineProps<{ label: string; checked: boolean }>()
const emit = defineEmits<{ change: [checked: boolean] }>()

const id = useId()
const menu = ref<InstanceType<typeof Menu>>()
const button = ref<HTMLButtonElement>()
const expanded = ref(false)

const items = computed<MenuItem[]>(() => [
  {
    label: props.label,
    command: () => {
      button.value?.focus()
      emit('change', !props.checked)
    },
  },
])

// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`); the item
// is a checkbox item, its state in `aria-checked`.
const pt = {
  item: () => ({
    'aria-level': undefined,
    role: 'menuitemcheckbox',
    'aria-checked': props.checked ? 'true' : 'false',
  }),
}
</script>

<template>
  <button
    ref="button"
    type="button"
    aria-haspopup="menu"
    :aria-controls="expanded ? id : undefined"
    :aria-expanded="expanded ? 'true' : 'false'"
    aria-label="List settings"
    title="List settings"
    class="inline-flex size-(--control-height) shrink-0 items-center justify-center rounded-md border border-border bg-bg text-text hover:bg-hover"
    @click="menu?.toggle($event)"
  >
    <Icon name="more" />
  </button>
  <!-- On a page, never in a modal dialog: no fixed layer (MoreActionsMenu's) needed. -->
  <Menu
    :id="id"
    ref="menu"
    :model="items"
    popup
    aria-label="List settings"
    :pt="pt"
    @show="expanded = true"
    @hide="expanded = false"
  >
    <template #item="{ item, props: itemProps }">
      <a v-bind="itemProps.action" class="flex items-center gap-2"
        ><Icon :name="checked ? 'square-check' : 'square'" />{{ item.label }}</a
      >
    </template>
  </Menu>
</template>
