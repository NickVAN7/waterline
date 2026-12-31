<script setup lang="ts">
// Project settings' tabs (R13.4, DL-470): General, Members, Activity and Trash, each shown to who
// may open its page.
import { computed } from 'vue'

import PageTabs from '@/components/PageTabs.vue'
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
  <PageTabs
    class="-mt-3"
    label="Project settings"
    :tabs="
      tabs.map((tab) => ({
        label: tab.label,
        to: { name: tab.name, params: { key: project.key } },
        current: tab.id === current,
      }))
    "
  />
</template>
