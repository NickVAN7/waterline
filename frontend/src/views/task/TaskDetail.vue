<script setup lang="ts">
// A task itself (design-doc §6, screen inventory "Task detail"; S3-C23, DL-436), on its page or in
// the Tasks side panel (`inPanel`, UI-SHL-11): its title, ID, and status; its type, priority, and
// severity (a bug's), the requirement or the "No requirement" flag, and the restriction under
// Overview; the people under People; the workstream, dates, and times under Planning
// (`DetailsGroup`s, DL-448, DL-451, each with `TaskFacts`), behind "More details" under a summary
// line of its type, priority, assignee, and phase (R16.2's pick (b), S4-C16a); then its description through `MarkdownView` (UI-MD-1); then its subtasks
// (`TaskSubtasks`) and a tab strip with History alone (S3-C24, DL-439; Comments joins it in
// Slice 7). Its header, as the
// requirement's (DL-325, DL-326): **Edit** (`task.update`), turning title, type, priority,
// severity, and description into a form in place (DL-263); the **status menu**, its statuses those
// the task's `allowed_transitions` name (design-doc §5's table, the server deciding) and its own.
// On the page the ID and status go under the `h1`, in the panel in its top
// row. What it shows is told to its host (`changed`), so the list follows a change made in the
// panel. A refused change asks the host to reload what the user may do (`reloadProject`, false when
// the user may no longer read it); `focusHeading` is where focus goes when the control that had it
// is gone. `dirty`: an edit with unsaved changes, for the panel's Discard your changes? (DL-323).
// Loading, the status change, edit mode, focus and the alert come from `useItemDetail` (R16.10).
import Tab from 'primevue/tab'
import TabList from 'primevue/tablist'
import TabPanel from 'primevue/tabpanel'
import TabPanels from 'primevue/tabpanels'
import Tabs from 'primevue/tabs'
import { computed, ref, Teleport, useId } from 'vue'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import { projectCrumbs } from '@/app/crumbs'
import { ARCHIVED_BANNER, PRIORITY, SEVERITY, TASK_STATUS, taskTypeLabel } from '@/app/labels'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import DetailsGroup from '@/components/DetailsGroup.vue'
import ItemDetails from '@/components/ItemDetails.vue'
import ErrorState from '@/components/ErrorState.vue'
import ItemActionsMenu from '@/components/ItemActionsMenu.vue'
import { ITEM_PANEL_ACTIONS } from '@/components/ItemPanel.vue'
import ItemHistory from '@/components/ItemHistory.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import type { RunAction } from '@/components/MoreActionsMenu.vue'
import PageHeader from '@/components/PageHeader.vue'
import Skeleton from '@/components/Skeleton.vue'
import StatusMenu from '@/components/StatusMenu.vue'
import { allows } from '@/composables/allowedActions'
import { tabPt, useItemDetail } from '@/composables/useItemDetail'
import NotFoundView from '@/views/errors/NotFoundView.vue'

import RestrictionDialog from '@/views/requirement/RestrictionDialog.vue'

import DeleteTaskDialog from './DeleteTaskDialog.vue'
import EditTaskForm from './EditTaskForm.vue'
import TaskFacts from './TaskFacts.vue'
import TaskSubtasks from './TaskSubtasks.vue'

type Status = components['schemas']['TaskStatus']
type Task = components['schemas']['TaskRead']

const props = defineProps<{
  project: components['schemas']['ProjectRead']
  number: number
  inPanel?: boolean
  reloadProject: () => Promise<boolean>
  focusHeading: () => void | Promise<void>
}>()
const emit = defineEmits<{ changed: [task: Task]; gone: []; deleted: [id: string] }>()

const descriptionId = useId()
const id = computed(() => `${props.project.key}-TA-${props.number}`)
const editForm = ref<InstanceType<typeof EditTaskForm>>()
const {
  item,
  gone,
  retry,
  historyStamp,
  reload,
  failure,
  failures,
  failureAlert,
  failureSaid,
  failureReference,
  said,
  announce,
  changing,
  changeStatus,
  actionsMenu,
  statusMenu,
  dismiss,
  saveRestriction,
  editing,
  editingTitle,
  edit,
  closeEdit,
  edited,
  editRefused,
  editGone,
} = useItemDetail({
  props,
  load: () =>
    api(
      client.GET('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.project.key, number: props.number } },
      }),
    ),
  patchStatus: (number, version, status: Status) =>
    api(
      client.PATCH('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.project.key, number } },
        body: { version, status },
      }),
    ),
  putRestriction: (number, body: components['schemas']['TaskRestrictionUpdate']) =>
    api(
      client.PUT('/api/projects/{key}/tasks/{number}/restriction', {
        params: { path: { key: props.project.key, number } },
        body,
      }),
    ),
  noun: 'task',
  id,
  onChanged: (shown) => emit('changed', shown),
  onGone: () => emit('gone'),
  hasMore: (): boolean => moreActions.value.length > 0,
  editForm,
  statusLabel: (shown) => TASK_STATUS[shown.status].label,
  forbidden: (next) => `You can't move ${id.value} to ${TASK_STATUS[next].label}.`,
})
const task = computed(() => item.data.value)

