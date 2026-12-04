<script lang="ts">
// Typing settles before the list reloads (as UI-FRM-9's checks).
export const SEARCH_DELAY_MS = 300
/** Past this many options a filter's popover gets a find field and lists the matches. */
export const FIND_AT = 10
/** The matches a find field lists, besides the values chosen. */
export const FIND_SHOWN = 20
</script>

<script setup lang="ts">
// A list's filter bar (DL-419, UI-TBL-10): a search field (`q`, where the list takes one, DL-441),
// an Add filter menu of the list's
// declared filters, a chip per filter in use (its button opens a popover with the operator and
// the values; a named remove button), Clear while a search or a filter is set, and the list's
// toggle last ("Show deactivated"; not a chip, since it widens the list; Clear leaves it alone,
// DL-420). One type size throughout, the form fields' (`--text-base`). It holds no state of its
// own beyond the typing and a filter just added: the URL does (`useListQuery`), so the host passes the
// current values and applies the `change` it emits (`query.filtered`). A filter is "any of"
// (`name`) or "none of" (`name__not`) its options; one whose value may be unset (a person, a
// reference) is also "is empty" (`name__is_null`), since the API applies an any-of and an
// is-empty together (DL-428). A person filter lists Me and the people chosen, and adds more
// through `PersonPicker` (its `search`); a long list of options gets a find field. A yes-or-no
// filter (`boolean`) picks one of its two options with no operator, and a filter the API takes
// only as "any of" (`anyOnly`) has none either (DL-441). Other types join with their first lists
// (DL-419).
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import Popover from 'primevue/popover'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'

import Icon from './Icon.vue'
import PersonPicker, { type Person, type PersonPage } from './PersonPicker.vue'

export type EnumFilter = {
  /** The parameter's name; "none of" is `<name>__not`, "is empty" `<name>__is_null`. */
  name: string
  label: string
  /** Every value, or for a person filter Me and the people chosen, named. */
  options: { value: string; label: string }[]
  /** Offers "Is empty" (DL-428). */
  empty?: boolean
  /** What a value no option names reads as: "Unknown" unless the host is still loading them. */
  unknown?: string
  /** A person filter's search, for its picker (the people the list may name). */
  search?: (q: string, offset: number) => Promise<PersonPage>
  /** Yes or no: its two options as radio buttons, one value, no operator. */
  boolean?: boolean
  /** "Any of" only: no operator. */
  anyOnly?: boolean
}
export type FilterChanges = Record<string, string | string[]>

const props = defineProps<{
  /** The search field's label ("Search people"); no search field without one. */
  searchLabel?: string
  search?: string
  filters?: EnumFilter[]
  /** The repeated filters' values, by parameter (`role`, `role__not`; `['true']` for
   * `<name>__is_null`). */
  values?: Record<string, string[]>
  /** The list's toggle, for those who may use it (its parameter is `'true'` when on). */
  toggle?: { name: string; label: string; checked: boolean }
}>()
const emit = defineEmits<{ change: [changes: FilterChanges] }>()

const id = useId()
const searchInput = ref<HTMLInputElement>()
const addButton = ref<HTMLButtonElement>()
const addMenu = ref<InstanceType<typeof Menu>>()
const adding = ref(false)
const popover = ref<InstanceType<typeof Popover>>()
const chipButtons = ref<Record<string, HTMLButtonElement | null>>({})

// --- Search ---------------------------------------------------------------------------------

const typed = ref(props.search ?? '')
// The URL echoes what the bar sent a moment later; only an outside change (Back, a link, Clear)
// rewrites the field, so a keystroke typed meanwhile is never lost.
let sent = props.search ?? ''
watch(
  () => props.search,
  (search = '') => {
    if (search !== sent) typed.value = sent = search
  },
)
let timer: ReturnType<typeof setTimeout> | undefined
function onSearch() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const q = typed.value.trim()
    // Typed and undone: nothing changed, so the list keeps its page.
    if (q === sent) return
    sent = q
    emit('change', { q })
  }, SEARCH_DELAY_MS)
}
onBeforeUnmount(() => clearTimeout(timer))

// --- Chips ----------------------------------------------------------------------------------

const values = computed(() => props.values ?? {})
const filters = computed(() => props.filters ?? [])
const anyOf = (filter: EnumFilter) => values.value[filter.name] ?? []
const noneOf = (filter: EnumFilter) => values.value[`${filter.name}__not`] ?? []
const isEmpty = (filter: EnumFilter) =>
  !!filter.empty && (values.value[`${filter.name}__is_null`] ?? []).includes('true')
