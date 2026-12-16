<script setup lang="ts">
// The tasks that deliver a requirement (design-doc §6.1, DL-440): its Tasks tab, and the
// approver's review (DL-196). Each task's ID (a link to its page), title, status, and assignee
// (a deactivated one badged), every status, in the backlog's order (S3-C10's requirement tasks
// endpoint), with "2 of 5 done" beside the heading, cancelled ones left out as the tree's
// coverage leaves them. In the review (`subtasks`), each task opens to its subtasks, read-only,
// loaded when first opened. Its heading is `level` (an `h2` in the tab, hidden as History's; an
// `h3` in the review, beside its other sections).
import { computed, reactive, ref, useId } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { DEACTIVATED, TASK_STATUS } from '@/app/labels'
import Badge from '@/components/Badge.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import Icon from '@/components/Icon.vue'
import Skeleton from '@/components/Skeleton.vue'
import { useLoad } from '@/composables/useLoad'

type Task = components['schemas']['TaskItem']
type Subtasks = components['schemas']['SubtaskList']

const props = defineProps<{
  projectKey: string
  number: number
  level: 2 | 3
  subtasks?: boolean
  focusHeading: () => void | Promise<void>
}>()

const list = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/requirements/{number}/tasks', {
      params: { path: { key: props.projectKey, number: props.number } },
    }),
  ),
)
void list.run()
// Try again goes with the failure: once loaded, focus goes to the host's heading in the tab, and
// in the review to this section's own, beside its other sections' (UI-FBK-15).
const heading = ref<HTMLElement>()
async function retry() {
  if (!(await list.run())) return
  if (props.level === 3) heading.value?.focus()
  else await props.focusHeading()
}
const tasks = computed(() => list.data.value?.items ?? [])
const counted = computed(() => tasks.value.filter((t) => t.status !== 'cancelled'))
// Listed but not counted, as the tree's coverage: said, so the count and the rows agree.
const cancelled = computed(() => tasks.value.length - counted.value.length)
const done = computed(() => counted.value.filter((t) => t.status === 'done').length)
const headingId = useId()
const taskId = (task: Task) => `${props.projectKey}-TA-${task.number}`

// Each opened task's subtasks: loading until they come; a failure, with its count, kept while
// Try again runs, so its button stays (pending) and focus with it (UI-FBK-15).
type Opened = { data?: Subtasks; failures: number; error?: ApiError; retrying?: boolean }
const opened = reactive(new Map<number, Opened>())
const listId = (task: Task) => `${headingId}-subtasks-${task.number}`
async function load(task: Task) {
  const was = opened.get(task.number)
  opened.set(task.number, {
    failures: was?.failures ?? 0,
    error: was?.error,
    retrying: !!was?.failures,
  })
  try {
    const data = await api(
      client.GET('/api/projects/{key}/tasks/{number}/subtasks', {
        params: { path: { key: props.projectKey, number: task.number } },
      }),
    )
    opened.set(task.number, { data, failures: 0 })
  } catch (caught) {
    const error = caught instanceof ApiError ? caught : undefined
    opened.set(task.number, { failures: (was?.failures ?? 0) + 1, error })
  }
}
// Once loaded, Try again has gone: focus goes back to the task's toggle (UI-FBK-15).
const root = ref<HTMLElement>()
async function retrySubtasks(task: Task) {
  await load(task)
  if (opened.get(task.number)?.data)
    root.value?.querySelector<HTMLElement>(`button[aria-controls="${listId(task)}"]`)?.focus()
}
const expanded = ref(new Set<number>())
// Said politely, outside the busy regions (WCAG 4.1.3): the list's loading and what it holds, then
// a task's subtasks loading.
const said = computed(() => {
  if (!list.data.value) return list.loading.value ? 'Loading the tasks…' : ''
  const loading = [...expanded.value].some((n) => {
    const entry = opened.get(n)
    return entry && !entry.data && !entry.failures
  })
  return loading ? 'Loading the subtasks…' : ''
})
function toggle(task: Task) {
  const next = new Set(expanded.value)
  if (next.delete(task.number)) {
    expanded.value = next
    return
  }
  next.add(task.number)
  expanded.value = next
  if (opened.get(task.number)?.data) return
  // Opened again after a failure: a first opening, not a Try again, so focus stays put.
  opened.delete(task.number)
  void load(task)
}
</script>

