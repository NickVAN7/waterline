<script setup lang="ts">
// A project's tasks, in two tabs (screen inventory, "Backlog" and "Board"; DL-346, DL-425,
// DL-430), for those who may read the project's tasks (`task.view`); anyone else who sees the
// project gets the 403 page. The route says which tab:
// - **Backlog** (`…/tasks/backlog`): the ranked list on `TaskBacklog`, every task not Done or
//   Cancelled unless **Show done and cancelled** is on; an explicit Status filter decides the
//   statuses by itself. **Order** is Manual (the rank) or a display sort; drag and the move menu
//   only in Manual (design-doc §6). A task's ID opens it.
// - **Board** (`…/tasks/board`): `TaskBoard`'s columns, every task but Cancelled (DL-346), in the
//   project's order; no Status filter (the columns are the statuses), no Order, no toggle. A card,
//   selected, opens with **Open** (DL-431).
// Both: complete up to 2,000 tasks with a note above them (DL-159); the filter bar searches the
// title and filters type and priority (DL-419), assignee and reviewer (the project members, and
// Me), and workstream, phase, and requirement, each of those five also "is empty" (DL-428), in the
// same URL parameters, which the tabs carry across (DL-430). The people chosen are named from the
// members list (`user_id`); the references from their project lists, loaded with the page. Moves
// are for those who may update tasks (`task.update`). The open task is read-only in the side panel
// (`?open=TA-7`, UI-SHL-11, DL-425), as the requirement tree's. Export CSV downloads what the view
// shows (S3-C14); Trash opens Trash filtered to tasks (DL-350). A refused move tells the page
// (TD-85): a stale view is reloaded, and after a 403 so is what the user may do. Loading, the
// not-found page, and the redirect are `useProjectPage`'s.
import { computed, nextTick, ref, watch } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  type RouteLocationNormalized,
  useRoute,
  useRouter,
} from 'vue-router'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PRIORITY, TASK_STATUS, taskTypeLabel } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import FilterBar, { type EnumFilter, type FilterChanges } from '@/components/FilterBar.vue'
import { PERSON_PAGE, remaining } from '@/components/PersonPicker.vue'
import ItemPanel from '@/components/ItemPanel.vue'
import SelectField from '@/components/SelectField.vue'
import Skeleton from '@/components/Skeleton.vue'
import TaskBacklog from '@/components/TaskBacklog.vue'
import TaskBoard from '@/components/TaskBoard.vue'
import { type Action, allows } from '@/composables/allowedActions'
import { useListQuery } from '@/composables/useListQuery'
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

// The filters on a person or a reference: values are ids ('me' too for a person), and each may be
// "is empty" (DL-428).
const PEOPLE = ['assignee', 'reviewer'] as const
const REFERENCES = ['workstream', 'phase', 'requirement'] as const
const PICKED = [...PEOPLE, ...REFERENCES] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
    'status__not',
    'type',
    'type__not',
    'priority',
    'priority__not',
    ...PICKED.flatMap((name) => [name, `${name}__not`, `${name}__is_null`] as const),
  ] as const,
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
// An old link's unknown order is Manual, not sent (it would be the list's 422); the board has none.
const order = computed(() =>
  !onBoard && ORDERS.some((o) => o.value === list.filter.value.sort) ? list.filter.value.sort : '',
)
const orderLabel = computed(() => ORDERS.find((o) => o.value === order.value)!.label)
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
        .concat(list.values.value[`${name}__not`] ?? [])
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
    requirement: requirements?.items.map((r) => ({
      value: r.id,
      label: `${loaded.value!.key}-RQ-${r.number} ${r.title}`,
    })),
  }
})
watch(allowed, (may) => may && void options.run(), { immediate: true })

// The people a person filter's picker offers: the project members (`project.view`, DL-428).
async function searchMembers(q: string, offset: number) {
  const page = await api(
    client.GET('/api/projects/{key}/members', {
      params: {
        path: { key: loaded.value!.key },
        query: { limit: PERSON_PAGE, offset, ...(q ? { q } : {}) },
      },
    }),
  )
  return { items: page.items, more: remaining(page, offset) }
}

