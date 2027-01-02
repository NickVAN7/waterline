<script setup lang="ts">
// The requirement tree (DL-174): PrimeVue TreeTable over the project's ranked list (`items`,
// siblings in rank order, nested here by `parent_id`), every branch closed at first (DL-175).
// It has no drag: `MoveToMenu`, outside the widget, moves the selected row, and the server
// decides each move before the screen changes, so a refused one leaves the tree as the data is
// (UI-SVR-5, UI-SVR-6, DL-243). A refusal tells the page (TD-85): `stale` (the tree is out of
// date: reload it) or `refused` (a 403: reload what the user may do). A filtered tree (`filtered`,
// DL-351, DL-442) is a flat list of its matches in the tree's order, each with its parent path
// from the ancestors the API sends as context, with no Expand requirement and no move menu: a
// match's siblings may be hidden, so a polite note says why it's off. Cleared with a match
// selected, the whole tree shows it, selected and focused (DL-443).
// A requirement's ID opens it in the panel over the list as it is: the address keeps its filters.
import Column from 'primevue/column'
import TreeTable from 'primevue/treetable'
import { computed, nextTick, ref, watch } from 'vue'

import { ApiError, NETWORK_ERROR, api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { AWAITING_APPROVAL, requirementStatusBadge } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import { useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'

import Alert from './Alert.vue'
import Badge from './Badge.vue'
import Button from './Button.vue'
import Icon from './Icon.vue'
import MovePickerDialog from './MovePickerDialog.vue'
import MoveToMenu, { type MoveAction } from './MoveToMenu.vue'

type Item = components['schemas']['RequirementItem']
// `path`: a filtered match's ancestors, top first, each its ID and title.
type Node = { key: string; data: Item; children: Node[]; path?: { id: string; title: string }[] }
type Placement = components['schemas']['RequirementMove']

// `openNumber`: the requirement open in the side panel, whose row is marked (DL-324).
const props = defineProps<{
  projectKey: string
  items: Item[]
  movable: boolean
  openNumber?: number | null
  filtered?: boolean
  // The page's element (a selector) for Expand requirement and Move, on its filter line.
  actionsTo?: string
}>()
// The move menu, unless the tree is filtered.
const canMove = computed(() => props.movable && !props.filtered)
// `shown`: how many rows are drawn, those in closed branches left out (TD-161).
const emit = defineEmits<{ stale: []; refused: []; shown: [rows: number] }>()

const displayId = (item: Item) => `${props.projectKey}-RQ-${item.number}`
const describe = (item: Item) => `${displayId(item)} ${item.title}`

function nest(items: Item[]): Node[] {
  const nodes = new Map(items.map((item) => [item.id, { key: item.id, data: item, children: [] }]))
  const top: Node[] = []
  for (const node of nodes.values()) {
    // A parent past the 2,000-row cap (DL-159) isn't in the list: its child shows at the top.
    const parent = node.data.parent_id ? nodes.get(node.data.parent_id) : undefined
    ;(parent ? parent.children : top).push(node)
  }
  return top
}

// The matches only, in the tree's order, each with its parent path (DL-442). An ancestor renamed in
// the side panel shows in the paths on the next load.
function flatten(items: Item[]): Node[] {
  const byId = new Map(items.map((item) => [item.id, item]))
  return everyNode(nest(items))
    .filter((node) => !node.data.context)
    .map((node) => {
      const path: { id: string; title: string }[] = []
      for (let up = byId.get(node.data.parent_id ?? ''); up; up = byId.get(up.parent_id ?? ''))
        path.unshift({ id: displayId(up), title: up.title })
      return { ...node, children: [], path }
    })
}

// Built once per load; a move splices these same node objects, so only the moved rows redraw
// (the spike: 0.06 s at the cap, against 0.92 s rebuilding every node).
const nodes = ref<Node[]>([])
const pending = ref(false)
const {
  message: failure,
  count: failures,
  alert: failureAlert,
  said,
  show,
  dismiss: dismissAlert,
  reference: failureReference,
} = useActionFailure()
const moveMenu = ref<InstanceType<typeof MoveToMenu>>()
const picker = ref<InstanceType<typeof MovePickerDialog>>()
const root = ref<HTMLElement>()
const expandedKeys = ref<Record<string, boolean>>({})
let wasFiltered = false
// The `?open=` requirement is revealed on the first load only; a filtered first load spends it.
let openRevealed = false
// Set by the page when Clear runs: the next unfiltered load moves focus to the match kept selected.
// Any other way back to unfiltered (Remove, Back) reveals and selects it, focus left alone.
let focusOnClear = false
const selectionKeys = ref<Record<string, boolean>>({})
// The row focus is on: only its ID link is in the Tab order, so Tab leaves the tree after one
// link, not one per row (DL-266).
const focusedKey = ref<string | null>(null)
function onFocusin(event: FocusEvent) {
  const link = (event.target as HTMLElement)
    .closest('tr')
    ?.querySelector<HTMLElement>('[data-requirement-row]')
  if (link) focusedKey.value = link.dataset.requirementRow!
}
// A reload keeps the failure that caused it: the message says what happened.
// Back to unfiltered, every branch is closed again, as the tree first loads (DL-175), except the
// way to the match that was selected, which stays selected and takes focus (DL-443). A reload of
// the same view keeps them as they are.
watch(
  () => props.items,
  (items) => {
    const cleared = !props.filtered && wasFiltered
    const kept = cleared ? Object.keys(selectionKeys.value)[0] : undefined
    nodes.value = props.filtered ? flatten(items) : nest(items)
    selectionKeys.value = {}
    if (cleared) expandedKeys.value = {}
    wasFiltered = !!props.filtered
    const focusing = cleared && focusOnClear
    if (!props.filtered) focusOnClear = false
    if (!openRevealed) {
      openRevealed = true
      const opened = props.filtered
        ? undefined
        : everyNode(nodes.value).find((n) => n.data.number === props.openNumber)
      if (opened) void reveal(opened, () => false)
    }
    const found = kept ? locate(nodes.value, kept) : null
    if (!found) return
    selectionKeys.value = { [kept!]: true }
    // Focus moves only after Clear, and only from where Clear left it (the filter bar), never from
    // where the user went while the whole tree loaded.
    void reveal(found[0][found[1]]!, () => {
      const active = document.activeElement
      return (
        focusing &&
        (!active || active === document.body || !!active.closest('[aria-label=Filters]'))
      )
    })
  },
  { immediate: true },
)

function locate(siblings: Node[], key: string): [Node[], number] | null {
  const index = siblings.findIndex((node) => node.key === key)
  if (index >= 0) return [siblings, index]
  for (const node of siblings) {
    const found = locate(node.children, key)
    if (found) return found
  }
  return null
}

function everyNode(list: Node[]): Node[] {
  return list.flatMap((node) => [node, ...everyNode(node.children)])
}

/** A requirement changed elsewhere (the side panel): its row shows it, through the node's own
 * reactive data, so only that row redraws (the page's list is a shallow ref). */
function update(changed: Pick<Item, 'id'> & Partial<Item>) {
  const found = locate(nodes.value, changed.id)
  if (found) Object.assign(found[0][found[1]]!.data, changed)
}
defineExpose({ update, clearing: () => (focusOnClear = true) })

const selected = computed(() => {
  const key = Object.keys(selectionKeys.value)[0]
  return key ? locate(nodes.value, key) : null
})

// A selection ended by a reload, a filter, or a move takes Expand requirement and Move with it:
// focus on one of them goes to the tree (UI-FRM-14). Runs before they leave the DOM.
const actionsGroup = ref<HTMLElement>()
watch(selected, async (now) => {
  if (now || !actionsGroup.value?.contains(document.activeElement)) return
  await nextTick()
  root.value?.querySelector<HTMLElement>('[role=region]')?.focus()
})

// A 404, 409, or 422 means the tree on screen is out of date (the requirement, its neighbor, or
// its new parent moved or went, DL-453); the 422's own message is the generic "The request is
// invalid." (UI-FBK-3). The page reloads the tree.
const STALE = "This requirement's place had changed, so the tree has been reloaded."
const MESSAGES: Record<number, string> = {
  403: "You don't have permission to move this requirement.",
  404: STALE,
  409: STALE,
  422: STALE,
}
function messageFor(error: ApiError) {
  if (MESSAGES[error.status]) return MESSAGES[error.status]!
  if (error.code === NETWORK_ERROR) {
    return "Couldn't move the requirement. Check your connection and try again."
  }
  return "Couldn't move the requirement. Try again in a moment."
}

// The nearest sibling in a direction, or -1: a row shown at the top because its parent is past
// the cap (DL-159) has another parent, so a move steps over it.
function neighborOf(siblings: Node[], index: number, by: -1 | 1) {
  let at = index + by
  while (siblings[at] && siblings[at]!.data.parent_id !== siblings[index]!.data.parent_id) at += by
  return siblings[at] ? at : -1
}

// The farthest sibling in a direction (the first or the last), or -1 when there's none.
function edgeOf(siblings: Node[], index: number, by: -1 | 1) {
  let edge = -1
  for (let at = neighborOf(siblings, index, by); at >= 0; at = neighborOf(siblings, at, by)) {
    edge = at
  }
  return edge
}

// The node's real siblings: those under the same parent, itself left out.
const siblingsOf = (siblings: Node[], node: Node) =>
  siblings.filter((other) => other !== node && other.data.parent_id === node.data.parent_id)

/** Sends the move, with where the tree shows the node now (`seen`, DL-453); once the server
 * agrees, `place` puts the node, taken out of its list, back. */
async function send(node: Node, move: Omit<Placement, 'seen'>, place: (node: Node) => void) {
  // shortcut: a sibling past the 2,000-row cap isn't seen, so its neighbor's move is refused as
  // out of date; upgrade if a project reaches the cap.
  const [list, at] = locate(nodes.value, node.key)!
  const after = list[neighborOf(list, at, -1)]?.data.id ?? null
  const body: Placement = { ...move, seen: { parent_id: node.data.parent_id, after_id: after } }
  pending.value = true
  try {
    await api(
      client.POST('/api/projects/{key}/requirements/{number}/move', {
        params: { path: { key: props.projectKey, number: node.data.number } },
        body,
      }),
    )
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    void show(messageFor(error), error)
    if (error.status === 403) emit('refused')
    else if ([404, 409, 422].includes(error.status)) emit('stale')
    return
  } finally {
    pending.value = false
  }
  failure.value = ''
  const [siblings, index] = locate(nodes.value, node.key)!
  siblings.splice(index, 1)
  place(node)
  await reveal(node)
}

// Opens the moved row's branches, then puts focus on it: the menu that moved it sits outside the
// widget. `mayFocus` says, once the row is drawn, whether focus is still the reveal's to move.
async function reveal(node: Node, mayFocus = () => true) {
  const ancestors: Record<string, boolean> = {}
  for (let id = node.data.parent_id; id;) {
    ancestors[id] = true
    const found = locate(nodes.value, id)
    id = found ? found[0][found[1]]!.data.parent_id : null
  }
  expandedKeys.value = { ...expandedKeys.value, ...ancestors }
  await nextTick()
  if (!mayFocus()) return
  root.value
    ?.querySelector<HTMLElement>(`[data-requirement-row="${node.key}"]`)
    ?.closest('tr')
    ?.focus()
}

function step(by: -1 | 1) {
  const [siblings, index] = selected.value!
  const node = siblings[index]!
  const neighbor = siblings[neighborOf(siblings, index, by)]!
  const body = by < 0 ? { before_id: neighbor.data.id } : { after_id: neighbor.data.id }
  return send(node, { parent_id: node.data.parent_id, ...body }, (moved) => {
    const at = siblings.indexOf(neighbor)
    siblings.splice(by < 0 ? at : at + 1, 0, moved)
  })
}

function toEdge(by: -1 | 1) {
  const [siblings, index] = selected.value!
  const node = siblings[index]!
  const edge = siblings[edgeOf(siblings, index, by)]!
  // To the top, before the first sibling; to the bottom, no neighbor: the server puts it last.
  const body = by < 0 ? { before_id: edge.data.id } : {}
  return send(node, { parent_id: node.data.parent_id, ...body }, (moved) => {
    const at = siblings.indexOf(edge)
    siblings.splice(by < 0 ? at : at + 1, 0, moved)
  })
}

let picked: (value: string) => void = () => {}

function moveAfter() {
  const [siblings, index] = selected.value!
  const node = siblings[index]!
  picked = (id) => {
    const after = siblings.find((other) => other.key === id)!
    void send(node, { parent_id: node.data.parent_id, after_id: id }, (moved) => {
      siblings.splice(siblings.indexOf(after) + 1, 0, moved)
    })
  }
  void picker.value?.open({
    title: `Move ${displayId(node.data)} after…`,
    label: 'Place it after',
    options: siblingsOf(siblings, node).map((other) => ({
      value: other.key,
      label: describe(other.data),
    })),
  })
}

const TOP_LEVEL = ''

// Where Move to… may put it: not its own branch (the server refuses a cycle all the same,
// design-doc §6), nor where it already is, which is Move to bottom.
function placesFor(node: Node) {
  const own = new Set(everyNode([node]).map((n) => n.key))
  return [
    ...(node.data.parent_id ? [{ value: TOP_LEVEL, label: 'Top level (no parent)' }] : []),
    ...everyNode(nodes.value)
      .filter((other) => !own.has(other.key) && other.key !== node.data.parent_id)
      .map((other) => ({ value: other.key, label: describe(other.data) })),
  ]
}

function moveTo() {
  const [siblings, index] = selected.value!
  const node = siblings[index]!
  picked = (value) => {
    const parentId = value === TOP_LEVEL ? null : value
    void send(node, { parent_id: parentId }, (moved) => {
      moved.data = { ...moved.data, parent_id: parentId }
      const parent = parentId ? locate(nodes.value, parentId) : null
      ;(parent ? parent[0][parent[1]]!.children : nodes.value).push(moved)
    })
  }
  void picker.value?.open({
    title: `Move ${displayId(node.data)} to…`,
    label: 'New parent',
    options: placesFor(node),
  })
}

const actions = computed<MoveAction[]>(() => {
  const [siblings, index] = selected.value ?? [[], 0]
  const node = siblings[index]
  // Only a row with a parent can sit at the top level: its parent is past the cap.
  const orphan = Boolean(node?.data.parent_id) && siblings === nodes.value
  const reason = (by: -1 | 1, edge: string) =>
    neighborOf(siblings, index, by) >= 0 ? undefined : orphan ? "its parent isn't shown" : edge
  return [
    { label: 'Move to top', run: () => toEdge(-1), blockedReason: reason(-1, 'already first') },
    { label: 'Move up', run: () => step(-1), blockedReason: reason(-1, 'already first') },
    { label: 'Move down', run: () => step(1), blockedReason: reason(1, 'already last') },
    { label: 'Move to bottom', run: () => toEdge(1), blockedReason: reason(1, 'already last') },
    {
      label: 'Move after…',
      run: moveAfter,
      blockedReason:
        node && siblingsOf(siblings, node).length > 0
          ? undefined
          : orphan
            ? "its parent isn't shown"
            : 'no other requirement at this level',
    },
    {
      label: 'Move to…',
      run: moveTo,
      blockedReason: node && placesFor(node).length === 0 ? 'nowhere else to put it' : undefined,
    },
  ]
})

// The menu goes when a reload after a 403 takes the right to move away: the failure stays, and
// focus, if it was on the menu, goes to it.
watch(
  () => props.movable,
  async (movable) => {
    if (movable || props.filtered) return
    await nextTick()
    if (document.activeElement === document.body) failureAlert.value?.focus()
  },
)

// Back to Move, or to the page's heading once it's gone.
const focusMove = () => (moveMenu.value ? moveMenu.value.focus() : void focusHeading())
const dismiss = () => dismissAlert(focusMove)

// Expand requirement (DL-271, DL-272): the selected requirement's first level at once, as its
// arrow opens it, then its deeper branches level by level in tree order, a batch per frame, until
// the next would show more than EXPAND_LIMIT rows under it. TreeTable redraws every visible row
// each frame (TD-89), so the limit, not the batch, keeps a frame short.
const EXPAND_BATCH = 25
const EXPAND_LIMIT = 500
const expanding = ref(false)
const { said: expandNote, announce, quiet: clearNote } = useAnnouncer()
// The note is about the requirement selected: another selection, or a reload (which clears the
// selection), makes it stale.
watch(selectionKeys, clearNote)

// Left out, not blocked, for one with nothing under it: its row has no arrow either.
const expandable = computed(() => {
  const [siblings, index] = selected.value ?? [[], 0]
  return Boolean(siblings[index]?.children.length)
})

// The rows shown under a node, given which branches are open.
function shownUnder(node: Node, open: Record<string, boolean>): number {
  if (!open[node.key]) return 0
  return node.children.reduce((sum, child) => sum + 1 + shownUnder(child, open), 0)
}

watch(
  () => nodes.value.reduce((sum, node) => sum + 1 + shownUnder(node, expandedKeys.value), 0),
  (rows) => emit('shown', rows),
  { immediate: true },
)

// The branches to open below `node`, and whether the limit left any closed. Rows already open
// count toward the limit (DL-272).
function planExpand(node: Node) {
  const open: Record<string, boolean> = { ...expandedKeys.value, [node.key]: true }
  let shown = shownUnder(node, open)
  const branches: Node[] = []
  for (let level = node.children; level.length; level = level.flatMap((n) => n.children)) {
    for (const branch of level) {
      if (!branch.children.length || open[branch.key]) continue
      open[branch.key] = true
      const adds = shownUnder(branch, open)
      if (shown + adds > EXPAND_LIMIT) return { branches, stopped: true }
      shown += adds
      branches.push(branch)
    }
  }
  return { branches, stopped: false }
}

async function expandRequirement() {
  const node = selected.value![0][selected.value![1]]!
  expanding.value = true
  clearNote()
  const { branches, stopped } = planExpand(node)
  const open = (list: Node[]) => Object.fromEntries(list.map((n) => [n.key, true]))
  expandedKeys.value = { ...expandedKeys.value, [node.key]: true }
  for (let at = 0; at < branches.length; at += EXPAND_BATCH) {
    await new Promise(requestAnimationFrame)
    expandedKeys.value = { ...expandedKeys.value, ...open(branches.slice(at, at + EXPAND_BATCH)) }
  }
  expanding.value = false
  // Not if another selection, or a reload, came while it ran: the note would be about a row no
  // longer selected.
  if (selected.value?.[0][selected.value[1]] !== node) return
  const id = displayId(node.data)
  const count = shownUnder(node, expandedKeys.value)
  // Focus stays on the button, so the outcome is said either way (TD-94).
  const text = stopped
    ? `Deeper rows under ${id} stay closed: open them with their arrows or the Right arrow key.`
    : count === 1
      ? `Opened 1 row under ${id}.`
      : `Opened all ${count} rows under ${id}.`
  announce(text)
}

// Right on a closed row only opens it (WAI treegrid): TreeTable also moves focus to the next row.
function onKeydown(event: KeyboardEvent) {
  const row = (event.target as HTMLElement).closest('tr[aria-expanded="false"]')
  if (event.code !== 'ArrowRight' || !row) return
  event.preventDefault()
  event.stopPropagation()
  row.querySelector<HTMLElement>('[data-pc-section="nodetogglebutton"]')?.click()
}

// The table's name lands on the outer `div` unless set on the table itself, and the expand
// button (`tabindex="-1"`; the row carries `aria-expanded`) leaves the accessibility tree.
// TreeTable's own container scrolls a tree wider than its room (beside the split pane, its
// badges kept whole): a named region in the Tab order, so the keyboard can scroll it, and
// `relative` as every table's scroll region is (UI-TBL-1, UI-SHL-7).
const tablePt = {
  table: { 'aria-label': 'Requirements' },
  tableContainer: { role: 'region', 'aria-label': 'Requirements', tabindex: 0, class: 'relative' },
}
// It keeps its 24px (UI-TOK-6): a long title in a narrow cell would otherwise shrink it, and
// shift that row's title out of line with the rest.
const columnPt = { nodeToggleButton: { 'aria-hidden': 'true', class: 'shrink-0' } }
// A selected row also gets the leading bar, not color alone (UI-TOK-9), on its first cell: the
// table's borders are separate, where a `tr`'s border isn't drawn. Only the selected row has one,
// since forced colors would draw a transparent border. The row open in the side panel has the
// selected background, its title bold and an "Open" label by its ID (DL-324), so not color alone.
const rowPt = {
  row: ({ context, props: row }: { context: { selected: boolean }; props: { node: Node } }) => ({
    class: [
      ...(context.selected ? ['*:first:border-l-3', '*:first:border-accent'] : []),
      ...(row.node.data.number === props.openNumber ? ['bg-selected'] : []),
    ],
  }),
}
// Beside the panel, Title takes the spare width and the other columns only what they hold (TD-159);
// with the whole page, 55% and 15% each, so the others aren't pushed to the far right. Switched in
// CSS: a changed `pt` redraws every row, and focus is lost as the panel closes.
const TITLE = 'w-11/20 group-data-[beside]/tree:w-full'
const NARROW = 'w-3/20 whitespace-nowrap group-data-[beside]/tree:w-px'
const titlePt = { headerCell: { scope: 'col', class: TITLE }, bodyCell: { class: TITLE } }
const headerPt = { headerCell: { scope: 'col', class: NARROW }, bodyCell: { class: NARROW } }
</script>

<template>
  <div ref="root" class="group/tree flex flex-col gap-3" :data-beside="openNumber ? '' : undefined">
    <!-- Right-aligned over the table; Expand and Move only once a requirement is selected. With
         nothing to show it cancels its own gap. -->
    <div
      :class="[
        'flex flex-wrap items-center justify-end gap-3',
        expandNote || (movable && filtered) ? '' : '-mb-3',
      ]"
    >
      <p v-if="movable && filtered" class="m-0 text-sm text-text-muted" role="status">
        Moving is off while the tree is filtered: clear the filters to move requirements.
      </p>
      <!-- In the controls row: an empty item here adds no gap above the tree. -->
      <p class="m-0 text-sm" aria-live="polite">{{ expandNote }}</p>
      <p class="sr-only" aria-live="polite">{{ said }}</p>
      <!-- Deferred: the page's target renders in the same pass as the tree. -->
      <Teleport v-if="selected && !filtered" :to="actionsTo" :disabled="!actionsTo" defer>
        <!-- Together: they part only below their own width (320px, UI-SHL-7). -->
        <div ref="actionsGroup" class="flex flex-wrap items-center justify-end gap-3">
          <Button
            v-if="expandable"
            variant="secondary"
            :pending="expanding"
            pending-label="Expanding…"
            @click="expandRequirement"
            >Expand requirement</Button
          >
          <MoveToMenu
            v-if="canMove"
            ref="moveMenu"
            :name="displayId(selected[0][selected[1]]!.data)"
            :actions="actions"
            :pending="pending"
          />
        </div>
      </Teleport>
    </div>
    <Alert
      v-if="failure"
      ref="failureAlert"
      :key="failures"
      :reference="failureReference"
      live
      dismissible
      @dismiss="dismiss"
      >{{ failure }}</Alert
    >
    <MovePickerDialog
      ref="picker"
      :fallback-focus="focusMove"
      @chosen="(value: string) => picked(value)"
    />
    <TreeTable
      v-model:expanded-keys="expandedKeys"
      v-model:selection-keys="selectionKeys"
      :value="nodes"
      selection-mode="single"
      :pt="{ ...tablePt, ...rowPt }"
      @keydown.capture="onKeydown"
      @focusin="onFocusin"
    >
      <Column field="title" header="Title" expander :pt="{ ...columnPt, ...titlePt }">
        <template #body="{ node }">
          <span v-memo="[node.data.title, node.data.number === openNumber, node.path]"
            ><span
              :class="{
                'font-semibold': node.data.number === openNumber,
                'font-medium': node.path && node.data.number !== openNumber,
              }"
              >{{ node.data.title }}</span
            ><!-- A filtered match's parent path, under its title (DL-442), set apart from the row's
                 own ID and title (DL-443): a lead-in word, the meta size, muted, under a title in
                 medium weight. -->
            <span v-if="node.path?.length" class="mt-0.5 block text-xs text-text-muted"
              >{{ ' ' }}Under
              <template v-for="(ancestor, at) in node.path" :key="at"
                ><span v-if="at" aria-hidden="true"> › </span
                ><span v-if="at" class="sr-only">, then </span
                ><span class="font-mono">{{ ancestor.id }}</span> {{ ancestor.title }}</template
              ></span
            ></span
          >
        </template>
      </Column>
      <Column header="ID" :pt="headerPt">
        <template #body="{ node }">
          <!-- The ID opens the requirement, in the list's side panel (`?open=RQ-7`, UI-SHL-11); a
               click elsewhere on the row selects it (DL-264), and only the focused row's link is a
               Tab stop (DL-266). The
               cells are memoized: TreeTable redraws every row on each expand frame, and a
               component with slot content would re-render each time (DL-253's pass mark). -->
          <span
            v-memo="[node.data.number, focusedKey === node.key, node.data.number === openNumber]"
            class="inline-flex flex-wrap items-center gap-x-2"
          >
            <RouterLink
              :to="{ query: { ...$route.query, open: `RQ-${node.data.number}` } }"
              :data-requirement-row="node.key"
              :aria-current="node.data.number === openNumber ? 'true' : undefined"
              :tabindex="focusedKey === node.key ? undefined : -1"
              class="inline-flex min-h-(--target-min) items-center font-mono whitespace-nowrap"
              >{{ displayId(node.data) }}</RouterLink
            >
            <span
              v-if="node.data.number === openNumber"
              class="inline-flex items-center gap-1 text-sm text-text-muted"
              ><Icon name="panel" />Open</span
            >
          </span>
        </template>
      </Column>
      <Column header="Status" :pt="headerPt">
        <template #body="{ node }">
          <!-- The status badge (DL-148, DL-252), and "Awaiting approval" under it while a request
               is pending (Q12b), memoized as the ID cell is. Each badge stays whole, never broken
               over lines beside the pane: the tree scrolls instead. Only here: a badge elsewhere
               (a long restriction) has to wrap to fit 320px. -->
          <span
            v-memo="[
              node.data.status,
              node.data.approved_revision_id,
              node.data.current_revision_id,
              node.data.awaiting_approval,
            ]"
            class="inline-flex flex-wrap items-center gap-2"
          >
            <Badge
              class="whitespace-nowrap"
              :tone="requirementStatusBadge(node.data).tone"
              :icon="requirementStatusBadge(node.data).icon"
              >{{ requirementStatusBadge(node.data).label }}</Badge
            >
            <Badge
              v-if="node.data.awaiting_approval"
              class="whitespace-nowrap"
              :tone="AWAITING_APPROVAL.tone"
              :icon="AWAITING_APPROVAL.icon"
              >{{ AWAITING_APPROVAL.label }}</Badge
            >
          </span>
        </template>
      </Column>
      <Column header="Tasks" :pt="headerPt">
        <template #body="{ node }">
          <!-- Coverage (design-doc §6, DL-440): done of its live tasks, cancelled ones left out;
               a dash, read as "None", when it has none. Text only. -->
          <span v-memo="[node.data.task_count, node.data.tasks_done]" class="whitespace-nowrap">
            <template v-if="node.data.task_count"
              >{{ node.data.tasks_done }} of {{ node.data.task_count
              }}<span class="sr-only"> done</span></template
            >
            <template v-else
              ><span aria-hidden="true">–</span><span class="sr-only">None</span></template
            >
          </span>
        </template>
      </Column>
    </TreeTable>
  </div>
</template>
