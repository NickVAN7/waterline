<script setup lang="ts">
// A project's Timeline (`/{org_slug}/projects/{key}/timeline`; DL-199, DL-444): the basic page,
// a table of the project's phases in their order: name, status, current start and end,
// a phase later than its baseline end badged with the days late, a missing date a dash read as
// "None". Slippage and milestones are Slice 5's.
// For those who read the project's content (`phase.view`); anyone else who sees the project gets
// the 403 page. Those who may manage phases (`phase.manage`, from the project's
// `allowed_actions`; none in an archived project) get **New phase** and each row's ⋯ More
// actions menu, as a subtask's (UI-TBL-4): Edit, the moves (UI-SVR-6: Move to top, up, down, to
// bottom, the single-pointer way beside a drag by the row's handle, S4-C19; one the row's place
// rules out listed with its reason, UI-TOK-10), and Delete, confirmed, refused while a task is in
// the phase (a 422 `in_use`). Every move goes to the server first; the list reloads after each action and focus
// stays on the row's actions, or after a delete goes to the row now in its place (UI-FRM-14). A
// refusal reloads what the user may do (UI-FRM-7). Loading, the not-found page, and the redirect
// are `useProjectPage`'s.
import Column from 'primevue/column'
import DataTable from 'primevue/datatable'
import { computed, ref, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { calendarDay, PHASE_STATUS, phaseLate } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import Icon from '@/components/Icon.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import ErrorState from '@/components/ErrorState.vue'
import { listMoves } from '@/components/listMoves'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { useLoad } from '@/composables/useLoad'
import { useRowActions } from '@/composables/useRowActions'
import ForbiddenView from '@/views/errors/ForbiddenView.vue'
import NotFoundView from '@/views/errors/NotFoundView.vue'
import ProjectHeader from '@/views/project/ProjectHeader.vue'
import ProjectPageLoading from '@/views/project/ProjectPageLoading.vue'
import { useProjectPage } from '@/views/project/useProjectPage'

import PhaseDialog from './PhaseDialog.vue'

type Phase = components['schemas']['PhaseItem']
type Move = components['schemas']['ItemMove']

const WHO_TO_ASK = "Ask one of the project's admins if you need its plan."

const { key, project, notFound, retry, reload, whoToAsk } = useProjectPage('project-timeline')
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'phase.view'))
const manages = computed(() => allows(loaded.value, 'phase.manage'))

const phases = useLoad(() =>
  api(client.GET('/api/projects/{key}/phases', { params: { path: { key: loaded.value!.key } } })),
)
watch(allowed, (yes) => yes && void phases.run(), { immediate: true })
const rows = computed(() => phases.data.value?.items ?? [])

const dialog = ref<InstanceType<typeof PhaseDialog>>()
const confirming = ref<InstanceType<typeof ConfirmDialog>>()
const newButton = ref<InstanceType<typeof Button>>()
const { table, focusRow, onReorder } = useRowActions<Phase>({
  manages,
  newButton,
  move: (phase, body, words) => void move(phase, body, words, false),
})

// A success is shown, and said again when it repeats (UI-FBK-2).
const { said: done, announce: say, quiet: clearSaid } = useAnnouncer()

const {
  message: failure,
  count: failures,
  alert: failureAlert,
  said,
  show,
  dismiss: dismissAlert,
  quiet,
  reference: failureReference,
} = useActionFailure()
const busy = ref<string | null>(null)
// The row whose action failed, for the alert's dismiss (UI-FBK-13).
const failedRow = ref<string | null>(null)

const dismiss = () => dismissAlert(() => focusRow(failedRow.value))

/** After a 403: the project's actions read again (the 403 page may replace this one), then the
 * list. False when the page has been replaced. */
async function refused(): Promise<boolean> {
  if (!(await reload(() => allowed.value))) return false
  await phases.run()
  return true
}

async function act(
  phase: Phase,
  verb: string,
  run: () => Promise<unknown>,
  success: string,
  extra: { 422?: string } = {},
): Promise<boolean> {
  if (busy.value) return false
  busy.value = phase.id
  failure.value = ''
  quiet()
  clearSaid()
  try {
    await run()
    say(success)
    await phases.run()
    return true
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    failedRow.value = phase.id
    if (error.status === 403 && !(await refused())) return false
    if (error.status === 404 || error.status === 422) await phases.run()
    await show(
      error.status === 422 && extra[422]
        ? extra[422]
        : messageFor(error.status, {
            403: `You don't have permission to ${verb} ${phase.name}.`,
            404: `${phase.name} isn't on the Timeline any more.`,
            other:
              error.status === 422
                ? `Couldn't ${verb} ${phase.name}: the Timeline changed. Try again.`
                : `Couldn't ${verb} ${phase.name}. Try again in a moment.`,
          }),
      error,
    )
    return false
  } finally {
    busy.value = null
  }
}