// The people the URL names, by id: looked up whenever it names someone new (a reload, a shared
// link, a person picked). Someone the members list doesn't return (removed, deactivated) stays
// "Unknown person".
const names = ref<Record<string, string>>({})
const looking = ref(false)
// Ids already looked up, found or not, so a miss isn't asked for again.
const asked = new Set<string>()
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
const named = computed(() =>
  [
    ...new Set(
      PEOPLE.flatMap((name) => [
        ...(list.values.value[name] ?? []),
        ...(list.values.value[`${name}__not`] ?? []),
      ]),
    ),
  ].filter((id) => UUID.test(id) && !asked.has(id)),
)
watch(
  () => (allowed.value ? named.value.join() : ''),
  async (ids) => {
    if (!ids) return
    const wanted = ids.split(',')
    looking.value = true
    try {
      const page = await api(
        client.GET('/api/projects/{key}/members', {
          params: {
            path: { key: loaded.value!.key },
            query: { user_id: wanted, limit: wanted.length },
          },
        }),
      )
      names.value = {
        ...names.value,
        ...Object.fromEntries(page.items.map((m) => [m.user_id, m.name])),
      }
    } catch (error) {
      // The chip says "Unknown person" unless a task names them: the filter still applies.
      if (!(error instanceof ApiError)) throw error
    } finally {
      wanted.forEach((id) => asked.add(id))
      looking.value = false
    }
  },
  { immediate: true },
)
// The filters in use: an old link's unknown value is dropped, not sent (it would be the list's
// 422).
const chosen = computed(() => {
  const allowed: Record<string, (v: string) => boolean> = {
    ...(onBoard ? {} : { status: (v: string) => v in TASK_STATUS }),
    type: (v) => (loaded.value?.task_types ?? []).includes(v as TaskType),
    priority: (v) => v in PRIORITY,
    ...Object.fromEntries(PEOPLE.map((name) => [name, (v: string) => UUID.test(v) || v === 'me'])),
    // A reference filter the user can't see isn't applied either: it would have no chip to remove.
    ...Object.fromEntries(
      REFERENCES.filter((name) => allows(loaded.value, `${name}.view`)).map((name) => [
        name,
        (v: string) => UUID.test(v),
      ]),
    ),
  }
  const picked: { status?: TaskStatus[]; type?: TaskType[]; priority?: Priority[] } & Record<
    string,
    string[]
  > = {}
  for (const [name, values] of Object.entries<string[]>(list.values.value)) {
    const check = allowed[name.replace(/__(not|is_null)$/, '')]
    if (!check) continue
    // "Is empty" is `['true']`; anything else there is dropped.
    const kept = values.filter(name.endsWith('__is_null') ? (v) => v === 'true' : check)
    if (kept.length) picked[name] = kept
  }
  // "Is empty" and values never go together (DL-428): a link that has both is "is empty", as its
  // chip says, not the API's nothing.
  for (const name of PICKED)
    if (picked[`${name}__is_null`]) {
      delete picked[name]
      delete picked[`${name}__not`]
    }
  return picked
})
// A search or a filter, for the empty state: the order and the toggle aren't filters.
const filtering = computed(() => !!list.filter.value.q || Object.keys(chosen.value).length > 0)