const inUse = (filter: EnumFilter) =>
  isEmpty(filter) || anyOf(filter).length + noneOf(filter).length > 0
// A filter's parameters all cleared, for remove and Clear.
function cleared(filter: EnumFilter): FilterChanges {
  return {
    [filter.name]: [],
    ...(filter.boolean || filter.anyOnly ? {} : { [`${filter.name}__not`]: [] }),
    ...(filter.empty ? { [`${filter.name}__is_null`]: '' } : {}),
  }
}

// A filter picked from Add filter is a chip before it has a value; it goes if none is chosen.
const added = ref('')
const editing = ref<EnumFilter>()
// A chip being edited stays while its popover is open, even with its last value unticked: it goes
// on close, as a filter just added does (focus then moves to Add filter).
const chips = computed(() =>
  filters.value.filter((f) => inUse(f) || f.name === added.value || f.name === editing.value?.name),
)
const addable = computed(() => filters.value.filter((f) => !chips.value.includes(f)))

// A person picked here is named before the host has looked them up; a value no option names (a
// workstream deleted since the link was made) is "Unknown", never its id.
const picked = ref<Record<string, string>>({})
const labelOf = (filter: EnumFilter, value: string) =>
  filter.options.find((o) => o.value === value)?.label ??
  picked.value[value] ??
  filter.unknown ??
  'Unknown'

function chipText(filter: EnumFilter) {
  if (isEmpty(filter)) return `${filter.label}: is empty`
  const none = noneOf(filter).length > 0
  const chosen = none ? noneOf(filter) : anyOf(filter)
  const labels = chosen.map((v) => labelOf(filter, v))
  if (!labels.length) return filter.label
  return `${filter.label}: ${none ? 'not ' : ''}${labels.join(', ')}`
}

const addItems = computed<MenuItem[]>(() =>
  addable.value.map((filter) => ({
    label: filter.label,
    command: () => void startFilter(filter),
  })),
)
function toggleAdd(event: Event) {
  addMenu.value?.toggle(event)
}

async function startFilter(filter: EnumFilter) {
  added.value = filter.name
  // Open once the click that picked it has finished: a browser runs microtasks between a click's
  // listeners, so a popover opened a tick later would see that click reach the document as one
  // outside it, and close at once (the owner, S3-C16).
  await new Promise((resolve) => setTimeout(resolve))
  open(filter)
}

// --- The popover: operator and values -------------------------------------------------------

const operator = ref<'any' | 'none' | 'empty'>('any')
const popoverId = `${id}-filter`

function open(filter: EnumFilter, event?: Event) {
  found.value = ''
  editing.value = filter
  operator.value = isEmpty(filter) ? 'empty' : noneOf(filter).length ? 'none' : 'any'
  pin(filter)
  const target = chipButtons.value[filter.name]
  if (!target) return
  popover.value?.show(event ?? new Event('click'), target)
}

function chosen(filter: EnumFilter) {
  return operator.value === 'none' ? noneOf(filter) : anyOf(filter)
}

function apply(filter: EnumFilter, list: string[]) {
  const none = operator.value === 'none'
  emit('change', {
    ...cleared(filter),
    [filter.name]: none ? [] : list,
    [`${filter.name}__not`]: none ? list : [],
  })
}

function onValue(filter: EnumFilter, value: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  const list = chosen(filter).filter((v) => v !== value)
  apply(filter, checked ? [...list, value] : list)
}

function onOperator(filter: EnumFilter, next: 'any' | 'none' | 'empty') {
  const list = operator.value === 'empty' ? [] : chosen(filter)
  const wasEmpty = isEmpty(filter)
  operator.value = next
  if (next === 'empty') emit('change', { ...cleared(filter), [`${filter.name}__is_null`]: 'true' })
  else if (list.length || wasEmpty) apply(filter, list)
}

// --- A long list's find field, and a person filter's picker ---------------------------------

const found = ref('')
type Option = { value: string; label: string }
// The host passes new filter objects as its values change: the one being edited, as it is now.
const live = (filter: EnumFilter) => filters.value.find((f) => f.name === filter.name) ?? filter
const isLong = (filter: EnumFilter) => !filter.search && filter.options.length > FIND_AT

