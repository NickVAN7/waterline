<script setup lang="ts">
// A project's tasks, in two tabs (screen inventory, "Backlog" and "Board"; DL-346, DL-425,
// DL-430), for those who may read the project's tasks (`task.view`); anyone else who sees the
// project gets the 403 page. The route says which tab:
// - **Backlog** (`…/tasks/backlog`): the ranked list on `TaskBacklog`, every task not Done or
//   Cancelled unless **Show done and cancelled** is on; an explicit Status filter decides the
//   statuses by itself. The order is Manual (the rank) or a display sort, chosen from Add filter's
//   Sort by group (a chip) or a column header (S4-C15); drag and the move menu only in Manual
//   (design-doc §6). A task's ID opens it.
// - **Board** (`…/tasks/board`): `TaskBoard`'s columns, every task but Cancelled (DL-346), in the
//   project's order; no Status filter (the columns are the statuses), no sort, no toggle. A card,
//   selected, opens with **Open** (DL-431).
// Both: complete up to 2,000 tasks with a note above them (DL-159); the filter bar searches the
// title and filters type and priority (DL-419), assignee and reviewer (the project members, and
// Me), and workstream, phase, and requirement, each of those five also None (DL-442), in the
// same URL parameters, which the tabs carry across (DL-430). The people chosen are named from the
// members list (`user_id`); the references from their project lists, loaded with the page. Moves
// are for those who may update tasks (`task.update`). The open task is read-only in the side panel
// (`?open=TA-7`, UI-SHL-11, DL-425), as the requirement tree's. Export CSV downloads what the view
// shows (S3-C14). A refused move tells the page
// (TD-85): a stale view is reloaded, and after a 403 so is what the user may do. Loading, the
// not-found page, and the redirect are `useProjectPage`'s.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PRIORITY, TASK_SORTS, TASK_STATUS, taskTypeLabel } from '@/app/labels'
import { exportLink } from '@/app/exportLink'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import FilterBar, { type EnumFilter, type FilterChanges } from '@/components/FilterBar.vue'
import { pickFilters } from '@/components/filters'
import ItemPanel from '@/components/ItemPanel.vue'
import PageTabs from '@/components/PageTabs.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import TaskBacklog from '@/components/TaskBacklog.vue'
import TaskBoard from '@/components/TaskBoard.vue'
import { type Action, allows } from '@/composables/allowedActions'
import { useItemPanel } from '@/composables/useItemPanel'
import { useListQuery } from '@/composables/useListQuery'
import { useMemberNames, UUID } from '@/composables/useMemberNames'
import { useLoad } from '@/composables/useLoad'
import { useSplitWidth } from '@/composables/useSplitWidth'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectHeader from '@/views/project/ProjectHeader.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import { useProjectPage } from '@/views/project/useProjectPage'

import CreateTaskDialog from './CreateTaskDialog.vue'
import TaskDetail from './TaskDetail.vue'

type Task = components['schemas']['TaskRead']
type TaskStatus = components['schemas']['TaskStatus']
type TaskType = components['schemas']['TaskType']
type Priority = components['schemas']['Priority']

const WHO_TO_ASK = "Ask one of the project's admins if you need its tasks."
const TABS = [
  { name: 'project-backlog', label: 'Backlog' },
  { name: 'project-board', label: 'Board' },
] as const
// What the backlog leaves out until the toggle shows it (DL-346).
const CLOSED: TaskStatus[] = ['done', 'cancelled']
const SHOW_CLOSED = 'closed'

// The filters on a person or a reference: values are ids ('me' too for a person), or None
// (DL-442).
const PEOPLE = ['assignee', 'reviewer'] as const
const REFERENCES = ['workstream', 'phase', 'requirement'] as const
const PICKED = [...PEOPLE, ...REFERENCES] as const

const route = useRoute()
const router = useRouter()
// The tab, from the route: each tab is its own path, so switching remounts the view.
const onBoard = route.name === 'project-board'
const VIEW_NAME = onBoard ? 'board' : 'backlog'

const { key, project, notFound, retry, reload, whoToAsk } = useProjectPage(
  onBoard ? 'project-board' : 'project-backlog',
)
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'task.view'))
const list = useListQuery({
  limit: 0,
  filters: ['q', 'sort', SHOW_CLOSED] as const,
  multi: [
    'status',
    'type',
    'priority',
    ...PICKED.flatMap((name) => [name, `${name}__is_null`] as const),
  ] as const,
})
const bar = ref<InstanceType<typeof FilterBar>>()
const onFilter = (changes: FilterChanges) => void router.replace(list.filtered(changes))

