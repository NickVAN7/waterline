<script setup lang="ts">
// A project's Workstreams (`/{org_slug}/projects/{key}/workstreams`; DL-348, DL-444): a table of
// its workstreams in their order (name, lead with the "Deactivated" badge, description), the
// active ones unless **Show archived** (kept in the URL as `include_archived=true`, as Show
// deactivated) mixes in the archived ones with a badge. For those who read the project's content
// (`workstream.view`); anyone else who sees the project gets the 403 page. Those who may manage
// them (`workstream.manage`, from the project's `allowed_actions`; none in an archived project)
// get **New workstream** and each row's ⋯ More actions menu (DL-445): Edit, the moves (UI-SVR-6:
// Move to top, up, down, to bottom among the rows shown; one the row's place rules out listed with
// its reason, UI-TOK-10), and Archive or Unarchive, which take effect at once (Archive's success
// message offers **Undo** until the next action or reload, DL-448, DL-451). Every move goes to the server first; the list reloads after each action, and focus
// stays on the row's actions, or goes to the row now in its place when the row has left the
// list (UI-FRM-14). A refusal reloads what the user may do (UI-FRM-7). Loading, the not-found
// page, and the redirect are `useProjectPage`'s.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { DEACTIVATED, WORKSTREAM_ARCHIVED } from '@/app/labels'
import { focusHeading } from '@/app/routeFocus'
import Alert from '@/components/Alert.vue'
import Badge from '@/components/Badge.vue'
import Button from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import { listMoves } from '@/components/listMoves'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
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

import WorkstreamDialog from './WorkstreamDialog.vue'

type Workstream = components['schemas']['WorkstreamItem']
type Move = components['schemas']['ItemMove']

const WHO_TO_ASK = "Ask one of the project's admins if you need its workstreams."

const route = useRoute()
const router = useRouter()
const { key, project, notFound, retry, reload, whoToAsk } = useProjectPage('project-workstreams')
const loaded = computed(() => project.data.value)
const allowed = computed(() => allows(loaded.value, 'workstream.view'))
const manages = computed(() => allows(loaded.value, 'workstream.manage'))
const showArchived = computed(() => route.query.include_archived === 'true')

const workstreams = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/workstreams', {
      params: {
        path: { key: loaded.value!.key },
        query: showArchived.value ? { include_archived: true } : {},
      },
    }),
  ),
)
watch([allowed, showArchived], ([yes]) => yes && void workstreams.run(), { immediate: true })
const rows = computed(() => workstreams.data.value?.items ?? [])

function toggleArchived(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  // An action's alert described the list as it was (traps: a status note is cleared).
  failure.value = ''
  // So the new count is said, not "Alert dismissed" again (UI-TBL-3).
  quiet()
  undoable.value = null
  void router.replace({
    query: { ...route.query, include_archived: checked ? 'true' : undefined },
  })
}

const dialog = ref<InstanceType<typeof WorkstreamDialog>>()
const newButton = ref<InstanceType<typeof Button>>()
const table = ref<HTMLElement>()

const done = ref('')
let announcing: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(announcing))
// A success is shown, and said again when it repeats (UI-FBK-2).
function say(text: string) {
  clearTimeout(announcing)
  done.value = ''
  announcing = setTimeout(() => (done.value = text), ANNOUNCE_DELAY_MS)
}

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

/** Focus on the actions menu of the row with `id`, or of the row at `index` (the last row if
 * past it), or New workstream, or the `h1`, in that order. */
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
  // A refusal is the latest event: Undo no longer names it (UI-FBK-16).
  clearDone()
  if (!(await reload(() => allowed.value))) return false
  await workstreams.run()
  return true
}

// The workstream just archived, while its success message offers Undo (DL-448, DL-451): until
// the next action.
const undoable = ref<Workstream | null>(null)
function clearDone() {
  done.value = ''
  undoable.value = null
}