// While the popover is open its list holds still, so the focused box never moves or goes
// (UI-TBL-10): what it listed when it opened stays, ticked or not; a long list keeps the values
// chosen then first, pinned again only when the find text changes (focus is in the field then).
const pinned = ref<Option[]>([])
function pin(filter: EnumFilter) {
  const current = live(filter)
  const ticked = chosen(current)
  // A person filter lists its options (Me, the people chosen) and those picked here.
  const all = [
    ...current.options,
    ...ticked
      .filter((v) => !current.options.some((o) => o.value === v))
      .map((value) => ({ value, label: labelOf(current, value) })),
  ]
  pinned.value = isLong(current) ? all.filter((o) => ticked.includes(o.value)) : all
}

// A filter opened while its options loaded lists them once they arrive.
watch(
  () => (editing.value ? live(editing.value).options.length : 0),
  (count, was) => {
    if (editing.value && !was && count) pin(editing.value)
  },
)

// What the popover lists, with how many more of a long list match the find field than it shows.
const listing = computed(() => {
  if (!editing.value) return { shown: [] as Option[], more: 0, matched: 0, none: false }
  const current = live(editing.value)
  // A label as it is now (a name loaded since), else as it was when listed.
  const named = pinned.value.map((o) => ({
    value: o.value,
    label:
      current.options.find((c) => c.value === o.value)?.label ?? picked.value[o.value] ?? o.label,
  }))
  if (!isLong(current)) return { shown: named, more: 0, matched: 0, none: false }
  const text = found.value.trim().toLowerCase()
  const listed = new Set(pinned.value.map((o) => o.value))
  const matches = current.options.filter(
    (o) => !listed.has(o.value) && (!text || o.label.toLowerCase().includes(text)),
  )
  return {
    shown: [...named, ...matches.slice(0, FIND_SHOWN)],
    more: Math.max(0, matches.length - FIND_SHOWN),
    matched: matches.length,
    none: !!text && !matches.length,
  }
})

// The find field's result, said once typing settles (UI-TBL-3's count, for the popover's list).
const findMessage = ref('')
let finding: ReturnType<typeof setTimeout> | undefined
watch(found, () => {
  if (!editing.value || !isLong(live(editing.value))) return
  pin(editing.value)
  clearTimeout(finding)
  findMessage.value = ''
  // Only for text typed: emptied (by the user, or by opening a filter) the full list is back.
  if (!found.value.trim()) return
  finding = setTimeout(() => {
    const { matched, none } = listing.value
    const label = editing.value?.label.toLowerCase() ?? ''
    findMessage.value = none
      ? `No ${label} matches.`
      : `${matched} ${matched === 1 ? 'match' : 'matches'}.`
  }, SEARCH_DELAY_MS + ANNOUNCE_DELAY_MS)
})
onBeforeUnmount(() => clearTimeout(finding))

const person = ref<Person | null>(null)
function onPerson(filter: EnumFilter, next: Person | null) {
  if (!next) return
  picked.value[next.user_id] = next.name
  const list = chosen(filter)
  if (!list.includes(next.user_id)) apply(filter, [...list, next.user_id])
  if (!pinned.value.some((o) => o.value === next.user_id))
    pinned.value = [...pinned.value, { value: next.user_id, label: next.name }]
  person.value = null
}

async function onShow() {
  await nextTick()
  // The popover sits at the end of `<body>`: focus goes in, on the operator chosen (traps.md), or
  // where there's none, the value chosen or the first.
  const inside = document.getElementById(popoverId)
  ;(
    inside?.querySelector<HTMLElement>('input:checked') ??
    inside?.querySelector<HTMLElement>('input')
  )?.focus()
}

async function onHide() {
  const filter = editing.value
  editing.value = undefined
  // A find result typed just before closing isn't said after the popover has gone.
  clearTimeout(finding)
  // Focus in the popover, dropped, or back on the chip (PrimeVue's Escape): it's ours to place.
  const active = document.activeElement
  const focusWasInside =
    active === document.body ||
    isInPopover() ||
    (!!filter && active === chipButtons.value[filter.name])
  if (filter && added.value === filter.name) added.value = ''
  await nextTick()
  if (!focusWasInside || !filter) return
  // Back to the chip; a chip left without a value has gone, so to Add filter.
  ;(chipButtons.value[filter.name] ?? addButton.value)?.focus()
}
function isInPopover() {
  return !!document.getElementById(popoverId)?.contains(document.activeElement)
}

