<script setup lang="ts">
// The selected project's pages in the sidebar (UI-SHL-6), in the inventory's order: Home, then
// Requirements, Tasks, Timeline, and Workstreams for those who may read their content
// (`requirement.view`, `task.view`, `phase.view`, `workstream.view`; an export-controlled
// project's inherited admins may not, design-doc §3.1), then Settings for anyone who sees the
// project (`project.view`): General, Members, Activity, and Trash are its tabs (DL-470). A module's
// link arrives with its slice: no module can be enabled before it ships (DL-136).
import { allows } from '@/composables/allowedActions'
import type { Project } from '@/stores/currentOrg'
import { settingsLink } from '@/views/project/settings'

import SidebarLink from './SidebarLink.vue'

defineProps<{ project: Project; orgSlug: string | undefined }>()
</script>

<template>
  <nav aria-label="Project" class="flex flex-col gap-1">
    <SidebarLink :to="{ name: 'project-home', params: { orgSlug, key: project.key } }">
      Home
    </SidebarLink>
    <SidebarLink
      v-if="allows(project, 'requirement.view')"
      :to="{ name: 'project-requirements', params: { orgSlug, key: project.key } }"
    >
      Requirements
    </SidebarLink>
    <!-- The backlog: Tasks' first view, current on the board too (DL-425, DL-430). -->
    <SidebarLink
      v-if="allows(project, 'task.view')"
      :to="{ name: 'project-backlog', params: { orgSlug, key: project.key } }"
      :also-on="['project-board']"
    >
      Tasks
    </SidebarLink>
    <SidebarLink
      v-if="allows(project, 'phase.view')"
      :to="{ name: 'project-timeline', params: { orgSlug, key: project.key } }"
    >
      Timeline
    </SidebarLink>
    <SidebarLink
      v-if="allows(project, 'workstream.view')"
      :to="{ name: 'project-workstreams', params: { orgSlug, key: project.key } }"
    >
      Workstreams
    </SidebarLink>
    <!-- Its tabs are pages of their own, and Access review is under Members (DL-470). -->
    <SidebarLink
      v-if="allows(project, 'project.view')"
      :to="settingsLink(project, orgSlug)"
      :also-on="[
        'project-settings',
        'project-members',
        'project-activity',
        'project-trash',
        'project-access',
      ]"
    >
      Settings
    </SidebarLink>
  </nav>
</template>
