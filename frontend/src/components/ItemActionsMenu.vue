<script setup lang="ts">
// An item's one Actions menu (S4-C16, R16.8): Edit; a separator; ⋯'s items, as `MoreActionsMenu`
// lists them (a blocked one with its reason in the disabled tokens, a danger one after a separator
// in the danger color). Its status is `StatusMenu`'s, a button of its own (DL-489). Only what's
// given is listed, so the caller passes what `allowed_actions` allow; with nothing, no button
// (hidden, not disabled). One icon button, "Actions" (its tooltip `v-tip`), opening PrimeVue's Menu
// (UI-STY-3). The menu is in a fixed layer, as `StatusMenu`'s, so it works inside the side panel's
// modal dialog.
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { computed, ref, useId } from 'vue'

import { vTip } from '@/app/tip'

import Icon from './Icon.vue'
import type { RunAction } from './MoreActionsMenu.vue'

const props = defineProps<{
  onEdit?: () => void
  more?: RunAction[]
}>()

const id = useId()
const layerId = useId()
const layer = ref<HTMLElement>()
const menu = ref<InstanceType<typeof Menu>>()
const button = ref<HTMLButtonElement>()
const expanded = ref(false)
defineExpose({ focus: () => button.value?.focus() })

// Focus goes back to the button first: the menu item that has it is about to go, and a dialog
// the action opens returns focus to whatever had it (UI-FRM-14).
function item(label: string, run: () => void, look: Partial<MenuItem> = {}): MenuItem {
  return {
    label,
    ...look,
    command: () => {
      button.value?.focus()
      if (!look.blocked) run()
    },
  }
}

const items = computed<MenuItem[]>(() => {
  const groups: MenuItem[][] = []
  if (props.onEdit) groups.push([item('Edit', props.onEdit)])
  const more = props.more ?? []
  if (more.length) {
    groups.push(
      more.flatMap((action, index) => {
        const entry = item(
          action.blockedReason ? `${action.label} (${action.blockedReason})` : action.label,
          action.run,
          { danger: action.danger, blocked: Boolean(action.blockedReason) },
        )
        return action.danger && index > 0 ? [{ separator: true }, entry] : [entry]
      }),
    )
  }
  return groups.flatMap((group, index) => (index > 0 ? [{ separator: true }, ...group] : group))
})

function toggle(event: Event) {
  layer.value!.style.top = `${-window.scrollY}px`
  layer.value!.style.left = `${-window.scrollX}px`
  menu.value?.toggle(event)
}
// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`).
const pt = {
  item: ({ context }: { context: { item: MenuItem } }) => ({
    'aria-level': undefined,
    'aria-disabled': context.item.blocked ? 'true' : undefined,
  }),
  // On the content, which sets its own color over the item's.
  itemContent: ({ context }: { context: { item: MenuItem } }) => ({
    class: context.item.blocked
      ? 'text-disabled-text'
      : context.item.danger
        ? 'text-danger'
        : undefined,
  }),
}
</script>

<template>
  <template v-if="items.length">
    <button
      ref="button"
      v-tip="'Actions'"
      type="button"
      aria-haspopup="menu"
      :aria-controls="expanded ? id : undefined"
      :aria-expanded="expanded ? 'true' : 'false'"
      aria-label="Actions"
      class="inline-flex size-(--control-height) items-center justify-center rounded-md border border-border text-text hover:bg-hover"
      @click="toggle"
    >
      <Icon name="menu" />
    </button>
    <!-- Esc closes the menu alone, as `StatusMenu`'s: uncancelled, it would close the panel too. -->
    <div :id="layerId" ref="layer" class="fixed z-(--z-popover)" @keydown.esc.prevent />
    <Menu
      :id="id"
      ref="menu"
      :model="items"
      popup
      :append-to="`#${layerId}`"
      aria-label="Actions"
      :pt="pt"
      @show="expanded = true"
      @hide="expanded = false"
    />
  </template>
</template>
