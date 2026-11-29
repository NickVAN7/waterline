<script setup lang="ts">
// A project's backlog (`/{org_slug}/projects/{key}/tasks/backlog`; screen inventory, "Backlog";
// DL-346, DL-425): Tasks' first view (the board joins it in S3-C21), for those who may read the
// project's tasks (`task.view`); anyone else who sees the project gets the 403 page. The ranked
// list on `TaskBacklog`, complete up to 2,000 tasks with a note above it (DL-159), every task not
// Done or Cancelled unless **Show done and cancelled** is on. The filter bar searches the title
// and filters status, type, and priority (DL-419); an explicit Status filter decides the statuses
// by itself, the toggle then doing nothing to them. **Order** is Manual (the rank) or a display
// sort; drag and the move menu only in Manual (design-doc §6), for those who may update tasks
// (`task.update`). The list's state is the URL (`useListQuery`). A task's ID opens it read-only
// in the side panel (`?open=TA-7`, UI-SHL-11, DL-425), as the requirement tree's. Export CSV
// downloads what the list shows (S3-C14); Trash opens Trash filtered to tasks (DL-350). A refused
// move tells the page (TD-85): a stale list is reloaded, and after a 403 so is what the user may
// do. Loading, the not-found page, and the redirect are `useProjectPage`'s.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PRIORITY, TASK_STATUS, taskTypeLabel } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import FilterBar, { type EnumFilter, type FilterChanges } from '@/components/FilterBar.vue'
import ItemPanel from '@/components/ItemPanel.vue'
import SelectField from '@/components/SelectField.vue'
import Skeleton from '@/components/Skeleton.vue'
import TaskBacklog from '@/components/TaskBacklog.vue'
import { allows } from '@/composables/allowedActions'
import { useListQuery } from '@/composables/useListQuery'
import { useLoad } from '@/composables/useLoad'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectHeader from '@/views/project/ProjectHeader.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import { useProjectPage } from '@/views/project/useProjectPage'

import TaskSummary from './TaskSummary.vue'

type Task = components['schemas']['TaskRead']
type TaskStatus = components['schemas']['TaskStatus']
type TaskType = components['schemas']['TaskType']
type Priority = components['schemas']['Priority']

const WHO_TO_ASK = "Ask one of the project's admins if you need its tasks."
// What the backlog leaves out until the toggle shows it (DL-346).
const CLOSED: TaskStatus[] = ['done', 'cancelled']
const SHOW_CLOSED = 'closed'

const { key, project, notFound, retry, reload, whoToAsk } = useProjectPage('project-backlog')
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'task.view'))

const route = useRoute()
const router = useRouter()
const list = useListQuery({
  limit: 0,
  filters: ['q', 'sort', SHOW_CLOSED] as const,
  multi: ['status', 'status__not', 'type', 'type__not', 'priority', 'priority__not'] as const,
})
const bar = ref<InstanceType<typeof FilterBar>>()
const onFilter = (changes: FilterChanges) => void router.replace(list.filtered(changes))

// Order: Manual is the rank, the default; the others are display sorts (design-doc §6).
const ORDERS = [
  { value: '', label: 'Manual' },
  { value: 'priority', label: 'Priority' },
  { value: 'due_date', label: 'Due date' },
  { value: 'number', label: 'ID' },
  { value: '-updated_at', label: 'Last updated' },
]
// An old link's unknown order is Manual, not sent (it would be the list's 422).
const order = computed(() =>
  ORDERS.some((o) => o.value === list.filter.value.sort) ? list.filter.value.sort : '',
)
const orderLabel = computed(() => ORDERS.find((o) => o.value === order.value)!.label)
const setOrder = (value: string) => void router.replace(list.filtered({ sort: value }))

const showClosed = computed(() => list.filter.value[SHOW_CLOSED] === 'true')

const filters = computed<EnumFilter[]>(() => [
  {
    name: 'status',
    label: 'Status',
    options: (Object.keys(TASK_STATUS) as TaskStatus[]).map((value) => ({
      value,
      label: TASK_STATUS[value].label,
    })),
  },
  {
    name: 'type',
    label: 'Type',
    options: (loaded.value?.task_types ?? []).map((value) => ({
      value,
      label: taskTypeLabel(value, loaded.value!.type),
    })),
  },
  {
    name: 'priority',
    label: 'Priority',
    options: (Object.keys(PRIORITY) as Priority[]).map((value) => ({
      value,
      label: PRIORITY[value],
    })),
  },
])
// The filters in use: an old link's unknown value is dropped, not sent (it would be the list's
// 422).
const chosen = computed(() => {
  const allowed: Record<string, string[]> = {
    status: Object.keys(TASK_STATUS),
    type: loaded.value?.task_types ?? [],
    priority: Object.keys(PRIORITY),
  }
  const picked: { status?: TaskStatus[]; type?: TaskType[]; priority?: Priority[] } & Record<
    string,
    string[]
  > = {}
  for (const [name, values] of Object.entries<string[]>(list.values.value)) {
    const kept = values.filter((v) => allowed[name.replace('__not', '')]!.includes(v))
    if (kept.length) picked[name] = kept
  }
  return picked
})
// A search or a filter, for the empty state: the order and the toggle aren't filters.
const filtering = computed(() => !!list.filter.value.q || Object.keys(chosen.value).length > 0)

