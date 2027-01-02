<script setup lang="ts">
// A menu button opening a popover of links (UI-SHL-4, UI-SHL-6): PrimeVue's Popover (UI-STY-3).
// Past FILTER_AFTER links, a Filter button shows a filter field and moves focus to it. Following a
// link closes it. Opening it moves focus inside (the current link, or the first): the popover sits
// at the end of `<body>`, so Tab from the button would never reach it. Esc returns to the button.
// With `search`, the filter is the caller's server search (the project selector, DL-422): the
// typed text goes out (`filter`) after the filter bar's delay, the field stays while it's in use,
// and the popover says when it shows fewer links than match (`total`). Each answer is announced
// ("12 projects.", "No projects match.") in a polite region outside the list's `aria-busy`, which a
// screen reader holds back while it's set (DL-424).
import Popover from 'primevue/popover'
import { computed, h, nextTick, ref, useSlots, watch, type FunctionalComponent } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import { SEARCH_DELAY_MS } from '@/components/FilterBar.vue'
import { useAnnouncer } from '@/composables/useAnnouncer'
import Icon, { type IconName } from '@/components/Icon.vue'

export type PopoverLink = { id: string; label: string; detail?: string; to: RouteLocationRaw }

const props = defineProps<{
  /** The popover's accessible name, and the filter's subject ("Projects"). */
  name: string
  links: PopoverLink[]
  /** `links` in headed groups, shown while no filter is typed; an empty group isn't shown. */
  groups?: { label: string; icon?: IconName; links: PopoverLink[] }[]
  currentId?: string
  /** The links are loading (the list is `aria-busy`). */
  busy?: boolean
  /** The button fills its container, the arrow at its end (the sidebar's project selector). */
  wide?: boolean
  /** The filter searches on the server: `filter` sends the text, `links` are what it found. */
  search?: boolean
  /** One of `name`, for the search's announcement ("1 project"). */
  singular?: string
  /** How many match, when that's more than `links` holds. */
  total?: number
}>()
const emit = defineEmits<{ open: []; filter: [term: string] }>()

const FILTER_AFTER = 8

const popover = ref<InstanceType<typeof Popover>>()
const button = ref<HTMLButtonElement>()
// For an action in the footer that opens a dialog: focus back on the button first, so the dialog
// returns focus there.
defineExpose({ focus: () => button.value?.focus() })
const expanded = ref(false)
const filter = ref('')
const filtering = ref(false)
const filterInput = ref<HTMLInputElement>()

async function startFilter() {
  filtering.value = true
  await nextTick()
  filterInput.value?.focus()
}
const popoverId = `popover-${props.name.toLowerCase().replace(/\W+/g, '-')}`

const shown = computed(() => {
  const term = filter.value.trim().toLowerCase()
  if (!term || props.search) return props.links
  return props.links.filter((link) =>
    `${link.label} ${link.detail ?? ''}`.toLowerCase().includes(term),
  )
})

const grouped = computed(() => {
  const groups = props.groups?.filter((group) => group.links.length)
  return !filter.value.trim() && groups?.length ? groups : undefined
})

const slots = useSlots()

// The one link row, for the flat list and the groups. The current one is marked as the sidebar
// marks a page (UI-TOK-9), and has the `under-current` slot below it.
const LinkRow: FunctionalComponent<{ link: PopoverLink }> = ({ link }) => {
  const current = link.id === props.currentId
  const close = () => popover.value?.hide()
  return h('li', [
    h(
      RouterLink,
      {
        to: link.to,
        'aria-current': current ? 'true' : undefined,
        class: [
          'flex min-h-(--control-height) flex-col justify-center rounded-md pr-2 text-text no-underline',
          current
            ? 'ml-px border-l-3 border-accent bg-selected pl-2 font-semibold'
            : 'pl-3 hover:bg-hover',
        ],
        onClick: close,
      },
      () => [
        h('span', link.label),
        // So the name and detail aren't read as one word.
        ' ',
        link.detail ? h('span', { class: 'font-mono text-sm text-text-muted' }, link.detail) : null,
      ],
    ),
    current ? slots['under-current']?.({ close }) : null,
  ])
}

const more = computed(() =>
  props.total !== undefined && props.total > props.links.length ? props.total : 0,
)

let searching: ReturnType<typeof setTimeout> | undefined
// A search sent and not yet answered: its answer is announced.
let asked = false
watch(filter, (term) => {
  // Closing empties the filter; the next open loads afresh.
  if (!props.search || !expanded.value) return
  clearTimeout(searching)
  searching = setTimeout(() => {
    asked = true
    emit('filter', term.trim())
  }, SEARCH_DELAY_MS)
})

const { said: announcement, announce } = useAnnouncer()
watch(
  () => props.busy,
  (busy) => {
    if (busy || !asked) return
    asked = false
    // No total: the search failed, which its caller's alert says.
    if (props.total === undefined) return
    const count = props.total
    const plural = props.name.toLowerCase()
    announce(
      count
        ? `${count} ${count === 1 ? (props.singular ?? plural) : plural}.`
        : `No ${plural} match.`,
    )
  },
)

function toggle(event: Event) {
  if (!expanded.value) emit('open')
  popover.value?.toggle(event)
}

