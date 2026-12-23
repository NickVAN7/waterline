<script setup lang="ts">
// One activity entry as text (design-doc §10): the actor ("System" for an app command, with the
// "Deactivated" badge for a former account), what they did in plain language (`entrySentence`),
// and when. An item's History and the project's Activity feed both draw it; the feed puts the
// entry's item first (the `item` slot).
import type { components } from '@/api/schema'
import { entrySentence } from '@/app/activity'
import { DEACTIVATED, SYSTEM_ACTOR } from '@/app/labels'

import Badge from './Badge.vue'

defineProps<{ entry: components['schemas']['ActivityEntry'] }>()
defineSlots<{ item?(): unknown }>()

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <!-- Running text with real spaces, not a flex row's gaps: the words are read as a sentence
       ("Ben Ortiz changed…"), not run together. -->
  <div class="flex flex-wrap items-baseline gap-x-2">
    <p class="m-0">
      <slot name="item" />
      <span class="font-medium">{{ entry.changed_by_name ?? SYSTEM_ACTOR }}</span>
      <template v-if="entry.changed_by_is_active === false"
        >{{ ' '
        }}<Badge :tone="DEACTIVATED.tone" :icon="DEACTIVATED.icon">{{
          DEACTIVATED.label
        }}</Badge></template
      >
      <template v-for="(part, index) in entrySentence(entry)" :key="index"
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
    <time :datetime="entry.changed_at" class="ml-auto text-sm whitespace-nowrap text-text-muted">{{
      timeFormat.format(new Date(entry.changed_at))
    }}</time>
  </div>
</template>