// The request: the filters as chosen, and Done and Cancelled left out unless the toggle shows
// them or a Status filter names the statuses itself.
const query = computed(() => {
  const status__not =
    showClosed.value || chosen.value.status
      ? chosen.value.status__not
      : [...new Set([...(chosen.value.status__not ?? []), ...CLOSED])]
  return {
    ...chosen.value,
    ...(status__not ? { status__not: status__not as TaskStatus[] } : {}),
    ...(list.filter.value.q ? { q: list.filter.value.q } : {}),
    ...(order.value ? { sort: order.value } : {}),
  }
})

const tasks = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/tasks', {
      params: { path: { key: loaded.value!.key }, query: query.value },
    }),
  ),
)
watch([allowed, query], () => allowed.value && void tasks.run(), { immediate: true })

// What the list shows, as a file (S3-C14): the same query, every column.
const exportHref = computed(() => {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query.value))
    for (const one of Array.isArray(value) ? value : [value]) params.append(name, one)
  const search = params.toString()
  return `/api/projects/${loaded.value!.key}/tasks/export.csv${search ? `?${search}` : ''}`
})

// What the user may do, again: the project gone, or its content closed to them, replaces the
// page (UI-SHL-9, UI-FRM-7), as the requirements'.
const reloadProject = () => reload(() => allowed.value && tasks.error.value?.status !== 404)
watch(
  () => tasks.error.value?.status === 404,
  (gone) => {
    if (gone) void reloadProject()
  },
)

const movable = computed(() => allows(loaded.value, 'task.update'))

// The task open in the side panel, from the URL (`?open=TA-7`), or null.
const openNumber = computed(() => {
  const match = /^TA-(\d+)$/.exec(String(route.query.open ?? ''))
  return match ? Number(match[1]) : null
})
const panel = ref<InstanceType<typeof ItemPanel>>()
// What the panel holds: kept while it closes, so focus goes back before its content does.
const panelNumber = ref<number | null>(null)
const shown = ref<Task>()
watch(
  () => (allowed.value ? openNumber.value : null),
  async (number, was) => {
    if (!number) return panel.value?.close()
    shown.value = undefined
    panelNumber.value = number
    await nextTick()
    if (!was) await panel.value?.open()
    else await panel.value?.swapped()
  },
  { immediate: true },
)
function panelClosed() {
  panelNumber.value = null
  closePanel()
}
// Esc or Close: Back, when the entry before is the list without the panel; otherwise (a shared
// link) the list replaces it, as the requirements'.
function closePanel() {
  if (!route.query.open) return
  const rest = { ...route.query }
  delete rest.open
  const to = router.resolve({ query: rest })
  if (router.options.history.state.back === to.fullPath) router.back()
  else void router.replace(to)
}

const announcement = computed(() => {
  if (project.loading.value && !loaded.value) return 'Loading the project…'
  // On every load, a filter change's too: the count it then says may not have changed (UI-TBL-3).
  if (tasks.loading.value) return 'Loading the tasks…'
  const count = tasks.data.value?.items.length
  if (count === undefined) return ''
  return count === 1 ? '1 task' : `${count} tasks`
})
</script>

