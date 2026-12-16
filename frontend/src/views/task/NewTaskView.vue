<script setup lang="ts">
// Creating a task on a full page (`/{org_slug}/projects/{key}/tasks/new`; UI-SHL-12, DL-434): the
// create form, with what the dialog held when it was expanded (the history entry's state, so a
// browser reload brings back that, not what was typed here since), or an empty one. For those who
// may create tasks (`task.create`); anyone else who sees the project gets the 403 page. The
// project's requirements load for the Requirement field, for those who may read them. Created,
// the page is replaced by the Tasks tab it came from with the new task open, so Back goes to where
// the user came from; Cancel goes back there too (the history entry's `back`). Loading, the not-found page, and the redirect are `useProjectPage`'s.
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { projectCrumbs } from '@/app/crumbs'
import PageHeader from '@/components/PageHeader.vue'
import { allows } from '@/composables/allowedActions'
import { useLoad } from '@/composables/useLoad'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import { useProjectPage } from '@/views/project/useProjectPage'

import CreateTaskForm from './CreateTaskForm.vue'
import { readBack, readTaskDraft, readTasksTab } from './draft'

const WHO_TO_ASK = "Ask one of the project's admins if you need to add tasks to it."

const { key, project, notFound, retry, reload: reloadPage } = useProjectPage('project-task-new')
const router = useRouter()
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'task.create'))
const readsRequirements = computed(() => allows(loaded.value, 'requirement.view'))
const draft = readTaskDraft(router.options.history.state)
const tab = readTasksTab(router.options.history.state)
// Cancel goes back to where the dialog was opened (a requirement's page, say), else the tab.
const back = readBack(router.options.history.state)

const requirements = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/requirements', {
      params: { path: { key: loaded.value!.key } },
    }),
  ),
)
watch([allowed, readsRequirements], ([may, reads]) => may && reads && void requirements.run(), {
  immediate: true,
})

// A refused create: what the user may do, again; a page that turns into another settles
// (UI-FRM-7, UI-SHL-9).
const reload = () => reloadPage(() => allowed.value)

async function created(task: components['schemas']['TaskRead']) {
  await router.replace({
    name: tab,
    params: { key: loaded.value!.key },
    query: { open: `TA-${task.number}` },
  })
}
</script>

<template>
  <NotFoundView v-if="notFound" />
  <ForbiddenView v-else-if="loaded && !allowed" :who-to-ask="WHO_TO_ASK" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="6"
      @retry="retry"
    />
    <template v-else>
      <PageHeader
        title="Create a task"
        :crumbs="
          projectCrumbs(loaded, [
            { label: 'Tasks', to: { name: tab, params: { key: loaded.key } } },
            { label: 'Create a task' },
          ])
        "
      />
      <CreateTaskForm
        :project="loaded"
        :reads-requirements="readsRequirements"
        :requirements="requirements.data.value?.items ?? null"
        :requirements-failures="requirements.error.value ? requirements.failures.value : 0"
        :requirements-error="requirements.error.value"
        :requirements-pending="requirements.loading.value"
        :draft="draft"
        @created="created"
        @refused="reload"
        @stale="
          () => {
            // A gone requirement, or the project: its own answer says which (UI-FRM-7).
            void requirements.run()
            void reload()
          }
        "
        @retry-requirements="requirements.retry"
      >
        <RouterLink :to="back ?? { name: tab, params: { key: loaded.key } }">Cancel</RouterLink>
      </CreateTaskForm>
    </template>
    <p class="sr-only" aria-live="polite">
      {{ project.loading.value && !loaded ? 'Loading the project…' : '' }}
    </p>
  </div>
</template>
