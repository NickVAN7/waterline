<script setup lang="ts">
// Account settings' Saved filters (DL-450): the user's saved filters by project, then list, each
// row's ⋯ menu with Rename (a name dialog) and Delete (a confirmation; gone for good). A filter of
// a project the user can no longer open isn't listed (the API leaves it out). Saving and applying
// are the filter bar's (its Saved filters menu links here, to `#saved-filters`).
import { computed, nextTick, onUnmounted, ref } from 'vue'

import { api, ApiError, client, NETWORK_ERROR } from '@/api/client'
import type { components } from '@/api/schema'
import { SAVED_FILTER_LIST } from '@/app/labels'
import Alert from '@/components/Alert.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import SavedFilterNameDialog from '@/components/SavedFilterNameDialog.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS, FORM_MESSAGES } from '@/composables/useFormErrors'
import { useLoad } from '@/composables/useLoad'

type SavedFilter = components['schemas']['SavedFilterRead']

// shortcut: the first 200 saved filters (the page limit, TD-148); page them if anyone has more.
const page = useLoad(() =>
  api(client.GET('/api/me/saved-filters', { params: { query: { limit: 200 } } })),
)
void page.run()
const rows = computed(() => page.data.value?.items ?? [])

const heading = ref<HTMLElement>()
const table = ref<HTMLElement>()
const nameDialog = ref<InstanceType<typeof SavedFilterNameDialog>>()
const confirm = ref<InstanceType<typeof ConfirmDialog>>()
const done = ref('')
const { message: failure, count: failures, alert: failureAlert, show } = useActionFailure()
// The row whose action is under way, for focus afterwards.
let current: { id: string; index: number } | null = null

/** Focus on the ⋯ of the row with `id`, or of the row at `index` (the last if past it), or the
 * section's heading when none is left. */
async function focusRow(id: string | null, index: number) {
  await nextTick()
  const all = [...(table.value?.querySelectorAll<HTMLElement>('tbody tr') ?? [])]
  const row =
    (id && all.find((tr) => tr.dataset.row === id)) || all[Math.min(index, all.length - 1)]
  const target = row?.querySelector<HTMLElement>('button')
  if (target) target.focus()
  else heading.value?.focus()
}

// Names are unique only within a project's list: the ⋯ and its dialogs name both (UI-TBL-4).
const named = (filter: SavedFilter) =>
  `"${filter.name}" (${filter.project_key} ${SAVED_FILTER_LIST[filter.list]})`

const gone = (filter: SavedFilter) => `"${filter.name}" isn't one of your saved filters any more.`

async function failed(filter: SavedFilter, verb: string, error: unknown) {
  if (!(error instanceof ApiError)) throw error
  if (error.status === 404) await page.run()
  await show(
    messageFor(error.status, {
      404: gone(filter),
      other: `Couldn't ${verb} "${filter.name}". ${
        error.code === NETWORK_ERROR ? FORM_MESSAGES.network : FORM_MESSAGES.generic
      }`,
    }),
  )
}

function rename(filter: SavedFilter, index: number) {
  done.value = ''
  failure.value = ''
  current = { id: filter.id, index }
  void nameDialog.value?.open({
    title: `Rename ${named(filter)}`,
    button: 'Rename filter',
    name: filter.name,
    send: (name) =>
      api(
        client.PATCH('/api/me/saved-filters/{filter_id}', {
          params: { path: { filter_id: filter.id } },
          body: { name },
        }),
      ),
  })
}

async function renamed(name: string) {
  done.value = `Renamed to "${name}".`
  await page.run()
  if (current) await focusRow(current.id, current.index)
}

async function renameGone() {
  const filter = rows.value.find((r) => r.id === current?.id)
  await page.run()
  if (filter) await show(gone(filter))
}

async function remove(filter: SavedFilter, index: number) {
  done.value = ''
  failure.value = ''
  current = { id: filter.id, index }
  const confirmed = await confirm.value?.open({
    title: `Delete ${named(filter)}?`,
    text: 'The saved filter is deleted for good. Your lists stay as they are.',
    button: 'Delete filter',
    variant: 'danger',
  })
  if (!confirmed) return
  try {
    await api(
      client.DELETE('/api/me/saved-filters/{filter_id}', {
        params: { path: { filter_id: filter.id } },
      }),
    )
    done.value = `Deleted "${filter.name}".`
    await page.run()
    await focusRow(null, index)
  } catch (error) {
    await failed(filter, 'delete', error)
  }
}

const actionsFor = (filter: SavedFilter, index: number): MoreAction[] => [
  { label: 'Rename', run: () => rename(filter, index) },
  { label: 'Delete', run: () => void remove(filter, index), danger: true },
]

const said = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(announcing))

function dismiss() {
  failure.value = ''
  clearTimeout(announcing)
  said.value = ''
  announcing = setTimeout(() => (said.value = 'Alert dismissed'), ANNOUNCE_DELAY_MS)
  refocus()
}

/** Back on the row last acted on, or where it was. */
function refocus() {
  void focusRow(current?.id ?? null, current?.index ?? 0)
}
</script>

<template>
  <section aria-labelledby="saved-filters" class="flex flex-col gap-4">
    <h2 id="saved-filters" ref="heading" tabindex="-1" class="m-0 text-lg font-semibold">
      Saved filters
    </h2>
    <Alert v-if="failure" ref="failureAlert" :key="failures" live dismissible @dismiss="dismiss">{{
      failure
    }}</Alert>
    <div :aria-busy="page.loading.value ? 'true' : 'false'" class="flex flex-col gap-3">
      <ErrorState
        v-if="page.error.value"
        :key="page.failures.value"
        :live="page.failures.value > 1 || done !== ''"
        thing="your saved filters"
        :pending="page.loading.value"
        @retry="page.retry"
      />
      <Skeleton v-else-if="!page.data.value" />
      <EmptyState v-else-if="!rows.length" heading="No saved filters" :level="3">
        To save one, set filters on a project's list, then choose Saved filters, Save current
        filters.
      </EmptyState>
      <div
        v-else
        ref="table"
        role="region"
        aria-labelledby="saved-filters"
        tabindex="0"
        class="relative overflow-x-auto"
      >
        <table aria-labelledby="saved-filters" class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-border text-left">
              <th scope="col" class="p-2">Name</th>
              <th scope="col" class="p-2">Project</th>
              <th scope="col" class="p-2">List</th>
              <th scope="col" class="p-2"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(filter, index) in rows"
              :key="filter.id"
              :data-row="filter.id"
              class="border-b border-border-subtle"
            >
              <td class="p-2 font-medium break-words">{{ filter.name }}</td>
              <td class="p-2 break-words">
                <span class="font-mono">{{ filter.project_key }}</span> {{ filter.project_name }}
              </td>
              <td class="p-2">{{ SAVED_FILTER_LIST[filter.list] }}</td>
              <td class="p-2 text-right">
                <MoreActionsMenu
                  :name="`${filter.name}, ${filter.project_key} ${SAVED_FILTER_LIST[filter.list]}`"
                  :actions="actionsFor(filter, index)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <SuccessStatus :message="done" />
    <p class="sr-only" aria-live="polite">
      {{ page.loading.value && !page.data.value ? 'Loading your saved filters…' : '' }}
    </p>
    <p class="sr-only" aria-live="polite">{{ said }}</p>
    <SavedFilterNameDialog
      ref="nameDialog"
      :fallback-focus="refocus"
      @saved="renamed"
      @gone="renameGone"
    />
    <ConfirmDialog ref="confirm" />
  </section>
</template>
