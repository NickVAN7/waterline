<script setup lang="ts">
// The task board (DL-64, UI-SVR-1 to 7): SVAR Kanban, the only place it's used, over the project's
// tasks in rank order (`tasks`), one column per board status (DL-346). The server decides every
// move: a drag is held (`api.intercept`) until the server agrees, then applied through `api.exec`,
// so a refused one leaves the board as the data is (UI-SVR-5). The non-drag way is ours, outside
// the widget (UI-SVR-6): Enter or Space selects a card, then the status menu moves it to another
// column and the Move menu within its own, and **Open** opens it (`open`, its number; DL-431), for
// readers too. SVAR's `readonly` would stop selecting as well, so it's never set: for those who
// may not move tasks the wrapper refuses every move itself and stops a drag before SVAR sees it. SVAR shows no selection, so the card gets our selected
// look, the choice is announced, and the card's name says it (UI-SVR-4). A refusal tells the page,
// as the requirement tree's does (TD-85): `stale` (reload the board) or `refused` (a 403: reload
// what the user may do); a reload that takes the menus away leaves focus on the failure.
// `all.css`: SVAR's Willow base too, which `style.css` leaves out (UI-SVR-3).
import '@svar-ui/vue-kanban/all.css'
import '@/app/theme/svar-theme.css'

import { Kanban, Willow, type KanbanInstanceApi } from '@svar-ui/vue-kanban'
import {
  computed,
  markRaw,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useId,
  provide,
  watch,
} from 'vue'