// After a removal, focus goes to Add filter once it's there: the chip goes, and the button comes
// back, only when the host has passed the new values (after its URL change, not a tick later).
let focusAdd = false
watch(
  addButton,
  (button) => {
    if (button && focusAdd) {
      focusAdd = false
      button.focus()
    }
  },
  { flush: 'post' },
)

function remove(filter: EnumFilter) {
  if (added.value === filter.name) added.value = ''
  emit('change', cleared(filter))
  if (addButton.value) addButton.value.focus()
  else focusAdd = true
}

// --- Clear and the toggle -------------------------------------------------------------------

// A search or a filter: Clear leaves the toggle alone, so it never hides people (DL-420).
const anything = computed(() => !!props.search || filters.value.some(inUse))

async function clear() {
  clearTimeout(timer)
  typed.value = sent = ''
  added.value = ''
  const changes: FilterChanges = { q: '' }
  for (const filter of filters.value) Object.assign(changes, cleared(filter))
  emit('change', changes)
  await nextTick()
  // Clear has gone with what it cleared: to the search field, or without one to Add filter, once
  // the host has passed the cleared values.
  if (searchInput.value) searchInput.value.focus()
  else if (addButton.value) addButton.value.focus()
  else focusAdd = true
}

function onToggle(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  emit('change', { [props.toggle!.name]: checked ? 'true' : '' })
}

// The list's empty state offers Clear filters through the bar (UI-FBK-8).
defineExpose({ clear })

// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`).
const menuPt = { item: () => ({ 'aria-level': undefined }) }
</script>

