<script setup lang="ts">
// A task in the backlog's side panel, read-only (DL-425): its type, priority and (for a bug) its
// severity, assignee and reviewer (a deactivated one with the badge, UI-FBK-6), then its description through `MarkdownView` (the one
// sanitizing renderer, DL-140). Its ID and status are the panel's header (`changed` hands the
// task to the page for it). S3-C23's Task detail replaces it. A task gone since its link was made
// says so in place, and tells the page, which reloads its list (`gone`), as the requirement's.
import { computed, useId, watch } from 'vue'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { DEACTIVATED, PRIORITY, SEVERITY, taskTypeLabel } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import ErrorState from '@/components/ErrorState.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import Skeleton from '@/components/Skeleton.vue'
import { useLoad } from '@/composables/useLoad'
import type { Project } from '@/stores/currentOrg'

type Task = components['schemas']['TaskRead']

const props = defineProps<{ project: Project; number: number; focusHeading: () => void }>()
const emit = defineEmits<{ changed: [task: Task]; gone: [] }>()

const item = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/tasks/{number}', {
      params: { path: { key: props.project.key, number: props.number } },
    }),
  ),
)
void item.run()
const task = computed(() => item.data.value)
const gone = computed(() => item.error.value?.status === 404)
watch(gone, (is) => is && emit('gone'))
watch(item.data, (shown) => shown && emit('changed', shown))
// A Try again that loads it sends focus to the panel's title, its button gone (UI-FBK-15).
async function retry() {
  if (await item.run()) props.focusHeading()
}
const descriptionId = useId()
</script>

<template>
  <div class="flex flex-col gap-6">
    <p v-if="gone" class="m-0">
      This task isn't there any more: it may have been deleted, or the link is wrong.
    </p>
    <div v-else-if="!task" :aria-busy="item.loading.value ? 'true' : 'false'">
      <ErrorState
        v-if="item.error.value"
        :key="item.failures.value"
        :live="item.failures.value > 1"
        thing="this task"
        :pending="item.loading.value"
        @retry="retry"
      />
      <Skeleton v-else :rows="4" />
    </div>
    <template v-else>
      <!-- Two columns of term and value, as the requirement's (DL-325, DL-326). -->
      <dl class="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div class="flex flex-col gap-1">
          <dt class="text-sm font-medium text-text-muted">Type</dt>
          <dd class="m-0">{{ taskTypeLabel(task.type, project.type) }}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-sm font-medium text-text-muted">Priority</dt>
          <dd class="m-0">{{ PRIORITY[task.priority] }}</dd>
        </div>
        <div v-if="task.severity" class="flex flex-col gap-1">
          <dt class="text-sm font-medium text-text-muted">Severity</dt>
          <dd class="m-0">{{ SEVERITY[task.severity].label }}</dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-sm font-medium text-text-muted">Assignee</dt>
          <dd class="m-0">
            <span v-if="task.assignee_name" class="inline-flex flex-wrap items-center gap-2"
              >{{ task.assignee_name }}
              <Badge
                v-if="task.assignee_is_active === false"
                :tone="DEACTIVATED.tone"
                :icon="DEACTIVATED.icon"
                >{{ DEACTIVATED.label }}</Badge
              ></span
            >
            <template v-else>Unassigned</template>
          </dd>
        </div>
        <div class="flex flex-col gap-1">
          <dt class="text-sm font-medium text-text-muted">Reviewer</dt>
          <dd class="m-0">
            <span v-if="task.reviewer_name" class="inline-flex flex-wrap items-center gap-2"
              >{{ task.reviewer_name }}
              <Badge
                v-if="task.reviewer_is_active === false"
                :tone="DEACTIVATED.tone"
                :icon="DEACTIVATED.icon"
                >{{ DEACTIVATED.label }}</Badge
              ></span
            >
            <template v-else>None</template>
          </dd>
        </div>
      </dl>
      <section
        :aria-labelledby="descriptionId"
        class="flex flex-col gap-3 border-t border-border-subtle pt-6"
      >
        <!-- An h2 beside the panel's title: the description's own headings start at h3 (`level`
             2, UI-MD-1). -->
        <h2 :id="descriptionId" class="m-0 text-lg font-semibold">Description</h2>
        <MarkdownView v-if="task.description_md.trim()" :source="task.description_md" :level="2" />
        <p v-else class="m-0 text-sm text-text-muted">No description.</p>
      </section>
    </template>
    <!-- Outside the busy region, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">
      {{ item.loading.value && !task ? 'Loading the task…' : '' }}
    </p>
  </div>
</template>