async function act(
  workstream: Workstream,
  verb: string,
  run: () => Promise<unknown>,
  success: string,
  fromUndo = false,
): Promise<boolean> {
  if (busy.value) return false
  busy.value = workstream.id
  failure.value = ''
  quiet()
  // Undo keeps its message, and so its focus, pending, until the list has reloaded (UI-FRM-8).
  if (!fromUndo) clearDone()
  try {
    await run()
    if (fromUndo) await workstreams.run()
    clearDone()
    say(success)
    if (!fromUndo) await workstreams.run()
    return true
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    clearDone()
    failedRow.value = workstream.id
    if (error.status === 403 && !(await refused())) return false
    if (error.status === 404 || error.status === 422) await workstreams.run()
    await show(
      messageFor(error.status, {
        403: `You don't have permission to ${verb} ${workstream.name}.`,
        404: `${workstream.name} isn't one of the project's workstreams any more.`,
        other:
          error.status === 422
            ? `Couldn't ${verb} ${workstream.name}: the workstreams changed. Try again.`
            : `Couldn't ${verb} ${workstream.name}. Try again in a moment.`,
      }),
      error,
    )
    return false
  } finally {
    busy.value = null
  }
}

const path = (workstream: Workstream) => ({
  params: { path: { key: loaded.value!.key, workstream_id: workstream.id } },
})

async function move(workstream: Workstream, body: Move, words: string) {
  const ok = await act(
    workstream,
    'move',
    () =>
      api(
        client.POST('/api/projects/{key}/workstreams/{workstream_id}/move', {
          ...path(workstream),
          body,
        }),
      ),
    `${workstream.name} moved ${words}.`,
  )
  // The row's node moved in the table, which drops its focus.
  if (ok) await focusRow(workstream.id)
}

async function setArchived(
  workstream: Workstream,
  index: number,
  archive: boolean,
  fromUndo = false,
) {
  const ok = await act(
    workstream,
    archive ? 'archive' : 'unarchive',
    () =>
      api(
        archive
          ? client.POST('/api/projects/{key}/workstreams/{workstream_id}/archive', path(workstream))
          : client.POST(
              '/api/projects/{key}/workstreams/{workstream_id}/unarchive',
              path(workstream),
            ),
      ),
    `${workstream.name} ${archive ? 'archived' : 'unarchived'}.`,
    fromUndo,
  )
  if (ok && archive) undoable.value = workstream
  // Still listed with Show archived; else the row now in its place. From Undo (no index): its
  // row, listed again.
  if (ok) await focusRow(workstream.id, index)
}

const undo = (workstream: Workstream) => setArchived(workstream, -1, false, true)

function actionsFor(workstream: Workstream, index: number): MoreAction[] {
  return [
    { label: 'Edit…', run: () => void dialog.value?.open(workstream) },
    ...listMoves(rows.value, index, (body, words) => void move(workstream, body, words)),
    workstream.archived
      ? { label: 'Unarchive', run: () => void setArchived(workstream, index, false) }
      : { label: 'Archive', run: () => void setArchived(workstream, index, true) },
  ]
}

async function saved(workstream: { name: string }, created: boolean) {
  quiet()
  undoable.value = null
  say(created ? `${workstream.name} created.` : `${workstream.name} saved.`)
  await workstreams.run()
}

async function gone() {
  clearDone()
  failedRow.value = null
  await workstreams.run()
  await show("That workstream isn't one of the project's any more.", undefined)
}

