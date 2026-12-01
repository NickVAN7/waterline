<script setup lang="ts">
// A task's facts that its Edit form doesn't change, as term and value groups for a `dl` around
// them (DL-436): the details grid in view mode, and beside the form's fields in edit mode, so the
// grid keeps its place, as the requirement's (F17). Assignee and Reviewer (a deactivated one with
// the badge, UI-FBK-6), Reporter, Phase, Workstream, Start and Due dates, Estimate and Time taken
// (unit-agnostic numbers, DL-411), the Requirement it delivers (a link; one in the trash marked
// "Deleted", DL-438) or the "No requirement" flag (design-doc §6), and the Restriction that
// applies (DL-265). In edit mode (S3-C23a) the form has fields for most: `part` picks the one fact
// that stays in each place there.
import { computed } from 'vue'

import type { components } from '@/api/schema'
import { DEACTIVATED, DELETED, NO_REQUIREMENT, NO_RESTRICTION } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import RestrictionBadge from '@/views/project/RestrictionBadge.vue'

type Task = components['schemas']['TaskRead']

const props = defineProps<{
  projectKey: string
  task: Task
  /** Only this fact: for edit mode, where the form's fields take the others' places. */
  part?: 'reporter' | 'requirement' | 'restriction'
  /** In edit mode, whether the user may change the restriction (from ⋯ More actions). */
  restrictable?: boolean
}>()
const shows = (fact: 'people' | 'reporter' | 'requirement' | 'plain' | 'restriction') =>
  !props.part || props.part === fact

// A date-only value is the calendar day itself: read as local, not as UTC midnight, which shows
// the day before west of UTC.
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
function day(value: string | null) {
  if (!value) return 'None'
  const [year, month, date] = value.split('-').map(Number)
  return dateFormat.format(new Date(year!, month! - 1, date!))
}
const amount = (value: string | null) => (value === null ? 'None' : Number(value).toLocaleString())

const people = computed(() =>
  [
    {
      term: 'Assignee',
      name: props.task.assignee_name,
      active: props.task.assignee_is_active,
      none: 'Unassigned',
    },
    {
      term: 'Reviewer',
      name: props.task.reviewer_name,
      active: props.task.reviewer_is_active,
      none: 'None',
    },
    {
      term: 'Reporter',
      name: props.task.reporter_name,
      active: props.task.reporter_is_active,
      none: 'None',
    },
  ].filter((person) => shows(person.term === 'Reporter' ? 'reporter' : 'people')),
)
const plain = computed(() => [
  { term: 'Phase', value: props.task.phase_name ?? 'None' },
  { term: 'Workstream', value: props.task.workstream_name ?? 'None' },
  { term: 'Start date', value: day(props.task.start_date) },
  { term: 'Due date', value: day(props.task.due_date) },
  { term: 'Estimate', value: amount(props.task.time_estimate) },
  { term: 'Time taken', value: amount(props.task.time_taken) },
])
</script>

<template>
  <div v-for="person in people" :key="person.term" class="flex flex-col gap-1">
    <dt class="text-sm font-medium text-text-muted">{{ person.term }}</dt>
    <dd class="m-0 flex flex-wrap items-center gap-2">
      <template v-if="person.name"
        >{{ person.name }}
        <Badge v-if="person.active === false" :tone="DEACTIVATED.tone" :icon="DEACTIVATED.icon">{{
          DEACTIVATED.label
        }}</Badge></template
      >
      <template v-else>{{ person.none }}</template>
    </dd>
  </div>
  <div v-if="shows('requirement')" class="flex flex-col gap-1">
    <dt class="text-sm font-medium text-text-muted">Requirement</dt>
    <dd class="m-0">
      <template v-if="task.requirement"
        ><!-- One in the trash has no page to open: its ID as text. -->
        <span v-if="task.requirement.deleted" class="font-mono"
          >{{ projectKey }}-RQ-{{ task.requirement.number }}</span
        ><RouterLink
          v-else
          :to="{
            name: 'project-requirement',
            params: { key: projectKey, number: task.requirement.number },
          }"
          class="font-mono"
          >{{ projectKey }}-RQ-{{ task.requirement.number }}</RouterLink
        >
        {{ task.requirement.title }}
        <Badge v-if="task.requirement.deleted" :tone="DELETED.tone" :icon="DELETED.icon">{{
          DELETED.label
        }}</Badge></template
      >
      <Badge v-else :tone="NO_REQUIREMENT.tone" :icon="NO_REQUIREMENT.icon">{{
        NO_REQUIREMENT.label
      }}</Badge>
    </dd>
  </div>
  <div v-for="fact in shows('plain') ? plain : []" :key="fact.term" class="flex flex-col gap-1">
    <dt class="text-sm font-medium text-text-muted">{{ fact.term }}</dt>
    <dd class="m-0">{{ fact.value }}</dd>
  </div>
  <div v-if="shows('restriction')" class="flex flex-col gap-1">
    <dt class="text-sm font-medium text-text-muted">Restriction</dt>
    <!-- The restriction that applies, its own with the project's (DL-265). -->
    <dd class="m-0">
      <RestrictionBadge
        v-if="task.effective_restriction_level || task.effective_restriction_categories.length"
        :project="{
          restriction_level: task.effective_restriction_level,
          restriction_categories: task.effective_restriction_categories,
        }"
      />
      <template v-else>{{ NO_RESTRICTION.label }}</template>
      <!-- In edit mode: it's changed apart from the form (DL-251). -->
      <span v-if="part === 'restriction' && restrictable" class="block text-sm text-text-muted"
        >Changed from More actions once you've saved or cancelled.</span
      >
    </dd>
  </div>
</template>