import { ApiError, NETWORK_ERROR, api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { BOARD_STATUSES, PRIORITY_BADGE, SEVERITY, TASK_STATUS } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import { useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'

import Alert from './Alert.vue'
import Button from './Button.vue'
import MovePickerDialog from './MovePickerDialog.vue'
import MoveToMenu, { type MoveAction } from './MoveToMenu.vue'
import StatusMenu from './StatusMenu.vue'
import TaskCard, { OPEN_TASK } from './TaskCard.vue'

type TaskItem = components['schemas']['TaskItem']
type TaskStatus = components['schemas']['TaskStatus']
type Placement = components['schemas']['TaskMove']
type Card = { id: string; status: TaskStatus; label: string; displayId: string; task: TaskItem }
// SVAR's own move: `before` the card it lands before in the column, none for the column's end.
type MoveCard = { id: string; column?: TaskStatus; before?: string | null; ours?: boolean }

const props = defineProps<{
  projectKey: string
  tasks: TaskItem[]
  movable: boolean
  /** The task open in the side panel, whose card is marked, as the backlog's row (DL-324), and
   * selected: the selected card is the open one (DL-432). */
  openNumber?: number | null
  /** Selecting a card opens it (`open`), with no Open button: at split widths (DL-432). */
  opensOnSelect?: boolean
  /** Where the toolbar goes (the page's filter bar line, DL-433); in place without one. */
  actionsTo?: string
}>()
const emit = defineEmits<{ stale: []; refused: []; open: [number: number] }>()

// What the toolbar says and holds, by what the user may do and whether selecting opens.
const hasActions = computed(() => props.movable || !props.opensOnSelect)
const reason = computed(() =>
  props.movable
    ? props.opensOnSelect
      ? 'Select a task to move it.'
      : 'Select a task to move or open it.'
    : 'Select a task to open it.',
)
const description = computed(() =>
  props.movable
    ? props.opensOnSelect
      ? 'Select a task with Enter or Space to open it; change its status or move it with Change status and Move.'
      : 'Select a task with Enter or Space, then change its status, move it, or open it with Change status, Move, and Open.'
    : props.opensOnSelect
      ? 'Select a task with Enter or Space to open it.'
      : 'Select a task with Enter or Space, then open it with Open.',
)

const NAME = 'Task board'
const displayId = (task: TaskItem) => `${props.projectKey}-TA-${task.number}`
// The card's accessible name: SVAR names its `role="button"` with it, over the content, so it
// carries the column and the selection too (Tab from card to card reads no column heading).
function cardLabel(task: TaskItem, selected = false) {
  const priority = PRIORITY_BADGE[task.priority]
  return [
    `${displayId(task)} ${task.title}`,
    TASK_STATUS[task.status].label,
    ...(priority ? [`${priority.label} priority`] : []),
    ...(task.severity ? [`Severity ${SEVERITY[task.severity].label}`] : []),
    task.assignee_name ? `Assigned to ${task.assignee_name}` : 'Unassigned',
    ...(selected ? ['Selected'] : []),
  ].join('. ')
}

const cards = computed<Card[]>(() =>
  props.tasks.map((task) => ({
    id: task.id,
    status: task.status,
    label: cardLabel(task),
    displayId: displayId(task),
    task,
  })),
)
const columns = BOARD_STATUSES.map((status) => ({
  id: status,
  label: TASK_STATUS[status].label,
  addCard: false,
}))
// No SVAR card menu: it can't be opened from the keyboard (guide §7.1).
const cardShape = { menu: false }
const cardContent = markRaw(TaskCard)
// `TaskCard` is drawn by SVAR inside this component: it reads the open task from here.
provide(
  OPEN_TASK,
  computed(() => props.openNumber ?? null),
)

const board = shallowRef<KanbanInstanceApi>()
const root = ref<HTMLElement>()
const selectedId = ref<string | null>(null)
const pending = ref(false)
const failure = useActionFailure()
const failureAlert = failure.alert
const openButton = ref<InstanceType<typeof Button>>()
const announcement = ref('')
const moveMenu = ref<InstanceType<typeof MoveToMenu>>()
const statusMenu = ref<InstanceType<typeof StatusMenu>>()
const picker = ref<InstanceType<typeof MovePickerDialog>>()
const reasonId = useId()
const descriptionId = useId()
let announcing: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(announcing))

function announce(text: string) {
  clearTimeout(announcing)
  announcement.value = ''
  announcing = setTimeout(() => (announcement.value = text), ANNOUNCE_DELAY_MS)
}

// SVAR's store isn't reactive: `version` changes with every change the wrapper makes to it (a
// move reorders the list, an update replaces the card), so what reads it recomputes.
const version = ref(0)
// The cards as the board holds them now, in order.
const current = () => {
  void version.value
  return (board.value?.getCards() ?? cards.value) as Card[]
}
const columnOf = (status: TaskStatus, except?: string) =>
  current().filter((card) => card.status === status && card.id !== except)
const selected = computed(() => current().find((card) => card.id === selectedId.value) ?? null)
// A reload draws the cards afresh, unselected, as the requirement tree's (SVAR resets to them).
// A reload after a refused drag (`stale`) can take the dragged card, which had focus: focus goes
// to the failure (the menus outlive a reload, so only a drag's card can go).
watch(cards, async () => {
  selectedId.value = null
  version.value += 1
  await nextTick()
  selectOpen()
  if (failure.message.value && document.activeElement === document.body) {
    failureAlert.value?.focus()
  }
})

// The selected card's look, as a selected row's (UI-TOK-9), in `svar-theme.css`.
const cardCss = computed(() => {
  const id = selectedId.value
  return (card: { id?: string | number }) => (card.id === id ? 'wl-selected' : '')
})

const STALE = "This task's place had changed, so the board has been reloaded."
function messageFor(error: ApiError, card: Card, status: TaskStatus) {
  if (error.status === 403) {
    return status === card.status
      ? "You don't have permission to move this task."
      : `You can't move ${card.displayId} to ${TASK_STATUS[status].label}.`
  }
  if (error.status === 404 || error.status === 422) return STALE
  if (error.code === NETWORK_ERROR) {
    return "Couldn't move the task. Check your connection and try again."
  }
  return "Couldn't move the task. Try again in a moment."
}

// SVAR's card update, marked for `current()`.
function updateCard(id: string, card: Partial<Card>) {
  board.value!.exec('update-card', { id, card })
  version.value += 1
}

// The control a move came from, for focus when its failure is dismissed (UI-FBK-13); a drag's is
// the card.
type Origin = 'status' | 'move' | 'card'
let origin: Origin = 'card'
let originCard = ''

/** Asks the server; once it agrees, the board moves the card (`before` in SVAR's terms). */
async function place(
  card: Card,
  status: TaskStatus,
  body: Placement,
  before: string | null,
  from: Origin,
) {
  origin = from
  originCard = card.id
  pending.value = true
  let moved: components['schemas']['TaskRead']
  try {
    moved = await api(
      client.POST('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: props.projectKey, number: card.task.number } },
        body: status === card.status ? body : { ...body, status },
      }),
    )
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403) emit('refused')
    else if (error.status === 404 || error.status === 422) emit('stale')
    void failure.show(messageFor(error, card, status), error)
    return
  } finally {
    pending.value = false
  }
  failure.message.value = ''
  const ours: MoveCard = { id: card.id, column: moved.status, before, ours: true }
  board.value!.exec('move-card', ours)
  const task = { ...card.task, status: moved.status }
  updateCard(card.id, {
    status: moved.status,
    task,
    label: cardLabel(task, card.id === selectedId.value),
  })
  announce(`${card.displayId} moved to ${TASK_STATUS[moved.status].label}.`)
  await nextTick()
  focusCard(card.id)
}

