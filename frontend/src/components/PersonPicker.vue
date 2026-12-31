<script lang="ts">
// What a caller's search shares with the picker (DL-423).
/** The people asked for at a time; a caller's search sends it as `limit`. */
export const PERSON_PAGE = 20
/** How many more the server has past a page fetched from `offset`, for `PersonPage.more`. */
export const remaining = (page: { items: unknown[]; total: number }, offset: number) =>
  page.total - offset - page.items.length

type Fetch<T> = (query: {
  limit: number
  offset: number
  q?: string
}) => Promise<{ items: T[]; total: number }>
/** The picker's `search` over a paged list endpoint: `fetch` makes the request (no `q` for '', which
 * the API refuses), `toPeople` leaves some out or renames their fields. `more` counts everyone the
 * server has, those left out too. */
export function personSearch<T extends Person>(
  fetch: Fetch<T>,
): (q: string, offset: number) => Promise<{ items: T[]; more: number }>
export function personSearch<T>(fetch: Fetch<T>, toPeople: (items: T[]) => Person[]): Search
export function personSearch(
  fetch: Fetch<Person>,
  toPeople: (items: Person[]) => Person[] = (items) => items,
): Search {
  return async (q, offset) => {
    const page = await fetch({ limit: PERSON_PAGE, offset, ...(q ? { q } : {}) })
    return { items: toPeople(page.items), more: remaining(page, offset) }
  }
}
</script>

<script setup lang="ts">
// The searchable person picker (DL-422; from the add-member dialog's, UI-FRM-12): a combobox whose
// list is the caller's server search (`search(q)`, the first page while nothing is typed: the API
// refuses an empty `q`), opened on focus while no one is chosen (DL-137). The model is the person
// chosen, or null while the user types. A failed search says so under the picker, where typing
// again retries it; it isn't the form's alert, whose Retry is the submit (UI-FRM-7). The caller
// hears of it (`failed`) to act on a 403. Inside a modal dialog the list is in the picker's own
// subtree (the page behind is inert), in a fixed layer (below), and the listbox scrolls itself, named by the combobox's
// `aria-controls` (PrimeVue names its panel), which is how axe's `scrollable-region-focusable`
// knows the arrow keys reach it. Its options keep their height (`shrink-0`): the list is a flex
// column and its options hide their overflow, so past its height they would squeeze together
// instead of scrolling (S3-C18a). The list opens only while its
// field has focus: PrimeVue opens it when a search answers (or two frames after it starts) wherever
// focus is, and a dialog's first focus can pass through the field on its way to `data-autofocus`.
// A full page ends with a muted row, "<n> more matches, click to expand" (DL-423): choosing it,
// as an option is chosen, adds the next page, the first person added active and scrolled to, and
// PrimeVue's status message, counting people only, says how many are listed. The count is the server's, so it includes anyone the caller then
// leaves out (the approvers already listed, the signed-in user).
// `RequirementPicker` wraps it, with its own words and `browse`.
import AutoComplete from 'primevue/autocomplete'
import { computed, nextTick, ref, watch } from 'vue'

import { ApiError } from '@/api/client'
import { useAnnouncer } from '@/composables/useAnnouncer'

import FormField from './FormField.vue'
import Icon from './Icon.vue'

export type Person = { user_id: string; name: string; email: string }
/** A page of the search: its people (the caller may leave some out), and how many more the
 * server has past it, which the last row offers. */
export type PersonPage = { items: Person[]; more: number }
/** The server search: the page of people matching `q` (all of them for '') from `offset`. */
export type Search = (q: string, offset: number) => Promise<PersonPage>
// The last row of a full page: not a person, it adds the next page.
type More = { more: number }
type Option = Person | More
const isMore = (option: unknown): option is More =>
  typeof option === 'object' && option !== null && 'more' in option

const props = defineProps<{
  id: string
  label: string
  required?: boolean
  help?: string
  error?: string
  /** Ids of text outside the field that explains it (a dialog step's reason, DL-118). */
  describedBy?: string
  search: Search
  disabled?: boolean
  /** Takes the field's whole width, for a page form's "Name (email)" (S4-C21), not 20rem. */
  wide?: boolean
  /** Opens on focus with everything listed though one is chosen, its text selected to type over:
   * for a field that always has a choice ("None"). Closed on focus while it has an error, which the
   * list would cover. */
  browse?: boolean
  /** What's listed, one and many ("person", "people"), and what's said when nothing is. */
  noun?: [string, string]
  emptyText?: string
}>()
const emit = defineEmits<{ failed: [error: ApiError] }>()
const model = defineModel<Person | null>({ required: true })

// The combobox's own value: the text while the user types, the person once one is chosen.
const value = ref<Person | string | null>(model.value)
// The one chosen before the user typed over them, put back if the text left behind names no one:
// only an emptied field means none (UI-FRM-12).
let before: Person | null = null
// Cleared or set by the caller (the dialog reopened, a reset).
function follow(person: Person | null) {
  if (person === value.value || (!person && typeof value.value === 'string')) return
  value.value = person
  before = null
}
watch(model, follow)
const suggestions = ref<Option[]>([])
// The search the list shows, for the next page.
let query = ''
let offset = 0
const searchFailed = ref(false)
const SEARCH_FAILED = "Couldn't search. Type again to try again."
// Its own live message (a failed search, a choice put back), cleared and set again, so a repeat is
// announced too.
const { said: announcement, announce: say } = useAnnouncer()

