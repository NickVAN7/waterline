<script setup lang="ts">
// The backlog (DL-372, UI-SVR-2): PrimeVue DataTable with row reorder and its virtual scroller,
// over the tasks the page gives it in rank order (`tasks`). The server decides every move: a drop
// or a menu move asks it first, and the row moves only once it agrees, so a refused one leaves
// the list as the data is (UI-SVR-5). The non-drag way is ours, outside the table (UI-SVR-6):
// select a row, then the Move menu. A refusal tells the page, as the board's does (TD-85):
// `stale` (reload the list) or `refused` (a 403: reload what the user may do). S3-C0i's fixes:
// the handle column's header named, the preset's border (`preset.ts`), the scroller named as the
// scroll region, and one Tab stop in the rows (PrimeVue's own leaves two once scrolled).
import Column from 'primevue/column'
import DataTable, { type DataTableRowReorderEvent } from 'primevue/datatable'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { ApiError, NETWORK_ERROR, api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PRIORITY_BADGE, TASK_STATUS } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import { useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'

import Alert from './Alert.vue'
import Badge from './Badge.vue'
import Icon from './Icon.vue'
import MovePickerDialog from './MovePickerDialog.vue'
import MoveToMenu, { type MoveAction } from './MoveToMenu.vue'
import SortHeader, { sortState } from './SortHeader.vue'
import { listMoves } from './listMoves'

type TaskItem = components['schemas']['TaskItem']
type Placement = components['schemas']['TaskMove']

// `openNumber`: the task open in the side panel, whose row is marked, as the tree's (DL-324).
const props = defineProps<{
  projectKey: string
  tasks: TaskItem[]
  movable: boolean
  openNumber?: number | null
  /** Selecting a row opens it (`select` tells the page), as at split widths (DL-432). */
  opensOnSelect?: boolean
  /** Where the Move menu goes (the page's filter bar line, DL-435); in place without one. */
  actionsTo?: string
  /** The list's sort ('' for Manual): with it, every column but the handle's sorts (S4-C15). */
  sort?: string
}>()
// `select`: the user chose a row, its number; the page opens it at split widths (DL-432).
const emit = defineEmits<{
  stale: []
  refused: []
  select: [number: number]
  sort: [value: string]
}>()

const NAME = 'Backlog'
// Every row is `h-12` (3rem), and the virtual scroller's `itemSize` the same in px, from the
// root font size, which the user may have changed (UI-TOK-4): a row drawn at its own height
// (44.6 px at 16 px) drifts from the scroller's sum. Every cell stays on one line, the table
// scrolling sideways instead, so no row is taller. jsdom has no font size: 16 there.
const rowHeight = 3 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
const displayId = (task: TaskItem) => `${props.projectKey}-TA-${task.number}`
// The slot's row is untyped: these give it back its type.
const statusOf = (task: TaskItem) => TASK_STATUS[task.status]
const priorityOf = (task: TaskItem) => PRIORITY_BADGE[task.priority]

// Our copy, in the order the server last confirmed; a move splices it once the server agrees.
const rows = ref<TaskItem[]>([])
const selection = ref<TaskItem | null>(null)
// The row that is the rows' one Tab stop: the last one focused, else the first.
const focusedId = ref<string | null>(null)
const root = ref<HTMLElement>()
const pending = ref(false)
const failure = useActionFailure()
const failureAlert = failure.alert
const moveMenu = ref<InstanceType<typeof MoveToMenu>>()
const picker = ref<InstanceType<typeof MovePickerDialog>>()

// A reload draws the rows afresh, unselected, as the board's. One after a refused drag (`stale`)
// can take the dragged row, which had focus: focus goes to the failure.
watch(
  () => props.tasks,
  async (tasks) => {
    rows.value = [...tasks]
    // The open task stays the selected one (DL-432), in view; any other selection goes.
    selection.value = openRow()
    if (selection.value) void showRow(selection.value.id)
    focusedId.value = null
    await nextTick()
    if (failure.message.value && document.activeElement === document.body) {
      failureAlert.value?.focus()
    }
  },
  { immediate: true },
)

const indexOf = (id: string) => rows.value.findIndex((task) => task.id === id)
function openRow() {
  return rows.value.find((task) => task.number === props.openNumber) ?? null
}
// The task opened another way (its ID, a link, Back, one just created) becomes the selected row,
// scrolled to if the scroller hasn't drawn it (a new task is last).
function selectOpen() {
  const row = openRow()
  if (!row) return
  selection.value = row
  void showRow(row.id)
}
watch(() => props.openNumber, selectOpen)
const selectedIndex = computed(() => (selection.value ? indexOf(selection.value.id) : -1))

const STALE = "This task's place had changed, so the backlog has been reloaded."
// DL-456's 409: the list the move was made on was out of date (DL-453's words).
const OUT_OF_DATE =
  'The list changed since you loaded it. It now shows the latest; move the task again if you still need to.'
function messageFor(error: ApiError) {
  if (error.status === 403) return "You don't have permission to move this task."
  if (error.status === 409) return OUT_OF_DATE
  if (error.status === 404 || error.status === 422) return STALE
  if (error.code === NETWORK_ERROR) {
    return "Couldn't move the task. Check your connection and try again."
  }
  return "Couldn't move the task. Try again in a moment."
}

const rowElement = (id: string) =>
  root.value?.querySelector<HTMLElement>(`tr[data-task-row="${id}"]`)

// The row may be outside the drawn range (Move to bottom on a long list): the region is scrolled
// to it first, and the scroller draws it on the scroll event, a frame later.
async function showRow(id: string) {
  await nextTick()
  const region = root.value?.querySelector<HTMLElement>('[role="region"]')
  if (!rowElement(id) && region) {
    region.scrollTop = indexOf(id) * rowHeight
    await new Promise(requestAnimationFrame)
    await nextTick()
  }
}
async function focusRow(id: string) {
  focusedId.value = id
  await showRow(id)
  rowElement(id)?.focus()
}

// The control a move came from, for focus when its failure is dismissed (UI-FBK-13).
let origin: 'menu' | 'row' = 'menu'
let originId = ''

/** Asks the server, with where the list shows the task now (`seen`, DL-456); once it agrees,
 * the row goes before or after its neighbor, or last. */
async function place(task: TaskItem, body: Omit<Placement, 'seen'>, from: 'menu' | 'row') {
  origin = from
  originId = task.id
  const shownAt = indexOf(task.id)
  const seen = {
    after_id: rows.value[shownAt - 1]?.id ?? null,
    before_id: rows.value[shownAt + 1]?.id ?? null,
    status: task.status,
  }
  pending.value = true
  try {
    await api(
      client.POST('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: props.projectKey, number: task.number } },
        body: { ...body, seen },
      }),
    )
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403) emit('refused')
    else if ([404, 409, 422].includes(error.status)) emit('stale')
    void failure.show(messageFor(error), error)
    return
  } finally {
    pending.value = false
  }
  failure.message.value = ''
  const list = rows.value
  const at = indexOf(task.id)
  // A reload came while the server answered: the new rows already show the move.
  if (at < 0) return
  const [moved] = list.splice(at, 1)
  const neighbor = indexOf(body.before_id ?? body.after_id ?? '')
  list.splice(neighbor < 0 ? list.length : body.before_id ? neighbor : neighbor + 1, 0, moved!)
  await focusRow(task.id)
}

