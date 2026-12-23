<script setup lang="ts">
// My work's summary tiles (DL-349, S3-C29): Approvals waiting, Assigned to you, Waiting for your
// review, and Overdue or due this week (the overdue part said too), each a link to its section
// with its text, then its count ("Approvals waiting, 2"), a zero shown as such, never color alone;
// the overdue part as the Overdue badge. A section's count the server couldn't read says so, its section
// holding the Try again; the due counts, which have no section, have their own (`retry`). A
// tile's link moves focus to its section's heading, which scrolls it into view: the router leaves
// a hash alone. Before the counts arrive, a skeleton holds their place.
import { computed } from 'vue'

import type { components } from '@/api/schema'
import { OVERDUE } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import ErrorState from '@/components/ErrorState.vue'
import Skeleton from '@/components/Skeleton.vue'

type Sections = components['schemas']['WorkSections']
type Summary = components['schemas']['WorkSummary']

// `failures` and `live` as a section's (`MyWorkSection`): the due counts' error state is keyed and
// announced as any other.
const props = defineProps<{
  work?: { sections: Sections; summary: Summary }
  loading: boolean
  failures: number
  live: boolean
}>()
defineEmits<{ retry: [] }>()

// `ownRetry`: the due counts have no section to hold their Try again.
type Tile = {
  section: string
  count?: number
  text: string
  overdue?: number
  failed: string
  ownRetry?: boolean
}
const tiles = computed<Tile[]>(() => {
  if (!props.work) return []
  const { sections, summary } = props.work
  const { approvals, tasks, reviews } = sections
  return [
    {
      section: 'approvals',
      count: approvals.available ? approvals.total : undefined,
      text: approvals.total === 1 ? 'Approval waiting' : 'Approvals waiting',
      failed: "Couldn't load your approvals",
    },
    {
      section: 'tasks',
      count: tasks.available ? tasks.total : undefined,
      text: tasks.total === 1 ? 'Task assigned to you' : 'Tasks assigned to you',
      failed: "Couldn't load your tasks",
    },
    {
      section: 'reviews',
      count: reviews.available ? reviews.total : undefined,
      text: reviews.total === 1 ? 'Task waiting for your review' : 'Tasks waiting for your review',
      failed: "Couldn't load your reviews",
    },
    {
      section: 'tasks',
      count: summary.available ? summary.due_soon : undefined,
      text: 'Overdue or due this week',
      overdue: summary.available ? summary.overdue : undefined,
      failed: "Couldn't load your due dates",
      ownRetry: true,
    },
  ]
})

function go(section: string) {
  document.getElementById(`${section}-heading`)?.focus()
}
</script>

<template>
  <section aria-labelledby="summary-heading" :aria-busy="loading ? 'true' : 'false'">
    <h2 id="summary-heading" class="sr-only">Summary</h2>
    <Skeleton v-if="!work" />
    <ul v-else class="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
      <li
        v-for="tile in tiles"
        :key="tile.text"
        class="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface-raised p-3"
      >
        <ErrorState
          v-if="tile.count === undefined && tile.ownRetry"
          :key="failures"
          :live="live"
          thing="your due dates"
          :pending="loading"
          @retry="$emit('retry')"
        />
        <a
          v-else
          :href="`#${tile.section}-heading`"
          class="flex flex-1 flex-col gap-1 text-text no-underline hover:underline"
          @click.prevent="go(tile.section)"
        >
          <span v-if="tile.count === undefined" class="text-text-muted">{{ tile.failed }}</span>
          <template v-else>
            <span class="text-sm font-medium">{{ tile.text }}</span>
            <span class="sr-only">, </span>
            <span class="text-center text-2xl font-semibold">{{ tile.count }}</span>
            <template v-if="tile.overdue">
              <span class="sr-only">, </span>
              <span class="self-center"
                ><Badge :tone="OVERDUE.tone" :icon="OVERDUE.icon"
                  >{{ tile.overdue }} {{ OVERDUE.label.toLowerCase() }}</Badge
                ></span
              >
            </template>
          </template>
        </a>
      </li>
    </ul>
  </section>
</template>
