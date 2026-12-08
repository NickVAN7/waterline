<script setup lang="ts">
// A project list's Saved filters menu, at the end of its filter bar (DL-450, UI-TBL-10): the
// list's saved filters, each applied by choosing it (the bar replaces its setup with it, and
// "Applied" names it); Save current filters…, a name dialog, listed but blocked with its reason
// while nothing is set (UI-TOK-10); and Manage saved filters, a link to Account settings, where
// they're renamed and deleted. The list loads when the menu first opens, and again after a save.
import Menu from 'primevue/menu'
import type { MenuItem, MenuItemCommandEvent } from 'primevue/menuitem'
import { computed, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { useLoad } from '@/composables/useLoad'

import Icon from './Icon.vue'
import SavedFilterNameDialog from './SavedFilterNameDialog.vue'
import SuccessStatus from './SuccessStatus.vue'

export type SavedFilterList = components['schemas']['SavedFilterList']
export type SavedFilterTarget = { projectId: string; list: SavedFilterList }

const props = defineProps<
  SavedFilterTarget & {
    /** The bar's setup as a query string, '' when nothing is set. */
    setup: string
    /** The setup a saved query gives on this bar. */
    expect: (query: string) => string
  }
>()
const emit = defineEmits<{ apply: [query: string] }>()

const id = useId()
const router = useRouter()
const menu = ref<InstanceType<typeof Menu>>()
const button = ref<HTMLButtonElement>()
const nameDialog = ref<InstanceType<typeof SavedFilterNameDialog>>()
const expanded = ref(false)
const done = ref('')
// The setup "Saved" or "Applied" reports: the note goes once the bar shows another.
let reported = ''
watch(
  () => props.setup,
  (setup) => {
    if (setup !== reported) done.value = ''
  },
)

// shortcut: a list's first 200 saved filters (the page limit, TD-148); search them past that.
const page = useLoad(() =>
  api(
    client.GET('/api/me/saved-filters', {
      params: { query: { project_id: [props.projectId], list: [props.list], limit: 200 } },
    }),
  ),
)

const items = computed<MenuItem[]>(() => {
  const saved: MenuItem[] = page.error.value
    ? [{ label: "Couldn't load your saved filters. Try again", command: () => void page.run() }]
    : !page.data.value
      ? [{ label: 'Loading your saved filters…', blocked: true }]
      : page.data.value.items.length
        ? page.data.value.items.map((filter) => ({
            label: filter.name,
            command: () => {
              reported = props.expect(filter.query)
              done.value = `Applied "${filter.name}".`
              emit('apply', filter.query)
            },
          }))
        : [{ label: 'No saved filters for this list yet', blocked: true }]
  return [
    ...saved,
    { separator: true },
    {
      label: props.setup
        ? 'Save current filters…'
        : 'Save current filters… (nothing set to save yet)',
      blocked: !props.setup,
      command: () => {
        if (props.setup) void save()
      },
    },
    {
      label: 'Manage saved filters',
      command: () => void router.push({ name: 'account', hash: '#saved-filters' }),
    },
  ].map((item) =>
    // A click closes the menu without putting focus back (a key does): back on the button.
    item.separator
      ? item
      : {
          ...item,
          command: (event: MenuItemCommandEvent) => {
            button.value?.focus()
            item.command?.(event)
          },
        },
  )
})

function toggle(event: Event) {
  if (!page.data.value && !page.loading.value) void page.run()
  menu.value?.toggle(event)
}

async function save() {
  done.value = ''
  const query = props.setup
  await nameDialog.value?.open({
    title: 'Save current filters',
    button: 'Save filter',
    send: (name) =>
      api(
        client.POST('/api/me/saved-filters', {
          body: { project_id: props.projectId, list: props.list, name, query },
        }),
      ),
  })
}

async function onSaved(name: string) {
  reported = props.setup
  done.value = `Saved "${name}".`
  await page.run()
}

// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`); a blocked
// item stays focusable, `aria-disabled` in the disabled tokens (as `MoreActionsMenu`'s).
const pt = {
  item: ({ context }: { context: { item: MenuItem } }) => ({
    'aria-level': undefined,
    'aria-disabled': context.item.blocked ? 'true' : undefined,
  }),
  itemContent: ({ context }: { context: { item: MenuItem } }) => ({
    class: context.item.blocked ? 'text-disabled-text' : undefined,
  }),
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <button
      ref="button"
      type="button"
      aria-haspopup="menu"
      :aria-controls="expanded ? id : undefined"
      :aria-expanded="expanded ? 'true' : 'false'"
      class="inline-flex min-h-(--control-height) items-center gap-1 rounded-md border border-border bg-bg px-3 text-text hover:bg-hover"
      @click="toggle"
    >
      Saved filters<Icon name="chevron-down" />
    </button>
    <!-- On a page, never in a modal dialog: no fixed layer (MoreActionsMenu's) needed. -->
    <Menu
      :id="id"
      ref="menu"
      :model="items"
      popup
      aria-label="Saved filters"
      :pt="pt"
      @show="expanded = true"
      @hide="expanded = false"
    />
    <SuccessStatus :message="done" />
    <!-- No @gone: a save never answers 404 (a project not open to the user is a 422). -->
    <SavedFilterNameDialog
      ref="nameDialog"
      :fallback-focus="() => button?.focus()"
      @saved="onSaved"
    />
  </div>
</template>
