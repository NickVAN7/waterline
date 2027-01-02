<script lang="ts">
import type { components } from '@/api/schema'

type Restriction = Pick<
  components['schemas']['ProjectRead'],
  'restriction_level' | 'restriction_categories'
>

/** Whether the badge draws anything: a level, or export control, the one category shown. */
export function hasRestrictionBadge(restriction: Restriction) {
  return (
    !!restriction.restriction_level ||
    restriction.restriction_categories.includes('export_controlled')
  )
}
</script>

<script setup lang="ts">
// A restriction badge: a project's in the project header, an item's effective one on its page
// (design-doc §3.1, UI-FBK-6, DL-137, DL-265): its
// level, then export control, as text, with the level's tone and icon, never color alone; the
// other categories aren't shown (DL-485). None with no level and no export control; export
// control with no level shows "No restriction level" in Internal's tone, as every rule treats it
// as Internal. A visually hidden "Restriction: " says what the badge is when it's read alone
// (DL-179).
import { computed } from 'vue'

import { EXPORT_CONTROLLED, NO_RESTRICTION_LEVEL, RESTRICTION_LEVEL } from '@/app/labels'
import Badge from '@/components/Badge.vue'

const props = defineProps<{ project: Restriction }>()

const level = computed(() =>
  props.project.restriction_level
    ? RESTRICTION_LEVEL[props.project.restriction_level]
    : NO_RESTRICTION_LEVEL,
)
</script>

<template>
  <Badge v-if="hasRestrictionBadge(project)" :tone="level.tone" :icon="level.icon"
    ><span class="sr-only">Restriction: </span>{{ level.label
    }}<template v-if="project.restriction_categories.includes('export_controlled')">
      · {{ EXPORT_CONTROLLED }}</template
    ></Badge
  >
</template>
