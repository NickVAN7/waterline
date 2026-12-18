<script setup lang="ts">
// A project list's saved filters, the "Saved filters" group at the end of its bar's Add filter
// menu (DL-450, S4-C15, UI-TBL-10): the list's saved filters, each applied by choosing it (the bar
// replaces its setup with it, and "Applied" names it); Save current filters…, a name dialog,
// listed but blocked with its reason while nothing is set (UI-TOK-10); and Manage saved filters,
// a link to Account settings, where they're renamed and deleted. The bar shows `group` in its menu
// and calls `load` as the menu opens: the list loads then the first time, and again after a save.
import type { MenuItem, MenuItemCommandEvent } from 'primevue/menuitem'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { useLoad } from '@/composables/useLoad'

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
    /** Where focus goes after a choice, or when the name dialog has none to return to. */
    focusBack: () => void
  }
>()
const emit = defineEmits<{ apply: [query: string] }>()

const router = useRouter()
const nameDialog = ref<InstanceType<typeof SavedFilterNameDialog>>()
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

const group = computed<MenuItem>(() => {
  const saved: MenuItem[] = page.error.value
    ? [{ label: "Couldn't load your saved filters. Try again", command: () => void page.run() }]
    : !page.data.value
      ? [{ label: 'Loading your saved filters…', blocked: true }]
      : page.data.value.items.length
        ? page.data.value.items.map((filter) => ({
            label: filter.name,
            // A group's heading isn't announced: named apart from a filter of the same name.
            ariaLabel: `Saved filter: ${filter.name}`,
            command: () => {
              reported = props.expect(filter.query)
              done.value = `Applied "${filter.name}".`
              emit('apply', filter.query)
            },
          }))
        : [{ label: 'No saved filters for this list yet', blocked: true }]
  const items: MenuItem[] = [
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
    // A click closes the menu without putting focus back (a key does): back on Add filter.
    item.separator
      ? item
      : {
          ...item,
          command: (event: MenuItemCommandEvent) => {
            props.focusBack()
            item.command?.(event)
          },
        },
  )
  return { label: 'Saved filters', items }
})

function load() {
  if (!page.data.value && !page.loading.value) void page.run()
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

defineExpose({ group, load })
</script>

<template>
  <SuccessStatus :message="done" />
  <!-- No @gone: a save never answers 404 (a project not open to the user is a 422). -->
  <SavedFilterNameDialog ref="nameDialog" :fallback-focus="focusBack" @saved="onSaved" />
</template>
