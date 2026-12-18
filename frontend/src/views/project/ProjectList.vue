<script setup lang="ts" generic="T extends components['schemas']['MyProjectItem']">
// A list of projects, each its star first (where `project.favorite` is allowed, DL-306, S4-C15),
// a link to its home with its key and, right-aligned, its status (an org's list), an archived
// one's Archived badge beside it, with each project's type (`withType`, DL-137). The page sends a
// star's change (`toggle`); `starring` is the one in flight. Each star is named by `data-star`
// (the project's id), so the page can put focus back on it. My work has its own compact rows
// (`MyProjectRows`, DL-334).
import type { components } from '@/api/schema'
import { PROJECT_ARCHIVED, PROJECT_STATUS, PROJECT_TYPE } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import FavoriteStar from '@/components/FavoriteStar.vue'
import { allows } from '@/composables/allowedActions'

withDefaults(
  defineProps<{
    projects: T[]
    withType?: boolean
    starring?: string
  }>(),
  { withType: false, starring: '' },
)
defineEmits<{ toggle: [project: T] }>()
</script>

<template>
  <ul class="m-0 flex list-none flex-col gap-2 p-0">
    <li
      v-for="project in projects"
      :key="project.id"
      class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border-subtle bg-surface-raised p-3"
    >
      <FavoriteStar
        v-if="allows(project, 'project.favorite')"
        :data-star="project.id"
        :name="project.name"
        :favorite="project.is_favorite"
        :pending="starring === project.id"
        @toggle="$emit('toggle', project)"
      />
      <RouterLink
        :to="{
          name: 'project-home',
          params: { orgSlug: project.organization_slug, key: project.key },
        }"
        class="font-medium"
      >
        {{ project.name }}
      </RouterLink>
      <span class="font-mono text-sm text-text-muted">{{ project.key }}</span>
      <span v-if="withType" class="text-sm text-text-muted">{{ PROJECT_TYPE[project.type] }}</span>
      <span class="ml-auto flex flex-wrap items-center gap-2">
        <Badge
          :tone="PROJECT_STATUS[project.status].tone"
          :icon="PROJECT_STATUS[project.status].icon"
        >
          {{ PROJECT_STATUS[project.status].label }}
        </Badge>
        <Badge v-if="project.archived" :tone="PROJECT_ARCHIVED.tone" :icon="PROJECT_ARCHIVED.icon">
          {{ PROJECT_ARCHIVED.label }}
        </Badge>
      </span>
    </li>
  </ul>
</template>