async function move(phase: Phase, body: Move, words: string, refocus = true) {
  const ok = await act(
    phase,
    'move',
    () =>
      api(
        client.POST('/api/projects/{key}/phases/{phase_id}/move', {
          params: { path: { key: loaded.value!.key, phase_id: phase.id } },
          body,
        }),
      ),
    `${phase.name} moved ${words}.`,
  )
  // The row's node moved in the table, which drops its focus. A drop leaves focus where it was:
  // the pointer never touched the row's ⋯ button, whose tooltip would show (the owner, S4-C19).
  if (ok && refocus) await focusRow(phase.id)
}

async function remove(phase: Phase, index: number) {
  const confirmed = await confirming.value?.open({
    title: `Delete ${phase.name}?`,
    text: `${phase.name} is deleted for good. It can't be restored.`,
    button: 'Delete phase',
    variant: 'danger',
  })
  if (!confirmed) return
  const ok = await act(
    phase,
    'delete',
    () =>
      api(
        client.DELETE('/api/projects/{key}/phases/{phase_id}', {
          params: { path: { key: loaded.value!.key, phase_id: phase.id } },
        }),
      ),
    `${phase.name} deleted.`,
    {
      422: `Couldn't delete ${phase.name}: tasks are still in it, any in the Trash included. Change their Phase first, restoring any in the Trash to change it.`,
    },
  )
  if (ok) await focusRow(null, index)
}

function actionsFor(phase: Phase, index: number): MoreAction[] {
  return [
    { label: 'Edit…', run: () => void dialog.value?.open(phase) },
    ...listMoves(rows.value, index, (body, words) => void move(phase, body, words)),
    { label: 'Delete…', run: () => void remove(phase, index), danger: true },
  ]
}

async function saved(phase: { name: string }, created: boolean) {
  quiet()
  say(created ? `${phase.name} created.` : `${phase.name} saved.`)
  await phases.run()
}

async function gone() {
  failedRow.value = null
  await phases.run()
  await show("That phase isn't on the Timeline any more.", undefined)
}

// Whole calendar days a phase's end is past its baseline end (both `YYYY-MM-DD`); 0 if either is missing.
const daysLate = (phase: Phase) =>
  phase.end_date && phase.baseline_end
    ? (Date.UTC(...ymd(phase.end_date)) - Date.UTC(...ymd(phase.baseline_end))) / 86_400_000
    : 0
const ymd = (day: string): [number, number, number] => {
  const [y, m, d] = day.split('-').map(Number)
  return [y!, m! - 1, d!]
}
const late = (phase: Phase) => phaseLate(daysLate(phase))
const dateCell = (value: string | null) => (value ? calendarDay(value) : null)
const DATE_COLUMNS = [
  { field: 'start_date', header: 'Start' },
  { field: 'end_date', header: 'End' },
] as const

// The table keeps its name, and each row its id for `focusRow` (DataTable draws them).
const pt = {
  table: { 'aria-labelledby': 'phases-heading' },
  bodyRow: ({ context }: { context: { index: number } }) => ({
    'data-row': rows.value[context.index]?.id,
  }),
}
const headerPt = { headerCell: { scope: 'col' } }
const dateCellPt = { ...headerPt, bodyCell: { class: 'whitespace-nowrap' } }
const actionsPt = { ...headerPt, bodyCell: { class: 'text-right' } }

const announcement = computed(() => {
  if (phases.loading.value) return 'Loading the phases…'
  const items = phases.data.value?.items
  if (!items) return ''
  return items.length === 1 ? '1 phase' : `${items.length} phases`
})
</script>

