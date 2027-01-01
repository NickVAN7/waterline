<script lang="ts">
// Typing settles before the list reloads (as UI-FRM-9's checks).
export const SEARCH_DELAY_MS = 300
/** Past this many options a filter's popover gets a find field and lists the matches. */
export const FIND_AT = 10
/** The matches a find field lists, besides the values chosen. */
export const FIND_SHOWN = 20

/** A real day as `YYYY-MM-DD` (not `2026-02-30`): what a date filter's bounds must be. */
export function isDay(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day!)).toISOString().slice(0, 10) === text
}
</script>

<script setup lang="ts">
// A list's filter bar (DL-419, UI-TBL-10): a search field (`q`, where the list takes one, DL-441),
// an Add filter menu of the list's
// declared filters, a chip per filter in use (its button opens a popover of its values; a named
// remove button), Clear while a search or a filter is set, and the list's
// toggle last, in its List settings menu ("Show deactivated"; not a chip, since it widens the list;
// at the right end of the bar, or of the host's line through `settingsTo`; Clear leaves it alone,
// DL-420; S4-C15). One type size throughout, the form fields' (`--text-base`). It holds no state of
// its own beyond the typing and a filter just added: the URL does (`useListQuery`), so the host passes the
// current values and applies the `change` it emits (`query.filtered`). A filter has no operator:
// it is any of the values ticked (`name`, DL-442). One whose value may be unset (a person, a
// reference) lists None first (`name__is_null`), never ticked with a value, since the API's
// is-empty and values together match nothing. A person filter lists Me and the people chosen, and
// adds more through `PersonPicker` (its `search`); a long list of options gets a find field. A
// date filter (`date`) is a range, not values (DL-446): From and To, each optional and inclusive,
// sent as the API's exclusive `<name>__gt` and `<name>__lt` (the day before From, the day after
// To), its days the server's UTC days (DL-416). Other types join with their first lists (DL-419). A
// project list's Add filter menu ends with its saved filters (`saved`, DL-450, S4-C15): what the
// bar shows is what it saves, and applying one replaces it. A list with display sorts (`sort`, the
// backlog's) has a Sort by group before them, and the sort in use as a chip: its popover picks the
// field and the direction, its remove button goes back to Manual; Clear resets it too (S4-C15).
// Choosing a value, or a sort, applies it and closes the popover (DL-489); a date's two fields don't.
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import Popover from 'primevue/popover'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

import { calendarDay, type SortField } from '@/app/labels'
import { ANNOUNCE_DELAY_MS, useAnnouncer } from '@/composables/useAnnouncer'

import DateField from './DateField.vue'
import Icon from './Icon.vue'
import ListSettingsMenu from './ListSettingsMenu.vue'
import PersonPicker, { type Person, type PersonPage } from './PersonPicker.vue'
import SavedFiltersMenu, { type SavedFilterTarget } from './SavedFiltersMenu.vue'

export type EnumFilter = {
  /** The parameter's name; None is `<name>__is_null`. */
  name: string
  label: string
  /** Every value, or for a person filter Me and the people chosen, named. */
  options: { value: string; label: string }[]
  /** Lists None first (DL-442). */
  empty?: boolean
  /** What None reads as ("System" for the changes no person made). */
  emptyLabel?: string
  /** A range of days, not values: `options` is empty (DL-446). */
  date?: boolean
  /** What a value no option names reads as: "Unknown" unless the host is still loading them. */
  unknown?: string
  /** A person filter's search, for its picker (the people the list may name). */
  search?: (q: string, offset: number) => Promise<PersonPage>
}
export type FilterChanges = Record<string, string | string[]>

