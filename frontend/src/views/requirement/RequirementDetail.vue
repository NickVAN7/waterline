<script setup lang="ts">
// A requirement itself (design-doc §6, screen inventory "Requirement detail"; S2-C18, S2-C18a),
// on its page or in the list's side panel (`inPanel`, UI-SHL-11, S2-C18b): its title, ID, status
// (DL-148; "Approved · modified" when edited since its approval, design-doc §6.1), restriction,
// priority, reporter, and its description through `MarkdownView` (the one sanitizing renderer,
// UI-MD-1), with a quiet note under it when it has no "Acceptance Criteria" heading (DL-149, F15).
// Its header (DL-325, DL-326): Edit, the status menu (`requirement.update`), Add task (`task.create`,
// the create-task dialog with this requirement chosen, DL-434), and ⋯ More actions
// (Change restriction… for `requirement.raise_restriction` or `.lower_restriction`, DL-251;
// Delete…), then Priority, Parent, and Restriction under Overview and Reporter under
// People (`DetailsGroup`s of term and value, DL-448, DL-451); on the page the
// ID and status (with Awaiting approval while a request is pending, DL-386) go under the `h1`, in
// the panel in its top row. The server decides each change. Edit (`requirement.update`) turns the
// title, description, and priority into a form in place (DL-263): the actions go, the heading
// reads "Editing <ID>", and the Priority field takes its value's place in Overview (F17,
// DL-395, DL-451); the status menu waits while it's open, since its change would make the form's save a
// 409. What it shows is told to its host (`changed`), so the list's row follows a change made in
// the panel. A refused change asks the host to reload what the user may do (`reloadProject`,
// false when the user may no longer read it); `focusHeading` is where focus goes when the control
// that had it is gone (the page's `h1`, the panel's title). Delete (`requirement.delete`) opens
// the delete dialog; once deleted, the host moves to the tree (`deleted`, DL-287). `dirty`: an
// edit with unsaved changes, for the panel's Discard your changes? (DL-323).
import Tab from 'primevue/tab'
import TabList from 'primevue/tablist'
import TabPanel from 'primevue/tabpanel'
import TabPanels from 'primevue/tabpanels'
import Tabs from 'primevue/tabs'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useRoute } from 'vue-router'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { projectCrumbs } from '@/app/crumbs'
import {
  APPROVED_MODIFIED,
  ARCHIVED_BANNER,
  AWAITING_APPROVAL,
  PRIORITY,
  REQUIREMENT_STATUS,
  requirementStatusBadge,
} from '@/app/labels'
import { replacedPage, settlePage, syncTitle } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import DetailsGroup from '@/components/DetailsGroup.vue'
import ItemDetails from '@/components/ItemDetails.vue'
import ErrorState from '@/components/ErrorState.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import CreateTaskDialog from '@/views/task/CreateTaskDialog.vue'
import type { MoreAction } from '@/components/MoreActionsMenu.vue'
import PageHeader from '@/components/PageHeader.vue'
import ItemActionsMenu from '@/components/ItemActionsMenu.vue'
import Skeleton from '@/components/Skeleton.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { useLoad } from '@/composables/useLoad'
import NotFoundView from '@/views/errors/NotFoundView.vue'

import ApprovalSection from './ApprovalSection.vue'
import DeleteRequirementDialog from './DeleteRequirementDialog.vue'
import EditRequirementForm from './EditRequirementForm.vue'
import RequirementFacts from './RequirementFacts.vue'
import ItemHistory from '@/components/ItemHistory.vue'
import RequirementRevisions from './RequirementRevisions.vue'
import RequirementTasks from './RequirementTasks.vue'
import RestrictionDialog from './RestrictionDialog.vue'
import { hasAcceptanceCriteria } from './templates'

type Status = components['schemas']['RequirementStatus']
type Requirement = components['schemas']['RequirementRead']
type RestrictionBody = components['schemas']['RequirementRestrictionUpdate']

