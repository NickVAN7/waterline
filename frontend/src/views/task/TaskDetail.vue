<script setup lang="ts">
// A task itself (design-doc §6, screen inventory "Task detail"; S3-C23, DL-436), on its page or in
// the Tasks side panel (`inPanel`, UI-SHL-11): its title, ID, and status; its type, priority, and
// severity (a bug's), the requirement or the "No requirement" flag, and the restriction under
// Overview; the people under People; the phase, workstream, dates, and times under Planning
// (`DetailsGroup`s, DL-448, DL-451, each with `TaskFacts`); then its description through `MarkdownView` (UI-MD-1); then its subtasks
// (`TaskSubtasks`) and a tab strip with History alone (S3-C24, DL-439; Comments joins it in
// Slice 6). Its header, as the
// requirement's (DL-325, DL-326): **Edit** (`task.update`), turning title, type, priority,
// severity, and description into a form in place (DL-263); the **status menu**, its statuses those
// the task's `allowed_transitions` name (design-doc §5's table, the server deciding) and its own;
// and **Copy branch name**. On the page the ID and status go under the `h1`, in the panel in its top
// row. What it shows is told to its host (`changed`), so the list follows a change made in the
// panel. A refused change asks the host to reload what the user may do (`reloadProject`, false when
// the user may no longer read it); `focusHeading` is where focus goes when the control that had it
// is gone. `dirty`: an edit with unsaved changes, for the panel's Discard your changes? (DL-323).
import Tab from 'primevue/tab'
import TabList from 'primevue/tablist'
import TabPanel from 'primevue/tabpanel'
import TabPanels from 'primevue/tabpanels'
import Tabs from 'primevue/tabs'
import { computed, nextTick, onUnmounted, ref, useId, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { projectCrumbs } from '@/app/crumbs'
import { ARCHIVED_BANNER, PRIORITY, SEVERITY, TASK_STATUS, taskTypeLabel } from '@/app/labels'
import { replacedPage, settlePage, syncTitle } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import DetailsGroup from '@/components/DetailsGroup.vue'
import ItemDetails from '@/components/ItemDetails.vue'
import ErrorState from '@/components/ErrorState.vue'
import ItemHistory from '@/components/ItemHistory.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import PageHeader from '@/components/PageHeader.vue'
import Skeleton from '@/components/Skeleton.vue'
import StatusMenu from '@/components/StatusMenu.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'
import { useLoad } from '@/composables/useLoad'
import NotFoundView from '@/views/errors/NotFoundView.vue'

import RestrictionDialog from '@/views/requirement/RestrictionDialog.vue'

import EditTaskForm from './EditTaskForm.vue'
import TaskFacts from './TaskFacts.vue'
import TaskSubtasks from './TaskSubtasks.vue'

type Status = components['schemas']['TaskStatus']
type Task = components['schemas']['TaskRead']
type RestrictionBody = components['schemas']['TaskRestrictionUpdate']

const props = defineProps<{
  project: components['schemas']['ProjectRead']
  number: number
  inPanel?: boolean
  reloadProject: () => Promise<boolean>
  focusHeading: () => void | Promise<void>
}>()
const emit = defineEmits<{ changed: [task: Task]; gone: [] }>()

const item = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/tasks/{number}', {
      params: { path: { key: props.project.key, number: props.number } },
    }),
  ),
)
const task = computed(() => item.data.value)
void item.run()
const gone = computed(() => item.error.value?.status === 404)
watch(gone, (is) => is && emit('gone'))
watch(item.data, (shown) => shown && emit('changed', shown))
// On the page, the h1 is the task's title, there only once it loads: the page settles then
// (UI-SHL-9); a failure has an h1 of its own to settle on.
watch(
  () => !!item.data.value,
  async (has, had) => {
    if (!props.inPanel && has && !had) await settlePage()
  },
)
watch(
  () => !!item.error.value,
  async (failed) => {
    if (!props.inPanel && failed && !item.data.value) await settlePage()
  },
)
// A title changed in place (a save, a reload) renames the page too (UI-SHL-9).
watch(
  () => item.data.value?.title,
  async (title, was) => {
    if (!props.inPanel && title && was && title !== was) await syncTitle()
  },
)
// A Try again that loads it sends focus to the host's heading, its button gone (UI-FBK-15).
async function retry() {
  if (await item.run()) await props.focusHeading()
}