<template>
  <section ref="root" :aria-labelledby="headingId" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <component
        :is="`h${level}`"
        :id="headingId"
        ref="heading"
        :tabindex="level === 3 ? -1 : undefined"
        :class="['m-0 font-semibold', level === 2 ? 'sr-only' : 'text-base']"
        >Tasks</component
      >
      <p v-if="tasks.length" class="m-0 text-sm text-text-muted">
        <template v-if="counted.length">{{ done }} of {{ counted.length }} done</template
        ><template v-if="counted.length && cancelled"> · </template
        ><template v-if="cancelled">{{ cancelled }} cancelled, not counted</template>
      </p>
    </div>
    <ErrorState
      v-if="list.error.value && !list.data.value"
      :key="list.failures.value"
      :live="list.failures.value > 1"
      thing="the tasks"
      :error="list.error.value"
      :pending="list.loading.value"
      @retry="retry"
    />
    <div v-else-if="!list.data.value" :aria-busy="list.loading.value ? 'true' : 'false'">
      <Skeleton :rows="3" />
    </div>
    <!-- In the tab, as History's and Revisions' empty states; in the review, a line. -->
    <EmptyState v-else-if="!tasks.length && level === 2" heading="No tasks yet" :level="3"
      >No tasks deliver this requirement yet.</EmptyState
    >
    <p v-else-if="!tasks.length" class="m-0 text-sm text-text-muted">
      No tasks deliver this requirement yet.
    </p>
    <ul v-else class="m-0 flex list-none flex-col gap-2 p-0">
      <li v-for="task in tasks" :key="task.id" class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            v-if="subtasks"
            type="button"
            class="inline-flex size-(--control-height-sm) shrink-0 items-center justify-center rounded-md text-text hover:bg-hover"
            :title="expanded.has(task.number) ? 'Hide subtasks' : 'Show subtasks'"
            :aria-expanded="expanded.has(task.number) ? 'true' : 'false'"
            :aria-controls="expanded.has(task.number) ? listId(task) : undefined"
            :aria-label="`Subtasks of ${taskId(task)}`"
            @click="toggle(task)"
          >
            <Icon name="chevron-down" :class="{ '-rotate-90': !expanded.has(task.number) }" />
          </button>
          <RouterLink
            :to="{ name: 'project-task', params: { key: projectKey, number: task.number } }"
            class="font-mono whitespace-nowrap"
            >{{ taskId(task) }}</RouterLink
          >
          <span class="min-w-0 flex-1 break-words">{{ task.title }}</span>
          <Badge :tone="TASK_STATUS[task.status].tone" :icon="TASK_STATUS[task.status].icon"
            ><span class="sr-only">Status: </span>{{ TASK_STATUS[task.status].label }}</Badge
          >
          <span class="text-sm text-text-muted">
            {{ task.assignee_name ?? 'Unassigned' }}
            <Badge
              v-if="task.assignee_is_active === false"
              :tone="DEACTIVATED.tone"
              :icon="DEACTIVATED.icon"
              >{{ DEACTIVATED.label }}</Badge
            >
          </span>
        </div>
        <div v-if="subtasks && expanded.has(task.number)" :id="listId(task)" class="pl-8">
          <!-- Live only after a failed Try again: a first failure, from opening it, leaves focus on
               the toggle. -->
          <ErrorState
            v-if="opened.get(task.number)?.failures"
            :key="opened.get(task.number)!.failures"
            thing="the subtasks"
            :error="opened.get(task.number)!.error"
            :pending="!!opened.get(task.number)!.retrying"
            :live="opened.get(task.number)!.failures > 1"
            @retry="retrySubtasks(task)"
          />
          <p v-else-if="!opened.get(task.number)?.data" class="m-0 text-sm text-text-muted">
            Loading the subtasks…
          </p>
          <p
            v-else-if="!opened.get(task.number)!.data!.items.length"
            class="m-0 text-sm text-text-muted"
          >
            No subtasks.
          </p>
          <ul v-else class="m-0 flex list-none flex-col gap-1 p-0">
            <li
              v-for="sub in opened.get(task.number)!.data!.items"
              :key="sub.id"
              class="flex items-center gap-2"
            >
              <Icon :name="sub.is_done ? 'check' : 'circle'" class="shrink-0" />
              <span :class="['break-words', { 'text-text-muted line-through': sub.is_done }]"
                ><span class="sr-only">{{ sub.is_done ? 'Done: ' : 'Not done: ' }}</span
                >{{ sub.title }}</span
              >
              <!-- As the task's own checklist: two subtasks may share a title. -->
              <span class="font-mono text-sm text-text-muted"
                >{{ taskId(task) }}.{{ sub.number }}</span
              >
            </li>
          </ul>
        </div>
      </li>
    </ul>
    <p v-if="list.data.value?.truncated" class="m-0 text-sm text-text-muted">
      Showing the first {{ tasks.length.toLocaleString() }} tasks.
    </p>
    <p class="sr-only" aria-live="polite">{{ said }}</p>
  </section>
</template>