<template>
  <NotFoundView v-if="notFound" />
  <ForbiddenView v-else-if="loaded && !allowed" :who-to-ask="whoToAsk(WHO_TO_ASK)" />
  <div v-else class="flex flex-col gap-6">
    <ProjectPageLoading
      v-if="!loaded"
      :project="project"
      :title="key.toUpperCase()"
      :rows="4"
      @retry="retry"
    />
    <template v-else>
      <ProjectHeader :project="loaded" page="timeline" :trail="[{ label: 'Timeline' }]">
        <Button v-if="manages" ref="newButton" @click="dialog?.open()">New phase</Button>
      </ProjectHeader>
      <SuccessStatus :message="done" />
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
      <section
        aria-labelledby="phases-heading"
        :aria-busy="phases.loading.value ? 'true' : 'false'"
        class="flex flex-col gap-3"
      >
        <h2 id="phases-heading" class="m-0 text-lg font-semibold">Phases</h2>
        <ErrorState
          v-if="phases.error.value"
          :key="phases.failures.value"
          :live="phases.failures.value > 1"
          thing="the phases"
          :error="phases.error.value"
          :pending="phases.loading.value"
          @retry="phases.retry"
        />
        <Skeleton v-else-if="!phases.data.value" />
        <EmptyState v-else-if="!rows.length" heading="No phases yet" :level="3">
          Phases are the spans of the project's plan, such as Discover, Design, Build, Test, and
          Deploy, each with its dates.
          {{
            manages
              ? 'Add one with New phase, above.'
              : loaded.archived
                ? "Phases can't be added while the project is archived."
                : "The project's members and admins can add them."
          }}
        </EmptyState>
        <template v-else>
          <Alert v-if="phases.data.value.truncated" tone="info">
            Showing the first {{ rows.length.toLocaleString() }} phases.
          </Alert>
          <div
            ref="table"
            role="region"
            aria-labelledby="phases-heading"
            tabindex="0"
            class="relative overflow-x-auto"
          >
            <DataTable
              :value="rows"
              data-key="id"
              :pt="pt"
              class="text-sm"
              @row-reorder="onReorder"
            >
              <Column v-if="manages" row-reorder :pt="headerPt">
                <template #header><span class="sr-only">Reorder</span></template>
                <!-- PrimeVue starts a row drag only on its data-pc-section, which a slot doesn't get. -->
                <template #rowreordericon
                  ><span
                    data-pc-section="reorderablerowhandle"
                    class="inline-flex size-(--control-height) cursor-grab items-center justify-center rounded-md text-text hover:bg-hover"
                    ><Icon name="grip-vertical" class="pointer-events-none size-6" /></span
                ></template>
              </Column>
              <Column header="Name" :pt="headerPt">
                <template #body="{ data: phase }">
                  <span class="font-medium">{{ phase.name }}</span>
                  <!-- Readers have no Edit: the whole description shows here, wrapped. -->
                  <span
                    v-if="phase.description"
                    class="mt-0.5 block max-w-(--content-narrow) text-xs break-words whitespace-pre-line text-text-muted"
                    >{{ phase.description }}</span
                  >
                </template>
              </Column>
              <Column header="Status" :pt="headerPt">
                <template #body="{ data: phase }">
                  <Badge
                    :tone="PHASE_STATUS[(phase as Phase).status].tone"
                    :icon="PHASE_STATUS[(phase as Phase).status].icon"
                    >{{ PHASE_STATUS[(phase as Phase).status].label }}</Badge
                  >
                </template>
              </Column>
              <Column
                v-for="column in DATE_COLUMNS"
                :key="column.field"
                :header="column.header"
                :pt="dateCellPt"
              >
                <template #body="{ data: phase }">
                  <!-- The space keeps the date and the badge apart when read (S4-C19 review). -->
                  <span
                    v-if="dateCell((phase as Phase)[column.field])"
                    class="inline-flex flex-wrap items-center gap-2"
                    >{{ dateCell((phase as Phase)[column.field]) }}
                    <Badge
                      v-if="column.field === 'end_date' && daysLate(phase as Phase) > 0"
                      :tone="late(phase as Phase).tone"
                      :icon="late(phase as Phase).icon"
                      >{{ late(phase as Phase).label }}</Badge
                    ></span
                  >
                  <template v-else
                    ><span aria-hidden="true">–</span><span class="sr-only">None</span></template
                  >
                </template>
              </Column>
              <Column v-if="manages" :pt="actionsPt">
                <template #header><span class="sr-only">Actions</span></template>
                <template #body="{ data: phase, index }">
                  <MoreActionsMenu :name="phase.name" :actions="actionsFor(phase, index)" />
                </template>
              </Column>
            </DataTable>
          </div>
        </template>
      </section>
    </template>
    <ConfirmDialog v-if="loaded" ref="confirming" />
    <!-- Not behind the manage action: a 403 may reload it away while the dialog is open. -->
    <PhaseDialog
      v-if="loaded"
      ref="dialog"
      :project-key="loaded.key"
      :fallback-focus="focusHeading"
      @saved="saved"
      @refused="refused"
      @gone="gone"
    />
    <!-- Outside the busy regions, where a screen reader holds changes back until they're done. -->
    <p class="sr-only" aria-live="polite">
      {{ project.loading.value && !loaded ? 'Loading the project…' : said || announcement }}
    </p>
  </div>
</template>