// Focus goes in once the links are there: opened while they load, or reloading while open (Try
// again), it waits for them, so it never drops with the control that started the load.
let focusWhenLoaded = false
// The control that had focus when a reload started while open (the filter for a search, Try
// again): it keeps focus if it's still there once loaded (UI-FBK-15).
let heldAtReload: Element | null = null

async function focusInside() {
  await nextTick()
  const root = document.getElementById(popoverId)
  const held = heldAtReload
  heldAtReload = null
  if (held?.isConnected && document.activeElement === held) return
  const target =
    root?.querySelector<HTMLElement>('input') ??
    root?.querySelector<HTMLElement>('a[aria-current]') ??
    root?.querySelector<HTMLElement>('li a') ??
    root?.querySelector<HTMLElement>('a, button')
  target?.focus()
}

async function onShow() {
  expanded.value = true
  focusWhenLoaded = Boolean(props.busy)
  await focusInside()
}

watch(
  () => props.busy,
  (busy) => {
    if (!expanded.value) return
    if (busy) {
      focusWhenLoaded = true
      heldAtReload = document.activeElement
      return
    }
    if (!focusWhenLoaded) return
    focusWhenLoaded = false
    void focusInside()
  },
)

function onHide() {
  expanded.value = false
  clearTimeout(searching)
  filter.value = ''
  filtering.value = false
}
</script>

<template>
  <button
    ref="button"
    type="button"
    aria-haspopup="dialog"
    :aria-expanded="expanded ? 'true' : 'false'"
    :aria-controls="expanded ? popoverId : undefined"
    :class="[
      'inline-flex min-h-(--control-height) max-w-full items-center gap-2 rounded-md border border-border bg-bg px-3 text-left text-text hover:bg-hover',
      wide && 'w-full justify-between',
    ]"
    @click="toggle"
  >
    <span class="break-words"><slot name="button" /></span>
    <Icon name="chevron-down" />
  </button>
  <Popover
    :id="popoverId"
    ref="popover"
    :aria-label="name"
    :aria-describedby="$slots.header ? `${popoverId}-header` : undefined"
    @show="onShow"
    @hide="onHide"
  >
    <div class="flex w-72 max-w-full flex-col gap-2">
      <!-- The popover's description, read with its name: focus goes straight to a link. -->
      <div v-if="$slots.header" :id="`${popoverId}-header`"><slot name="header" /></div>
      <!-- Kept while filtering: a server search can find fewer than it takes to show the button. -->
      <template v-if="filtering || links.length > FILTER_AFTER || more">
        <div v-if="filtering" class="flex flex-col gap-1">
          <label :for="`${popoverId}-filter`" class="text-sm font-medium"
            >Filter {{ name.toLowerCase() }}</label
          >
          <input
            :id="`${popoverId}-filter`"
            ref="filterInput"
            v-model="filter"
            type="search"
            autocomplete="off"
            :aria-describedby="more ? `${popoverId}-more` : undefined"
            class="min-h-(--control-height) rounded-md border border-border bg-bg px-3 text-text"
          />
        </div>
        <button
          v-else
          type="button"
          class="inline-flex min-h-(--control-height) items-center gap-2 self-start rounded-md pr-2 pl-3 text-text-muted hover:bg-hover hover:text-text"
          @click="startFilter"
        >
          <Icon name="search" />Filter {{ name.toLowerCase() }}
        </button>
      </template>
      <p v-if="search" class="sr-only" aria-live="polite">{{ announcement }}</p>
      <!-- The padding, and the scroll padding once it scrolls, keep a row's focus ring unclipped. -->
      <div
        v-if="grouped"
        :aria-busy="busy ? 'true' : 'false'"
        class="-mx-1 flex max-h-80 scroll-p-1 flex-col overflow-y-auto p-1"
      >
        <div
          v-for="(group, i) in grouped"
          :key="group.label"
          role="group"
          :aria-labelledby="`${popoverId}-g${i}`"
          :class="i > 0 && 'mt-2 border-t border-border-subtle pt-2'"
        >
          <p
            :id="`${popoverId}-g${i}`"
            class="m-0 flex items-center gap-2 pr-2 pl-3 text-sm font-semibold text-text"
          >
            <Icon v-if="group.icon" :name="group.icon" filled />{{ group.label }}
          </p>
          <ul class="m-0 flex list-none flex-col p-0">
            <LinkRow v-for="link in group.links" :key="link.id" :link="link" />
          </ul>
        </div>
      </div>
      <ul
        v-else
        :aria-busy="busy ? 'true' : 'false'"
        class="-mx-1 my-0 flex max-h-80 scroll-p-1 list-none flex-col overflow-y-auto p-1"
      >
        <LinkRow v-for="link in shown" :key="link.id" :link="link" />
        <li v-if="!shown.length" class="py-1 pr-2 pl-3 text-text-muted">
          <slot name="empty">No {{ name.toLowerCase() }} match.</slot>
        </li>
      </ul>
      <p
        v-if="more && !busy"
        :id="`${popoverId}-more`"
        class="m-0 pr-2 pl-3 text-sm text-text-muted"
      >
        Showing {{ links.length }} of {{ more }}. Filter to find the rest.
      </p>
      <slot name="footer" :close="() => popover?.hide()" />
    </div>
  </Popover>
</template>