const descriptionId = useId()
const id = computed(() => `${props.project.key}-TA-${props.number}`)
// The page's trail: the project's, Tasks (the backlog), then this one (DL-327).
const crumbs = computed(() =>
  projectCrumbs(props.project, [
    { label: 'Tasks', to: { name: 'project-backlog', params: { key: props.project.key } } },
    { label: id.value, mono: true },
  ]),
)
const status = computed(() => TASK_STATUS[task.value?.status ?? 'todo'])
// What a change on the page alters, so History reloads to show it: a restriction change doesn't
// bump `version` (DL-168).
const historyStamp = computed(() => {
  const t = task.value
  return t ? [t.version, t.restriction_level, t.restriction_categories.join()].join('|') : ''
})
const tab = ref<string | number>('history')

// A refused change reloads what the user may do (UI-FRM-7), then the task.
async function reload() {
  if (await props.reloadProject()) await item.run()
}

const {
  message: failure,
  count: failures,
  alert: failureAlert,
  said: failureSaid,
  show: showFailure,
  dismiss: dismissAlert,
  quiet: quietFailure,
  reference: failureReference,
} = useActionFailure()
const changing = ref(false)
const statusMenu = ref<InstanceType<typeof StatusMenu>>()

// A change that succeeds is said (WCAG 4.1.3): cleared, then set in another task, so the same
// words are read again (UI-FRM-6).
const said = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
function announce(text: string) {
  clearTimeout(announcing)
  said.value = ''
  quietFailure()
  announcing = setTimeout(() => (said.value = text), ANNOUNCE_DELAY_MS)
}
onUnmounted(() => clearTimeout(announcing))
const RETRY = "Couldn't change the status. Try again in a moment."
const CONFLICT =
  'Someone changed this task since you opened it. The page now shows the latest; change the status again if you still need to.'

// The statuses the server would let this user move it to, and its own, in the statuses' order.
const statusOptions = computed(() =>
  (Object.keys(TASK_STATUS) as Status[])
    .filter((s) => s === task.value?.status || task.value?.allowed_transitions.includes(s))
    .map((s) => ({ value: s, label: TASK_STATUS[s].label })),
)

async function changeStatus(next: Status) {
  if (!task.value || next === task.value.status) return
  changing.value = true
  failure.value = ''
  announce('Changing the status…')
  try {
    item.data.value = await api(
      client.PATCH('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.project.key, number: task.value.number } },
        body: { version: task.value.version, status: next },
      }),
    )
    announce(`Status: ${status.value.label}`)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    // "Changing…" may still be on its timer: a fast failure would bring it back after the alert.
    clearTimeout(announcing)
    said.value = ''
    // A 403 reloads what the user may do; a 409 reloads the task. The menu that held focus may be
    // gone with the permission: the alert takes it (UI-FRM-7).
    if (error.status === 403) await reload()
    const reloaded = error.status === 409 && (await item.run())
    await showFailure(
      messageFor(error.status, {
        403: `You can't move ${id.value} to ${TASK_STATUS[next].label}.`,
        409: reloaded ? CONFLICT : RETRY,
        other: RETRY,
      }),
      error,
    )
  } finally {
    changing.value = false
  }
}

const dismiss = () =>
  dismissAlert(() =>
    allows(task.value, 'task.update') ? statusMenu.value?.focus() : props.focusHeading(),
  )

// Copy branch name (design-doc §6, DL-408): said beside the button, seen and heard, never a false
// success; a blocked clipboard shows the name to copy by hand, as the panel's Copy link does.
const copied = ref('')
let copying: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(copying))
// A saved title renames the branch: the note was about the old name.
watch(
  () => task.value?.branch_name,
  () => {
    clearTimeout(copying)
    copied.value = ''
  },
)
async function copyBranch() {
  const name = task.value!.branch_name
  let text = `Couldn't copy the branch name. It's ${name}.`
  try {
    await navigator.clipboard.writeText(name)
    text = 'Branch name copied.'
  } catch {
    // Blocked or unavailable: `text` says so.
  }
  clearTimeout(copying)
  copied.value = ''
  copying = setTimeout(() => (copied.value = text), ANNOUNCE_DELAY_MS)
}

// ⋯ More actions (DL-325): Change restriction…, for those who may raise or lower it (DL-251, as the
// requirement's); an empty menu isn't shown.
const restricting = ref<InstanceType<typeof RestrictionDialog>>()
const restrictable = computed(
  () =>
    allows(task.value, 'task.raise_restriction') || allows(task.value, 'task.lower_restriction'),
)
const moreActions = computed<MoreAction[]>(() => {
  const shown = task.value
  if (!shown) return []
  return restrictable.value
    ? [{ label: 'Change restriction…', run: () => restricting.value?.open(shown) }]
    : []
})
async function saveRestriction(number: number, body: RestrictionBody) {
  item.data.value = await api(
    client.PUT('/api/projects/{key}/tasks/{number}/restriction', {
      params: { path: { key: props.project.key, number } },
      body,
    }),
  )
}

