<script setup lang="ts">
// A task's facts as term and value groups for a `dl` around them (DL-436), one `part` at a time
// for the details' groups (DL-448, DL-451): `people`, `planning`, `requirement`, `restriction`,
// and `reporter` (the one person edit mode keeps, the form having fields for the others); and
// `summary`, Assignee and Phase as one-line facts for the summary line (R16.2's pick (b), S4-C16a),
// so `people` and `planning` drop them.
// Assignee and Reviewer (a deactivated one with
// the badge, UI-FBK-6), Reporter, Phase, Workstream, Start and Due dates, Estimate and Time taken
// (unit-agnostic numbers, DL-411), the Requirement it delivers (a link; one in the trash marked
// "Deleted", DL-438) or the "No requirement" flag (design-doc §6), and the Restriction that
// applies (DL-265).
import { computed } from 'vue'

import type { components } from '@/api/schema'
import { calendarDay, DEACTIVATED, DELETED, NO_REQUIREMENT, NO_RESTRICTION } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import RestrictionBadge, { hasRestrictionBadge } from '@/views/project/RestrictionBadge.vue'

type Task = components['schemas']['TaskRead']

const props = defineProps<{
  projectKey: string
  task: Task
  part: 'summary' | 'people' | 'reporter' | 'planning' | 'requirement' | 'restriction'
  /** In edit mode, whether the user may change the restriction (from ⋯ More actions). */
  restrictable?: boolean
  /** In view mode: each term beside its value (DL-491). */
  inline?: boolean
}>()

const pair = computed(() => (props.inline ? 'flex gap-2' : 'flex flex-col gap-1'))
const term = computed(() => (props.inline ? 'min-w-28 shrink-0 leading-6' : ''))

// The restriction that applies, as the badge takes it.
const restriction = computed(() => ({
  restriction_level: props.task.effective_restriction_level,
  restriction_categories: props.task.effective_restriction_categories,
}))
const day = (value: string | null) => (value ? calendarDay(value) : 'None')
const amount = (value: string | null) => (value === null ? 'None' : Number(value).toLocaleString())

const people = computed(() =>
  [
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
  ].filter((person) => props.part === 'people' || person.term === 'Reporter'),
)
const planning = computed(() => [
  { term: 'Workstream', value: props.task.workstream_name ?? 'None' },
  { term: 'Start date', value: day(props.task.start_date) },
  { term: 'Due date', value: day(props.task.due_date) },
  { term: 'Estimate', value: amount(props.task.time_estimate) },
  { term: 'Time taken', value: amount(props.task.time_taken) },
])
</script>

<template>
  <template v-if="part === 'summary'">
    <!-- A name or phase stays on one line when it fits and breaks when it can't (the 400 px
         pane, a 320 px window; WCAG 1.4.10, owner at S4-C16a's review). -->
    <div class="flex min-w-0 items-baseline gap-1">
      <dt class="text-sm font-medium text-text-muted">Assignee</dt>
      <dd class="m-0 min-w-0 break-words">
        <template v-if="task.assignee_name"
          >{{ task.assignee_name }}
          <Badge
            v-if="task.assignee_is_active === false"
            :tone="DEACTIVATED.tone"
            :icon="DEACTIVATED.icon"
            >{{ DEACTIVATED.label }}</Badge
          ></template
        >
        <template v-else>Unassigned</template>
      </dd>
    </div>
    <div class="flex min-w-0 items-baseline gap-1">
      <dt class="text-sm font-medium text-text-muted">Phase</dt>
      <dd class="m-0 min-w-0 break-words">{{ task.phase_name ?? 'None' }}</dd>
    </div>
  </template>
  <template v-if="part === 'people' || part === 'reporter'">
    <div v-for="person in people" :key="person.term" :class="pair">
      <dt class="text-sm font-medium text-text-muted" :class="term">{{ person.term }}</dt>
      <dd class="m-0 min-w-0 break-words flex flex-wrap items-center gap-2">
        <template v-if="person.name"
          >{{ person.name }}
          <Badge v-if="person.active === false" :tone="DEACTIVATED.tone" :icon="DEACTIVATED.icon">{{
            DEACTIVATED.label
          }}</Badge></template
        >
        <template v-else>{{ person.none }}</template>
      </dd>
    </div>
  </template>
  <div v-if="part === 'requirement'" :class="pair">
    <dt class="text-sm font-medium text-text-muted" :class="term">Requirement</dt>
    <dd class="m-0 min-w-0 break-words">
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
  <div v-for="fact in part === 'planning' ? planning : []" :key="fact.term" :class="pair">
    <dt class="text-sm font-medium text-text-muted" :class="term">{{ fact.term }}</dt>
    <dd class="m-0 min-w-0 break-words">{{ fact.value }}</dd>
  </div>
  <div v-if="part === 'restriction'" :class="pair">
    <dt class="text-sm font-medium text-text-muted" :class="term">Restriction</dt>
    <!-- The restriction that applies, its own with the project's (DL-265). -->
    <dd class="m-0 min-w-0 break-words">
      <RestrictionBadge v-if="hasRestrictionBadge(restriction)" :project="restriction" />
      <template v-else>{{ NO_RESTRICTION.label }}</template>
      <!-- In edit mode: it's changed apart from the form (DL-251). -->
      <span v-if="part === 'restriction' && restrictable" class="block text-sm text-text-muted"
        >Changed from Actions once you've saved or cancelled.</span
      >
    </dd>
  </div>
</template>