const props = defineProps<{
  project: components['schemas']['ProjectRead']
  number: number
  inPanel?: boolean
  reloadProject: () => Promise<boolean>
  focusHeading: () => void | Promise<void>
}>()
const emit = defineEmits<{
  changed: [requirement: Requirement]
  // Whether a request on it is pending, for the tree's row (ApprovalSection's `awaiting`).
  awaiting: [pending: boolean]
  gone: []
  deleted: [id: string]
}>()

const item = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/requirements/{number}', {
      params: { path: { key: props.project.key, number: props.number } },
    }),
  ),
)
const requirement = computed(() => item.data.value)
void item.run()
const gone = computed(() => item.error.value?.status === 404)
watch(gone, (is) => is && emit('gone'))
watch(item.data, (shown) => shown && emit('changed', shown))
// On the page, the h1 is the requirement's title, there only once it loads: the page settles then
// (UI-SHL-9).
watch(
  () => !!item.data.value,
  async (has, had) => {
    if (!props.inPanel && has && !had) await settlePage()
  },
)
// A Try again that loads it sends focus to the host's heading, its button gone (UI-FBK-15): in
// the panel its title, not the page's h1 behind it, which `useLoad`'s `retry` would focus.
async function retry() {
  if (await item.run()) await props.focusHeading()
}
// What a change on the page alters, so History reloads to show it: a restriction change doesn't
// bump `version` (DL-168).
const historyStamp = computed(() => {
  const r = item.data.value
  return r ? [r.version, r.restriction_level, r.restriction_categories.join()].join('|') : ''
})
// Revisions loads once it's first opened, then stays, its "Show more" pages and picks too.
const tab = ref<string | number>('history')
const revisionsOpened = ref(false)
watch(tab, (open) => open === 'revisions' && (revisionsOpened.value = true))
// Tasks too: loaded when first opened, then kept (DL-440).
const tasksOpened = ref(false)
watch(tab, (open) => open === 'tasks' && (tasksOpened.value = true))
// A new revision or an approval reloads Revisions.
const revisionsStamp = computed(() => {
  const r = item.data.value
  return r ? `${r.current_revision_id}|${r.approved_revision_id}` : ''
})
// A title changed in place (a save, a reload) renames the page too (UI-SHL-9).
watch(
  () => item.data.value?.title,
  async (title, was) => {
    if (!props.inPanel && title && was && title !== was) await syncTitle()
  },
)
// Any failure, not only a 404: its page or error state has an h1 of its own to settle on.
watch(
  () => !!item.error.value,
  async (failed) => {
    if (!props.inPanel && failed && !item.data.value) await settlePage()
  },
)

// Unique: the panel's detail sits on a page that may have its own.
const descriptionId = useId()
const id = computed(() => `${props.project.key}-RQ-${props.number}`)
const requirementId = (number: number) => `${props.project.key}-RQ-${number}`
// An ancestor's ID: in the panel it swaps the panel to it (UI-SHL-11), the list's filters kept, on
// the page it opens its page.
const route = useRoute()
const ancestorLink = (number: number) =>
  props.inPanel
    ? { query: { ...route.query, open: `RQ-${number}` } }
    : { name: 'project-requirement', params: { key: props.project.key, number } }
// The page's trail: the project's, Requirements, the ancestors root first, then this one (DL-327,
// DL-328).
const crumbs = computed(() =>
  projectCrumbs(props.project, [
    {
      label: 'Requirements',
      to: { name: 'project-requirements', params: { key: props.project.key } },
    },
    ...(requirement.value?.ancestors ?? []).map((a) => ({
      label: requirementId(a.number),
      mono: true,
      to: ancestorLink(a.number),
    })),
    { label: id.value, mono: true },
  ]),
)
const statusBadge = computed(() =>
  requirement.value ? requirementStatusBadge(requirement.value) : REQUIREMENT_STATUS.draft,
)
const hasCriteria = computed(() => hasAcceptanceCriteria(requirement.value?.description_md ?? ''))
const canRestrict = computed(
  () =>
    allows(requirement.value, 'requirement.raise_restriction') ||
    allows(requirement.value, 'requirement.lower_restriction'),
)

