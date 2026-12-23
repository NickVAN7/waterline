<script setup lang="ts">
// A task's page (`/{org_slug}/projects/{key}/tasks/{number}`; S3-C23, DL-436): the project it's in,
// loaded and checked here, and the task itself (`TaskDetail`, shared with the Tasks side panel). A
// task missing or hidden from the user is the same not-found page (UI-FBK-14); one whose project's
// content is closed to them is the 403 page.
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { focusHeading } from '@/app/routeFocus'
import { allows } from '@/composables/allowedActions'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import { useProjectPage } from '@/views/project/useProjectPage'

import TaskDetail from './TaskDetail.vue'

const WHO_TO_ASK = "Ask one of the project's admins if you need its tasks."

const { key, project, notFound, retry, reload, whoToAsk } = useProjectPage('project-task')
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'task.view'))
const route = useRoute()
const router = useRouter()
const number = computed(() => Number(route.params.number))

// A refused change reloads what the user may do; false: the task has gone with the permission,
// and the page with it.
const reloadProject = () => reload(() => allowed.value)

function deleted(id: string) {
  void router.replace({
    name: 'project-backlog',
    params: { key: loaded.value!.key },
    state: { deleted: id },
  })
}
</script>

<template>
  <NotFoundView v-if="notFound" />
  <ForbiddenView v-else-if="loaded && !allowed" :who-to-ask="whoToAsk(WHO_TO_ASK)" />
  <TaskDetail
    v-else-if="loaded"
    :project="loaded"
    :number="number"
    :reload-project="reloadProject"
    :focus-heading="focusHeading"
    @deleted="deleted"
  />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      :project="project"
      :title="`${key.toUpperCase()}-TA-${number}`"
      :rows="6"
      @retry="retry"
    />
    <p class="sr-only" aria-live="polite">
      {{ project.loading.value ? 'Loading the project…' : '' }}
    </p>
  </div>
</template>
