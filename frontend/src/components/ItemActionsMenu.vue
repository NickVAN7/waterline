<script setup lang="ts">
// An item's one Actions menu (S4-C16, R16.8): Edit; a separator; the statuses it may move to, as
// `StatusMenu` lists them (the current one marked with a check and "(current)", `aria-disabled`
// and focusable, its command doing nothing; the caller's note, why a status is missing, as an
// `aria-disabled` item below them in the muted text); a separator; ⋯'s items, as
// `MoreActionsMenu` lists them (a blocked one with its reason in the disabled tokens, a danger one
// after a separator in the danger color). Only what's given is listed, so the caller passes what
// `allowed_actions` allow; with nothing, no button (hidden, not disabled). One icon button,
// "Actions" (its tooltip the native `title`), opening PrimeVue's Menu (UI-STY-3); a status change
// pending shows on it (UI-FRM-8). The menu is in a fixed layer, as `StatusMenu`'s, so it works
// inside the side panel's modal dialog.
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import Tooltip from 'primevue/tooltip'
import { computed, ref, useId } from 'vue'

import Icon from './Icon.vue'
import type { MoreAction } from './MoreActionsMenu.vue'

export type ItemStatuses = {
  status: string
  options: { value: string; label: string }[]
  note?: string
}

const props = defineProps<{
  onEdit?: () => void
  statuses?: ItemStatuses
  more?: MoreAction[]
  pending?: boolean
}>()
const emit = defineEmits<{ change: [status: string] }>()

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
      if (!look.current && !look.blocked && !look.note) run()
    },
  }
}

const items = computed<MenuItem[]>(() => {
  const groups: MenuItem[][] = []
  if (props.onEdit) groups.push([item('Edit', props.onEdit)])
  const statuses = props.statuses
  if (statuses?.options.length) {
    groups.push([
      ...statuses.options.map(({ value, label }) => {
        const current = value === statuses.status
        return item(`${label}${current ? ' (current)' : ''}`, () => emit('change', value), {
          current,
          status: true,
        })
      }),
      ...(statuses.note ? [item(statuses.note, () => {}, { note: true })] : []),
    ])
  }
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
  if (props.pending) return
  layer.value!.style.top = `${-window.scrollY}px`
  layer.value!.style.left = `${-window.scrollX}px`
  menu.value?.toggle(event)
}
// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`).
const pt = {
  item: ({ context }: { context: { item: MenuItem } }) => ({
    'aria-level': undefined,
    'aria-disabled':
      context.item.current || context.item.blocked || context.item.note ? 'true' : undefined,
  }),
  // On the content, which sets its own color over the item's.
  itemContent: ({ context }: { context: { item: MenuItem } }) => ({
    class: context.item.blocked
      ? 'text-disabled-text'
      : context.item.note
        ? 'max-w-60 text-sm text-text-muted'
        : context.item.danger
          ? 'text-danger'
          : undefined,
  }),
}
// Its name on keyboard focus too (TD-107, owner's pick at S4-C16a): `title` stays for hover.
const vTooltip = Tooltip
</script>

<template>
  <template v-if="items.length">
    <button
      ref="button"
      v-tooltip.focus="'Actions'"
      type="button"
      aria-haspopup="menu"
      :aria-controls="expanded ? id : undefined"
      :aria-expanded="expanded ? 'true' : 'false'"
      :aria-disabled="pending ? 'true' : undefined"
      aria-label="Actions"
      title="Actions"
      class="inline-flex size-(--control-height) items-center justify-center rounded-md border border-border text-text hover:bg-hover"
      @click="toggle"
    >
      <Icon v-if="pending" name="spinner" class="animate-spin" />
      <Icon v-else name="menu" />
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
    >
      <!-- A status holds the check, hidden but the current one's, so the labels line up. -->
      <template #itemicon="{ item: entry }">
        <Icon v-if="entry.status" name="check" :class="entry.current ? undefined : 'invisible'" />
      </template>
    </Menu>
  </template>
</template>