// A refused change reloads what the user may do (UI-FRM-7), then the requirement.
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
const actionsMenu = ref<InstanceType<typeof ItemActionsMenu>>()

// A change that succeeds is said (WCAG 4.1.3): cleared, then set in another task, so the same
// words are read again (UI-FRM-6).
const announcer = useAnnouncer()
const { said } = announcer
function announce(text: string) {
  quietFailure()
  announcer.announce(text)
}
const RETRY = "Couldn't change the status. Try again in a moment."
const CONFLICT =
  'Someone changed this requirement since you opened it. The page now shows the latest; change the status again if you still need to.'

// Every status but Approved, which comes only by hand or through an approval (S2-C20), the
// current one listed too (DL-395).
const statusOptions = computed(() =>
  (Object.keys(REQUIREMENT_STATUS) as Status[])
    .filter((status) => status === requirement.value?.status || status !== 'approved')
    .map((status) => ({ value: status, label: REQUIREMENT_STATUS[status].label })),
)

async function changeStatus(status: Status) {
  if (!requirement.value) return
  changing.value = true
  failure.value = ''
  announce('Changing the status…')
  try {
    item.data.value = await api(
      client.PATCH('/api/projects/{key}/requirements/{number}', {
        params: { path: { key: props.project.key, number: requirement.value.number } },
        body: { version: requirement.value.version, status },
      }),
    )
    announce(`Status: ${statusBadge.value.label}`)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    // "Changing…" may still be on its timer: a fast failure would bring it back after the alert.
    announcer.quiet()
    // A 403 reloads what the user may do; a 409 reloads the requirement. If that reload fails,
    // the old data is still showing, so the message mustn't say it's the latest. The menu that
    // held focus may be gone with the permission: the alert takes it (UI-FRM-7).
    if (error.status === 403) await reload()
    const reloaded = error.status === 409 && (await item.run())
    await showFailure(
      messageFor(error.status, {
        403: "You don't have permission to change this requirement's status.",
        409: reloaded ? CONFLICT : RETRY,
        other: RETRY,
      }),
      error,
    )
  } finally {
    changing.value = false
  }
}

// The menu's button, or the heading when the menu has nothing to show (the inputs the header passes it).
const hasActions = computed(
  () => allows(requirement.value, 'requirement.update') || moreActions.value.length > 0,
)
const focusActions = () => (hasActions.value ? actionsMenu.value?.focus() : props.focusHeading())
const dismiss = () => dismissAlert(focusActions)

const editing = ref(false)
// Edit mode's heading, in place of the title the form holds (F17, DL-395).
const editingTitle = computed(() => `Editing ${id.value}`)
// A request pending on it (ApprovalSection's `awaiting`), for the header's badge (DL-386).
const awaiting = ref(false)
function awaitingChanged(pending: boolean) {
  awaiting.value = pending
  emit('awaiting', pending)
}
const editForm = ref<InstanceType<typeof EditRequirementForm>>()
async function edit() {
  failure.value = ''
  editing.value = true
  await nextTick()
  await editForm.value?.focus()
}
// Back to the page, focus on Actions, or on the h1 when the menu has nothing to show.
async function closeEdit() {
  editing.value = false
  await nextTick()
  await focusActions()
}
async function edited(saved: Requirement) {
  item.data.value = saved
  announce('Requirement saved.')
  await closeEdit()
}
// Refused: the page reloads what the user may do; the form stays, with what was typed, while
// they still may edit (UI-FRM-7), or goes with its alert, the page's own saying why.
async function editRefused() {
  await reload()
  if (allows(requirement.value, 'requirement.update')) return
  editing.value = false
  await showFailure("You don't have permission to edit this requirement.", undefined)
}
// Gone since it loaded (an edit's save or a delete found it gone): the reload brings the
// not-found page, whose h1 takes focus on a visit's first page too (UI-SHL-9, TD-90), or the
// panel's note, after its title.
async function editGone() {
  editing.value = false
  await item.run()
  if (props.inPanel) await props.focusHeading()
  else await replacedPage()
}