// SVAR writes a string ID with a `:` before it.
const cardElement = (id: string) =>
  root.value?.querySelector<HTMLElement>(`article[data-id=":${id}"]`)
const focusCard = (id: string) => cardElement(id)?.focus()

// A drag: the column it lands in, and the server's neighbor from SVAR's `before` (or, at the
// column's end, after its last card; an empty column needs none: the server puts it last).
function dropped(move: MoveCard) {
  const card = current().find((c) => c.id === move.id)
  if (!card) return
  const status = move.column ?? card.status
  const before = move.before ?? null
  const last = columnOf(status, card.id).at(-1)
  const body = before ? { before_id: before } : last ? { after_id: last.id } : {}
  void place(card, status, body, before, 'card')
}

// The selection is in the card's name: the one left and the one chosen are relabelled.
function relabel(id: string | null, selected: boolean) {
  const card = id ? current().find((c) => c.id === id) : undefined
  if (card) updateCard(card.id, { label: cardLabel(card.task, selected) })
}
// The card open in the panel is the current one (`aria-current`, as the backlog's ID link), set on
// SVAR's card element itself: a change through SVAR's store (`update-card`) would cost the
// selection. Again after each redraw (`version`, a reload).
watch(
  [() => props.openNumber, version],
  async () => {
    await nextTick()
    for (const card of current()) {
      const element = cardElement(card.id)
      if (card.task.number === props.openNumber) element?.setAttribute('aria-current', 'true')
      else element?.removeAttribute('aria-current')
    }
  },
  { immediate: true },
)

function init(api: KanbanInstanceApi) {
  board.value = api
  // Our own calls, made once the server agreed, go through; every other move waits for it.
  api.intercept('move-card', (move: MoveCard) => {
    if (move.ours) return true
    if (props.movable) dropped(move)
    return false
  })
  // A double-click in a column adds a card in SVAR: tasks are created elsewhere (S3-C22).
  api.intercept('add-card', () => false)
  api.on('select-card', ({ id }: { id: string | null }) => {
    // The selected card chosen again: SVAR re-sends it. Closed since, it opens again (DL-432).
    if (id && id === selectedId.value) {
      const again = current().find((c) => c.id === id)
      if (again && props.opensOnSelect && again.task.number !== props.openNumber) {
        emit('open', again.task.number)
      }
      return
    }
    if (id === selectedId.value) return
    relabel(selectedId.value, false)
    selectedId.value = id
    relabel(id, true)
    const card = id ? current().find((c) => c.id === id) : undefined
    // The open card stays selected: SVAR clearing it (a click on the board's background) puts
    // it back (DL-432).
    if (!card) return void nextTick(selectOpen)
    // Only the user's own choice is said, and opened (the open card selected for them isn't).
    if (card.task.number === props.openNumber) return
    announce(`${card.displayId} selected.`)
    if (props.opensOnSelect) emit('open', card.task.number)
  })
  selectOpen()
}

