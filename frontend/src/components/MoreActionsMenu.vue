<script setup lang="ts">
// An item's ⋯ More actions menu (DL-325): one icon button named with the item ("More actions for
// ERP-RQ-7", its tooltip the native `title`), opening PrimeVue's Menu (UI-STY-3). With `row`, a
// people table row's (UI-TBL-4): "Actions for Jane Doe", smaller and without a border. Only the
// actions given are listed, so the caller passes those `allowed_actions` allow; nothing is rendered
// without any (hidden, not disabled). A `danger` action comes after a separator, in the danger
// color. An action its state rules out (a subtask's Move up on the first) stays listed and
// focusable with the reason in its label, `aria-disabled` in the disabled tokens, as
// `MoveToMenu`'s (UI-TOK-10). The menu is in a fixed layer, as `StatusMenu`'s, so it works inside
// the side panel's modal dialog.
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import Tooltip from 'primevue/tooltip'
import { computed, ref, useId } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

import Icon from './Icon.vue'

export type RunAction = {
  label: string
  run: () => void
  danger?: boolean
  blockedReason?: string
}
/** An action runs `run`; a page to go to is a link (`to`), so it reads as navigation (UI-FRM-15). */
export type MoreAction = RunAction | { label: string; to: RouteLocationRaw }

const props = defineProps<{ name: string; actions: MoreAction[]; row?: boolean }>()
const title = computed(() => `${props.row ? 'Actions' : 'More actions'} for ${props.name}`)

const id = useId()
const layerId = useId()
const layer = ref<HTMLElement>()
const menu = ref<InstanceType<typeof Menu>>()
const button = ref<HTMLButtonElement>()
const expanded = ref(false)
defineExpose({ focus: () => button.value?.focus() })

const items = computed<MenuItem[]>(() =>
  props.actions.flatMap((action, index) => {
    if ('to' in action) return [{ label: action.label, route: action.to }]
    const item: MenuItem = {
      label: action.blockedReason ? `${action.label} (${action.blockedReason})` : action.label,
      danger: action.danger,
      blocked: Boolean(action.blockedReason),
      // Focus goes back to the button first: the menu item that has it is about to go, and a
      // dialog the action opens returns focus to whatever had it (UI-FRM-14).
      command: () => {
        button.value?.focus()
        if (!action.blockedReason) action.run()
      },
    }
    return action.danger && index > 0 ? [{ separator: true }, item] : [item]
  }),
)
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
// Its name on keyboard focus too (TD-107, owner's pick at S4-C16a): `title` stays for hover.
const vTooltip = Tooltip
</script>

<template>
  <template v-if="actions.length">
    <button
      ref="button"
      v-tooltip.focus="row ? 'Actions' : 'More actions'"
      type="button"
      aria-haspopup="menu"
      :aria-controls="expanded ? id : undefined"
      :aria-expanded="expanded ? 'true' : 'false'"
      :aria-label="title"
      :title="row ? title : 'More actions'"
      class="inline-flex items-center justify-center rounded-md text-text hover:bg-hover"
      :class="row ? 'size-(--control-height-sm)' : 'size-(--control-height) border border-border'"
      @click="toggle"
    >
      <Icon name="more" />
    </button>
    <!-- Esc closes the menu alone, as `StatusMenu`'s: uncancelled, it would close the panel too.
         `text-left`: the layer sits in the button's cell, often a table's right-aligned actions
         cell, whose alignment would shift a longer (blocked) label against the others (S4-C19). -->
    <div :id="layerId" ref="layer" class="fixed z-(--z-popover) text-left" @keydown.esc.prevent />
    <Menu
      :id="id"
      ref="menu"
      :model="items"
      popup
      :append-to="`#${layerId}`"
      :aria-label="title"
      :pt="pt"
      @show="expanded = true"
      @hide="expanded = false"
    >
      <template #item="{ item, props: itemProps }">
        <RouterLink v-if="item.route" v-slot="{ href, navigate }" :to="item.route" custom>
          <a :href="href" v-bind="itemProps.action" @click="navigate"
            ><span v-bind="itemProps.label">{{ item.label }}</span></a
          >
        </RouterLink>
        <a v-else v-bind="itemProps.action"
          ><span v-bind="itemProps.label">{{ item.label }}</span></a
        >
      </template>
    </Menu>
  </template>
</template>