// A drop: the table hands over its reordered copy, its indexes over the whole list (the virtual
// scroller's offset included); the neighbor is the row now before it, or after it at the top.
function onReorder(event: DataTableRowReorderEvent) {
  // One move at a time, as the menu's: a second would splice from places before the first.
  if (pending.value) return
  const order = event.value as TaskItem[]
  const task = order[event.dropIndex]!
  const body =
    event.dropIndex > 0 ? { after_id: order[event.dropIndex - 1]!.id } : { before_id: order[1]!.id }
  void place(task, body, 'row')
}

function moveAfter() {
  const task = selection.value!
  picked = (id) => void place(task, { after_id: id }, 'menu')
  void picker.value?.open({
    title: `Move ${displayId(task)} after…`,
    label: 'Place it after',
    options: rows.value
      .filter((other) => other.id !== task.id)
      .map((other) => ({ value: other.id, label: `${displayId(other)} ${other.title}` })),
  })
}
let picked: (value: string) => void = () => {}

const moveActions = computed<MoveAction[]>(() => {
  const task = selection.value
  const at = selectedIndex.value
  const list = rows.value
  return [
    ...listMoves(list, at, (body) => place(task!, body, 'menu')),
    {
      label: 'Move after…',
      run: moveAfter,
      blockedReason: list.length > 1 ? undefined : 'no other task in the backlog',
    },
  ]
})

