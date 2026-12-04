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
import { computed } from 'vue'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import {
  calendarDay,
  DEACTIVATED,
  DELETED,
  HISTORY_FIELD,
  PRIORITY,
  REQUIREMENT_STATUS,
  RESTRICTION_CATEGORY,
  RESTRICTION_LEVEL,
  SEVERITY,
  SYSTEM_ACTOR,
  TASK_STATUS,
  type BadgeLabel,
} from '@/app/labels'

import Badge from './Badge.vue'
import CursorFeed from './CursorFeed.vue'

type Entry = components['schemas']['ActivityEntry']
// A part of an entry's sentence: plain words, or a value that may carry a badge.
type Part = string | { text: string; badge?: BadgeLabel }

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
// The item a link's other side is: a task's requirement, a requirement's task.
const other = computed(() => (props.kind === 'task' ? 'requirement' : 'task'))

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function value(entry: Entry, which: 'old' | 'new'): Part {
  const raw = which === 'old' ? entry.old_value : entry.new_value
  const name = which === 'old' ? entry.old_value_name : entry.new_value_name
  const active = which === 'old' ? entry.old_value_is_active : entry.new_value_is_active
  switch (entry.field_changed) {
    case 'status':
      if (!raw) return 'none'
      return entry.entity_type === 'task'
        ? TASK_STATUS[raw as keyof typeof TASK_STATUS].label
        : REQUIREMENT_STATUS[raw as keyof typeof REQUIREMENT_STATUS].label
    case 'severity':
      return raw ? SEVERITY[raw as keyof typeof SEVERITY].label : 'none'
    case 'start_date':
    case 'due_date':
      return raw ? calendarDay(raw) : 'none'
    case 'time_estimate':
      return raw ? Number(raw).toLocaleString() : 'none'
    case 'priority':
      return raw ? PRIORITY[raw as keyof typeof PRIORITY] : 'none'
    case 'restriction_level':
      return raw
        ? RESTRICTION_LEVEL[raw as keyof typeof RESTRICTION_LEVEL].label
        : "the project's level"
    case 'restriction_categories':
      return raw
        ? raw
            .split(',')
            .map((c) => RESTRICTION_CATEGORY[c as keyof typeof RESTRICTION_CATEGORY])
            .join(', ')
        : 'none'
    case 'parent_requirement_id':
    case 'requirement_id':
      if (!raw) return entry.field_changed === 'requirement_id' ? 'none' : 'the top level'
      return { text: name ?? '', badge: active === false ? DELETED : undefined }
    case 'workstream_id':
      // An archived workstream is still named; workstreams are never deleted.
      return raw ? (name ?? '') : 'none'
    case 'phase_id':
      // A phase is deleted for good once nothing uses it: the server has no name left for it.
      return raw ? (name ?? 'a deleted phase') : 'none'
    default:
      // A person: an assignee or reviewer may be none.
      if (!raw) return 'none'
      return { text: name ?? '', badge: active === false ? DEACTIVATED : undefined }
  }
}

// A request's status entries, by the status it moved to.
const REQUEST_STATUS_SENTENCE = new Map([
  ['approved', 'approved the approval request'],
  ['rejected', 'rejected the approval request'],
  ['cancelled', 'cancelled the approval request'],
])

// An approval request's entry: the server logs only these five (DL-388, DL-397).
function requestSentence(entry: Entry): Part[] {
  if (entry.action === 'created') return ['requested approval']
  if (entry.field_changed === 'approver_id') {
    return ['replaced approver', value(entry, 'old'), 'with', value(entry, 'new')]
  }
  const status =
    entry.field_changed === 'status' && REQUEST_STATUS_SENTENCE.get(entry.new_value ?? '')
  return [status || 'made a change to the approval request']
}

function sentence(entry: Entry): Part[] {
  if (entry.entity_type === 'approval_request') return requestSentence(entry)
  if (entry.action === 'created') return [`created the ${props.kind}`]
  if (entry.action === 'deleted') return ['deleted it']
  if (entry.action === 'restored') return ['restored it']
  // A requirement's delete detaching its tasks logs the other side's ID as the old value, on
  // both (DL-413, TD-134).
  if (entry.action === 'unlinked') {
    if (!entry.old_value_name) return [`unlinked a ${other.value}`]
    const deleted = entry.old_value_is_active === false ? DELETED : undefined
    return [`unlinked ${other.value}`, { text: entry.old_value_name, badge: deleted }]
  }
  if (entry.field_changed === 'approved_revision_id') {
    return entry.new_value_name ? [`approved revision ${entry.new_value_name}`] : ['approved it']
  }
  const field = entry.field_changed && HISTORY_FIELD[entry.field_changed]
  if (entry.action !== 'updated' || !field) return ['made a change']
  return [`changed the ${field} from`, value(entry, 'old'), 'to', value(entry, 'new')]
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
        <!-- Running text with real spaces, not a flex row's gaps: the words are read as a
             sentence ("Ben Ortiz changed…"), not run together. -->
        <p class="m-0">
          <span class="font-medium">{{ entry.changed_by_name ?? SYSTEM_ACTOR }}</span>
          <template v-if="entry.changed_by_is_active === false"
            >{{ ' '
            }}<Badge :tone="DEACTIVATED.tone" :icon="DEACTIVATED.icon">{{
              DEACTIVATED.label
            }}</Badge></template
          >
          <template v-for="(part, index) in sentence(entry)" :key="index"
            >{{ ' ' }}<template v-if="typeof part === 'string'">{{ part }}</template
            ><template v-else
              ><span class="font-medium">{{ part.text }}</span
              ><template v-if="part.badge"
                >{{ ' '
                }}<Badge :tone="part.badge.tone" :icon="part.badge.icon">{{
                  part.badge.label
                }}</Badge></template
              ></template
            ></template
          >
        </p>
        <time :datetime="entry.changed_at" class="text-sm text-text-muted">{{
          timeFormat.format(new Date(entry.changed_at))
        }}</time>
      </template>
    </CursorFeed>
  </div>
</template>