const optionLabel = (option: Option) =>
  isMore(option)
    ? `${option.more} more ${option.more === 1 ? 'match' : 'matches'}, click to expand`
    : // A person named by a read that has no email (an item's assignee) shows by name.
      option.email
      ? `${option.name} (${option.email})`
      : option.name
const combobox = ref<
  InstanceType<typeof AutoComplete> & {
    hide: () => void
    show: () => void
    focusedOptionIndex: number
    scrollInView: (index: number) => void
    searchTimeout: ReturnType<typeof setTimeout> | null
  }
>()

// The list's layer: fixed, its corner kept at the document's, since PrimeVue places a list it
// doesn't hold itself in document coordinates (`StatusMenu`'s). So the list is never clipped by a
// dialog it sticks out of, nor makes it scroll, which closes it (PrimeVue hides on any scroll).
const layerId = `${props.id}-layer`
const layer = ref<HTMLElement>()
function beforeShow() {
  if (document.activeElement !== document.getElementById(props.id)) return combobox.value?.hide()
  layer.value!.style.top = `${-window.scrollY}px`
  layer.value!.style.left = `${-window.scrollX}px`
}
const failedId = `${props.id}-search-failed`
// The listbox, named by the combobox's `aria-controls` (PrimeVue names its panel instead).
const listId = `${props.id}-list`

const hasText = () => typeof value.value === 'string' && !!value.value.trim()

function changed(next: Option | string | null) {
  if (isMore(next)) return void expand()
  if (typeof next === 'string') before = model.value ?? before
  else {
    // Null is `force-selection` emptying the field as it's left.
    if (!next && hasText() && before) {
      next = before
      say(`${props.label} is still ${before.name}.`)
    }
    before = null
  }
  value.value = next
  const person = typeof next === 'object' ? next : null
  if (person === model.value) return
  model.value = person
  // A caller that takes the choice and clears it at once (an approver added to the list) leaves
  // the prop as it was, so the watch never sees it: look again once it has answered.
  void nextTick(() => follow(model.value))
}

// The latest search: an answer to an earlier one (a page asked for before the text changed)
// arrives too late to show.
let latest = 0

// A page, after `kept` (the people already listed), with the last row while more match; null
// when it failed or a newer search has replaced it.
async function load(kept: Person[]): Promise<Person[] | null> {
  const ticket = ++latest
  try {
    const page = await props.search(query, offset)
    if (ticket !== latest) return null
    searchFailed.value = false
    suggestions.value = [...kept, ...page.items, ...(page.more > 0 ? [{ more: page.more }] : [])]
    return page.items
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (ticket !== latest) return null
    suggestions.value = []
    searchFailed.value = true
    say(SEARCH_FAILED)
    emit('failed', error)
    return null
  }
}

async function complete(q: string): Promise<void> {
  // The chosen one's own text, on focus, isn't a search.
  query = props.browse && model.value && q === optionLabel(model.value) ? '' : q
  offset = 0
  await load([])
}

// The last row, chosen: the field keeps what was typed, and the list, longer, stays open.
async function expand() {
  const listed = suggestions.value.filter((option): option is Person => !isMore(option))
  offset += PERSON_PAGE
  // The combobox shows the row's words once it's chosen: put back what was typed.
  // Nothing typed is '' here: null again would be no change, leaving the row's words.
  const typed = value.value ?? ''
  value.value = null
  await nextTick()
  value.value = typed
  const added = await load(listed)
  if (!added) return
  // PrimeVue hides the list a `setTimeout` after a choice: open it again after that, on the first
  // person added, where the row was (PrimeVue keeps the active option in `focusedOptionIndex`),
  // scrolled to it. The new count is PrimeVue's status message (`searchMessage`).
  setTimeout(() => {
    if (!combobox.value) return
    combobox.value.show()
    combobox.value.focusedOptionIndex = listed.length
    // Once the list is drawn again.
    setTimeout(() => combobox.value?.scrollInView(listed.length))
  })
}

// PrimeVue's status region reads its empty message whenever the list is closed, as while the next
// page loads: blank unless no one is listed, so it never says "No one found." over a list.
const emptyMessage = computed(() =>
  suggestions.value.length ? '' : (props.emptyText ?? 'No one found.'),
)
// PrimeVue's status message after each answer, counting people, not the last row.
const searchMessage = computed(() => {
  const people = suggestions.value.filter((option) => !isMore(option)).length
  const [one, many] = props.noun ?? ['person', 'people']
  return `${people} ${people === 1 ? one : many} listed.`
})