// The menu goes when a reload after a 403 takes the right to move away: focus, if it was on it,
// goes to the failure, as the board's.
watch(
  () => props.movable,
  async (movable) => {
    if (movable) return
    await nextTick()
    if (document.activeElement === document.body) failureAlert.value?.focus()
  },
)

// Focus goes back to the control the failed move came from, or to the heading once it's gone.
const dismiss = () =>
  failure.dismiss(() => {
    if (!props.movable) return focusHeading()
    const row = origin === 'row' ? rowElement(originId) : undefined
    if (row) row.focus()
    else if (moveMenu.value) moveMenu.value.focus()
    else return focusHeading()
  })

function onFocusin(event: FocusEvent) {
  const row = (event.target as HTMLElement).closest<HTMLElement>('tr[data-task-row]')
  if (row) focusedId.value = row.dataset.taskRow!
}

// On Tab, PrimeVue's row handler makes the selected row the Tab stop, so Shift+Tab from another
// row lands on it, not before the table. This runs after it (bubbling), before focus moves, and
// puts the stop back on the focused row.
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  for (const row of root.value?.querySelectorAll<HTMLElement>('tr[data-task-row]') ?? []) {
    row.tabIndex = row.dataset.taskRow === tabStop.value ? 0 : -1
  }
}

// The rows the virtual scroller has drawn, `last` excluded; the first ones until it scrolls.
const drawn = ref({ first: 0, last: Infinity })
const scrollerOptions = {
  itemSize: rowHeight,
  onScrollIndexChange: (range: { first: number; last: number }) => (drawn.value = range),
}

// The rows' one Tab stop: the focused row while it's drawn, else the first drawn row, so a list
// scrolled away from it still has one (DL-372).
const tabStop = computed(() => {
  const { first, last } = drawn.value
  const at = focusedId.value ? indexOf(focusedId.value) : -1
  return at >= first && at < last ? focusedId.value : rows.value[first]?.id
})

// The table's name on the table itself, and its row count with each row's place in the whole
// list, which a screen reader would otherwise count in the drawn rows only. The virtual scroller
// is the scroll region, named and in the Tab order so the keyboard can scroll it (UI-TBL-1),
// `relative` as every table's region is, and padded by the sticky header's height, so a focused
// row is never under it (UI-SHL-3). Each row is a Tab stop only while it's `tabStop`:
// `pt.bodyRow` is bound after PrimeVue's own `tabindex`, which a scrolled virtual list leaves on
// the first row too (S3-C0i). A selected row also gets the leading bar on its first cell, not
// color alone (UI-TOK-9, as the tree's). The functions run in the table's render, so it redraws
// when what they read changes.
const pt = {
  table: () => ({ 'aria-label': NAME, 'aria-rowcount': rows.value.length + 1 }),
  // The header row: the first of the count, and as tall as the region's `scroll-pt-12`.
  headerRow: { 'aria-rowindex': 1, class: 'h-12' },
  virtualScroller: {
    root: {
      role: 'region',
      'aria-label': NAME,
      tabindex: 0,
      class: 'relative scroll-pt-12',
    },
  },
  bodyRow: ({ context }: { context: { index: number; selected: boolean } }) => {
    const task = rows.value[context.index]
    return {
      'data-task-row': task?.id,
      'aria-rowindex': context.index + 2,
      tabindex: task?.id === tabStop.value ? 0 : -1,
      class: [
        'h-12',
        ...(context.selected ? ['*:first:border-l-3', '*:first:border-accent'] : []),
        ...(task && task.number === props.openNumber ? ['bg-selected'] : []),
      ],
    }
  },
}