const announcement = computed(() => {
  if (workstreams.loading.value) return 'Loading the workstreams…'
  const items = workstreams.data.value?.items
  if (!items) return ''
  return items.length === 1 ? '1 workstream' : `${items.length} workstreams`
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
      <ProjectHeader :project="loaded" page="workstreams" :trail="[{ label: 'Workstreams' }]">
        <Button v-if="manages" ref="newButton" @click="dialog?.open()">New workstream</Button>
      </ProjectHeader>
      <SuccessStatus :message="done">
        <!-- Named for what it undoes, its visible word first (WCAG 2.5.3); while pending, by its
             visible "Undoing…" alone, so the name never offers what it's already doing. -->
        <Button
          v-if="undoable"
          variant="secondary"
          class="ml-2"
          :aria-label="busy === undoable.id ? undefined : `Undo archiving ${undoable.name}`"
          :pending="busy === undoable.id"
          pending-label="Undoing…"
          @click="undo(undoable)"
          >Undo</Button
        >
      </SuccessStatus>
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
      <!-- Outside the busy region it reloads (UI-TBL-10). -->
      <label class="flex items-center gap-2 self-start">
        <input
          type="checkbox"
          class="size-(--target-min) shrink-0"
          :checked="showArchived"
          @change="toggleArchived"
        />
        <span>Show archived</span>
      </label>
      <section
        aria-labelledby="workstreams-heading"
        :aria-busy="workstreams.loading.value ? 'true' : 'false'"
        class="flex flex-col gap-3"
      >
        <h2 id="workstreams-heading" class="m-0 text-lg font-semibold">Workstreams</h2>
        <ErrorState
          v-if="workstreams.error.value"
          :key="workstreams.failures.value"
          :live="workstreams.failures.value > 1"
          thing="the workstreams"
          :error="workstreams.error.value"
          :pending="workstreams.loading.value"
          @retry="workstreams.retry"
        />
        <Skeleton v-else-if="!workstreams.data.value" />
        <EmptyState v-else-if="!rows.length" heading="No workstreams yet" :level="3">
          Workstreams split the project's work by area, such as Finance, Supply chain, or Data
          migration, each with its lead.
          {{
            manages
              ? 'Add one with New workstream, above.'
              : loaded.archived
                ? "Workstreams can't be added while the project is archived."
                : "The project's members and admins can add them."
          }}
          {{
            showArchived
              ? ''
              : 'Archived workstreams aren’t listed here. To include them, select Show archived.'
          }}
        </EmptyState>
        <template v-else>
          <Alert v-if="workstreams.data.value.truncated" tone="info">
            Showing the first {{ rows.length.toLocaleString() }} workstreams.
          </Alert>
          <div
            ref="table"
            role="region"
            aria-labelledby="workstreams-heading"
            tabindex="0"
            class="relative overflow-x-auto"
          >
            <table aria-labelledby="workstreams-heading" class="w-full border-collapse text-sm">
              <thead>
                <tr class="border-b border-border text-left">
                  <th scope="col" class="p-2">Name</th>
                  <th scope="col" class="p-2">Lead</th>
                  <th scope="col" class="p-2">Description</th>
                  <th v-if="manages" scope="col" class="p-2">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(workstream, index) in rows"
                  :key="workstream.id"
                  :data-row="workstream.id"
                  class="border-b border-border-subtle"
                >
                  <td class="p-2">
                    <span class="flex flex-wrap items-center gap-2">
                      <span class="font-medium">{{ workstream.name }}</span>
                      <Badge
                        v-if="workstream.archived"
                        :tone="WORKSTREAM_ARCHIVED.tone"
                        :icon="WORKSTREAM_ARCHIVED.icon"
                        >{{ WORKSTREAM_ARCHIVED.label }}</Badge
                      >
                    </span>
                  </td>
                  <td class="p-2">
                    <span v-if="workstream.lead_name" class="flex flex-wrap items-center gap-2">
                      {{ workstream.lead_name }}
                      <Badge
                        v-if="workstream.lead_is_active === false"
                        :tone="DEACTIVATED.tone"
                        :icon="DEACTIVATED.icon"
                        >{{ DEACTIVATED.label }}</Badge
                      >
                    </span>
                    <template v-else
                      ><span aria-hidden="true">–</span><span class="sr-only">None</span></template
                    >
                  </td>
                  <!-- Readers have no Edit: the whole description shows, wrapped. -->
                  <td class="max-w-(--content-narrow) p-2 break-words whitespace-pre-line">
                    <template v-if="workstream.description">{{ workstream.description }}</template>
                    <template v-else
                      ><span aria-hidden="true">–</span><span class="sr-only">None</span></template
                    >
                  </td>
                  <td v-if="manages" class="p-2 text-right">
                    <MoreActionsMenu
                      :name="workstream.name"
                      :actions="actionsFor(workstream, index)"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </template>
    <!-- Not behind the manage action: a 403 may reload it away while the dialog is open. -->
    <WorkstreamDialog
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