// The task opened another way (a link, Back, a reload) becomes the selected card (DL-432); the
// page calls it too when an opening is cancelled (Keep editing), the open task unchanged.
function selectOpen() {
  const card = current().find((c) => c.task.number === props.openNumber)
  if (card && card.id !== selectedId.value) board.value?.exec('select-card', { id: card.id })
}
watch(() => props.openNumber, selectOpen)
// The selected card kept in view as the board's width changes: the panel opening beside it
// narrows the board to its columns' minimum, which can scroll the card out of sight. Only on a
// width change, and only the board's own sideways scroller: the page is never scrolled.
let resized: ResizeObserver | undefined
let lastWidth = 0
onMounted(() => {
  resized = new ResizeObserver(([entry]) => {
    const width = entry?.contentRect.width ?? 0
    if (width === lastWidth) return
    lastWidth = width
    const card = selectedId.value ? cardElement(selectedId.value) : null
    const scroller = root.value?.querySelector<HTMLElement>('.wx-scroll')
    if (!card || !scroller) return
    const box = card.getBoundingClientRect()
    const view = scroller.getBoundingClientRect()
    if (box.right > view.right) scroller.scrollLeft += box.right - view.right
    else if (box.left < view.left) scroller.scrollLeft -= view.left - box.left
  })
  if (root.value) resized.observe(root.value)
})
onBeforeUnmount(() => resized?.disconnect())

// Crossing 80rem takes Open away (or brings it): focus on it goes to the selected card.
watch(
  () => props.opensOnSelect,
  async () => {
    await nextTick()
    // Nothing selected (focus was on a blocked Open): the heading, as the panel's fallback.
    if (document.activeElement === document.body && !focusSelected()) void focusHeading()
  },
)
/** Focus on the selected card, for the page's panel closing after its opener went: false without one. */
function focusSelected() {
  const card = selectedId.value ? cardElement(selectedId.value) : null
  card?.focus()
  return !!card
}
defineExpose({ focusSelected, selectOpen })

// SVAR names its region in English ("Kanban board"), from its locale, a value it never changes;
// the description is how to move a card without a drag (UI-SVR-4).
const region = () => root.value?.querySelector('.wx-kanban')
// The sentence is there for everyone now (Open is for readers too); its words follow the right.
function describeRegion() {
  region()?.setAttribute('aria-describedby', descriptionId)
}
onMounted(() => {
  region()?.setAttribute('aria-label', NAME)
  describeRegion()
})

/** Within the selected card's column: `to` the card it goes before or after there. */
function within(to: Card, where: 'before' | 'after') {
  const card = selected.value!
  const column = columnOf(card.status, card.id)
  const at = column.indexOf(to)
  const before = where === 'before' ? to.id : (column[at + 1]?.id ?? null)
  const body = where === 'before' ? { before_id: to.id } : { after_id: to.id }
  void place(card, card.status, body, before, 'move')
}

function moveAfter() {
  const card = selected.value!
  picked = (id) =>
    within(
      columnOf(card.status).find((c) => c.id === id)!,
      'after',
    )
  void picker.value?.open({
    title: `Move ${card.displayId} after…`,
    label: 'Place it after',
    options: columnOf(card.status, card.id).map((c) => ({
      value: c.id,
      label: `${c.displayId} ${c.task.title}`,
    })),
  })
}
let picked: (value: string) => void = () => {}