const editing = ref(false)
// Edit mode's heading, in place of the title the form holds (F17, DL-395).
const editingTitle = computed(() => `Editing ${id.value}`)
const editButton = ref<InstanceType<typeof Button>>()
const editForm = ref<InstanceType<typeof EditTaskForm>>()
async function edit() {
  failure.value = ''
  editing.value = true
  await nextTick()
  await editForm.value?.focus()
}
// Back to the page, focus on Edit, or on the h1 when Edit has gone with the permission.
async function closeEdit() {
  editing.value = false
  await nextTick()
  if (editButton.value) editButton.value.focus()
  else await props.focusHeading()
}
async function edited(saved: Task) {
  item.data.value = saved
  announce('Task saved.')
  await closeEdit()
}
// Refused: the page reloads what the user may do; the form stays, with what was typed, while they
// still may edit (UI-FRM-7), or goes with its alert, the page's own saying why.
async function editRefused() {
  await reload()
  if (allows(task.value, 'task.update')) return
  editing.value = false
  await showFailure("You don't have permission to edit this task.", undefined)
}
// Gone since it loaded: the reload brings the not-found page, whose h1 takes focus (UI-SHL-9), or
// the panel's note, after its title.
async function editGone() {
  editing.value = false
  await item.run()
  if (props.inPanel) await props.focusHeading()
  else await replacedPage()
}

// Typed in the edit form, or the subtasks' Add or Rename, and not saved: the side panel asks
// before it drops it (DL-323).
// `editing`: for the panel's title, which reads "Editing <ID>" meanwhile (F17).
const subtasks = ref<InstanceType<typeof TaskSubtasks>>()
defineExpose({
  dirty: computed(() => (editing.value && !!editForm.value?.dirty) || !!subtasks.value?.dirty),
  editing,
})
</script>

