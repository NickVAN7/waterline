<script setup lang="ts">
// The task board (DL-64, UI-SVR-1 to 7): SVAR Kanban, the only place it's used, over the project's
// tasks in rank order (`tasks`), one column per board status (DL-346). The server decides every
// move: a drag is held (`api.intercept`) until the server agrees, then applied through `api.exec`,
// so a refused one leaves the board as the data is (UI-SVR-5). The non-drag way is ours, outside
// the widget (UI-SVR-6): Enter or Space selects a card, then **Open** opens it (`open`, its number;
// DL-431); the single-pointer alternative to a drag is the panel's Change status (S4-C18).
// SVAR's `readonly` would stop selecting as well, so it's never set: for those who may not move
// tasks the wrapper refuses every move itself and stops a drag before SVAR sees it. SVAR shows no
// selection, so the card gets our selected look, the choice is announced, and the card's name says it (UI-SVR-4). A refusal tells the page,
// as the requirement tree's does (TD-85): `stale` (reload the board) or `refused` (a 403: reload
// what the user may do).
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
  watch,
} from 'vue'

import { ApiError, NETWORK_ERROR, api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { BOARD_STATUSES, PRIORITY_BADGE, SEVERITY, TASK_STATUS } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { useActionFailure } from '@/composables/useActionFailure'

import Alert from './Alert.vue'
import Button from './Button.vue'
import TaskCard from './TaskCard.vue'

type TaskItem = components['schemas']['TaskItem']
type TaskStatus = components['schemas']['TaskStatus']
type Placement = components['schemas']['TaskMove']
type Card = {
  id: string
  status: TaskStatus
  label: string
  displayId: string
  phase: string | null
  task: TaskItem
}
// SVAR's own move: `before` the card it lands before in the column, none for the column's end.
type MoveCard = { id: string; column?: TaskStatus; before?: string | null; ours?: boolean }

const props = defineProps<{
  projectKey: string
  tasks: TaskItem[]
  movable: boolean
  /** Phase names by ID, for the cards; a phase not in it shows nothing. */
  phaseNames?: Record<string, string>
  /** The task open in the side panel, whose card is marked, as the backlog's row (DL-324), and
   * selected: the selected card is the open one (DL-432). */
  openNumber?: number | null
  /** Selecting a card opens it (`open`), with no Open button: at split widths (DL-432). */
  opensOnSelect?: boolean
  /** Where the toolbar goes (the page's filter bar line, DL-433); in place without one. */
  actionsTo?: string
}>()
const emit = defineEmits<{ stale: []; refused: []; open: [number: number] }>()

// Open is the toolbar's only control, and only once a card is selected, with no hint before.
const hasActions = computed(() => !props.opensOnSelect)
const description = computed(() =>
  props.opensOnSelect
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
    `${priority.label} priority`,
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
    phase: (task.phase_id && props.phaseNames?.[task.phase_id]) || null,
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

const board = shallowRef<KanbanInstanceApi>()
const root = ref<HTMLElement>()
const selectedId = ref<string | null>(null)
const failure = useActionFailure()
const failureAlert = failure.alert
const { said: announcement, announce } = useAnnouncer()
const descriptionId = useId()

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
// to the failure.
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
  // DL-456's 409: the board the move was made on was out of date (DL-453's words).
  if (error.status === 409) {
    return 'The list changed since you loaded it. It now shows the latest; move the task again if you still need to.'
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

// The card a move came from, for focus when its failure is dismissed (UI-FBK-13).
let originCard = ''

/** Asks the server, with where the board shows the card now (its column's neighbors and the
 * column, `seen`, DL-456); once it agrees, the board moves the card (`before` in SVAR's terms). */
async function place(
  card: Card,
  status: TaskStatus,
  body: Omit<Placement, 'seen'>,
  before: string | null,
) {
  originCard = card.id
  const column = columnOf(card.status)
  const at = column.findIndex((c) => c.id === card.id)
  const seen = {
    after_id: column[at - 1]?.id ?? null,
    before_id: column[at + 1]?.id ?? null,
    status: card.status,
  }
  let moved: components['schemas']['TaskRead']
  try {
    moved = await api(
      client.POST('/api/projects/{key}/tasks/{number}/move', {
        params: { path: { key: props.projectKey, number: card.task.number } },
        body: status === card.status ? { ...body, seen } : { ...body, status, seen },
      }),
    )
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403) emit('refused')
    else if ([404, 409, 422].includes(error.status)) emit('stale')
    void failure.show(messageFor(error, card, status), error)
    return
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
  void place(card, status, body, before)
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
// the description says how to open a card (R18.6).
const region = () => root.value?.querySelector('.wx-kanban')
// The sentence is there for everyone (Open is for readers too); its words follow `opensOnSelect`.
function describeRegion() {
  region()?.setAttribute('aria-describedby', descriptionId)
}
onMounted(() => {
  region()?.setAttribute('aria-label', NAME)
  describeRegion()
})

// No drag for those who may not move tasks: SVAR starts one on `pointerdown`, which this stops on
// its way down (a click still selects the card).
function blockDrag(event: PointerEvent) {
  if (!props.movable) event.stopPropagation()
}

// Focus goes back to the card the failed move came from.
// The card, or the page's h1 when a reload took it (UI-FBK-13: focus never left on nothing).
const dismiss = () =>
  failure.dismiss(() => {
    const card = cardElement(originCard)
    if (card) card.focus()
    else void focusHeading()
  })
</script>

<template>
  <div ref="root" class="flex flex-col gap-3" @pointerdown.capture="blockDrag">
    <!-- Deferred: the page's target renders in the same pass as the board. -->
    <Teleport v-if="hasActions" :to="actionsTo" :disabled="!actionsTo" defer>
      <Button v-if="selected" variant="secondary" @click="emit('open', selected.task.number)"
        >Open {{ selected.displayId }}</Button
      >
    </Teleport>
    <p :id="descriptionId" class="sr-only">{{ description }}</p>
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