// A `table` row's `aria-selected` isn't read out (only a grid's is), so the choice is announced,
// as the board's is (UI-SVR-4).
const announcement = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(announcing))
watch(selection, (task) => {
  // Every change ends what was being said: a selection gone isn't announced late.
  clearTimeout(announcing)
  announcement.value = ''
  // The open task stays selected: a click on its row again, which unselects it in PrimeVue,
  // leaves it as it was (DL-432).
  if (!task && openRow()) return void (selection.value = openRow())
  // Only the user's own choice is told and said; the open task selected for them is neither.
  if (!task || task.number === props.openNumber) return
  emit('select', task.number)
  announcing = setTimeout(
    () => (announcement.value = `${displayId(task)} selected.`),
    ANNOUNCE_DELAY_MS,
  )
})
// Where selecting opens (split widths), a click on the selected row, closed since, opens it again
// rather than unselecting it (PrimeVue's single selection toggles).
function onUnselect(event: { data: TaskItem }) {
  if (!props.opensOnSelect || event.data.number === props.openNumber) return
  selection.value = event.data
  emit('select', event.data.number)
}
const headerPt = { headerCell: { scope: 'col' } }

// The sortable columns' sorts, ascending then descending (S4-C15).
const SORTS = {
  id: ['number', '-number'],
  status: ['status', '-status'],
  title: ['title', '-title'],
  priority: ['priority', '-priority'],
  assignee: ['assignee', '-assignee'],
} satisfies Record<string, [string, string]>
const columnPt = (values: [string, string]) => ({
  ...cellPt,
  headerCell: {
    scope: 'col',
    'aria-sort': props.sort === undefined ? undefined : sortState(values, props.sort),
  },
})
// The header clicked keeps focus: the handle column comes and goes with Manual, redrawing the row.
let sortedBy = ''
function onSort(values: [string, string], value: string) {
  sortedBy = values[0]
  emit('sort', value)
}
watch(
  () => props.sort,
  async () => {
    const key = sortedBy
    sortedBy = ''
    if (!key) return
    await nextTick()
    root.value?.querySelector<HTMLElement>(`[data-sort="${key}"]`)?.focus()
  },
)
const cellPt = { bodyCell: { class: 'whitespace-nowrap' } }

// For the page: an opening it cancelled (Keep editing) puts the selection back on the open task.
defineExpose({ selectOpen })
</script>