<template>
  <div role="group" aria-label="Filters" class="flex flex-wrap items-center gap-2">
    <div v-if="searchLabel" class="flex items-center gap-2">
      <label :for="`${id}-search`" class="font-medium">{{ searchLabel }}</label>
      <input
        :id="`${id}-search`"
        ref="searchInput"
        v-model="typed"
        type="search"
        maxlength="200"
        autocomplete="off"
        class="min-h-(--control-height) w-48 max-w-full rounded-md border border-border bg-bg px-3 text-text"
        @input="onSearch"
      />
    </div>
    <template v-if="filters.length">
      <button
        v-if="addable.length"
        ref="addButton"
        type="button"
        aria-haspopup="menu"
        :aria-controls="adding ? `${id}-add` : undefined"
        :aria-expanded="adding ? 'true' : 'false'"
        class="inline-flex min-h-(--control-height) items-center gap-1 rounded-md border border-border bg-bg px-3 text-text hover:bg-hover"
        @click="toggleAdd"
      >
        Add filter<Icon name="chevron-down" />
      </button>
      <!-- On a page, never in a modal dialog: no fixed layer (MoreActionsMenu's) needed. -->
      <Menu
        :id="`${id}-add`"
        ref="addMenu"
        :model="addItems"
        popup
        aria-label="Add filter"
        :pt="menuPt"
        @show="adding = true"
        @hide="adding = false"
      />
      <span
        v-for="filter in chips"
        :key="filter.name"
        class="inline-flex max-w-full items-center rounded-md border border-border bg-bg"
      >
        <button
          :ref="(el) => (chipButtons[filter.name] = el as HTMLButtonElement | null)"
          type="button"
          aria-haspopup="dialog"
          :aria-expanded="editing?.name === filter.name ? 'true' : 'false'"
          :aria-controls="editing?.name === filter.name ? popoverId : undefined"
          class="inline-flex min-h-(--control-height) max-w-full items-center gap-1 rounded-l-md px-3 text-left text-text hover:bg-hover"
          @click="open(filter, $event)"
        >
          <span class="break-words">{{ chipText(filter) }}</span
          ><Icon name="chevron-down" />
        </button>
        <button
          type="button"
          :aria-label="`Remove ${filter.label} filter`"
          title="Remove"
          class="inline-flex size-(--control-height-sm) items-center justify-center rounded-r-md text-text-muted hover:bg-hover hover:text-text"
          @click="remove(filter)"
        >
          <Icon name="x" />
        </button>
      </span>
    </template>
    <button
      v-if="anything"
      type="button"
      class="inline-flex min-h-(--control-height) items-center rounded-md px-2 text-text-muted underline hover:text-text"
      @click="clear"
    >
      Clear
    </button>
    <label v-if="toggle" class="ml-auto flex items-center gap-2">
      <input
        :name="toggle.name"
        type="checkbox"
        class="size-(--target-min) shrink-0"
        :checked="toggle.checked"
        @change="onToggle"
      />
      <span>{{ toggle.label }}</span>
    </label>
    <!-- Outside the popover, so it's there before the find field's first result. -->
    <p class="sr-only" aria-live="polite">{{ findMessage }}</p>
    <Popover
      :id="popoverId"
      ref="popover"
      :aria-label="editing ? `${editing.label} filter` : 'Filter'"
      @show="onShow"
      @hide="onHide"
    >
      <div v-if="editing" class="flex w-64 max-w-full flex-col gap-3">
        <!-- Yes or no: the value is the choice, so no operator (DL-441). -->
        <fieldset v-if="editing.boolean" class="m-0 flex flex-col gap-1 border-0 p-0">
          <legend class="mb-1 font-medium">{{ editing.label }}</legend>
          <label
            v-for="option in editing.options"
            :key="option.value"
            class="flex items-center gap-2"
          >
            <input
              type="radio"
              :name="`${id}-boolean`"
              class="size-(--target-min) shrink-0"
              :checked="anyOf(editing).includes(option.value)"
              @change="apply(editing, [option.value])"
            />
            <span>{{ option.label }}</span>
          </label>
        </fieldset>
        <fieldset v-else-if="!editing.anyOnly" class="m-0 flex flex-col gap-1 border-0 p-0">
          <legend class="mb-1 font-medium">{{ editing.label }}</legend>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              :name="`${id}-operator`"
              class="size-(--target-min) shrink-0"
              :checked="operator === 'any'"
              @change="onOperator(editing, 'any')"
            />
            <span>Is any of</span>
          </label>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              :name="`${id}-operator`"
              class="size-(--target-min) shrink-0"
              :checked="operator === 'none'"
              @change="onOperator(editing, 'none')"
            />
            <span>Is none of</span>
          </label>
          <label v-if="editing.empty" class="flex items-center gap-2">
            <input
              type="radio"
              :name="`${id}-operator`"
              class="size-(--target-min) shrink-0"
              :checked="operator === 'empty'"
              @change="onOperator(editing, 'empty')"
            />
            <span>Is empty</span>
          </label>
        </fieldset>
        <!-- A rule between the operator and the values (owner, S3-C16's report). -->
        <fieldset
          v-if="!editing.boolean && operator !== 'empty'"
          :class="[
            'm-0 flex flex-col gap-1 p-0',
            editing.anyOnly
              ? 'border-0'
              : 'border-x-0 border-t border-b-0 border-border-subtle pt-3',
          ]"
        >
          <legend v-if="editing.anyOnly" class="mb-1 font-medium">{{ editing.label }}</legend>
          <legend v-else class="sr-only">{{ editing.label }} values</legend>
          <div v-if="isLong(live(editing))" class="mb-2 flex flex-col gap-1">
            <label :for="`${id}-find`" class="font-medium"
              >Find {{ editing.label.toLowerCase() }}</label
            >
            <input
              :id="`${id}-find`"
              v-model="found"
              type="search"
              autocomplete="off"
              :aria-describedby="listing.more || listing.none ? `${id}-unshown` : undefined"
              class="min-h-(--control-height) w-full rounded-md border border-border bg-bg px-3 text-text"
            />
          </div>
          <!-- A long list scrolls inside the popover, never past the screen. -->
          <div class="flex max-h-72 flex-col gap-1 overflow-y-auto">
            <label
              v-for="option in listing.shown"
              :key="option.value"
              class="flex shrink-0 items-center gap-2"
            >
              <input
                type="checkbox"
                class="size-(--target-min) shrink-0"
                :checked="chosen(editing).includes(option.value)"
                @change="onValue(editing, option.value, $event)"
              />
              <span class="break-words">{{ option.label }}</span>
            </label>
          </div>
          <p
            v-if="listing.more || listing.none"
            :id="`${id}-unshown`"
            class="m-0 text-sm text-text-muted"
          >
            {{
              listing.none
                ? `No ${editing.label.toLowerCase()} matches.`
                : `${listing.more} more: type to find them.`
            }}
          </p>
          <div v-if="editing.search" class="mt-2">
            <PersonPicker
              :id="`${id}-person`"
              v-model="person"
              label="Add a person"
              :search="editing.search"
              @update:model-value="(next) => onPerson(editing!, next)"
            />
          </div>
        </fieldset>
      </div>
    </Popover>
  </div>
</template>