// PrimeVue cancels every Esc in the field, its list open or not, so a dialog's own Esc never came
// (UI-FRM-14, TD-137). With the list closed, only PrimeVue's cancel is turned off (in capture, then
// restored on the way out): the key still reaches what's around the picker, a popover's Esc, an
// edit form's own `.prevent`, or the dialog. Out of scope: Esc while the list is open (PrimeVue's).
// PrimeVue's Tab chooses the highlighted option, then takes focus back to the field: in a browse
// picker its own choice is highlighted as the list opens, so Tab out of it came straight back. So
// the highlight is dropped first when it's the choice (choosing it again changes nothing). Out of
// scope: Tab after arrowing to another option (PrimeVue's, in every picker).
// Esc also drops PrimeVue's debounced search still to come, which opened the list again after Esc
// closed it (an answer already on its way doesn't).
// Enter submits the form around the picker unless an option is highlighted: not over text that names
// no one, which would be saved as no one. PrimeVue, which closes the list on it, isn't told either.
function onKeydownCapture(event: KeyboardEvent) {
  const field = event.target as HTMLElement
  const box = combobox.value
  if (event.key === 'Enter' && field.id === props.id && hasText()) {
    event.preventDefault()
    if (box?.focusedOptionIndex === -1) event.stopPropagation()
  }
  if (event.key === 'Escape' && field.id === props.id && box?.searchTimeout)
    clearTimeout(box.searchTimeout)
  if (props.browse && event.key === 'Tab' && field.id === props.id && box) {
    const highlighted = suggestions.value[box.focusedOptionIndex]
    if (highlighted && !isMore(highlighted) && highlighted.user_id === model.value?.user_id)
      box.focusedOptionIndex = -1
  }
  if (
    event.key === 'Escape' &&
    field.id === props.id &&
    field.getAttribute('aria-expanded') !== 'true'
  )
    Object.defineProperty(event, 'preventDefault', { value: () => {}, configurable: true })
}
function onKeydown(event: KeyboardEvent) {
  if (Object.prototype.hasOwnProperty.call(event, 'preventDefault'))
    delete (event as { preventDefault?: unknown }).preventDefault
}

// After the click that focused it has put the caret where it was pressed; only while it still has
// focus, since `select()` on a field that lost it takes focus back (a quick Tab came straight back).
function selectText(event: Event) {
  const field = event.target as HTMLInputElement
  if (props.browse) setTimeout(() => document.activeElement === field && field.select())
}

// `hasText`: text is typed that names no one (yet), so a null model doesn't mean an emptied field.
defineExpose({ focus: () => document.getElementById(props.id)?.focus(), hasText })
</script>

<template>
  <div class="flex flex-col gap-2" @keydown.capture="onKeydownCapture" @keydown="onKeydown">
    <div :id="layerId" ref="layer" class="fixed z-(--z-popover)" />
    <FormField
      :id="id"
      :label="label"
      :required="required"
      :help="help"
      :error="error"
      :described-by="
        [describedBy, searchFailed ? failedId : ''].filter(Boolean).join(' ') || undefined
      "
    >
      <template #default="{ describedBy: fieldDescribedBy, invalid }">
        <AutoComplete
          ref="combobox"
          :model-value="value"
          :input-id="id"
          :suggestions="suggestions"
          :option-label="optionLabel"
          force-selection
          :disabled="disabled"
          :complete-on-focus="browse ? !error : !model"
          :append-to="`#${layerId}`"
          scroll-height="none"
          :pt="{
            // Not a Tab stop once it scrolls (Chrome makes such a box one): its options are reached
            // by the arrow keys from the field (`aria-activedescendant`) (S4-C15, TD-155).
            list: { id: listId, class: 'max-h-56 overflow-y-auto', tabindex: -1 },
            // Wrapped: a requirement's title can be long (UI-FRM-12, WCAG 1.4.10).
            option: { class: 'shrink-0 whitespace-normal wrap-anywhere' },
          }"
          :empty-search-message="emptyMessage"
          :search-message="searchMessage"
          :input-props="{
            'aria-required': required ? 'true' : undefined,
            'aria-invalid': invalid ? 'true' : undefined,
            'aria-describedby': fieldDescribedBy,
            autocomplete: 'off',
            'aria-controls': listId,
          }"
          :invalid="invalid"
          :input-class="[
            'min-h-(--control-height) w-full',
            invalid ? 'border-2 border-tone-danger-edge' : '',
          ]"
          :class="['w-full', wide ? 'max-w-full' : 'max-w-80']"
          @complete="complete($event.query)"
          @before-show="beforeShow"
          @focus="selectText"
          @update:model-value="changed"
        >
          <template #option="{ option }">
            <span :class="isMore(option) ? 'text-text-muted' : undefined">{{
              optionLabel(option)
            }}</span>
          </template>
        </AutoComplete>
      </template>
    </FormField>
    <p
      v-if="searchFailed"
      :id="failedId"
      class="m-0 flex items-center gap-1 text-sm text-tone-danger-fg"
    >
      <Icon name="alert" />{{ SEARCH_FAILED }}
    </p>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </div>
</template>
