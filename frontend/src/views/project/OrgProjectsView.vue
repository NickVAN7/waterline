<script setup lang="ts">
// An org's projects (`/{org_slug}/projects`; DL-97): a list over `useListQuery`, so its page and
// its fixed filters (status, type) and Show archived are in the URL. New project is in the project
// selector (UI-SHL-6). Show archived widens the list, so it isn't a filter: Clear filters leaves
// it on (DL-420). A filter change keeps focus on its control and announces the count (UI-TBL-3).
// An org slug the user doesn't see is the not-found page.
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api, client, referenceFor } from '@/api/client'
import type { components } from '@/api/schema'
import { PROJECT_STATUS, PROJECT_TYPE } from '@/app/labels'
import { focusHeading, settlePage } from '@/app/routeFocus'
import { sendStar } from '@/app/star'
import Alert from '@/components/Alert.vue'
import Button, { BUTTON_BASE, VARIANTS } from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import ListSettingsMenu from '@/components/ListSettingsMenu.vue'
import PageHeader from '@/components/PageHeader.vue'
import Pagination from '@/components/Pagination.vue'
import SelectField from '@/components/SelectField.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { allows } from '@/composables/allowedActions'
import { useActionFailure } from '@/composables/useActionFailure'
import { useListQuery } from '@/composables/useListQuery'
import { useLoad } from '@/composables/useLoad'
import { useRouteOrg } from '@/composables/useRouteOrg'
import NotFoundView from '@/views/errors/NotFoundView.vue'

import ProjectList from './ProjectList.vue'

type Status = components['schemas']['ProjectStatus']
type Type = components['schemas']['ProjectType']

const router = useRouter()
const list = useListQuery({ limit: 25, filters: ['status', 'type', 'include_archived'] as const })
const org = useRouteOrg()

// A filter value the API doesn't know (an old or mistyped link, or an inherited name such as
// `constructor`, hence an own-property check) is ignored, so the list loads with that filter at "Any".
const status = computed(() => {
  const value = list.filter.value.status
  return Object.prototype.hasOwnProperty.call(PROJECT_STATUS, value) ? (value as Status) : ''
})
const type = computed(() => {
  const value = list.filter.value.type
  return Object.prototype.hasOwnProperty.call(PROJECT_TYPE, value) ? (value as Type) : ''
})
const archived = computed(() => list.filter.value.include_archived === 'true')
const filtering = computed(() => Boolean(status.value || type.value))

const page = useLoad(() =>
  api(
    client.GET('/api/orgs/{org_id}/projects', {
      params: {
        path: { org_id: org.value!.id },
        // The API's filters take lists; each fixed filter here sends one value.
        query: {
          limit: list.limit,
          offset: list.offset.value,
          ...(status.value ? { status: [status.value] } : {}),
          ...(type.value ? { type: [type.value] } : {}),
          ...(archived.value ? { include_archived: true } : {}),
        },
      },
    }),
  ),
)

watch(
  [org, list.params],
  () => {
    if (org.value) void page.run()
  },
  { immediate: true },
)
list.returnWhenEmpty(page.data)

const projects = computed(() => page.data.value)

// A project's star (S4-C15, TD-154): the list reloads after it, pending on the star meanwhile, and
// focus goes back to it, or to the alert, shown after the reload: the project may have gone (DL-303).
type Project = components['schemas']['MyProjectItem']
const starring = ref('')
const starred = ref('')
const {
  message: starFailure,
  count: starFailures,
  alert: starAlert,
  said,
  dismiss,
  reference: starReference,
} = useActionFailure()
let lastStar = ''

async function toggleStar(project: Project) {
  // One star change at a time, through its reload: a second press would send stale state.
  if (starring.value) return
  lastStar = project.id
  starring.value = project.id
  starFailure.value = ''
  starred.value = ''
  const sent = await sendStar(project)
  if ('done' in sent) starred.value = sent.done
  else {
    starFailure.value = sent.failed
    starFailures.value += 1
    starReference.value = referenceFor(sent.error)
  }
  await page.run()
  starring.value = ''
  await nextTick()
  if (page.error.value) return
  if (starFailure.value) starAlert.value?.focus()
  else await refocusStar()
}

// The star pressed if it's still listed; otherwise the `h1`.
async function refocusStar() {
  const star = document.querySelector<HTMLElement>(`[data-star="${lastStar}"]`)
  if (star) star.focus()
  else await focusHeading()
}
const dismissStarFailure = () => dismiss(refocusStar)