// The order: Manual is the rank, the default; the others are display sorts (design-doc §6, S4-C15).
const SORT_VALUES = TASK_SORTS.flatMap((field) => field.directions.map((d) => d.value))
// An old link's unknown sort is Manual, not sent (it would be the list's 422); the board has none.
const order = computed(() =>
  !onBoard && SORT_VALUES.includes(list.filter.value.sort ?? '') ? list.filter.value.sort! : '',
)
const orderLabel = computed(() => {
  const field = TASK_SORTS.find((f) => f.directions.some((d) => d.value === order.value))
  return field
    ? `${field.label}, ${field.directions.find((d) => d.value === order.value)!.label}`
    : ''
})
const setOrder = (value: string) => void router.replace(list.filtered({ sort: value }))

const showClosed = computed(() => !onBoard && list.filter.value[SHOW_CLOSED] === 'true')

// The columns are the statuses: the board has no Status filter (DL-430).
const STATUS_FILTER: EnumFilter[] = onBoard
  ? []
  : [
      {
        name: 'status',
        label: 'Status',
        options: (Object.keys(TASK_STATUS) as TaskStatus[]).map((value) => ({
          value,
          label: TASK_STATUS[value].label,
        })),
      },
    ]
const filters = computed<EnumFilter[]>(() => [
  ...STATUS_FILTER,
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
  ...PEOPLE.map((name) => ({
    name,
    label: name === 'assignee' ? 'Assignee' : 'Reviewer',
    options: [
      { value: 'me', label: 'Me' },
      ...(list.values.value[name] ?? [])
        .filter((id) => UUID.test(id))
        .flatMap((value) => {
          const label = names.value[value] ?? taskNames.value[value]
          return label ? [{ value, label }] : []
        }),
    ],
    empty: true,
    // Until the lookup answers; after it, someone it didn't find and no task names.
    unknown: looking.value ? '…' : 'Unknown person',
    search: searchMembers,
  })),
  // Declared by what the user may read, not by the load: a chip from the URL stays while its
  // options load (or fail, which says so below the bar).
  ...REFERENCES.filter((name) => allows(loaded.value, `${name}.view`)).map((name) => ({
    name,
    label: { workstream: 'Workstream', phase: 'Phase', requirement: 'Requirement' }[name],
    options: options.data.value?.[name] ?? [],
    empty: true,
    unknown: options.loading.value && !options.data.value ? '…' : undefined,
  })),
])

// The workstreams, phases, and requirements to filter by, as options; a list the user may not
// read is left out, with its filter.
const options = useLoad(async () => {
  const path = { key: loaded.value!.key }
  const may = (action: Action) => allows(loaded.value, action)
  const [workstreams, phases, requirements] = await Promise.all([
    may('workstream.view')
      ? api(
          client.GET('/api/projects/{key}/workstreams', {
            params: { path, query: { include_archived: true } },
          }),
        )
      : null,
    may('phase.view') ? api(client.GET('/api/projects/{key}/phases', { params: { path } })) : null,
    may('requirement.view')
      ? api(client.GET('/api/projects/{key}/requirements', { params: { path } }))
      : null,
  ])
  return {
    workstream: workstreams?.items.map((w) => ({
      value: w.id,
      label: w.archived ? `${w.name} (archived)` : w.name,
    })),
    phase: phases?.items.map((p) => ({ value: p.id, label: p.name })),
    phaseNames: Object.fromEntries(phases?.items.map((p) => [p.id, p.name]) ?? []),
    requirement: requirements?.items.map((r) => ({
      value: r.id,
      label: `${loaded.value!.key}-RQ-${r.number} ${r.title}`,
    })),
  }
})
watch(allowed, (may) => may && void options.run(), { immediate: true })