const moveActions = computed<MoveAction[]>(() => {
  const card = selected.value
  const column = card ? columnOf(card.status) : []
  const at = card ? column.indexOf(card) : -1
  const first = at <= 0 ? 'already first' : undefined
  const last = at === column.length - 1 ? 'already last' : undefined
  return [
    { label: 'Move to top', run: () => within(column[0]!, 'before'), blockedReason: first },
    { label: 'Move up', run: () => within(column[at - 1]!, 'before'), blockedReason: first },
    { label: 'Move down', run: () => within(column[at + 1]!, 'after'), blockedReason: last },
    { label: 'Move to bottom', run: () => within(column.at(-1)!, 'after'), blockedReason: last },
    {
      label: 'Move after…',
      run: moveAfter,
      blockedReason: column.length > 1 ? undefined : 'no other task in this column',
    },
  ]
})

// The board's columns, the current one listed too (DL-395). Another column: the server puts the
// card at the bottom of the order, so the column's end.
const statusOptions = BOARD_STATUSES.map((status) => ({
  value: status,
  label: TASK_STATUS[status].label,
}))
function changeStatus(status: TaskStatus) {
  void place(selected.value!, status, {}, null, 'status')
}

// The menus go when a reload after a 403 takes the right to move away: focus, if it was on them,
// goes to the failure (traps: the S2-C18 review), as the requirement tree's. The description
// follows the right too.
watch(
  () => props.movable,
  async (movable) => {
    await nextTick()
    describeRegion()
    if (!movable && document.activeElement === document.body) failureAlert.value?.focus()
  },
)

// No drag for those who may not move tasks: SVAR starts one on `pointerdown`, which this stops on
// its way down (a click still selects the card).
function blockDrag(event: PointerEvent) {
  if (!props.movable) event.stopPropagation()
}

// Focus goes back to the control the failed move came from; once the menus have gone, to the
// card, or to Open, which everyone keeps.
function returnFocus() {
  // The menus went with the right to move: the card, if it's still there, then Open.
  if (!props.movable) {
    const card = cardElement(originCard)
    if (card) return card.focus()
    return openButton.value?.focus()
  }
  if (origin === 'status') statusMenu.value?.focus()
  else if (origin === 'move') moveMenu.value?.focus()
  else {
    const card = cardElement(originCard)
    if (card) card.focus()
    else statusMenu.value?.focus()
  }
}
const dismiss = () => failure.dismiss(returnFocus)
</script>

<template>
  <div ref="root" class="flex flex-col gap-3" @pointerdown.capture="blockDrag">
    <!-- Deferred: the page's target renders in the same pass as the board. -->
    <Teleport v-if="hasActions" :to="actionsTo" :disabled="!actionsTo" defer>
      <div class="flex flex-wrap items-center justify-end gap-3">
        <span v-if="!selected" :id="reasonId" class="text-sm text-text-muted">{{ reason }}</span>
        <div class="flex flex-wrap items-center justify-end gap-3">
          <template v-if="movable">
            <StatusMenu
              ref="statusMenu"
              :name="selected?.displayId ?? ''"
              :status="selected?.status ?? ''"
              :options="statusOptions"
              :blocked-by="selected ? undefined : reasonId"
              :pending="pending"
              @change="(status) => changeStatus(status as TaskStatus)"
            />
            <MoveToMenu
              ref="moveMenu"
              :name="selected?.displayId ?? null"
              :actions="moveActions"
              :reason-shown-at="reasonId"
              :pending="pending"
            />
          </template>
          <Button
            v-if="!opensOnSelect"
            ref="openButton"
            variant="secondary"
            :blocked="!selected"
            :aria-describedby="selected ? undefined : reasonId"
            @click="emit('open', selected!.task.number)"
            >{{ selected ? `Open ${selected.displayId}` : 'Open' }}</Button
          >
        </div>
      </div>
    </Teleport>
    <p :id="descriptionId" class="m-0 text-sm text-text-muted">{{ description }}</p>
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
      :fallback-focus="() => moveMenu?.focus()"
      @chosen="(value: string) => picked(value)"
    />
    <Willow :fonts="false">
      <Kanban
        :cards="cards"
        :columns="columns"
        column-accessor="status"
        :card="cardShape"
        :card-content="cardContent"
        :card-css="cardCss"
        :readonly="false"
        :render="{ fixedColumnWidth: false }"
        :init="init"
      />
    </Willow>
  </div>
</template>