function approvalChanged(saved: Requirement) {
  item.data.value = saved
}

const restricting = ref<InstanceType<typeof RestrictionDialog>>()
const deleting = ref<InstanceType<typeof DeleteRequirementDialog>>()
const addingTask = ref<InstanceType<typeof CreateTaskDialog>>()
// Add task found this requirement gone: reloading it now would take away the dialog the user is
// in, so it waits for the dialog to close, then goes as an edit does (`editGone`).
const requirementGone = ref(false)
async function afterAddTask() {
  if (!requirementGone.value) return
  requirementGone.value = false
  await editGone()
}
// ⋯ More actions (DL-325): Change restriction…, then Delete… after a separator; only those
// `allowed_actions` allow, so an empty menu isn't shown.
const moreActions = computed<MoreAction[]>(() => {
  const shown = requirement.value
  if (!shown) return []
  return [
    ...(canRestrict.value
      ? [{ label: 'Change restriction…', run: () => restricting.value?.open(shown) }]
      : []),
    ...(allows(shown, 'requirement.delete')
      ? [{ label: 'Delete…', danger: true, run: () => deleting.value?.open(shown) }]
      : []),
  ]
})

// Typed in the edit form and not saved: the side panel asks before it drops it (DL-323).
// `editing`: for the panel's title, which reads "Editing <ID>" meanwhile (F17).
defineExpose({
  dirty: computed(() => editing.value && !!editForm.value?.dirty),
  editing,
  awaiting,
})

async function saveRestriction(number: number, body: RestrictionBody) {
  item.data.value = await api(
    client.PUT('/api/projects/{key}/requirements/{number}/restriction', {
      params: { path: { key: props.project.key, number } },
      body,
    }),
  )
}

// The bottom tabs' bar: a border on the current one only, so forced colors show it there and
// nowhere else (a transparent border is drawn too; UI-TOK-9, TD-112). It sits on Aura's line under
// the list: the list clips, so a bar pulled over the line would lose a pixel. `font-normal` undoes
// Aura's tab weight (600), which left the others bolder than the current one.
const tabPt = {
  root: ({ context }: { context: { active: boolean } }) => ({
    class: [
      'px-3',
      // The bar's 3 px come out of the current one's padding, so every label sits level.
      context.active
        ? 'border-b-3 border-accent pb-2.25 font-medium text-text'
        : 'pb-3 font-normal text-text-muted hover:text-text',
    ],
  }),
}
</script>