// The people the loaded tasks name: someone the members list leaves out (deactivated, removed)
// still has a name on the tasks they hold.
const taskNames = computed(
  () =>
    Object.fromEntries(
      (tasks.data.value?.items ?? []).flatMap((task) => [
        ...(task.assignee_id ? [[task.assignee_id, task.assignee_name]] : []),
        ...(task.reviewer_id ? [[task.reviewer_id, task.reviewer_name]] : []),
      ]),
    ) as Record<string, string>,
)
const {
  names,
  looking,
  search: searchMembers,
} = useMemberNames(
  () => loaded.value!.key,
  () => (allowed.value ? PEOPLE.flatMap((name) => list.values.value[name] ?? []) : []),
)
// The filters in use: an old link's unknown value is dropped, not sent (it would be the list's
// 422).
const chosen = computed(() => {
  const allowed: Record<string, (v: string) => boolean> = {
    ...(onBoard
      ? {}
      : { status: (v: string) => Object.prototype.hasOwnProperty.call(TASK_STATUS, v) }),
    type: (v) => (loaded.value?.task_types ?? []).includes(v as TaskType),
    priority: (v) => Object.prototype.hasOwnProperty.call(PRIORITY, v),
    ...Object.fromEntries(PEOPLE.map((name) => [name, (v: string) => UUID.test(v) || v === 'me'])),
    // A reference filter the user can't see isn't applied either: it would have no chip to remove.
    ...Object.fromEntries(
      REFERENCES.filter((name) => allows(loaded.value, `${name}.view`)).map((name) => [
        name,
        (v: string) => UUID.test(v),
      ]),
    ),
  }
  return pickFilters<
    { status?: TaskStatus[]; type?: TaskType[]; priority?: Priority[] } & Record<string, string[]>
  >(list.values.value, allowed)
})
// A search or a filter, for the empty state: the order and the toggle aren't filters.
const filtering = computed(() => !!list.filter.value.q || Object.keys(chosen.value).length > 0)

