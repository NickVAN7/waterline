<script setup lang="ts">
// A requirement's or a task's History tab (design-doc §6.1, §10; DL-147, DL-160, DL-273 to
// DL-276; the task's S3-C24, DL-439): its entries newest first, in plain language, the names
// resolved by the server (a former member's included, with the "Deactivated" badge; "System" for
// an app command; a parent or requirement by its ID, with "Deleted" while it's in the trash; an
// approval's revision by its number). A cursor feed: "Show more" appends the next page
// (`CursorFeed`, UI-TBL-9). It reloads when the item changes (`stamp`), so a change made on the
// page shows here. A requirement's approval requests' entries come in the same feed, each saying
// whose it is (`entity_type`, DL-388, DL-395): requested, rejected, approved, cancelled, and an
// approver replaced (DL-397: a re-open round's approval logs nothing on the requirement, so the
// request's own entry is its only record). A task's title, description, type, time taken, and
// subtasks aren't logged (design-doc §10).
import { api, client } from '@/api/client'

import ActivityEntryText from './ActivityEntryText.vue'
import CursorFeed from './CursorFeed.vue'

const props = defineProps<{
  kind: 'requirement' | 'task'
  projectKey: string
  number: number
  stamp: string
  focusHeading: () => void | Promise<void>
}>()

const fetchPage = (before?: string) => {
  const params = { path: { key: props.projectKey, number: props.number }, query: { before } }
  return api(
    props.kind === 'task'
      ? client.GET('/api/projects/{key}/tasks/{number}/activity', { params })
      : client.GET('/api/projects/{key}/requirements/{number}/activity', { params }),
  )
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <h2 class="sr-only">History</h2>
    <CursorFeed
      :fetch-page="fetchPage"
      :stamp="stamp"
      :focus-heading="focusHeading"
      thing="the history"
      :noun="['entry', 'entries']"
      empty-heading="No history yet"
      :empty-text="`Changes to this ${kind} show here.`"
      :empty-level="3"
    >
      <template #item="{ item: entry }">
        <ActivityEntryText :entry="entry" />
      </template>
    </CursorFeed>
  </div>
</template>