<template>
  <NotFoundView v-if="gone && !inPanel" />
  <!-- A container: its grids go to two columns by its own width, the panel's or the page's, not
       the window's (TD-121). -->
  <div v-else class="@container flex flex-col gap-6">
    <p v-if="gone" class="m-0">
      This requirement isn't there any more: it may have been deleted, or the link is wrong.
    </p>
    <div
      v-else-if="!requirement"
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
          thing="this requirement"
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
      <!-- In the panel while editing, nothing's left in it: no empty gap above the form. -->
      <header v-if="!inPanel || !editing" class="flex flex-col gap-2">
        <!-- The page's h1 with its actions beside it (DL-326); in the panel, whose title is the
             requirement's and whose top row holds its ID and status (DL-325), the actions alone. -->
        <!-- In edit mode the actions go (F17): the form's Save and Cancel are the way out. -->
        <component
          :is="inPanel ? 'div' : PageHeader"
          v-if="!inPanel || !editing"
          v-bind="
            inPanel
              ? { class: 'flex flex-wrap items-center gap-3' }
              : { title: editing ? editingTitle : requirement.title, crumbs, tabTitle: id }
          "
        >
          <ItemActionsMenu
            v-if="!editing"
            ref="actionsMenu"
            :on-edit="allows(requirement, 'requirement.update') ? edit : undefined"
            :statuses="
              allows(requirement, 'requirement.update')
                ? {
                    status: requirement.status,
                    options: statusOptions,
                    note: 'Approved is set by an approval.',
                  }
                : undefined
            "
            :more="moreActions"
            :pending="changing"
            @change="(status) => changeStatus(status as Status)"
          />
          <!-- A task for this requirement (DL-434): created, it opens in the backlog. -->
          <Button
            v-if="!editing && allows(project, 'task.create')"
            variant="secondary"
            @click="addingTask?.open(requirement.id, `${id} ${requirement.title}`)"
            >Add task</Button
          >
        </component>
        <div v-if="!inPanel" class="flex flex-wrap items-center gap-3">
          <span class="font-mono text-text-muted">{{ id }}</span>
          <Badge :tone="statusBadge.tone" :icon="statusBadge.icon"
            ><span class="sr-only">Status: </span>{{ statusBadge.label }}</Badge
          >
          <Badge v-if="awaiting" :tone="AWAITING_APPROVAL.tone" :icon="AWAITING_APPROVAL.icon">{{
            AWAITING_APPROVAL.label
          }}</Badge>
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
      <!-- Esc in the form does nothing, as on the page: in the panel it would close the panel
           and drop what was typed. -->
      <EditRequirementForm
        v-if="editing"
        ref="editForm"
        :project-key="project.key"
        :requirement="requirement"
        @keydown.esc.prevent
        @saved="edited"
        @cancel="closeEdit"
        @refused="editRefused"
        @gone="editGone"
      >
        <template #details>
          <!-- Its facts join the form's Overview, beside the Priority field (F17). -->
          <dl class="contents">
            <RequirementFacts
              :project-key="project.key"
              :requirement="requirement"
              :ancestor-link="ancestorLink"
              part="classification"
            />
          </dl>
        </template>
        <template #groups>
          <DetailsGroup heading="People" list>
            <RequirementFacts
              :project-key="project.key"
              :requirement="requirement"
              :ancestor-link="ancestorLink"
              part="people"
            />
          </DetailsGroup>
        </template>
      </EditRequirementForm>
      <!-- Labelled groups of two columns of term and value (DL-325, DL-326, DL-451); no Planning,
           a requirement having none of its facts. -->
      <ItemDetails v-else>
        <DetailsGroup heading="Overview" list>
          <div class="flex flex-col gap-1">
            <dt class="text-sm font-medium text-text-muted">Priority</dt>
            <dd class="m-0">{{ PRIORITY[requirement.priority] }}</dd>
          </div>
          <RequirementFacts
            :project-key="project.key"
            :requirement="requirement"
            :ancestor-link="ancestorLink"
            part="classification"
          />
        </DetailsGroup>
        <DetailsGroup heading="People" list>
          <RequirementFacts
            :project-key="project.key"
            :requirement="requirement"
            :ancestor-link="ancestorLink"
            part="people"
          />
        </DetailsGroup>
      </ItemDetails>
      <!-- Each part below the details starts at a rule, with room above it, so the page doesn't
           read as one block of text (S3-C0l). -->
      <section
        v-if="!editing"
        :aria-labelledby="descriptionId"
        class="flex flex-col gap-3 border-t border-border-subtle pt-6"
      >
        <!-- An h2 in the panel too, beside its title: the description's own headings start at h3
             (`level` 2, UI-MD-1), so they stay under it. -->
        <h2 :id="descriptionId" class="m-0 text-lg font-semibold">Description</h2>
        <MarkdownView
          v-if="requirement.description_md.trim()"
          :source="requirement.description_md"
          :level="2"
        />
        <!-- One note, never two: an empty description has no criteria either (S3-C0n, F11). Quiet,
             under the description: the warning is at approval (DL-384, F15). -->
        <p v-if="!hasCriteria" class="m-0 text-sm text-text-muted">
          {{
            requirement.description_md.trim()
              ? 'No acceptance criteria: the description has no "Acceptance Criteria" heading.'
              : 'No description: the requirement has no acceptance criteria.'
          }}
        </p>
      </section>
      <!-- The requester's side of approvals (S2-C20); it waits while the edit form is open, as the
           status menu does: its approval would make the form's save a 409. -->
      <ApprovalSection
        v-if="!editing"
        :project-key="project.key"
        :requirement="requirement"
        :reload-page="reload"
        :reload-requirement="item.run"
        class="border-t border-border-subtle pt-6"
        @changed="approvalChanged"
        @awaiting="awaitingChanged"
      />
      <!-- Below the details and description, on the page and in the panel, opening on History; the
           tab isn't in the URL (DL-268, DL-269). -->
      <Tabs v-model:value="tab" class="border-t border-border-subtle pt-6">
        <TabList
          :pt="{
            content: {
              'aria-label': 'About this requirement',
              class: 'flex gap-6',
            },
            activeBar: 'hidden',
          }"
        >
          <Tab :pt="tabPt" value="history">History</Tab>
          <Tab :pt="tabPt" value="revisions">Revisions</Tab>
          <Tab v-if="allows(requirement, 'task.view')" :pt="tabPt" value="tasks">Tasks</Tab>
        </TabList>
        <TabPanels class="px-0 pb-0">
          <TabPanel value="history">
            <ItemHistory
              kind="requirement"
              :project-key="project.key"
              :number="number"
              :stamp="historyStamp"
              :focus-heading="focusHeading"
            />
          </TabPanel>
          <TabPanel value="revisions">
            <RequirementRevisions
              v-if="revisionsOpened"
              :project-key="project.key"
              :number="number"
              :stamp="revisionsStamp"
              :approved-revision-number="
                statusBadge === APPROVED_MODIFIED ? requirement.approved_revision_number : null
              "
              :focus-heading="focusHeading"
            />
          </TabPanel>
          <TabPanel v-if="allows(requirement, 'task.view')" value="tasks">
            <RequirementTasks
              v-if="tasksOpened"
              :project-key="project.key"
              :number="requirement.number"
              :level="2"
              :focus-heading="focusHeading"
            />
          </TabPanel>
        </TabPanels>
      </Tabs>
      <RestrictionDialog
        ref="restricting"
        noun="requirement"
        :item-id="(n) => `${project.key}-RQ-${n}`"
        :save="saveRestriction"
        :project-level="project.restriction_level"
        :fallback-focus="focusHeading"
        @saved="announce('Restriction saved.')"
        @refused="reload"
      />
      <!-- Not behind the delete action: a 403 may reload it away while the dialog is open. -->
      <DeleteRequirementDialog
        ref="deleting"
        :project-key="project.key"
        :fallback-focus="focusHeading"
        @deleted="(deletedId) => emit('deleted', deletedId)"
        @refused="reload"
        @gone="editGone"
      />
      <!-- Not behind Add task: a 403 may reload it away while the dialog is open. -->
      <CreateTaskDialog
        ref="addingTask"
        :project="project"
        land-on="project-backlog"
        :fallback-focus="focusHeading"
        @refused="reload"
        @stale="requirementGone = true"
        @dismissed="afterAddTask"
      />
    </template>
    <!-- Outside the busy region, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">
      {{ item.loading.value && !requirement ? 'Loading the requirement…' : failureSaid || said }}
    </p>
  </div>
</template>