<template>
  <NotFoundView v-if="notFound || (tasks.error.value?.status === 404 && allowed)" />
  <ForbiddenView v-else-if="loaded && !allowed" :who-to-ask="whoToAsk(WHO_TO_ASK)" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="4"
      @retry="retry"
    />
    <template v-else>
      <ProjectHeader :trail="[{ label: 'Tasks' }]" :project="loaded" page="tasks">
        <!-- A download, not a page: the browser saves the file the server names. -->
        <a
          :href="exportHref"
          download
          class="flex min-h-(--control-height) items-center px-2 font-medium"
          >Export CSV</a
        >
        <RouterLink
          :to="{ name: 'project-trash', params: { key: loaded.key }, query: { type: 'task' } }"
          class="flex min-h-(--control-height) items-center px-2 font-medium"
          >Trash</RouterLink
        >
      </ProjectHeader>
      <!-- Tasks' views: the board joins the backlog in S3-C21. -->
      <nav aria-label="Task views" class="-mt-3 flex gap-4 border-b border-border-subtle">
        <RouterLink
          :to="{ name: 'project-backlog', params: { key: loaded.key } }"
          aria-current="page"
          class="-mb-px border-b-3 border-accent px-1 pb-2 font-medium text-text"
          >Backlog</RouterLink
        >
      </nav>
      <div class="flex flex-wrap items-end gap-4">
        <FilterBar
          ref="bar"
          class="min-w-0 flex-1"
          search-label="Search tasks"
          :search="list.filter.value.q"
          :filters="filters"
          :values="chosen"
          :toggle="{ name: SHOW_CLOSED, label: 'Show done and cancelled', checked: showClosed }"
          @change="onFilter"
        />
        <SelectField
          id="backlog-order"
          label="Order"
          :model-value="order"
          :options="ORDERS"
          @update:model-value="setOrder"
        />
      </div>
      <div class="flex items-start">
        <section
          aria-labelledby="backlog-heading"
          :aria-busy="tasks.loading.value && !tasks.data.value ? 'true' : 'false'"
          class="flex min-w-0 flex-1 flex-col gap-3"
        >
          <!-- Not "Backlog": the list's own scroll region inside it is named that (UI-TBL-1). -->
          <h2 id="backlog-heading" class="sr-only">Tasks</h2>
          <ErrorState
            v-if="tasks.error.value"
            :key="tasks.failures.value"
            :live="tasks.failures.value > 1 || !!tasks.data.value"
            thing="the tasks"
            :pending="tasks.loading.value"
            @retry="tasks.retry"
          />
          <Skeleton v-else-if="!tasks.data.value" />
          <EmptyState
            v-else-if="!tasks.data.value.items.length && filtering"
            :heading="
              list.filter.value.q
                ? `No tasks match “${list.filter.value.q}”`
                : 'No tasks match these filters'
            "
            :level="3"
          >
            Try another search or filter, or clear them.
            <template #action>
              <Button variant="secondary" @click="bar?.clear()">Clear filters</Button>
            </template>
          </EmptyState>
          <EmptyState
            v-else-if="!tasks.data.value.items.length"
            :heading="showClosed ? 'No tasks yet' : 'No open tasks'"
            :level="3"
          >
            {{
              showClosed
                ? "Tasks added to this project show here, in the project's order."
                : 'Done and cancelled tasks are hidden: turn on Show done and cancelled to see them.'
            }}
          </EmptyState>
          <template v-else>
            <Alert v-if="tasks.data.value.truncated" tone="info">
              More than 2,000 tasks match. The backlog shows the first 2,000: narrow it with a
              search or a filter.
            </Alert>
            <p v-if="movable && order" class="m-0 text-sm text-text-muted">
              Sorted by {{ orderLabel }}: choose Manual order to move tasks.
            </p>
            <!-- The height the backlog's scroller fills (`scroll-height="flex"`). -->
            <div class="flex h-(--split-pane-height) min-h-80 flex-col">
              <TaskBacklog
                :project-key="loaded.key"
                :tasks="tasks.data.value.items"
                :movable="movable && !order"
                :open-number="panelNumber"
                @stale="tasks.run"
                @refused="reloadProject"
              />
            </div>
          </template>
        </section>
        <ItemPanel
          v-if="panelNumber"
          ref="panel"
          :title="shown?.title ?? `${loaded.key}-TA-${panelNumber}`"
          :label="`Task ${loaded.key}-TA-${panelNumber}`"
          :fallback-focus="focusHeading"
          @dismiss="closePanel"
          @closed="panelClosed"
        >
          <template #meta>
            <span class="font-mono text-text-muted">{{ `${loaded.key}-TA-${panelNumber}` }}</span>
            <Badge
              v-if="shown"
              :tone="TASK_STATUS[shown.status].tone"
              :icon="TASK_STATUS[shown.status].icon"
              ><span class="sr-only">Status: </span>{{ TASK_STATUS[shown.status].label }}</Badge
            >
          </template>
          <TaskSummary
            :key="panelNumber"
            :project="loaded"
            :number="panelNumber"
            :focus-heading="() => panel?.focusTitle()"
            @changed="(task: Task) => (shown = task)"
            @gone="tasks.run"
          />
        </ItemPanel>
      </div>
    </template>
    <!-- Outside the busy regions, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </div>
</template>
