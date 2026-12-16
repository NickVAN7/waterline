<script setup lang="ts">
// A project's home (`/{org_slug}/projects/{key}`; DL-97, design-doc §11): its header, with a
// status menu for those who may update the project (Q12f, DL-449), its description, the Get
// started checklist for its admins (DL-201, DL-354), the current phase (the first active one,
// DL-449), and the headline numbers, each a link to its filtered list (Q11, DL-449). Loading, the
// not-found page, and the redirect to the project's own URL are `useProjectPage`'s.
import { computed, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { ApiError, api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { focusHeading } from '@/app/routeFocus'
import { PROJECT_STATUS, calendarDay } from '@/app/labels'
import Alert from '@/components/Alert.vue'
import Button from '@/components/Button.vue'
import Icon from '@/components/Icon.vue'
import StatusMenu from '@/components/StatusMenu.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'
import NotFoundView from '@/views/errors/NotFoundView.vue'

import ProjectHeader from './ProjectHeader.vue'
import ProjectPageLoading from './ProjectPageLoading.vue'
import { useProjectPage } from './useProjectPage'

type Status = components['schemas']['ProjectStatus']

const { key, project, notFound, retry, reload } = useProjectPage('project-home')
const route = useRoute()
const current = computed(() => project.data.value)
const link = (name: string, query?: Record<string, string>) => ({
  name,
  params: { orgSlug: route.params.orgSlug, key: current.value?.key },
  query,
})

const {
  message: failure,
  count: failures,
  alert: failureAlert,
  said: failureSaid,
  show,
  dismiss: dismissAlert,
  quiet: quietFailure,
  reference: failureReference,
} = useActionFailure()
const pending = ref(false)
const statusMenu = ref<InstanceType<typeof StatusMenu>>()
const hideButton = ref<InstanceType<typeof Button>>()
// The control whose action failed: dismissing its alert returns focus there (UI-FBK-13).
let failedOn: 'status' | 'hide' = 'status'

// What succeeded is said (WCAG 4.1.3): cleared, then set in another task, so the same words are
// read again (UI-FRM-6).
const said = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
function announce(text: string) {
  clearTimeout(announcing)
  said.value = ''
  announcing = setTimeout(() => (said.value = text), ANNOUNCE_DELAY_MS)
}
// A new action: what the last one said is stale, and won't be read again after a reload.
function quiet() {
  clearTimeout(announcing)
  said.value = ''
  quietFailure()
}
onUnmounted(() => clearTimeout(announcing))

const statusOptions = (Object.keys(PROJECT_STATUS) as Status[]).map((value) => ({
  value,
  label: PROJECT_STATUS[value].label,
}))

async function changeStatus(next: Status) {
  const loaded = current.value
  if (!loaded || next === loaded.status) return
  pending.value = true
  failure.value = ''
  quiet()
  try {
    project.data.value = await api(
      client.PATCH('/api/projects/{key}', {
        params: { path: { key: loaded.key } },
        body: { status: next },
      }),
    )
    announce(`Status: ${PROJECT_STATUS[next].label}`)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    // A 403 reloads what the user may do; the menu may go with it, and the alert takes focus.
    if (error.status === 403 && !(await reload())) return
    failedOn = 'status'
    await show(
      messageFor(error.status, {
        403: "You can't change this project's status.",
        other: "Couldn't change the status. Try again in a moment.",
      }),
      error,
    )
  } finally {
    pending.value = false
  }
}

const hiding = ref(false)
async function hideGetStarted() {
  const loaded = current.value
  if (!loaded) return
  hiding.value = true
  failure.value = ''
  quiet()
  try {
    await api(
      client.PUT('/api/projects/{key}/get-started/hidden', {
        params: { path: { key: loaded.key } },
      }),
    )
    if (!(await reload())) return
    // The button has gone with the checklist: focus goes to the page's heading.
    await focusHeading()
    announce('Get started hidden. Show it again from Settings.')
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403 && !(await reload())) return
    failedOn = 'hide'
    await show(
      messageFor(error.status, {
        403: "You can't hide this project's Get started checklist.",
        other: "Couldn't hide Get started. Try again in a moment.",
      }),
      error,
    )
  } finally {
    hiding.value = false
  }
}

// Back to the control that failed if it's still there (a 403 may have taken it), else the h1.
const dismiss = () =>
  dismissAlert(() => {
    const control = failedOn === 'hide' ? hideButton.value : statusMenu.value
    return control ? control.focus() : focusHeading()
  })

const steps = computed(() => {
  const started = current.value?.get_started
  if (!started || started.hidden) return []
  return [
    {
      title: 'Invite your team',
      done: started.invite_team,
      links: [{ text: 'Add members and set their roles', to: link('project-members') }],
    },
    {
      title: 'Compile your plan',
      done: started.compile_plan,
      links: [{ text: 'Add phases, with dates', to: link('project-timeline') }],
    },
    {
      title: 'Start your project',
      // Loose (design-doc §11): either part started counts.
      done: started.has_requirement || started.has_task,
      links: [
        { text: 'Add a requirement', to: link('project-requirements') },
        { text: 'Add a task', to: link('project-backlog') },
      ],
    },
  ]
})

const doneCount = computed(() => steps.value.filter((step) => step.done).length)

const numbers = computed(() => {
  const counts = current.value?.home_numbers
  if (!counts) return []
  const { blocked_tasks: blocked, pending_approvals: approvals } = counts
  return [
    {
      count: blocked,
      text: blocked === 1 ? 'blocked task' : 'blocked tasks',
      to: link('project-backlog', { status: 'blocked' }),
    },
    {
      count: approvals,
      text: approvals === 1 ? 'pending approval' : 'pending approvals',
      to: link('project-requirements', { approval: 'awaiting' }),
    },
  ]
})

const phaseDates = computed(() => {
  const phase = current.value?.current_phase
  if (!phase) return ''
  const start = phase.start_date && calendarDay(phase.start_date)
  const end = phase.end_date && calendarDay(phase.end_date)
  if (start && end) return `${start} – ${end}`
  if (start) return `From ${start}`
  return end ? `Until ${end}` : ''
})
</script>

<template>
  <NotFoundView v-if="notFound" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading :project="project" :title="key.toUpperCase()" :rows="2" @retry="retry">
      <template v-if="current">
        <ProjectHeader :project="current">
          <StatusMenu
            v-if="allows(current, 'project.update')"
            ref="statusMenu"
            :name="current.name"
            :status="current.status"
            :options="statusOptions"
            :pending="pending"
            @change="(next) => changeStatus(next as Status)"
          />
        </ProjectHeader>
        <Alert
          v-if="failure"
          ref="failureAlert"
          :key="failures"
          :reference="failureReference"
          live
          dismissible
          @dismiss="dismiss"
          >{{ failure }}</Alert
        >
        <p
          v-if="current.description"
          class="m-0 max-w-(--content-narrow) break-words whitespace-pre-line"
        >
          {{ current.description }}
        </p>

        <section
          v-if="steps.length"
          aria-labelledby="get-started-heading"
          class="flex max-w-(--content-narrow) flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-baseline gap-x-3">
              <h2 id="get-started-heading" class="m-0 text-lg font-semibold">Get started</h2>
              <span class="text-text-muted">{{ doneCount }} of {{ steps.length }} done</span>
            </div>
            <Button
              ref="hideButton"
              variant="secondary"
              :pending="hiding"
              pending-label="Hiding…"
              @click="hideGetStarted"
              >Hide checklist</Button
            >
          </div>
          <ol class="m-0 flex list-none flex-col gap-3 p-0">
            <li v-for="step in steps" :key="step.title" class="flex gap-2">
              <Icon
                :name="step.done ? 'check' : 'circle'"
                :class="step.done ? 'text-tone-success-fg' : 'text-text-muted'"
              />
              <div class="flex flex-col gap-1">
                <span class="font-semibold"
                  >{{ step.title
                  }}<span class="sr-only">{{ step.done ? ', done' : ', not done' }}</span></span
                >
                <span class="flex flex-wrap gap-x-4 gap-y-1">
                  <RouterLink
                    v-for="item in step.links"
                    :key="item.text"
                    :to="item.to"
                    class="underline"
                    >{{ item.text }}</RouterLink
                  >
                </span>
              </div>
            </li>
          </ol>
        </section>

        <section v-if="numbers.length" aria-labelledby="numbers-heading">
          <h2 id="numbers-heading" class="sr-only">Headline numbers</h2>
          <ul class="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
            <li
              v-for="number in numbers"
              :key="number.text"
              class="flex rounded-lg border border-border-subtle bg-surface-raised p-3"
            >
              <RouterLink :to="number.to" class="flex-1 text-text no-underline hover:underline"
                ><span class="text-2xl font-semibold">{{ number.count }}</span>
                {{ number.text }}</RouterLink
              >
            </li>
          </ul>
        </section>

        <section
          v-if="allows(current, 'phase.view')"
          aria-labelledby="current-phase-heading"
          class="flex flex-col gap-1"
        >
          <h2 id="current-phase-heading" class="m-0 text-lg font-semibold">Current phase</h2>
          <p class="m-0 break-words">
            <template v-if="current.current_phase">
              <span class="font-semibold">{{ current.current_phase.name }}</span>
              <span v-if="phaseDates" class="text-text-muted"> · {{ phaseDates }}</span>
            </template>
            <span v-else class="text-text-muted">No phase in progress</span>
            ·
            <RouterLink :to="link('project-timeline')" class="underline"
              >View the Timeline</RouterLink
            >
          </p>
        </section>
      </template>
    </ProjectPageLoading>
    <!-- Outside the busy region, where a screen reader holds changes back until it's done. -->
    <p class="sr-only" aria-live="polite">
      <!-- A reload an action makes isn't announced as loading (as Settings' `background`). -->
      {{
        project.loading.value && !pending && !hiding ? 'Loading the project…' : failureSaid || said
      }}
    </p>
  </div>
</template>