// The no-match heading names the filters (UI-FBK-8): "No projects match Status: On hold".
const noMatch = computed(() => {
  const named = [
    status.value ? `Status: ${PROJECT_STATUS[status.value].label}` : '',
    type.value ? `Type: ${PROJECT_TYPE[type.value]}` : '',
  ].filter(Boolean)
  return `No projects match ${named.join(', ')}`
})

const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  ...(Object.keys(PROJECT_STATUS) as Status[]).map((value) => ({
    value,
    label: PROJECT_STATUS[value].label,
  })),
]
const TYPE_OPTIONS = [
  { value: '', label: 'Any type' },
  ...(Object.keys(PROJECT_TYPE) as Type[]).map((value) => ({ value, label: PROJECT_TYPE[value] })),
]

function filterBy(name: 'status' | 'type' | 'include_archived', value: string) {
  void router.replace(list.filtered({ [name]: value }))
}

const statusField = ref<InstanceType<typeof SelectField>>()

// Clear filters returns focus to the first filter (UI-FBK-8).
async function clearFilters() {
  await router.replace(list.filtered({ status: '', type: '' }))
  await nextTick()
  statusField.value?.focus()
}

// The not-found page replaces this one after it loaded: its title and `h1` focus, like any 404.
watch(
  () => page.error.value?.status === 404,
  (gone) => {
    if (gone) void settlePage()
  },
)

const announcement = computed(() => {
  if (page.loading.value) return 'Loading projects…'
  const total = projects.value?.total
  if (total === undefined) return ''
  return total === 1 ? '1 project' : `${total} projects`
})
</script>

<template>
  <!-- An org the user doesn't see, or one they've lost since `/me` loaded (UI-FBK-14). -->
  <NotFoundView v-if="!org || page.error.value?.status === 404" />
  <div v-else class="flex flex-col gap-6">
    <PageHeader :title="`${org.name} projects`">
      <RouterLink
        v-if="allows(org, 'org_member.manage')"
        :to="{ name: 'org-overview', params: { orgSlug: org.slug } }"
        :class="[BUTTON_BASE, VARIANTS.secondary]"
        >Organization overview</RouterLink
      >
    </PageHeader>
    <div role="group" aria-label="Filters" class="flex flex-wrap gap-4">
      <SelectField
        id="projects-status"
        ref="statusField"
        :model-value="status"
        label="Status"
        :options="STATUS_OPTIONS"
        @update:model-value="filterBy('status', $event)"
      />
      <SelectField
        id="projects-type"
        :model-value="type"
        label="Type"
        :options="TYPE_OPTIONS"
        @update:model-value="filterBy('type', $event)"
      />
      <div class="ml-auto flex self-end">
        <ListSettingsMenu
          label="Show archived"
          :checked="archived"
          @change="filterBy('include_archived', $event ? 'true' : '')"
        />
      </div>
    </div>
    <SuccessStatus :message="starred" />
    <Alert
      v-if="starFailure"
      ref="starAlert"
      :key="starFailures"
      :reference="starReference"
      live
      dismissible
      @dismiss="dismissStarFailure"
      >{{ starFailure }}</Alert
    >
    <section
      aria-label="Projects"
      :aria-busy="page.loading.value ? 'true' : 'false'"
      class="flex flex-col gap-3"
    >
      <ErrorState
        v-if="page.error.value"
        :key="page.failures.value"
        :live="page.failures.value > 1"
        thing="the projects"
        :error="page.error.value"
        :pending="page.loading.value"
        @retry="page.retry"
      />
      <Skeleton v-else-if="!projects" />
      <EmptyState v-else-if="!projects.total && filtering" :heading="noMatch">
        Try another status or type, or clear the filters.
        <template #action>
          <Button variant="secondary" @click="clearFilters">Clear filters</Button>
        </template>
      </EmptyState>
      <!-- With Show archived off there may be archived ones, so it doesn't say there are none. -->
      <EmptyState
        v-else-if="!projects.total"
        :heading="archived ? 'No projects yet' : 'No active projects'"
      >
        {{
          allows(org, 'project.create')
            ? 'Projects created in this organization will appear here. Create one with New project, in the project selector.'
            : "Projects you're added to will appear here."
        }}
      </EmptyState>
      <template v-else>
        <ProjectList
          :projects="projects.items"
          with-type
          :starring="starring"
          @toggle="toggleStar"
        />
        <Pagination
          v-if="projects.total > list.limit"
          :offset="list.offset.value"
          :limit="list.limit"
          :total="projects.total"
          :count="projects.items.length"
          :link-to="list.linkTo"
        />
      </template>
    </section>
    <!-- Outside the busy region, where a screen reader holds changes back until it's done. -->
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <p class="sr-only" aria-live="polite">{{ said }}</p>
  </div>
</template>