const props = defineProps<{
  /** The search field's label ("Search people"); no search field without one. */
  searchLabel?: string
  search?: string
  filters?: EnumFilter[]
  /** The repeated filters' values, by parameter (`role`; `['true']` for `<name>__is_null`). */
  values?: Record<string, string[]>
  /** The list's toggle, for those who may use it (its parameter is `'true'` when on). */
  toggle?: { name: string; label: string; checked: boolean }
  /** A project list's saved filters (DL-450): its project and list; none on people lists. */
  saved?: SavedFilterTarget
  /** The list's display sorts and the one in use (`sort`, '' for Manual), S4-C15. */
  sort?: { fields: SortField[]; value: string }
  /** Where List settings goes instead of the bar's own right end: the host's line. */
  settingsTo?: string
}>()
// `cleared`: Clear (or the list's Clear filters) ran, for a host that acts on it (the tree, DL-443).
const emit = defineEmits<{ change: [changes: FilterChanges]; cleared: [] }>()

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
const chosen = (filter: EnumFilter) => values.value[filter.name] ?? []
const isEmpty = (filter: EnumFilter) =>
  !!filter.empty && (values.value[`${filter.name}__is_null`] ?? []).includes('true')
const noneLabel = (filter: EnumFilter) => filter.emptyLabel ?? 'None'

// A date filter's bounds: the API's exclusive days, shown as the inclusive From and To. The days
// are counted in UTC, so no clock change moves one.
function shiftDay(text: string, days: number) {
  const [year, month, day] = text.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10)
}
const bound = (filter: EnumFilter, end: 'gt' | 'lt') => {
  const value = values.value[`${filter.name}__${end}`]?.[0]
  return value && isDay(value) ? value : ''
}
const fromDay = (filter: EnumFilter) =>
  bound(filter, 'gt') ? shiftDay(bound(filter, 'gt'), 1) : ''
const toDay = (filter: EnumFilter) => (bound(filter, 'lt') ? shiftDay(bound(filter, 'lt'), -1) : '')

const inUse = (filter: EnumFilter) =>
  filter.date
    ? !!bound(filter, 'gt') || !!bound(filter, 'lt')
    : isEmpty(filter) || chosen(filter).length > 0
// A filter's parameters all cleared, for remove and Clear.
function cleared(filter: EnumFilter): FilterChanges {
  if (filter.date) return { [`${filter.name}__gt`]: '', [`${filter.name}__lt`]: '' }
  return {
    [filter.name]: [],
    ...(filter.empty ? { [`${filter.name}__is_null`]: '' } : {}),
  }
}

// A filter picked from Add filter is a chip before it has a value; it goes if none is chosen.
const added = ref('')
const editing = ref<EnumFilter>()
// A chip being edited stays until its popover has closed, even with its last value unticked: it goes
// then, as a filter just added does (focus moves to Add filter).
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
  if (filter.date) {
    const [from, to] = [fromDay(filter), toDay(filter)]
    if (from && to) return `${filter.label}: ${calendarDay(from)} – ${calendarDay(to)}`
    if (from) return `${filter.label}: from ${calendarDay(from)}`
    return to ? `${filter.label}: until ${calendarDay(to)}` : filter.label
  }
  if (isEmpty(filter)) return `${filter.label}: ${noneLabel(filter)}`
  const labels = chosen(filter).map((v) => labelOf(filter, v))
  return labels.length ? `${filter.label}: ${labels.join(', ')}` : filter.label
}

const savedMenu = ref<InstanceType<typeof SavedFiltersMenu>>()
const addItems = computed<MenuItem[]>(() => {
  const groups: MenuItem[][] = []
  if (props.sort)
    groups.push([
      {
        label: 'Sort by',
        // The field in use is listed too, "(current)", `aria-disabled`, doing nothing (DL-395):
        // chosen again it would reverse a sort in its second direction. A click closes the menu
        // without putting focus back (a key does): back on Add filter, as the saved filters'.
        items: props.sort.fields.map((field) => {
          const current = sorted.value?.field === field
          const label = `${field.label}${current ? ' (current)' : ''}`
          return {
            label,
            // Named apart from the filter of the same name: a group's heading isn't announced.
            ariaLabel: `Sort by ${label}`,
            current,
            command: () => {
              addButton.value?.focus()
              if (!current) setSort(field.directions[0].value)
            },
          }
        }),
      },
    ])
  if (savedMenu.value?.group) groups.push([savedMenu.value.group])
  const filterItems: MenuItem[] = addable.value.map((filter) => ({
    label: filter.label,
    command: () => void startFilter(filter),
  }))
  // The filters get a heading only where another group follows.
  if (filterItems.length)
    groups.unshift(groups.length ? [{ label: 'Filters', items: filterItems }] : filterItems)
  return groups.flatMap((group, index) => (index ? [{ separator: true }, ...group] : group))
})