<template>
  <div ref="root" class="flex min-h-0 flex-1 flex-col gap-3">
    <!-- Deferred: the page's target renders in the same pass as the list. -->
    <Teleport v-if="movable" :to="actionsTo" :disabled="!actionsTo" defer>
      <div v-if="selection" class="flex flex-wrap items-center justify-end gap-3">
        <MoveToMenu
          ref="moveMenu"
          :name="displayId(selection)"
          :actions="moveActions"
          :pending="pending"
        />
      </div>
    </Teleport>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <!-- Its own region: a selection said meanwhile doesn't hide it, nor it a selection. -->
    <p class="sr-only" aria-live="polite">{{ failure.said.value }}</p>
    <Alert
      v-if="failure.message.value"
      ref="failureAlert"
      :key="failure.count.value"
      :reference="failure.reference.value"
      live
      dismissible
      @dismiss="dismiss"
      >{{ failure.message.value }}</Alert
    >
    <MovePickerDialog
      ref="picker"
      :fallback-focus="() => (moveMenu ? moveMenu.focus() : void focusHeading())"
      @chosen="(value: string) => picked(value)"
    />
    <!-- `flex`: the page gives the list its height, and the scroller fills it. -->
    <DataTable
      v-model:selection="selection"
      :value="rows"
      data-key="id"
      selection-mode="single"
      scrollable
      scroll-height="flex"
      :virtual-scroller-options="scrollerOptions"
      :pt="pt"
      @row-unselect="onUnselect"
      @row-reorder="onReorder"
      @focusin="onFocusin"
      @keydown="onKeydown"
    >
      <Column v-if="movable" row-reorder :pt="headerPt">
        <template #header><span class="sr-only">Reorder</span></template>
        <!-- PrimeVue starts a row drag only on its data-pc-section, which a slot doesn't get. -->
        <template #rowreordericon
          ><span
            data-pc-section="reorderablerowhandle"
            class="inline-flex size-(--control-height-sm) cursor-grab items-center justify-center text-text"
            ><Icon name="grip-vertical" class="pointer-events-none size-5" /></span
        ></template>
      </Column>
      <Column :pt="columnPt(SORTS.id)">
        <template #header
          ><SortHeader
            v-if="sort !== undefined"
            label="ID"
            :values="SORTS.id"
            :sort="sort"
            @sort="(value: string) => onSort(SORTS.id, value)"
          /><template v-else>ID</template></template
        >
        <!-- The ID opens the task in the page's side panel (`?open=TA-7`, UI-SHL-11); a click
             elsewhere on the row selects it, and only the Tab stop's link is in the Tab order
             after it (DL-264, DL-266), as the tree's. -->
        <template #body="{ data }">
          <span class="inline-flex items-center gap-2">
            <RouterLink
              :to="{ query: { ...$route.query, open: `TA-${data.number}` } }"
              :aria-current="data.number === openNumber ? 'true' : undefined"
              :tabindex="data.id === tabStop ? undefined : -1"
              class="inline-flex min-h-(--target-min) items-center font-mono"
              >{{ displayId(data) }}</RouterLink
            >
            <span
              v-if="data.number === openNumber"
              class="inline-flex items-center gap-1 text-sm text-text-muted"
              ><Icon name="panel" />Open</span
            >
          </span>
        </template>
      </Column>
      <!-- The open task's title bold, as the tree's (DL-324): not the tint alone. While the panel
           is open, titles end in an ellipsis so Assignee stays in view beside the ID and Title
           (S3-C20's critique); the whole title is still the text a screen reader reads. -->
      <Column :pt="columnPt(SORTS.title)">
        <template #header
          ><SortHeader
            v-if="sort !== undefined"
            label="Title"
            :values="SORTS.title"
            :sort="sort"
            @sort="(value: string) => onSort(SORTS.title, value)"
          /><template v-else>Title</template></template
        >
        <template #body="{ data }"
          ><span
            :class="{
              'font-semibold': data.number === openNumber,
              'block max-w-64 truncate': !!openNumber,
            }"
            >{{ data.title }}</span
          ></template
        >
      </Column>
      <Column :pt="columnPt(SORTS.assignee)">
        <template #header
          ><SortHeader
            v-if="sort !== undefined"
            label="Assignee"
            :values="SORTS.assignee"
            :sort="sort"
            @sort="(value: string) => onSort(SORTS.assignee, value)"
          /><template v-else>Assignee</template></template
        >
        <template #body="{ data }">{{ data.assignee_name ?? 'Unassigned' }}</template>
      </Column>
      <Column :pt="columnPt(SORTS.status)">
        <template #header
          ><SortHeader
            v-if="sort !== undefined"
            label="Status"
            :values="SORTS.status"
            :sort="sort"
            @sort="(value: string) => onSort(SORTS.status, value)"
          /><template v-else>Status</template></template
        >
        <template #body="{ data }">
          <Badge :tone="statusOf(data).tone" :icon="statusOf(data).icon">{{
            statusOf(data).label
          }}</Badge>
        </template>
      </Column>
      <Column :pt="columnPt(SORTS.priority)">
        <template #header
          ><SortHeader
            v-if="sort !== undefined"
            label="Priority"
            :values="SORTS.priority"
            :sort="sort"
            @sort="(value: string) => onSort(SORTS.priority, value)"
          /><template v-else>Priority</template></template
        >
        <template #body="{ data }">
          <Badge :tone="priorityOf(data).tone" :icon="priorityOf(data).icon">{{
            priorityOf(data).label
          }}</Badge>
        </template>
      </Column>
    </DataTable>
  </div>
</template>