<template>
  <NotFoundView v-if="gone && !inPanel" />
  <!-- A container: its grids go to two columns by its own width, the panel's or the page's, not
       the window's (TD-121). -->
  <div v-else class="@container flex flex-col gap-6">
    <p v-if="gone" class="m-0">
      This task isn't there any more: it may have been deleted, or the link is wrong.
    </p>
    <div
      v-else-if="!task"
      class="flex flex-col gap-6"
      :aria-busy="item.loading.value ? 'true' : 'false'"
    >
      <template v-if="item.error.value">
        <h1 v-if="!inPanel" class="m-0 text-2xl leading-tight font-semibold font-mono">
          {{ id }}
        </h1>
        <ErrorState
          :key="item.failures.value"
          :live="item.failures.value > 1"
          thing="this task"
          :error="item.error.value"
          :pending="item.loading.value"
          @retry="retry"
        />
      </template>
      <Skeleton v-else :rows="6" />
    </div>
    <template v-else>
      <!-- In the panel too: the list's banner is behind it, inert. -->
      <Alert v-if="project.archived" tone="info">{{ ARCHIVED_BANNER }}</Alert>
      <header v-if="!inPanel || !editing" class="flex flex-col gap-2">
        <!-- The page's h1 with its actions beside it (DL-326); in the panel, whose title is the
             task's and whose top row holds its ID and status (DL-325), the actions alone. In edit
             mode the actions go (F17): the form's Save and Cancel are the way out. -->
        <component
          :is="inPanel ? 'div' : PageHeader"
          v-bind="
            inPanel
              ? { class: 'flex flex-wrap items-center gap-3' }
              : { title: editing ? editingTitle : task.title, crumbs, tabTitle: id }
          "
        >
          <Button
            v-if="!editing && allows(task, 'task.update')"
            ref="editButton"
            variant="secondary"
            @click="edit"
            >Edit</Button
          >
          <StatusMenu
            v-if="!editing && allows(task, 'task.update')"
            ref="statusMenu"
            :name="id"
            :status="task.status"
            :options="statusOptions"
            :pending="changing"
            @change="(next) => changeStatus(next as Status)"
          />
          <Button v-if="!editing" variant="secondary" @click="copyBranch">Copy branch name</Button>
          <MoreActionsMenu v-if="!editing" :name="id" :actions="moreActions" />
          <p
            v-if="!editing"
            aria-live="polite"
            :class="['m-0 text-sm text-text-muted', { 'sr-only': !copied }]"
          >
            {{ copied }}
          </p>
        </component>
        <div v-if="!inPanel" class="flex flex-wrap items-center gap-3">
          <span class="font-mono text-text-muted">{{ id }}</span>
          <Badge :tone="status.tone" :icon="status.icon"
            ><span class="sr-only">Status: </span>{{ status.label }}</Badge
          >
        </div>
      </header>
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
      <!-- Esc in the form does nothing, as on the page: in the panel it would close the panel and
           drop what was typed. -->
      <EditTaskForm
        v-if="editing"
        ref="editForm"
        :project="project"
        :task="task"
        @keydown.esc.prevent
        @saved="edited"
        @cancel="closeEdit"
        @refused="editRefused"
        @gone="editGone"
      >
        <!-- The facts the form doesn't change stay in their places in its groups (F17, DL-451). -->
        <template #reporter
          ><dl class="contents">
            <TaskFacts :project-key="project.key" :task="task" part="reporter" /></dl
        ></template>
        <template #requirement
          ><dl class="contents">
            <TaskFacts :project-key="project.key" :task="task" part="requirement" /></dl
        ></template>
        <template #restriction
          ><dl class="contents">
            <TaskFacts
              :project-key="project.key"
              :task="task"
              part="restriction"
              :restrictable="restrictable"
            /></dl
        ></template>
      </EditTaskForm>
      <!-- Labelled groups of two columns of term and value (DL-325, DL-326, DL-451). -->
      <ItemDetails v-else>
        <DetailsGroup heading="Overview" list>
          <div class="flex flex-col gap-1">
            <dt class="text-sm font-medium text-text-muted">Type</dt>
            <dd class="m-0">{{ taskTypeLabel(task.type, project.type) }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-sm font-medium text-text-muted">Priority</dt>
            <dd class="m-0">{{ PRIORITY[task.priority] }}</dd>
          </div>
          <!-- A defect's impact, shown for a bug (design-doc §6), beside its priority. -->
          <div v-if="task.type === 'bug'" class="flex flex-col gap-1">
            <dt class="text-sm font-medium text-text-muted">Severity</dt>
            <dd class="m-0">{{ task.severity ? SEVERITY[task.severity].label : 'None' }}</dd>
          </div>
          <TaskFacts :project-key="project.key" :task="task" part="requirement" />
          <TaskFacts :project-key="project.key" :task="task" part="restriction" />
        </DetailsGroup>
        <DetailsGroup heading="People" list>
          <TaskFacts :project-key="project.key" :task="task" part="people" />
        </DetailsGroup>
        <DetailsGroup heading="Planning" list>
          <TaskFacts :project-key="project.key" :task="task" part="planning" />
        </DetailsGroup>
      </ItemDetails>
      <section
        v-if="!editing"
        :aria-labelledby="descriptionId"
        class="flex flex-col gap-3 border-t border-border-subtle pt-6"
      >
        <!-- An h2 in the panel too, beside its title: the description's own headings start at h3
             (`level` 2, UI-MD-1), so they stay under it. -->
        <h2 :id="descriptionId" class="m-0 text-lg font-semibold">Description</h2>
        <MarkdownView v-if="task.description_md.trim()" :source="task.description_md" :level="2" />
        <p v-else class="m-0 text-sm text-text-muted">No description.</p>
      </section>
      <TaskSubtasks
        ref="subtasks"
        :project-key="project.key"
        :task="task"
        :reload="reload"
        :focus-heading="focusHeading"
        class="border-t border-border-subtle pt-6"
      />
      <!-- As the requirement's, on the page and in the panel, opening on History; the tab isn't in
           the URL (DL-268, DL-269). -->
      <Tabs v-model:value="tab" class="border-t border-border-subtle pt-6">
        <TabList :pt="{ content: { 'aria-label': 'About this task' } }">
          <Tab value="history">History</Tab>
        </TabList>
        <TabPanels class="px-0 pb-0">
          <TabPanel value="history">
            <ItemHistory
              kind="task"
              :project-key="project.key"
              :number="number"
              :stamp="historyStamp"
              :focus-heading="focusHeading"
            />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </template>
    <!-- Not behind the action: a 403 may reload it away while the dialog is open (traps). -->
    <RestrictionDialog
      ref="restricting"
      noun="task"
      :item-id="(n) => `${project.key}-TA-${n}`"
      :save="saveRestriction"
      :project-level="project.restriction_level"
      :fallback-focus="focusHeading"
      @saved="announce('Restriction saved.')"
      @refused="reload"
    />
    <!-- Outside the busy region, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">
      {{ item.loading.value && !task ? 'Loading the task…' : failureSaid || said }}
    </p>
  </div>
</template>
