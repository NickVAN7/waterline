<script setup lang="ts" generic="T">
// One section of My work (design-doc §11): its heading, then a skeleton while the page loads, its
// own error state when the server couldn't read it (TD-40), an empty state, or its items (the
// default slot). `failures` is the page's failed loads in a row, keying a failed Try again as a
// new alert; `live`, whether it's the one alert that announces itself and takes focus (UI-FBK-15).
// With `more`, a section past its first items says how many it shows and has "Show all N"
// (S3-C29, TD-37): the section's own endpoint, from the top, a page of 200 at a time, the rows
// shown in place of the first ones; focus goes to the first row the press brought.
import { computed, nextTick, onUnmounted, ref } from 'vue'

import { ApiError, NETWORK_ERROR } from '@/api/client'
import Alert from '@/components/Alert.vue'
import Button from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import Skeleton from '@/components/Skeleton.vue'
import { useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS, FORM_MESSAGES } from '@/composables/useFormErrors'

type Page = { items: T[]; total: number }

const props = defineProps<{
  id: string
  heading: string
  thing: string
  emptyHeading: string
  section: { available: boolean; items: T[]; total: number } | undefined
  loading: boolean
  failures: number
  live: boolean
  /** The section's own list (`GET /api/me/work/{section}`) and what its rows are, in a count. */
  more?: (offset: number) => Promise<Page>
  noun?: string
}>()
defineEmits<{ retry: [] }>()

// The rows "Show all" brought, kept through the page's reloads (a star's): the section is
// remounted, back to its first items, only when the page itself is.
const shown = ref<Page>()
const items = computed(() => shown.value?.items ?? props.section?.items ?? [])
const total = computed(() => shown.value?.total ?? props.section?.total ?? 0)
const pending = ref(false)
const failure = useActionFailure()
const failureAlert = failure.alert
const root = ref<HTMLElement>()
const moreButton = () => root.value?.querySelector<HTMLElement>('[data-more]')

async function showMore() {
  if (!props.more || pending.value) return
  const first = shown.value?.items.length ?? 0
  pending.value = true
  failure.message.value = ''
  failure.quiet()
  try {
    const page = await props.more(first)
    shown.value = { items: [...(shown.value?.items ?? []), ...page.items], total: page.total }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    await failure.show(
      `Couldn't load ${props.thing}. ${
        error.code === NETWORK_ERROR ? FORM_MESSAGES.network : FORM_MESSAGES.generic
      }`,
      error,
    )
    return
  } finally {
    pending.value = false
  }
  // Said outside the busy region: what the list now holds (UI-TBL-9), right even when it shrank.
  say(
    total.value > items.value.length
      ? `Showing ${items.value.length} of ${total.value} ${props.noun}.`
      : `Showing all ${items.value.length} ${props.noun}.`,
  )
  // The first row new to the list: from "Show all", the first row past what was shown before; the
  // last row if the list has shrunk since (the button has gone, and focus with it).
  await nextTick()
  const from = first || props.section!.items.length
  const rows = [...(root.value?.querySelectorAll('li') ?? [])]
  ;(rows[from] ?? rows.at(-1))?.querySelector<HTMLElement>('a')?.focus()
}

// A polite message, cleared and set again after a pause, so the same words are said again.
const said = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(announcing))
function say(message: string) {
  clearTimeout(announcing)
  said.value = ''
  announcing = setTimeout(() => (said.value = message), ANNOUNCE_DELAY_MS)
}

// The alert held focus: it goes back to the button that failed (UI-FBK-13).
const dismissFailure = () => failure.dismiss(() => moreButton()?.focus())
</script>

<template>
  <section
    ref="root"
    :aria-labelledby="`${id}-heading`"
    :aria-busy="loading ? 'true' : 'false'"
    class="flex flex-col gap-3"
  >
    <h2 :id="`${id}-heading`" tabindex="-1" class="m-0 text-lg font-semibold">{{ heading }}</h2>
    <Skeleton v-if="!section" />
    <ErrorState
      v-else-if="!section.available"
      :key="failures"
      :live="live"
      :thing="thing"
      :pending="loading"
      @retry="$emit('retry')"
    />
    <EmptyState v-else-if="!section.total" :heading="emptyHeading" :level="3">
      <slot name="empty" />
    </EmptyState>
    <template v-else>
      <slot :items="items" :total="total" />
      <div v-if="more && total > items.length" class="flex flex-wrap items-center gap-3">
        <p class="m-0 text-sm text-text-muted">
          Showing {{ items.length }} of {{ total }} {{ noun }}.
        </p>
        <Button data-more variant="secondary" :pending="pending" @click="showMore">{{
          shown ? `Show more ${noun}` : `Show all ${total} ${noun}`
        }}</Button>
      </div>
      <Alert
        v-if="failure.message.value"
        ref="failureAlert"
        :key="failure.count.value"
        :reference="failure.reference.value"
        live
        dismissible
        @dismiss="dismissFailure"
        >{{ failure.message.value }}</Alert
      >
    </template>
  </section>
  <!-- Outside the busy region, where a screen reader holds changes back until it's done. -->
  <p class="sr-only" aria-live="polite" data-said>{{ failure.said.value || said }}</p>
</template>
