<script setup lang="ts">
// A requirement's facts as term and value groups for a `dl` around them (DL-325), one `part` at a
// time for the details' groups (DL-448, DL-451): `classification`, its Parent and Restriction
// (beside the Priority field in edit mode, F17), `people`, its Reporter (edit mode's), or `summary`,
// the Reporter as a one-line fact for the summary line (R16.2's pick (b), S4-C16a). `ancestorLink`
// is where the parent's ID goes.
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

import type { components } from '@/api/schema'
import { DEACTIVATED, NO_RESTRICTION } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import RestrictionBadge from '@/views/project/RestrictionBadge.vue'

const props = defineProps<{
  projectKey: string
  requirement: components['schemas']['RequirementRead']
  ancestorLink: (number: number) => RouteLocationRaw
  part: 'classification' | 'people' | 'summary'
  /** In view mode: each term beside its value (DL-491). */
  inline?: boolean
}>()

const pair = computed(() => (props.inline ? 'flex gap-2' : 'flex flex-col gap-1'))
const term = computed(() => (props.inline ? 'min-w-28 shrink-0 leading-6' : ''))

const parent = computed(() => props.requirement.ancestors.at(-1))
</script>

<template>
  <!-- The name stays on one line when it fits and breaks when it can't (WCAG 1.4.10). -->
  <div v-if="part === 'summary'" class="flex min-w-0 items-baseline gap-1">
    <dt class="text-sm font-medium text-text-muted">Reporter</dt>
    <dd class="m-0 min-w-0 break-words">
      {{ requirement.reporter_name }}
      <Badge
        v-if="!requirement.reporter_is_active"
        :tone="DEACTIVATED.tone"
        :icon="DEACTIVATED.icon"
        >{{ DEACTIVATED.label }}</Badge
      >
    </dd>
  </div>
  <div v-else-if="part === 'people'" :class="pair">
    <dt class="text-sm font-medium text-text-muted" :class="term">Reporter</dt>
    <dd class="m-0 min-w-0 break-words flex flex-wrap items-center gap-2">
      {{ requirement.reporter_name }}
      <Badge
        v-if="!requirement.reporter_is_active"
        :tone="DEACTIVATED.tone"
        :icon="DEACTIVATED.icon"
        >{{ DEACTIVATED.label }}</Badge
      >
    </dd>
  </div>
  <template v-else>
    <div :class="pair">
      <dt class="text-sm font-medium text-text-muted" :class="term">Parent</dt>
      <dd v-if="parent" class="m-0 min-w-0 break-words">
        <RouterLink :to="ancestorLink(parent.number)" class="font-mono"
          >{{ projectKey }}-RQ-{{ parent.number }}</RouterLink
        >
        {{ parent.title }}
      </dd>
      <dd v-else class="m-0 min-w-0 break-words">None</dd>
    </div>
    <div :class="pair">
      <dt class="text-sm font-medium text-text-muted" :class="term">Restriction</dt>
      <!-- The restriction that applies, its own with the project's (DL-265). -->
      <dd class="m-0 min-w-0 break-words">
        <RestrictionBadge
          v-if="
            requirement.effective_restriction_level ||
            requirement.effective_restriction_categories.length
          "
          :project="{
            restriction_level: requirement.effective_restriction_level,
            restriction_categories: requirement.effective_restriction_categories,
          }"
        />
        <template v-else>{{ NO_RESTRICTION.label }}</template>
      </dd>
    </div>
  </template>
</template>
