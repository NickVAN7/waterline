<script setup lang="ts">
// A project's Timeline (`/{org_slug}/projects/{key}/timeline`; DL-199, DL-444): the basic page,
// a table of the project's phases in their order: name, status, current start and end, baseline
// start and end, a missing date a dash read as "None". Slippage and milestones are Slice 4's.
// For those who read the project's content (`phase.view`); anyone else who sees the project gets
// the 403 page. Those who may manage phases (`phase.manage`, from the project's
// `allowed_actions`; none in an archived project) get **New phase** and each row's ⋯ More
// actions menu, as a subtask's (UI-TBL-4): Edit, the moves (UI-SVR-6: Move to top, up, down, to
// bottom; one the row's place rules out listed with its reason, UI-TOK-10), and Delete, confirmed, refused while a task is in the phase (a 422
// `in_use`). Every move goes to the server first; the list reloads after each action and focus
// stays on the row's actions, or after a delete goes to the row now in its place (UI-FRM-14). A
// refusal reloads what the user may do (UI-FRM-7). Loading, the not-found page, and the redirect
// are `useProjectPage`'s.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { calendarDay, PHASE_STATUS } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import ErrorState from '@/components/ErrorState.vue'
import Skeleton from '@/components/Skeleton.vue'
import SuccessStatus from '@/components/SuccessStatus.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { ANNOUNCE_DELAY_MS } from '@/composables/useFormErrors'
import { useLoad } from '@/composables/useLoad'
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
const table = ref<HTMLElement>()

const done = ref('')
const said = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(announcing))
// A success is shown, and said again when it repeats (UI-FBK-2).
function say(text: string) {
  clearTimeout(announcing)
  done.value = ''
  announcing = setTimeout(() => (done.value = text), ANNOUNCE_DELAY_MS)
}

const { message: failure, count: failures, alert: failureAlert, show } = useActionFailure()
const busy = ref<string | null>(null)
// The row whose action failed, for the alert's dismiss (UI-FBK-13).
const failedRow = ref<string | null>(null)

function dismiss() {
  failure.value = ''
  clearTimeout(announcing)
  said.value = ''
  announcing = setTimeout(() => (said.value = 'Alert dismissed'), ANNOUNCE_DELAY_MS)
  void focusRow(failedRow.value)
}

/** Focus on the actions menu of the row with `id`, or of the row at `index` (the last row if
 * past it), or New phase, or the `h1`, in that order. */
async function focusRow(id: string | null, index = -1) {
  await nextTick()
  const all = [...(table.value?.querySelectorAll<HTMLElement>('tbody tr') ?? [])]
  const row =
    (id && all.find((tr) => tr.dataset.row === id)) ||
    (index >= 0 ? all[Math.min(index, all.length - 1)] : undefined)
  const target = row?.querySelector<HTMLElement>('button')
  if (target) target.focus()
  else if (manages.value && newButton.value) newButton.value.focus()
  else await focusHeading()
}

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
  said.value = ''
  done.value = ''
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
    )
    return false
  } finally {
    busy.value = null
  }
}

async function move(phase: Phase, body: Move, words: string) {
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
  // The row's node moved in the table, which drops its focus.
  if (ok) await focusRow(phase.id)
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
  const list = rows.value
  const first = index === 0 ? 'already first' : undefined
  const last = index === list.length - 1 ? 'already last' : undefined
  return [
    { label: 'Edit…', run: () => void dialog.value?.open(phase) },
    {
      label: 'Move to top',
      run: () => void move(phase, { before_id: list[0]!.id }, 'to the top'),
      blockedReason: first,
    },
    {
      label: 'Move up',
      run: () => void move(phase, { before_id: list[index - 1]!.id }, 'up'),
      blockedReason: first,
    },
    {
      label: 'Move down',
      run: () => void move(phase, { after_id: list[index + 1]!.id }, 'down'),
      blockedReason: last,
    },
    // No neighbor: the server puts it last.
    {
      label: 'Move to bottom',
      run: () => void move(phase, {}, 'to the bottom'),
      blockedReason: last,
    },
    { label: 'Delete…', run: () => void remove(phase, index), danger: true },
  ]
}

async function saved(phase: { name: string }, created: boolean) {
  say(created ? `${phase.name} created.` : `${phase.name} saved.`)
  await phases.run()
}

async function gone() {
  failedRow.value = null
  await phases.run()
  await show("That phase isn't on the Timeline any more.")
}

const dateCell = (value: string | null) => (value ? calendarDay(value) : null)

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
            <table aria-labelledby="phases-heading" class="w-full border-collapse text-sm">
              <thead>
                <tr class="border-b border-border text-left">
                  <th scope="col" class="p-2">Name</th>
                  <th scope="col" class="p-2">Status</th>
                  <th scope="col" class="p-2">Start</th>
                  <th scope="col" class="p-2">End</th>
                  <th scope="col" class="p-2">Baseline start</th>
                  <th scope="col" class="p-2">Baseline end</th>
                  <th v-if="manages" scope="col" class="p-2">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(phase, index) in rows"
                  :key="phase.id"
                  :data-row="phase.id"
                  class="border-b border-border-subtle"
                >
                  <td class="p-2">
                    <span class="font-medium">{{ phase.name }}</span>
                    <!-- Readers have no Edit: the whole description shows here, wrapped. -->
                    <span
                      v-if="phase.description"
                      class="mt-0.5 block max-w-(--content-narrow) text-xs break-words whitespace-pre-line text-text-muted"
                      >{{ phase.description }}</span
                    >
                  </td>
                  <td class="p-2">
                    <Badge
                      :tone="PHASE_STATUS[phase.status].tone"
                      :icon="PHASE_STATUS[phase.status].icon"
                      >{{ PHASE_STATUS[phase.status].label }}</Badge
                    >
                  </td>
                  <td
                    v-for="field in [
                      'start_date',
                      'end_date',
                      'baseline_start',
                      'baseline_end',
                    ] as const"
                    :key="field"
                    class="p-2 whitespace-nowrap"
                  >
                    <template v-if="dateCell(phase[field])">{{ dateCell(phase[field]) }}</template>
                    <template v-else
                      ><span aria-hidden="true">–</span><span class="sr-only">None</span></template
                    >
                  </td>
                  <td v-if="manages" class="p-2 text-right">
                    <MoreActionsMenu :name="phase.name" :actions="actionsFor(phase, index)" />
                  </td>
                </tr>
              </tbody>
            </table>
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