// --- The sort (S4-C15) ------------------------------------------------------------------------

// The sort in use: its field and direction, none for Manual (or a value the list doesn't have).
const sorted = computed(() => {
  for (const field of props.sort?.fields ?? []) {
    const direction = field.directions.findIndex((d) => d.value === props.sort!.value)
    if (direction >= 0) return { field, direction }
  }
  return undefined
})
const sortText = computed(() =>
  sorted.value
    ? `Sort: ${sorted.value.field.label}, ${sorted.value.field.directions[sorted.value.direction]!.label}`
    : '',
)
const sortOpen = ref(false)
const setSort = (value: string) => emit('change', { sort: value })
function removeSort() {
  setSort('')
  if (addButton.value) addButton.value.focus()
  else focusAdd = true
}
function toggleAdd(event: Event) {
  savedMenu.value?.load()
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

// --- The popover: its values ----------------------------------------------------------------

const popoverId = `${id}-filter`

// A choice closes the popover once the host has passed it back: closed at once, `onHide` would drop
// a filter just added before the URL has its value, and its chip with it, where focus goes.
let choosing = false
watch(
  [values, () => props.sort?.value],
  () => {
    if (choosing) popover.value?.hide()
  },
  { flush: 'post' },
)
// An arrow key moves through the sorts, choosing each: it applies them, and doesn't close.
let arrowDown = false
function chooseSort(value: string) {
  choosing = !arrowDown
  setSort(value)
}
// Enter and Space choose as the key goes down: a native box ignores Enter, and Space on a radio
// already chosen changes nothing, so neither would close the popover.
function onKeydown(event: KeyboardEvent) {
  arrowDown = event.key.startsWith('Arrow')
  const input = event.target as HTMLInputElement
  if (!['checkbox', 'radio'].includes(input.type) || ![' ', 'Enter'].includes(event.key)) return
  event.preventDefault()
  if (event.repeat) return
  if (input.type === 'radio' && input.checked) popover.value?.hide()
  else input.click()
}

// A key held down goes on repeating once its choice has closed the popover, on the chip or Add
// filter, where focus went: it mustn't press that too. Typing in the search field is left alone.
function onHeldKey(event: KeyboardEvent) {
  const onButton = event.target instanceof HTMLButtonElement
  if (event.repeat && onButton && [' ', 'Enter'].includes(event.key)) event.preventDefault()
}

function openSort(event: Event) {
  choosing = arrowDown = false
  editing.value = undefined
  sortOpen.value = true
  popover.value?.show(event, chipButtons.value.sort!)
}

function open(filter: EnumFilter, event?: Event) {
  choosing = arrowDown = false
  sortOpen.value = false
  found.value = ''
  editing.value = filter
  if (filter.date) {
    typing.from = typing.to = ''
    typedDays.value = { from: fromDay(filter) || null, to: toDay(filter) || null }
    dayErrors.value = { from: '', to: '' }
  }
  pin(filter)
  const target = chipButtons.value[filter.name]
  if (!target) return
  popover.value?.show(event ?? new Event('click'), target)
}

// A value ticked unticks None, as None ticked unticks the values (DL-442). The boxes unticked
// aren't the one focused, so the polite region says which (traps.md).
function apply(filter: EnumFilter, list: string[]) {
  if (list.length && isEmpty(filter)) say(`${noneLabel(filter)} unticked.`)
  emit('change', { ...cleared(filter), [filter.name]: list })
}

function onValue(filter: EnumFilter, value: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  const list = chosen(filter).filter((v) => v !== value)
  choosing = true
  apply(filter, checked ? [...list, value] : list)
}

function onNone(filter: EnumFilter, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  const unticked = checked ? chosen(filter).map((v) => labelOf(filter, v)) : []
  if (unticked.length) say(`${unticked.join(', ')} unticked.`)
  choosing = true
  emit('change', { ...cleared(filter), [`${filter.name}__is_null`]: checked ? 'true' : '' })
}

// --- A date filter's From and To -------------------------------------------------------------

// What the fields hold, as typed: a day that isn't one stays in its field with its error, and the
// list keeps its last good range.
const typedDays = ref<{ from: string | null; to: string | null }>({ from: null, to: null })
// The text in the fields as typed: a field takes it only on blur, which Esc skips (TD-147).
const typing = { from: '', to: '' }
function onTyping(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.id === `${id}-from`) typing.from = input.value
  else if (input.id === `${id}-to`) typing.to = input.value
}
const dayErrors = ref({ from: '', to: '' })
const AS_DAY = 'Enter a date as YYYY-MM-DD, or pick it.'
const OUT_OF_ORDER = {
  from: 'The first day is after the last.',
  to: 'The last day is before the first.',
}
function onDay(filter: EnumFilter, end: 'from' | 'to', value: string | null) {
  typedDays.value[end] = value
  // A day taken (typed, or picked, which types nothing) replaces what was typed.
  if (!value || isDay(value)) typing[end] = ''
  // A refused day is said too: its error shows on blur, after focus has moved on.
  if (value && !isDay(value)) {
    dayErrors.value[end] = AS_DAY
    say(AS_DAY)
    return
  }
  const other = end === 'from' ? 'to' : 'from'
  const { from, to } = typedDays.value
  // A range that ends before it starts is said at its field, not sent as one that lists nothing.
  if (from && to && isDay(from) && isDay(to) && from > to) {
    dayErrors.value[end] = OUT_OF_ORDER[end]
    say(OUT_OF_ORDER[end])
    return
  }
  dayErrors.value[end] = ''
  const bound = (side: 'from' | 'to', day: string | null) =>
    side === 'from'
      ? { [`${filter.name}__gt`]: day ? shiftDay(day, -1) : '' }
      : { [`${filter.name}__lt`]: day ? shiftDay(day, 1) : '' }
  // The other end, held back while the two were out of order, goes now too.
  const held = dayErrors.value[other] === OUT_OF_ORDER[other]
  if (held) dayErrors.value[other] = ''
  emit('change', { ...(held ? bound(other, typedDays.value[other]) : {}), ...bound(end, value) })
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

// What the popover says: the find field's result once typing settles (UI-TBL-3's count, for the
// popover's list), and the boxes a tick unticked.
const { said, announce, quiet } = useAnnouncer()
// The find field's own timer: it waits for the typing too, and counts when it fires.
let saying: ReturnType<typeof setTimeout> | undefined
watch(found, () => {
  if (!editing.value || !isLong(live(editing.value))) return
  pin(editing.value)
  clearTimeout(saying)
  quiet()
  // Only for text typed: emptied (by the user, or by opening a filter) the full list is back.
  if (!found.value.trim()) return
  saying = setTimeout(() => {
    const { matched, none } = listing.value
    const label = editing.value?.label.toLowerCase() ?? ''
    said.value = none
      ? `No ${label} matches.`
      : `${matched} ${matched === 1 ? 'match' : 'matches'}.`
  }, SEARCH_DELAY_MS + ANNOUNCE_DELAY_MS)
})
onBeforeUnmount(() => clearTimeout(saying))
function say(text: string) {
  clearTimeout(saying)
  announce(text)
}

const person = ref<Person | null>(null)
function onPerson(filter: EnumFilter, next: Person | null) {
  if (!next) return
  picked.value[next.user_id] = next.name
  person.value = null
  const list = chosen(filter)
  if (list.includes(next.user_id)) return popover.value?.hide()
  choosing = true
  apply(filter, [...list, next.user_id])
}

async function onShow() {
  await nextTick()
  // The popover sits at the end of `<body>`: focus goes in, on the first value ticked or else the
  // first (traps.md).
  const inside = document.getElementById(popoverId)
  ;(
    inside?.querySelector<HTMLElement>('input:checked') ??
    inside?.querySelector<HTMLElement>('input[type="checkbox"]') ??
    // A date filter: its From field.
    inside?.querySelector<HTMLElement>('input')
  )?.focus()
}

async function onHide() {
  choosing = false
  if (sortOpen.value) {
    sortOpen.value = false
    const active = document.activeElement
    if (active !== document.body && !isInPopover() && active !== chipButtons.value.sort) return
    await nextTick()
    // Back to the chip; a sort gone back to Manual has no chip, so to Add filter.
    ;(chipButtons.value.sort ?? addButton.value)?.focus()
    return
  }
  const filter = editing.value
  editing.value = undefined
  // A find result typed just before closing isn't said after the popover has gone; what a tick
  // unticked is.
  clearTimeout(saying)
  // A day refused as the popover closes (Esc, before the field took it) is said, not dropped.
  if (filter?.date && Object.values(typing).some((text) => text.trim() && !isDay(text.trim())))
    say(`${filter.label} filter unchanged: enter a date as YYYY-MM-DD.`)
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
const anything = computed(() => !!props.search || filters.value.some(inUse) || !!sorted.value)

async function clear() {
  clearTimeout(timer)
  typed.value = sent = ''
  added.value = ''
  const changes: FilterChanges = { q: '', ...(props.sort ? { sort: '' } : {}) }
  for (const filter of filters.value) Object.assign(changes, cleared(filter))
  emit('change', changes)
  emit('cleared')
  await nextTick()
  // Clear has gone with what it cleared: to the search field, or without one to Add filter, once
  // the host has passed the cleared values.
  if (searchInput.value) searchInput.value.focus()
  else if (addButton.value) addButton.value.focus()
  else focusAdd = true
}

function onToggle(checked: boolean) {
  emit('change', { [props.toggle!.name]: checked ? 'true' : '' })
}

// --- Saved filters (DL-450) ------------------------------------------------------------------

// The parameters the bar sets, by name: a filter's values repeat (`multi`), the rest are one each.
const parameters = computed(() => {
  const multi = new Set<string>()
  const single = new Set<string>(props.searchLabel ? ['q'] : [])
  for (const filter of filters.value) {
    if (filter.date) {
      single.add(`${filter.name}__gt`).add(`${filter.name}__lt`)
      continue
    }
    multi.add(filter.name)
    if (filter.empty) single.add(`${filter.name}__is_null`)
  }
  if (props.sort) single.add('sort')
  if (props.toggle) single.add(props.toggle.name)
  return { multi, single }
})

/** A setup as a query string, in the bar's order: the search, each filter's values, the sort,
 * the toggle; '' for nothing set. */
function setupOf(get: (name: string) => string[]) {
  const query = new URLSearchParams()
  const one = (name: string) => get(name)[0] ?? ''
  if (props.searchLabel && one('q')) query.append('q', one('q'))
  for (const filter of filters.value) {
    if (filter.date) {
      for (const end of ['gt', 'lt'] as const) {
        const day = one(`${filter.name}__${end}`)
        if (day && isDay(day)) query.append(`${filter.name}__${end}`, day)
      }
      continue
    }
    for (const value of get(filter.name)) query.append(filter.name, value)
    if (filter.empty && get(`${filter.name}__is_null`).includes('true'))
      query.append(`${filter.name}__is_null`, 'true')
  }
  if (props.sort && one('sort')) query.append('sort', one('sort'))
  if (props.toggle && one(props.toggle.name) === 'true') query.append(props.toggle.name, 'true')
  return query.toString()
}

/** What the bar shows. */
const setup = computed(() =>
  setupOf((name) =>
    name === 'q'
      ? [props.search ?? '']
      : name === 'sort'
        ? [sorted.value ? props.sort!.value : '']
        : name === props.toggle?.name
          ? [props.toggle.checked ? 'true' : '']
          : (values.value[name] ?? []),
  ),
)

/** A saved setup's changes: every parameter the bar sets cleared, then the saved ones it still
 * declares (one the list no longer has is dropped; the list's request checks the values). */
function savedChanges(saved: string): FilterChanges {
  const { multi, single } = parameters.value
  const changes: FilterChanges = {}
  for (const name of multi) changes[name] = []
  for (const name of single) changes[name] = ''
  const query = new URLSearchParams(saved)
  for (const name of multi) if (query.getAll(name).length) changes[name] = query.getAll(name)
  for (const name of single) if (query.get(name)) changes[name] = query.get(name)!
  return changes
}

/** The setup a saved one gives here, to tell its own change from the next. */
function savedSetup(saved: string) {
  const changes = savedChanges(saved)
  return setupOf((name) => [changes[name] ?? []].flat())
}

/** A saved setup replaces the bar's. */
function applySaved(saved: string) {
  clearTimeout(timer)
  added.value = ''
  emit('change', savedChanges(saved))
}

// The list's empty state offers Clear filters through the bar (UI-FBK-8).
defineExpose({ clear })

// PrimeVue sets `aria-level`, which a menu item may not have (axe `aria-allowed-attr`); a blocked
// item stays focusable, `aria-disabled` in the disabled tokens (as `MoreActionsMenu`'s), and the
// sort in use is `aria-disabled` too, in the text color (as `StatusMenu`'s current status).
const menuPt = {
  item: ({ context }: { context: { item: MenuItem } }) => ({
    'aria-level': undefined,
    'aria-disabled': context.item.blocked || context.item.current ? 'true' : undefined,
    ...(context.item.ariaLabel ? { 'aria-label': context.item.ariaLabel } : {}),
  }),
  itemContent: ({ context }: { context: { item: MenuItem } }) => ({
    class: context.item.blocked ? 'text-disabled-text' : undefined,
  }),
  // A group's heading; its color is the preset's.
  submenuLabel: { class: 'text-sm font-semibold' },
}
</script>

<template>
  <div
    role="group"
    aria-label="Filters"
    class="flex flex-wrap items-center gap-2"
    @keydown="onHeldKey"
  >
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
        v-if="addable.length || saved"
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
    <span
      v-if="sorted"
      class="inline-flex max-w-full items-center rounded-md border border-border bg-bg"
    >
      <button
        :ref="(el) => (chipButtons.sort = el as HTMLButtonElement | null)"
        type="button"
        aria-haspopup="dialog"
        :aria-expanded="sortOpen ? 'true' : 'false'"
        :aria-controls="sortOpen ? popoverId : undefined"
        class="inline-flex min-h-(--control-height) max-w-full items-center gap-1 rounded-l-md px-3 text-left text-text hover:bg-hover"
        @click="openSort($event)"
      >
        <span class="break-words">{{ sortText }}</span
        ><Icon name="chevron-down" />
      </button>
      <button
        type="button"
        aria-label="Remove sort"
        title="Remove"
        class="inline-flex size-(--control-height-sm) items-center justify-center rounded-r-md text-text-muted hover:bg-hover hover:text-text"
        @click="removeSort"
      >
        <Icon name="x" />
      </button>
    </span>
    <button
      v-if="anything"
      type="button"
      class="inline-flex min-h-(--control-height) items-center rounded-md px-2 text-text-muted underline hover:text-text"
      @click="clear"
    >
      Clear
    </button>
    <Teleport v-if="toggle" :to="settingsTo" :disabled="!settingsTo" defer>
      <!-- On the host's line its keys don't reach the bar. -->
      <div class="ml-auto flex" @keydown="onHeldKey">
        <ListSettingsMenu :label="toggle.label" :checked="toggle.checked" @change="onToggle" />
      </div>
    </Teleport>
    <SavedFiltersMenu
      v-if="saved"
      ref="savedMenu"
      :project-id="saved.projectId"
      :list="saved.list"
      :setup="setup"
      :expect="savedSetup"
      :focus-back="() => addButton?.focus()"
      @apply="applySaved"
    />
    <!-- Outside the popover, so it's there before the find field's first result. -->
    <p class="sr-only" aria-live="polite">{{ said }}</p>
    <Popover
      :id="popoverId"
      ref="popover"
      :aria-label="sortOpen ? 'Sort' : editing ? `${editing.label} filter` : 'Filter'"
      @show="onShow"
      @hide="onHide"
    >
      <div
        v-if="sortOpen && sorted"
        class="flex w-64 max-w-full flex-col gap-3"
        @keydown="onKeydown"
        @keyup="arrowDown = false"
      >
        <fieldset class="m-0 flex flex-col gap-1 border-0 p-0">
          <legend class="mb-1 font-medium">Sort by</legend>
          <label v-for="field in sort!.fields" :key="field.label" class="flex items-center gap-2">
            <input
              type="radio"
              :name="`${id}-sort-field`"
              class="size-(--target-min) shrink-0"
              :checked="field === sorted.field"
              @change="chooseSort(field.directions[0].value)"
            />
            <span>{{ field.label }}</span>
          </label>
        </fieldset>
        <fieldset class="m-0 flex flex-col gap-1 border-0 p-0">
          <legend class="mb-1 font-medium">Direction</legend>
          <label
            v-for="(direction, index) in sorted.field.directions"
            :key="direction.value"
            class="flex items-center gap-2"
          >
            <input
              type="radio"
              :name="`${id}-sort-direction`"
              class="size-(--target-min) shrink-0"
              :checked="index === sorted.direction"
              @change="chooseSort(direction.value)"
            />
            <span>{{ direction.label[0]!.toUpperCase() + direction.label.slice(1) }}</span>
          </label>
        </fieldset>
      </div>
      <div v-else-if="editing?.date" class="flex w-64 max-w-full flex-col gap-3" @input="onTyping">
        <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
          <legend class="mb-1 font-medium">{{ editing.label }}</legend>
          <DateField
            :id="`${id}-from`"
            :model-value="typedDays.from"
            label="From"
            pick="Choose the first day"
            help="The first day, YYYY-MM-DD, in UTC."
            :error="dayErrors.from"
            @update:model-value="(value) => onDay(editing!, 'from', value)"
          />
          <DateField
            :id="`${id}-to`"
            :model-value="typedDays.to"
            label="To"
            pick="Choose the last day"
            help="The last day, YYYY-MM-DD, in UTC."
            :error="dayErrors.to"
            @update:model-value="(value) => onDay(editing!, 'to', value)"
          />
        </fieldset>
      </div>
      <div v-else-if="editing" class="flex w-64 max-w-full flex-col gap-3" @keydown="onKeydown">
        <fieldset class="m-0 flex flex-col gap-1 border-0 p-0">
          <legend class="mb-1 font-medium">{{ editing.label }}</legend>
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
          <!-- None first, outside the scrolling list so it never scrolls away, set apart from the
               values by a divider where there are any (DL-443). -->
          <label
            v-if="editing.empty"
            :class="[
              'flex shrink-0 items-center gap-2',
              listing.shown.length || isLong(live(editing))
                ? 'mb-1 border-b border-border-subtle pb-1'
                : '',
            ]"
          >
            <input
              type="checkbox"
              class="size-(--target-min) shrink-0"
              :checked="isEmpty(editing)"
              @change="onNone(editing, $event)"
            />
            <span>{{ noneLabel(editing) }}</span>
          </label>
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
