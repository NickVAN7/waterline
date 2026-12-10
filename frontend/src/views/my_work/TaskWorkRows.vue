<script setup lang="ts">
// My work's task rows (S3-C29, design-doc §11), for Assigned to you and Waiting for your review:
// one bordered list of compact rows (DL-334), each the title linking to the task's page, its ID,
// the project, the status badge, a High or Critical badge (the board's, S3-C18), and the due date,
// marked Overdue when it's before `today` (the browser's date, DL-415). With `assignee` (Waiting
// for your review), whose task it is ("Deactivated" beside a deactivated one), or Unassigned (DL-448).
import type { components } from '@/api/schema'
import { calendarDay, DEACTIVATED, OVERDUE, PRIORITY_BADGE, TASK_STATUS } from '@/app/labels'
import Badge from '@/components/Badge.vue'

type TaskWorkItem = components['schemas']['TaskWorkItem']

defineProps<{ tasks: TaskWorkItem[]; today: string; assignee?: boolean }>()
</script>

<template>
  <ul
    class="m-0 list-none divide-y divide-border-subtle rounded-lg border border-border-subtle p-0"
  >
    <li
      v-for="task in tasks"
      :key="task.id"
      class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1 hover:bg-hover"
    >
      <RouterLink
        :to="{
          name: 'project-task',
          params: { orgSlug: task.organization_slug, key: task.project_key, number: task.number },
        }"
        class="min-w-0 font-medium break-words"
        >{{ task.title }}</RouterLink
      >
      <span class="font-mono text-sm text-text-muted"
        >{{ task.project_key }}-TA-{{ task.number }}</span
      >
      <span class="text-sm text-text-muted"
        ><span class="sr-only">Project: </span>{{ task.project_name }}</span
      >
      <span v-if="assignee" class="flex flex-wrap items-center gap-2 text-sm text-text-muted"
        ><template v-if="task.assignee_name"
          >Assignee: {{ task.assignee_name }}
          <!-- UI-FBK-6: the badge wherever a deactivated person is named. -->
          <Badge
            v-if="task.assignee_is_active === false"
            :tone="DEACTIVATED.tone"
            :icon="DEACTIVATED.icon"
            >{{ DEACTIVATED.label }}</Badge
          ></template
        ><template v-else>Unassigned</template></span
      >
      <span class="ml-auto flex flex-wrap items-center gap-2">
        <span v-if="task.due_date" class="text-sm text-text-muted"
          >Due {{ calendarDay(task.due_date) }}</span
        >
        <Badge
          v-if="task.due_date && task.due_date < today"
          :tone="OVERDUE.tone"
          :icon="OVERDUE.icon"
        >
          {{ OVERDUE.label }}
        </Badge>
        <Badge
          v-if="PRIORITY_BADGE[task.priority]"
          :tone="PRIORITY_BADGE[task.priority]!.tone"
          :icon="PRIORITY_BADGE[task.priority]!.icon"
          ><span class="sr-only">Priority: </span>{{ PRIORITY_BADGE[task.priority]!.label }}</Badge
        >
        <Badge :tone="TASK_STATUS[task.status].tone" :icon="TASK_STATUS[task.status].icon"
          ><span class="sr-only">Status: </span>{{ TASK_STATUS[task.status].label }}</Badge
        >
      </span>
    </li>
  </ul>
</template>