// The request: the filters as chosen. The backlog leaves Done and Cancelled out unless the toggle
// shows them or a Status filter names the statuses itself; the board leaves out Cancelled only.
const query = computed(() => {
  const status__not = onBoard
    ? (['cancelled'] as TaskStatus[])
    : showClosed.value || chosen.value.status
      ? chosen.value.status__not
      : [...new Set([...(chosen.value.status__not ?? []), ...CLOSED])]
  // The bar's `['true']` for "is empty" is the API's `true`.
  const empty = PICKED.filter((name) => chosen.value[`${name}__is_null`]).map(
    (name) => [`${name}__is_null`, true] as const,
  )
  return {
    ...Object.fromEntries(
      Object.entries(chosen.value).filter(([name]) => !name.endsWith('__is_null')),
    ),
    ...Object.fromEntries(empty),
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
// By value: any URL change (the open task, `?open=`) builds the query afresh, and only a changed
// request reloads the tasks; a reload would also clear the board's selection.
watch([allowed, () => JSON.stringify(query.value)], () => allowed.value && void tasks.run(), {
  immediate: true,
})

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
    // A selection that opened it keeps focus on the list (DL-435); the ID or Open moves it.
    const takeFocus = !bySelection
    bySelection = false
    if (!was) await panel.value?.open({ takeFocus })
    else await panel.value?.swapped({ takeFocus })
  },
  { immediate: true },
)
let bySelection = false
// Opening a task: the board's Open, or selecting one at split widths. The selected task is the
// open one there (DL-432); below 80rem, where the panel covers the list, selecting only selects.
const wide = useSplitWidth()
function openTask(number: number) {
  // Already open: the same address goes nowhere, so the title takes focus, as opening gives it.
  if (number === panelNumber.value) return panel.value?.focusTitle()
  const to = { query: { ...route.query, open: `TA-${number}` } }
  // Another task swaps in, in place: Back still closes the panel.
  void (panelNumber.value ? router.replace(to) : router.push(to))
}
// The panel's opener gone (Open, taken away as the width crossed 80rem): the selected card,
// else the heading.
const boardRef = ref<InstanceType<typeof TaskBoard>>()
const backlogRef = ref<InstanceType<typeof TaskBacklog>>()
const creating = ref<InstanceType<typeof CreateTaskDialog>>()
function panelFallback() {
  if (!boardRef.value?.focusSelected()) void focusHeading()
}
function onSelect(number: number) {
  if (!wide.value) return
  bySelection = number !== panelNumber.value
  openTask(number)
}
// The board's `open`: at split widths a selection (Open is only below 80rem), so it keeps focus on
// the card as the backlog's row does (DL-435).
function onBoardOpen(number: number) {
  if (wide.value) bySelection = number !== panelNumber.value
  openTask(number)
}

// A change made in the panel (a save, a status) shows in the list: it reloads, keeping the open
// task selected. Not on the first load, which changes nothing.
function detailChanged(task: Task) {
  const before = shown.value
  shown.value = task
  if (before && before.number === task.number && before.version !== task.version) void tasks.run()
}
// Unsaved edits in the panel (DL-323): Close, Esc, Back, another task, Open full page, and the
// other tab each change the route, so each asks here first, naming the task being left and what
// happens, as the requirements' panel does.
const detail = ref<InstanceType<typeof TaskDetail>>()
const discarding = ref<InstanceType<typeof ConfirmDialog>>()
async function keepEdits(to: RouteLocationNormalized): Promise<boolean> {
  if (!detail.value?.dirty || !panelNumber.value) return true
  const leaving = `${loaded.value!.key}-TA-${panelNumber.value}`
  const next = to.name !== route.name ? null : String(to.query.open ?? '')
  if (next === `TA-${panelNumber.value}`) return true
  const tab = { 'project-backlog': 'the backlog', 'project-board': 'the board' }[String(to.name)]
  const happens =
    next === null
      ? tab
        ? `Switching to ${tab} discards them.`
        : 'Leaving this page discards them.'
      : next
        ? `Opening ${loaded.value!.key}-${next} discards them.`
        : 'Closing the panel discards them.'
  const discard =
    (await discarding.value?.open({
      title: 'Discard your changes?',
      text: `Your edits to ${leaving} aren't saved. ${happens}`,
      button: 'Discard changes',
      variant: 'danger',
      dismiss: 'Keep editing',
      // An opening by selection keeps focus on the list (DL-435): the dialog returns it there.
      navigates: !bySelection,
    })) ?? true
  if (!discard) {
    // Kept editing: the open task is still the selected one (DL-432), and the next opening is
    // judged afresh.
    bySelection = false
    boardRef.value?.selectOpen()
    backlogRef.value?.selectOpen()
  }
  return discard
}
onBeforeRouteUpdate(keepEdits)
onBeforeRouteLeave(keepEdits)
// The other tab, with the filters the two share (DL-430): not the backlog's own (its Status filter,
// Order, and toggle), nor the open task.
const OWN = ['status', 'status__not', 'sort', SHOW_CLOSED, 'open']
const shared = computed(() =>
  Object.fromEntries(Object.entries(route.query).filter(([name]) => !OWN.includes(name))),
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
        <RouterLink
          :to="{ name: 'project-trash', params: { key: loaded.key }, query: { type: 'task' } }"
          class="flex min-h-(--control-height) items-center px-2 font-medium"
          >Trash</RouterLink
        >
        <Button v-if="allows(loaded, 'task.create')" @click="creating?.open()">New task</Button>
      </ProjectHeader>
      <!-- Tasks' views: the current one marked by more than color (UI-TOK-9). -->
      <nav aria-label="Task views" class="-mt-3 flex gap-4 border-b border-border-subtle">
        <RouterLink
          v-for="tab in TABS"
          :key="tab.name"
          :to="{ name: tab.name, params: { key: loaded.key }, query: shared }"
          :aria-current="tab.name === route.name ? 'page' : undefined"
          :class="[
            '-mb-px px-1 pb-2 font-medium',
            // The bar only on the current tab: forced colors draw a transparent border too (TD-112).
            tab.name === route.name
              ? 'border-b-3 border-accent text-text'
              : 'text-text-muted hover:text-text',
          ]"
          >{{ tab.label }}</RouterLink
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
          :toggle="
            onBoard
              ? undefined
              : { name: SHOW_CLOSED, label: 'Show done and cancelled', checked: showClosed }
          "
          @change="onFilter"
        />
        <!-- The board's Change status, Move, and Open, on the filters' line (DL-433). -->
        <div id="task-actions" class="ml-auto" />
        <SelectField
          v-if="!onBoard"
          id="backlog-order"
          label="Order"
          :model-value="order"
          :options="ORDERS"
          @update:model-value="setOrder"
        />
      </div>
      <ErrorState
        v-if="options.error.value"
        :key="options.failures.value"
        :live="options.failures.value > 1"
        thing="the workstreams, phases, and requirements to filter by"
        :pending="options.loading.value"
        @retry="options.retry"
      />
      <div class="flex items-start">
        <section
          aria-labelledby="tasks-heading"
          :aria-busy="tasks.loading.value && !tasks.data.value ? 'true' : 'false'"
          class="flex min-w-0 flex-1 flex-col gap-3"
        >
          <!-- Not "Backlog": the list's own scroll region inside it is named that (UI-TBL-1). -->
          <h2 id="tasks-heading" class="sr-only">Tasks</h2>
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
                  : 'Done and cancelled tasks are hidden: turn on Show done and cancelled to see them.'
            }}
          </EmptyState>
          <template v-else>
            <Alert v-if="tasks.data.value.truncated" tone="info">
              More than 2,000 tasks match. The {{ VIEW_NAME }} shows the first 2,000: narrow it with
              a search or a filter.
            </Alert>
            <p v-if="movable && order" class="m-0 text-sm text-text-muted">
              Sorted by {{ orderLabel }}: choose Manual order to move tasks.
            </p>
            <TaskBoard
              v-if="onBoard"
              ref="boardRef"
              :project-key="loaded.key"
              :tasks="tasks.data.value.items"
              :movable="movable"
              :open-number="panelNumber"
              :opens-on-select="wide"
              actions-to="#task-actions"
              @stale="tasks.run"
              @refused="reloadProject"
              @open="onBoardOpen"
            />
            <!-- The height the backlog's scroller fills (`scroll-height="flex"`). -->
            <div v-else class="flex h-(--split-pane-height) min-h-80 flex-col">
              <TaskBacklog
                ref="backlogRef"
                :project-key="loaded.key"
                :tasks="tasks.data.value.items"
                :movable="movable && !order"
                :open-number="panelNumber"
                :opens-on-select="wide"
                actions-to="#task-actions"
                @stale="tasks.run"
                @refused="reloadProject"
                @select="onSelect"
              />
            </div>
          </template>
        </section>
        <ItemPanel
          v-if="panelNumber"
          ref="panel"
          :title="
            detail?.editing
              ? `Editing ${loaded.key}-TA-${panelNumber}`
              : (shown?.title ?? `${loaded.key}-TA-${panelNumber}`)
          "
          :label="`Task ${loaded.key}-TA-${panelNumber}`"
          :full-page="{ name: 'project-task', params: { key: loaded.key, number: panelNumber } }"
          :fallback-focus="panelFallback"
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
          <TaskDetail
            ref="detail"
            :key="panelNumber"
            in-panel
            :project="loaded"
            :number="panelNumber"
            :reload-project="reloadProject"
            :focus-heading="() => panel?.focusTitle()"
            @changed="detailChanged"
            @gone="tasks.run"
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