// The request: the filters as chosen. The backlog leaves Done and Cancelled out unless the toggle
// shows them or a Status filter names the statuses itself; the board leaves out Cancelled only.
const query = computed(() => {
  const status__not: TaskStatus[] | undefined = onBoard
    ? ['cancelled']
    : showClosed.value || chosen.value.status
      ? undefined
      : CLOSED
  // The bar's `['true']` for None is the API's `true`.
  const empty = PICKED.filter((name) => chosen.value[`${name}__is_null`]).map(
    (name) => [`${name}__is_null`, true] as const,
  )
  return {
    ...Object.fromEntries(
      Object.entries(chosen.value).filter(([name]) => !name.endsWith('__is_null')),
    ),
    ...Object.fromEntries(empty),
    ...(status__not ? { status__not } : {}),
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
// By value: any URL change (the open task, `?open=`) builds the query afresh, and only a changed
// request reloads the tasks; a reload would also clear the board's selection.
watch([allowed, () => JSON.stringify(query.value)], () => allowed.value && void tasks.run(), {
  immediate: true,
})

// What the list shows, as a file (S3-C14): the same query, every column.
const exportHref = computed(() =>
  exportLink(`/api/projects/${loaded.value!.key}/tasks/export.csv`, query.value),
)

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

// The task open in the side panel (`?open=TA-7`), and where a deleted one went; `done`'s region is
// its own, apart from the count's.
const {
  panelId,
  panel,
  detail,
  discarding,
  go,
  dismiss,
  closed,
  deleted,
  said: done,
} = useItemPanel<number, InstanceType<typeof TaskDetail>>({
  parse: (open) => Number(/^TA-(\d+)$/.exec(open)?.[1]) || null,
  format: (number) => `TA-${number}`,
  projectKey: () => loaded.value!.key,
  allowed,
  tabs: { 'project-backlog': 'the backlog', 'project-board': 'the board' },
  kept: () => {
    boardRef.value?.selectOpen()
    backlogRef.value?.selectOpen()
  },
  reload: () => tasks.run(),
})
// What the panel shows, once loaded: never the last task's title over the next one.
const shown = ref<Task>()
watch(panelId, () => (shown.value = undefined))
// The panel's opener gone (Open, taken away as the width crossed 80rem): the selected card,
// else the heading.
const boardRef = ref<InstanceType<typeof TaskBoard>>()
const backlogRef = ref<InstanceType<typeof TaskBacklog>>()
const creating = ref<InstanceType<typeof CreateTaskDialog>>()
function panelFallback() {
  if (!boardRef.value?.focusSelected()) void focusHeading()
}
// Selecting a task at split widths opens it: the selected task is the open one there (DL-432);
// below 80rem, where the panel covers the list, selecting only selects.
const wide = useSplitWidth()
function onSelect(number: number) {
  if (wide.value) go(number, { bySelection: true })
}
// The board's `open`: at split widths a selection (Open is only below 80rem), so it keeps focus on
// the card as the backlog's row does (DL-435).
const onBoardOpen = (number: number) => go(number, { bySelection: wide.value })

// A change made in the panel (a save, a status) shows in the list: it reloads, keeping the open
// task selected. Not on the first load, which changes nothing.
function detailChanged(task: Task) {
  const before = shown.value
  shown.value = task
  if (before && before.number === task.number && before.version !== task.version) void tasks.run()
}
// The other tab, with the filters the two share (DL-430): not the backlog's own (its Status filter,
// Order, and toggle), nor the open task.
const OWN = ['status', 'sort', SHOW_CLOSED, 'open']
const shared = computed(() =>
  Object.fromEntries(Object.entries(route.query).filter(([name]) => !OWN.includes(name))),
)

// Under the backlog, beside the board's filters; the old number stays through a reload, not through a first load or an error.
const countText = computed(() => {
  const data = tasks.data.value
  if (!data || tasks.error.value) return ''
  const n = data.items.length
  return `${n.toLocaleString()}${data.truncated ? '+' : ''} ${n === 1 && !data.truncated ? 'task' : 'tasks'}`
})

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
  <!-- The backlog fits the viewport under the header (its route's `fitsViewport`): the list fills
       what the header, tabs and filters leave, so the page doesn't scroll, only the list (S4-C15). -->
  <div v-else :class="['flex flex-col gap-6', onBoard ? '' : 'min-h-0 flex-1']">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="4"
      @retry="retry"
    />
    <template v-else>
      <ProjectHeader
        :trail="[{ label: 'Tasks' }]"
        :project="loaded"
        :page="onBoard ? 'task board' : 'tasks'"
      >
        <!-- A download, not a page: the browser saves the file the server names. -->
        <a
          :href="exportHref"
          download
          class="flex min-h-(--control-height) items-center px-2 font-medium"
          >Export CSV</a
        >
        <Button v-if="allows(loaded, 'task.create')" @click="creating?.open()">New task</Button>
      </ProjectHeader>
      <!-- Empty, it cancels its own gap: an empty live region takes no space (UI-SHL-11). -->
      <SuccessStatus :message="done" class="not-empty:-mb-3 empty:-mb-6">
        <RouterLink
          :to="{ name: 'project-trash', params: { key: loaded.key }, query: { type: 'task' } }"
          class="ml-1 underline"
          >Open Trash</RouterLink
        >
      </SuccessStatus>
      <!-- Tasks' views. -->
      <div class="flex flex-col gap-3">
        <PageTabs
          class="-mt-3"
          label="Task views"
          :tabs="
            TABS.map((tab) => ({
              label: tab.label,
              to: { name: tab.name, params: { key: loaded!.key }, query: shared },
              current: tab.name === route.name,
            }))
          "
        />
        <div class="flex flex-wrap items-end gap-4">
          <FilterBar
            ref="bar"
            class="min-w-0 grow"
            search-label="Search tasks"
            :search="list.filter.value.q"
            :filters="filters"
            :values="chosen"
            :toggle="
              onBoard
                ? undefined
                : { name: SHOW_CLOSED, label: 'Show done and cancelled', checked: showClosed }
            "
            :saved="loaded ? { projectId: loaded.id, list: 'tasks' } : undefined"
            :sort="onBoard ? undefined : { fields: TASK_SORTS, value: order }"
            settings-to="#task-settings"
            @change="onFilter"
          />
          <span
            v-if="onBoard && countText"
            class="pb-2 text-sm whitespace-nowrap text-text-muted"
            >{{ countText }}</span
          >
          <!-- At the line's right end, wrapped or not: the board's Open or the backlog's Move (DL-433),
               then List settings (the board has no toggle). With neither it takes no gap. -->
          <div class="ml-auto hidden items-end gap-4 has-[button]:flex">
            <div id="task-actions" class="empty:hidden" />
            <div v-if="!onBoard" id="task-settings" />
          </div>
        </div>
      </div>
      <ErrorState
        v-if="options.error.value"
        :key="options.failures.value"
        :live="options.failures.value > 1"
        thing="the workstreams, phases, and requirements to filter by"
        :error="options.error.value"
        :pending="options.loading.value"
        @retry="options.retry"
      />
      <!-- As close under the filters as they are under the tabs. -->
      <div :class="['-mt-3 flex items-start', onBoard ? '' : 'min-h-0 flex-1']">
        <section
          aria-labelledby="tasks-heading"
          :aria-busy="tasks.loading.value && !tasks.data.value ? 'true' : 'false'"
          :class="['flex min-w-0 flex-1 flex-col gap-3', onBoard ? '' : 'min-h-0 self-stretch']"
        >
          <!-- Not "Backlog": the list's own scroll region inside it is named that (UI-TBL-1). -->
          <h2 id="tasks-heading" class="sr-only">Tasks</h2>
          <ErrorState
            v-if="tasks.error.value"
            :key="tasks.failures.value"
            :live="tasks.failures.value > 1 || !!tasks.data.value"
            thing="the tasks"
            :error="tasks.error.value"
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
            :heading="
              onBoard ? 'No tasks on the board' : showClosed ? 'No tasks yet' : 'No open tasks'
            "
            :level="3"
          >
            {{
              onBoard
                ? 'Tasks added to this project show here, in a column for each status; cancelled ones are left off.'
                : showClosed
                  ? "Tasks added to this project show here, in the project's order."
                  : 'Done and cancelled tasks are hidden: turn on Show done and cancelled in List settings to see them.'
            }}
          </EmptyState>
          <template v-else>
            <Alert v-if="tasks.data.value.truncated" tone="info">
              More than 2,000 tasks match. The {{ VIEW_NAME }} shows the first 2,000: narrow it with
              a search or a filter.
            </Alert>
            <p v-if="movable && order" class="m-0 text-sm text-text-muted">
              Sorted by {{ orderLabel }}: remove the sort to move tasks.
            </p>
            <TaskBoard
              v-if="onBoard"
              ref="boardRef"
              :project-key="loaded.key"
              :tasks="tasks.data.value.items"
              :movable="movable"
              :phase-names="options.data.value?.phaseNames"
              :open-number="panelId"
              :opens-on-select="wide"
              actions-to="#task-actions"
              @stale="tasks.run"
              @refused="reloadProject"
              @open="onBoardOpen"
            />
            <!-- The height the backlog's scroller fills (`scroll-height="flex"`): the rest of the
                 viewport; at least `min-h-80`, so a short window scrolls the page instead. -->
            <div v-else class="flex min-h-80 flex-1 flex-col">
              <TaskBacklog
                ref="backlogRef"
                :project-key="loaded.key"
                :tasks="tasks.data.value.items"
                :movable="movable && !order"
                :sort="order"
                :open-number="panelId"
                :opens-on-select="wide"
                actions-to="#task-actions"
                @sort="setOrder"
                @stale="tasks.run"
                @refused="reloadProject"
                @select="onSelect"
              />
            </div>
            <span v-if="!onBoard" class="text-sm whitespace-nowrap text-text-muted">{{
              countText
            }}</span>
          </template>
        </section>
        <ItemPanel
          v-if="panelId"
          ref="panel"
          :title="
            detail?.editing
              ? `Editing ${loaded.key}-TA-${panelId}`
              : (shown?.title ?? `${loaded.key}-TA-${panelId}`)
          "
          :label="`Task ${loaded.key}-TA-${panelId}`"
          :full-page="{ name: 'project-task', params: { key: loaded.key, number: panelId } }"
          :fallback-focus="panelFallback"
          @dismiss="dismiss"
          @closed="closed"
        >
          <template #meta>
            <span class="font-mono text-text-muted">{{ `${loaded.key}-TA-${panelId}` }}</span>
            <Badge
              v-if="shown"
              :tone="TASK_STATUS[shown.status].tone"
              :icon="TASK_STATUS[shown.status].icon"
              ><span class="sr-only">Status: </span>{{ TASK_STATUS[shown.status].label }}</Badge
            >
          </template>
          <TaskDetail
            ref="detail"
            :key="panelId"
            in-panel
            :project="loaded"
            :number="panelId"
            :reload-project="reloadProject"
            :focus-heading="() => panel?.focusTitle()"
            @changed="detailChanged"
            @gone="tasks.run"
            @deleted="deleted"
          />
        </ItemPanel>
      </div>
    </template>
    <ConfirmDialog v-if="loaded" ref="discarding" />
    <!-- Not behind the create action: a 403 may reload it away while the dialog is open. -->
    <CreateTaskDialog
      v-if="loaded"
      ref="creating"
      :project="loaded"
      :land-on="onBoard ? 'project-board' : 'project-backlog'"
      :fallback-focus="focusHeading"
      @created="tasks.run"
      @refused="reloadProject"
      @stale="tasks.run"
    />
    <!-- Outside the busy regions, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </div>
</template>
