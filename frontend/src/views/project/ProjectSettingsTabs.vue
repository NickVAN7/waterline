<script setup lang="ts">
// Project settings' tabs (R13.4, DL-470): General, Members, Activity and Trash, each shown to who
// may open its page; the current one marked by more than color (UI-TOK-9), as Tasks' views are;
// four of them, so they wrap at 320px (UI-SHL-7).
import { computed } from 'vue'

import { allows } from '@/composables/allowedActions'
import type { Project } from '@/stores/currentOrg'

import { hasSettings } from './settings'

const props = defineProps<{
  project: Project
  current: 'general' | 'members' | 'activity' | 'trash'
}>()

const tabs = computed(() =>
  [
    {
      id: 'general',
      name: 'project-settings',
      label: 'General',
      shown: hasSettings(props.project),
    },
    {
      id: 'members',
      name: 'project-members',
      label: 'Members',
      shown: allows(props.project, 'project.view'),
    },
    {
      id: 'activity',
      name: 'project-activity',
      label: 'Activity',
      shown: allows(props.project, 'project.view_activity'),
    },
    {
      id: 'trash',
      name: 'project-trash',
      label: 'Trash',
      shown: allows(props.project, 'requirement.view'),
    },
  ].filter((tab) => tab.shown),
)
</script>

<template>
  <nav
    aria-label="Project settings"
    class="-mt-3 flex flex-wrap gap-x-4 border-b border-border-subtle"
  >
    <RouterLink
      v-for="tab in tabs"
      :key="tab.id"
      :to="{ name: tab.name, params: { key: project.key } }"
      :aria-current="tab.id === current ? 'page' : undefined"
      :class="[
        '-mb-px px-1 pb-2 font-medium',
        // The bar only on the current tab: forced colors draw a transparent border too (TD-112).
        tab.id === current
          ? 'border-b-3 border-accent text-text'
          : 'text-text-muted hover:text-text',
      ]"
      >{{ tab.label }}</RouterLink
    >
  </nav>
</template>
