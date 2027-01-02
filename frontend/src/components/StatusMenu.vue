<script setup lang="ts">
// An item's status menu (DL-148, DL-388, DL-395): the statuses its caller offers (a requirement's
// all but Approved, a task card's the board's columns, S3-C18), with an optional line below the
// list saying why one is missing; the current status is listed too, marked with a check and
// "(current)", `aria-disabled` and focusable, its command doing nothing (as `MoveToMenu`'s blocked
// items), in the text color, not the disabled tokens: it's where the item is, not a blocked choice
// (UI-TOK-10). The server decides each change. One menu button named with the item ("Change status of ERP-RQ-7"),
// opening PrimeVue's Menu (UI-STY-3), its change pending on the button (UI-FRM-8). The menu isn't
// at the end of `<body>`,
// which is inert behind the side panel (a modal dialog): it's in a fixed layer whose corner is
// kept at the document's, since PrimeVue places a popup in document coordinates (with
// `append-to="self"` it lands off to the side, and the panel scrolling to it closes it).
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { computed, ref, useId } from 'vue'

import Button from './Button.vue'
import Icon from './Icon.vue'

// `options`: the statuses offered, in order, the current one among them. `blockedBy`: the id of
// the text saying why there's nothing to change (the board with no card selected), which blocks
// the button, as `MoveToMenu`'s (UI-TOK-10).
const props = defineProps<{
  name: string
  blockedBy?: string
  status: string
  options: { value: string; label: string }[]
  note?: string
  pending?: boolean
}>()
const emit = defineEmits<{ change: [status: string] }>()

const id = useId()
const noteId = useId()
const layerId = useId()
const layer = ref<HTMLElement>()
const menu = ref<InstanceType<typeof Menu>>()
const root = ref<HTMLElement>()
const expanded = ref(false)
defineExpose({ focus: () => root.value?.querySelector('button')?.focus() })

const items = computed<MenuItem[]>(() =>
  props.options.map(({ value: status, label }) => {
    const current = status === props.status
    return {
      label: `${label}${current ? ' (current)' : ''}`,
      current,
      // Focus goes back to the button first: the menu item that has it is about to go.
      command: () => {
        root.value?.querySelector('button')?.focus()
        if (!current) emit('change', status)
      },
    }
  }),
)
function toggle(event: Event) {
  if (props.blockedBy) return
  layer.value!.style.top = `${-window.scrollY}px`
  layer.value!.style.left = `${-window.scrollX}px`
  menu.value?.toggle(event)
}
// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`). The note
// sits outside the list (a menu holds only items), so the list is described by it.
const pt = {
  list: { 'aria-describedby': props.note ? noteId : undefined },
  item: ({ context }: { context: { item: MenuItem } }) => ({
    'aria-level': undefined,
    'aria-disabled': context.item.current ? 'true' : undefined,
  }),
}
</script>

<template>
  <div ref="root">
    <Button
      variant="secondary"
      aria-haspopup="menu"
      :aria-label="blockedBy || pending ? undefined : `Change status of ${name}`"
      :aria-describedby="blockedBy"
      :blocked="Boolean(blockedBy)"
      :aria-controls="expanded ? id : undefined"
      :aria-expanded="expanded ? 'true' : 'false'"
      :pending="pending"
      pending-label="Changing…"
      @click="toggle"
      >Change status</Button
    >
    <!-- Esc closes the menu alone: uncancelled, it would also close a dialog around it (the side
         panel). PrimeVue's handler doesn't cancel it. -->
    <div :id="layerId" ref="layer" class="fixed z-(--z-popover)" @keydown.esc.prevent />
    <Menu
      :id="id"
      ref="menu"
      :model="items"
      popup
      :append-to="`#${layerId}`"
      :aria-label="`Change status of ${name}`"
      :pt="pt"
      @show="expanded = true"
      @hide="expanded = false"
    >
      <!-- The current one's only, at the row's end, so no label is indented for it. -->
      <template #itemicon="{ item }">
        <Icon v-if="item.current" name="check" class="order-last ml-auto" />
      </template>
      <template v-if="note" #end>
        <p :id="noteId" class="m-0 max-w-60 px-3 py-2 text-sm text-text-muted">{{ note }}</p>
      </template>
    </Menu>
  </div>
</template>