// The page's trail: the project's, Tasks (the backlog), then this one (DL-327).
const crumbs = computed(() =>
  projectCrumbs(props.project, [
    { label: 'Tasks', to: { name: 'project-backlog', params: { key: props.project.key } } },
    { label: id.value, mono: true },
  ]),
)
const status = computed(() => TASK_STATUS[task.value?.status ?? 'todo'])
const tab = ref<string | number>('history')

// The statuses the server would let this user move it to, and its own, in the statuses' order.
const statusOptions = computed(() =>
  (Object.keys(TASK_STATUS) as Status[])
    .filter((s) => s === task.value?.status || task.value?.allowed_transitions.includes(s))
    .map((s) => ({ value: s, label: TASK_STATUS[s].label })),
)

// ⋯ More actions (DL-325): Change restriction…, for those who may raise or lower it (DL-251, as the
// requirement's), then Delete… after a separator, for those who may delete (R17.2); an empty menu
// isn't shown.
const restricting = ref<InstanceType<typeof RestrictionDialog>>()
const deleting = ref<InstanceType<typeof DeleteTaskDialog>>()
const restrictable = computed(
  () =>
    allows(task.value, 'task.raise_restriction') || allows(task.value, 'task.lower_restriction'),
)
const moreActions = computed<RunAction[]>(() => {
  const shown = task.value
  if (!shown) return []
  return [
    ...(restrictable.value
      ? [{ label: 'Change restriction…', run: () => restricting.value?.open(shown) }]
      : []),
    ...(allows(shown, 'task.delete')
      ? [{ label: 'Delete…', danger: true, run: () => deleting.value?.open(shown) }]
      : []),
  ]
})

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
  <div
    v-else
    class="@container flex flex-col gap-6"
    :class="{ 'max-w-(--content-prose)': !inPanel }"
  >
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
      <!-- On the page, the h1 with its actions beside it (DL-326), then its ID and status; in the
           panel, whose header has the title, ID, and status (DL-325), the actions alone, sent to
           the box beside the title (DL-489). In edit mode they go (F17): the form's Save and Cancel
           are the way out. -->
      <component
        :is="inPanel ? Teleport : 'header'"
        v-if="!inPanel || !editing"
        v-bind="
          inPanel ? { to: `#${ITEM_PANEL_ACTIONS}`, defer: true } : { class: 'flex flex-col gap-2' }
        "
      >
        <component
          :is="inPanel ? 'div' : PageHeader"
          v-bind="
            inPanel
              ? { class: 'contents' }
              : { title: editing ? editingTitle : task.title, crumbs, tabTitle: id }
          "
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
          <ItemActionsMenu
            v-if="!editing"
            ref="actionsMenu"
            :on-edit="allows(task, 'task.update') ? edit : undefined"
            :more="moreActions"
          />
        </component>
        <div v-if="!inPanel" class="flex flex-wrap items-center gap-3">
          <span class="font-mono text-text-muted">{{ id }}</span>
          <Badge :tone="status.tone" :icon="status.icon"
            ><span class="sr-only">Status: </span>{{ status.label }}</Badge
          >
        </div>
      </component>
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
      <!-- Labelled groups, each term beside its value (DL-451, DL-491). -->
      <ItemDetails v-else>
        <template #summary>
          <div class="flex items-baseline gap-1">
            <dt class="text-sm font-medium text-text-muted">Type</dt>
            <dd class="m-0 whitespace-nowrap">{{ taskTypeLabel(task.type, project.type) }}</dd>
          </div>
          <div class="flex items-baseline gap-1">
            <dt class="text-sm font-medium text-text-muted">Priority</dt>
            <dd class="m-0 whitespace-nowrap">{{ PRIORITY[task.priority] }}</dd>
          </div>
          <TaskFacts :project-key="project.key" :task="task" part="summary" />
        </template>
        <DetailsGroup heading="Overview" list>
          <!-- A defect's impact, shown for a bug (design-doc §6). -->
          <div v-if="task.type === 'bug'" class="flex gap-2">
            <dt class="min-w-28 shrink-0 text-sm/6 font-medium text-text-muted">Severity</dt>
            <dd class="m-0">{{ task.severity ? SEVERITY[task.severity].label : 'None' }}</dd>
          </div>
          <TaskFacts :project-key="project.key" :task="task" part="requirement" inline />
          <TaskFacts :project-key="project.key" :task="task" part="restriction" inline />
        </DetailsGroup>
        <DetailsGroup heading="People" list>
          <TaskFacts :project-key="project.key" :task="task" part="people" inline />
        </DetailsGroup>
        <DetailsGroup heading="Planning" list>
          <TaskFacts :project-key="project.key" :task="task" part="planning" inline />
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
        <TabList
          :pt="{
            content: {
              'aria-label': 'About this task',
              class: 'flex flex-wrap gap-x-6',
            },
            activeBar: 'hidden',
          }"
        >
          <Tab :pt="tabPt" value="history">History</Tab>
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
    <!-- Not behind the delete action: a 403 may reload it away while the dialog is open. -->
    <DeleteTaskDialog
      ref="deleting"
      :project-key="project.key"
      :fallback-focus="focusHeading"
      @deleted="(deletedId) => emit('deleted', deletedId)"
      @refused="reload"
      @gone="editGone"
    />
    <!-- Outside the busy region, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">
      {{ item.loading.value && !task ? 'Loading the task…' : failureSaid || said }}
    </p>
  </div>
</template>
