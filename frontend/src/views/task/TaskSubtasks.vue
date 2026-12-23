<script setup lang="ts">
// A task's subtasks (design-doc §6, "Subtask"; S3-C24, DL-439): a checklist of titles in rank
// order, "3 of 5 done" beside its heading. For those who may manage them (`subtask.manage`): a
// checkbox to check one off, its ⋯ menu to rename it (in place), move it (top, up, down, bottom,
// UI-SVR-6's single-pointer way) and delete it (confirmed: a subtask is deleted for good, its
// number not reused), and an Add field under the list that clears and keeps focus for the next.
// Without the action, the list reads done or not by icon and words. A row's Description button
// opens its description under it (TD-145): read, or with `subtask.manage` edited in place.
// Subtasks aren't versioned: the last write wins. A refusal asks the host to reload what
// the user may do (`reload`); a subtask gone since it loaded reloads the list.
import { computed, nextTick, ref, useId, watch } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import Alert from '@/components/Alert.vue'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ErrorState from '@/components/ErrorState.vue'
import FormAlert from '@/components/FormAlert.vue'
import Icon from '@/components/Icon.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import MoreActionsMenu, { type MoreAction } from '@/components/MoreActionsMenu.vue'
import Skeleton from '@/components/Skeleton.vue'
import TextField from '@/components/TextField.vue'
import { allows } from '@/composables/allowedActions'
import { messageFor, useActionFailure } from '@/composables/useActionFailure'
import { useAnnouncer } from '@/composables/useAnnouncer'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'
import { useLoad } from '@/composables/useLoad'
import { listMoves } from '@/components/listMoves'

type Subtask = components['schemas']['SubtaskItem']
type Task = components['schemas']['TaskRead']

const props = defineProps<{
  projectKey: string
  task: Task
  /** Reloads what the user may do, and the task, after a refusal. */
  reload: () => Promise<void>
  focusHeading: () => void | Promise<void>
}>()

const path = computed(() => ({ key: props.projectKey, number: props.task.number }))
const list = useLoad(() =>
  api(client.GET('/api/projects/{key}/tasks/{number}/subtasks', { params: { path: path.value } })),
)
void list.run()
const items = computed(() => list.data.value?.items ?? [])
const manages = computed(() => allows(props.task, 'subtask.manage'))
const subtaskId = (s: Subtask) => `${props.projectKey}-TA-${props.task.number}.${s.number}`

// The list's own count once it's whole, so a change here shows at once; the task read's until
// then, and above the list's cap.
const counts = computed(() => {
  const loaded = list.data.value
  if (!loaded || loaded.truncated)
    return { done: props.task.subtasks_done, total: props.task.subtasks_total }
  return { done: loaded.items.filter((s) => s.is_done).length, total: loaded.items.length }
})

const headingId = useId()
const root = ref<HTMLElement>()
const row = (id: string) => root.value?.querySelector<HTMLElement>(`[data-subtask="${id}"]`)
const focusMenu = (id: string) =>
  row(id)?.querySelector<HTMLElement>('button[aria-haspopup=menu]')?.focus()

// A change that succeeds is said (WCAG 4.1.3), cleared and set again so a repeat is read.
const announcer = useAnnouncer()
const { said } = announcer
function announce(text: string) {
  failure.quiet()
  announcer.announce(text)
}

const failure = useActionFailure()
const {
  message: failureMessage,
  count: failures,
  alert: failureAlert,
  said: failureSaid,
  reference: failureReference,
} = failure
const RETRY = "Couldn't change the subtask. Try again in a moment."
const RETRY_DESCRIPTION = "Couldn't save the description. Try again in a moment."

// The list again; the task itself when the list says the task is gone.
async function reloadList() {
  if (!(await list.run()) && list.error.value?.status === 404) await props.reload()
}
// Try again: its button goes with the failure, so a load that works moves focus on (UI-FBK-15).
async function retryList() {
  await reloadList()
  if (list.data.value) await props.focusHeading()
}
// A refusal reloads what the user may do (UI-FRM-7); a subtask gone since reloads the list.
async function refused(error: ApiError) {
  if (error.status === 403) await props.reload()
  if (error.status === 403 || error.status === 404) await reloadList()
}
const subtaskPath = (s: Subtask) => ({ path: { ...path.value, n: s.number } })
function replace(saved: Subtask) {
  const loaded = list.data.value
  if (!loaded) return
  list.data.value = { ...loaded, items: loaded.items.map((s) => (s.id === saved.id ? saved : s)) }
}

// The control whose action failed (its row's box or menu): the alert's dismiss goes back to it
// while it's there (UI-FBK-13).
const BOX = 'input[type=checkbox]'
const MENU = 'button[aria-haspopup=menu]'
const DISCLOSURE = 'button[data-description]'
let failed: { id: string; control: string } | null = null

// An action from a row's box or its menu, its failure in the section's alert.
async function act(subtask: Subtask, run: () => Promise<void>, control = MENU) {
  failureMessage.value = ''
  try {
    await run()
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    failed = { id: subtask.id, control }
    await refused(error)
    await failure.show(
      messageFor(error.status, {
        403: `You can't change ${subtaskId(subtask)}.`,
        404: `${subtaskId(subtask)} isn't there any more.`,
        other: RETRY,
      }),
      error,
    )
  }
}

function toggle(subtask: Subtask, event: Event) {
  const box = event.target as HTMLInputElement
  const isDone = box.checked
  void act(
    subtask,
    async () => {
      try {
        replace(
          await api(
            client.PATCH('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
              params: subtaskPath(subtask),
              body: { is_done: isDone },
            }),
          ),
        )
      } catch (error) {
        // Ticked at once, as a checklist is; refused, the box goes back as the server has it.
        box.checked = subtask.is_done
        throw error
      }
      announce(`${subtaskId(subtask)} ${isDone ? 'done' : 'not done'}.`)
    },
    BOX,
  )
}

const moving = ref(false)
function move(subtask: Subtask, body: components['schemas']['ItemMove']) {
  if (moving.value) return
  moving.value = true
  void act(subtask, async () => {
    await api(
      client.POST('/api/projects/{key}/tasks/{number}/subtasks/{n}/move', {
        params: subtaskPath(subtask),
        body,
      }),
    )
    await reloadList()
    await nextTick()
    // Moving the row's own node (Move to bottom on the first) drops the focus its menu button had,
    // in a browser, not in jsdom (e2e `task-detail.spec.ts`).
    focusMenu(subtask.id)
    announce(`${subtaskId(subtask)} moved.`)
  }).finally(() => (moving.value = false))
}

const confirming = ref<InstanceType<typeof ConfirmDialog>>()
async function remove(subtask: Subtask) {
  const sid = subtaskId(subtask)
  const confirmed = await confirming.value?.open({
    title: `Delete ${sid}?`,
    text: `"${subtask.title}" is deleted for good. Its number isn't used again.`,
    button: 'Delete',
    variant: 'danger',
  })
  if (!confirmed) return
  // Focus goes to the row after it, else the one before, else the Add field or the heading.
  const at = items.value.findIndex((s) => s.id === subtask.id)
  const next = items.value[at + 1] ?? items.value[at - 1]
  await act(subtask, async () => {
    await api(
      client.DELETE('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
        params: subtaskPath(subtask),
      }),
    )
    await reloadList()
    await nextTick()
    if (next && row(next.id)) focusMenu(next.id)
    else if (addField.value) addField.value.focus()
    else await props.focusHeading()
    announce(`${sid} deleted.`)
  })
}

// Rename, in place of the row's title.
const renaming = ref<Subtask | null>(null)
const newTitle = ref('')
// Refs in the list's `v-for`: arrays, of the one row being renamed.
const renameForm = ref<HTMLFormElement[]>([])
const renameField = ref<InstanceType<typeof TextField>[]>([])
const renameAlert = ref<InstanceType<typeof FormAlert>[]>([])
const renameFormEl = {
  get value() {
    return renameForm.value[0]
  },
}
const renameErrors = useFormErrors({ title: 'Title' })
const renamePending = ref(false)
async function startRename(subtask: Subtask) {
  failureMessage.value = ''
  renameErrors.reset()
  renaming.value = subtask
  newTitle.value = subtask.title
  await nextTick()
  renameField.value[0]?.focus()
}
async function endRename() {
  const id = renaming.value?.id
  renaming.value = null
  await nextTick()
  if (id && row(id)) focusMenu(id)
  else await props.focusHeading()
}
async function saveRename() {
  const subtask = renaming.value
  if (!subtask || renamePending.value) return
  if (renameErrors.requireFilled({ title: newTitle.value.trim() })) {
    renameField.value[0]?.focus()
    return
  }
  renamePending.value = true
  try {
    replace(
      await api(
        client.PATCH('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
          params: subtaskPath(subtask),
          body: { title: newTitle.value },
        }),
      ),
    )
    announce(`${subtaskId(subtask)} renamed.`)
    await endRename()
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403 || error.status === 404) {
      // The form goes with the right or the subtask; the section's alert says why.
      renaming.value = null
      failed = { id: subtask.id, control: MENU }
      await refused(error)
      await failure.show(
        messageFor(error.status, {
          403: `You can't change ${subtaskId(subtask)}.`,
          404: `${subtaskId(subtask)} isn't there any more.`,
          other: RETRY,
        }),
        error,
      )
      return
    }
    const target = renameErrors.apply(error)
    await nextTick()
    if (target === 'title') renameField.value[0]?.focus()
    else renameAlert.value[0]?.focus()
  } finally {
    renamePending.value = false
  }
}

// A description, under its row: `shown` are the rows opened, `editing` the one row in its editor.
const shown = ref(new Set<string>())
const editing = ref<Subtask | null>(null)
const descText = ref('')
const descForm = ref<HTMLFormElement[]>([])
const descField = ref<InstanceType<typeof MarkdownEditor>[]>([])
const descAlert = ref<InstanceType<typeof FormAlert>[]>([])
const descFormEl = {
  get value() {
    return descForm.value[0]
  },
}
const descErrors = useFormErrors({ description: 'Description' })
const descPending = ref(false)
const focusDisclosure = async (id: string) => {
  await nextTick()
  row(id)?.querySelector<HTMLElement>(DISCLOSURE)?.focus()
}
const hide = (id: string) => (shown.value = new Set([...shown.value].filter((x) => x !== id)))
const descDirty = () => !!editing.value && descText.value !== editing.value.description
// One description editor at a time: leaving one with typed text asks first, as the panel does
// (DL-323, the owner's call in S4-C17's review); false: the user keeps editing.
async function leaveEdit(happens: string): Promise<boolean> {
  const open = editing.value
  if (!open) return true
  // A save in flight would close the next editor when it lands, and save what was "discarded".
  if (descPending.value) return false
  if (
    descDirty() &&
    !(await confirming.value?.open({
      title: 'Discard your changes?',
      text: `Your edits to the description of ${subtaskId(open)} aren't saved. ${happens}`,
      button: 'Discard changes',
      variant: 'danger',
      dismiss: 'Keep editing',
      navigates: true,
    }))
  )
    return false
  closeEdit(open)
  return true
}
// A row gone from the list (deleted here or by someone else) takes its edit with it.
watch(items, (now) => {
  const open = editing.value
  if (open && !now.some((s) => s.id === open.id)) closeEdit(open)
})
async function toggleDescription(subtask: Subtask) {
  if (shown.value.has(subtask.id)) {
    if (editing.value?.id === subtask.id) {
      if (!(await leaveEdit('Closing it discards them.'))) return
      await focusDisclosure(subtask.id)
    }
    hide(subtask.id)
    return
  }
  shown.value = new Set([...shown.value, subtask.id])
  // Add description has nothing to read: it opens the editor, empty.
  if (!subtask.description) await startEdit(subtask)
}
async function startEdit(subtask: Subtask) {
  if (
    editing.value &&
    editing.value.id !== subtask.id &&
    !(await leaveEdit(`Opening the editor of ${subtaskId(subtask)} discards them.`))
  ) {
    if (!subtask.description) hide(subtask.id)
    return
  }
  failureMessage.value = ''
  descErrors.reset()
  editing.value = subtask
  descText.value = subtask.description
  await nextTick()
  await descField.value[0]?.focus()
}
// Closed, a row with no description has nothing to show, so it closes too.
function closeEdit(subtask: Subtask, saved = subtask) {
  editing.value = null
  if (!saved.description) hide(subtask.id)
}
async function endEdit(subtask: Subtask, saved = subtask) {
  closeEdit(subtask, saved)
  await focusDisclosure(subtask.id)
}
async function saveDescription() {
  const subtask = editing.value
  if (!subtask || descPending.value) return
  descPending.value = true
  try {
    const saved = await api(
      client.PATCH('/api/projects/{key}/tasks/{number}/subtasks/{n}', {
        params: subtaskPath(subtask),
        body: { description: descText.value },
      }),
    )
    replace(saved)
    announce(`${subtaskId(subtask)} description saved.`)
    await endEdit(subtask, saved)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 422) {
      const target = descErrors.apply(error)
      await nextTick()
      if (target === 'description') await descField.value[0]?.focus()
      else descAlert.value[0]?.focus()
      return
    }
    if (error.status === 403 || error.status === 404) closeEdit(subtask)
    failed = { id: subtask.id, control: DISCLOSURE }
    await refused(error)
    await failure.show(
      messageFor(error.status, {
        403: `You can't change ${subtaskId(subtask)}.`,
        404: `${subtaskId(subtask)} isn't there any more.`,
        other: RETRY_DESCRIPTION,
      }),
      error,
    )
  } finally {
    descPending.value = false
  }
}

// Add, under the list: the field clears and keeps focus for the next one.
const title = ref('')
const addForm = ref<HTMLFormElement>()
const addField = ref<InstanceType<typeof TextField>>()
const addAlert = ref<InstanceType<typeof FormAlert>>()
const addErrors = useFormErrors({ title: 'New subtask' })
const adding = ref(false)
const addFieldId = useId()
async function add() {
  // An Enter on the empty field after the last one is the end of typing, not a mistake to report.
  if (adding.value || !title.value.trim()) return
  adding.value = true
  addErrors.reset()
  try {
    const created = await api(
      client.POST('/api/projects/{key}/tasks/{number}/subtasks', {
        params: { path: path.value },
        body: { title: title.value, description: '' },
      }),
    )
    const loaded = list.data.value
    if (loaded) list.data.value = { ...loaded, items: [...loaded.items, created] }
    title.value = ''
    addField.value?.focus()
    announce(`Added ${subtaskId(created)}.`)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 403) {
      // The reload may take the Add form, and an alert in it, away: the section's alert says why.
      failed = null
      await props.reload()
      await failure.show(
        `You can't add subtasks to ${props.projectKey}-TA-${props.task.number}.`,
        error,
      )
      return
    }
    if (error.status === 404) await reloadList()
    const target = addErrors.apply(error)
    await nextTick()
    if (target === 'title') addField.value?.focus()
    else if (addAlert.value) addAlert.value.focus()
    else await props.focusHeading()
  } finally {
    adding.value = false
  }
}

const dismissRename = () => dismissToSubmit(renameErrors, renameFormEl)
const retryRename = retryFromSubmit(renameFormEl, saveRename)
const dismissDesc = () => dismissToSubmit(descErrors, descFormEl)
const retryDesc = retryFromSubmit(descFormEl, saveDescription)
const dismissAdd = () => dismissToSubmit(addErrors, addForm)
const retryAdd = retryFromSubmit(addForm, add)

const dismissFailure = () =>
  failure.dismiss(() => {
    const control = failed ? row(failed.id)?.querySelector<HTMLElement>(failed.control) : null
    return control ? control.focus() : props.focusHeading()
  })

// Typed and not saved (a new subtask's title, a rename, a description): the side panel asks before it drops it
// (DL-323).
defineExpose({
  dirty: computed(
    () =>
      !!title.value.trim() ||
      (!!renaming.value && newTitle.value !== renaming.value.title) ||
      descDirty(),
  ),
})

function actions(subtask: Subtask, at: number): MoreAction[] {
  return [
    // One edit is open per row: no rename while its description is in the editor.
    ...(editing.value?.id === subtask.id
      ? []
      : [{ label: 'Rename', run: () => void startRename(subtask) }]),
    ...listMoves(items.value, at, (body) => move(subtask, body)),
    { label: 'Delete…', run: () => void remove(subtask), danger: true },
  ]
}
</script>

<template>
  <section ref="root" :aria-labelledby="headingId" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 :id="headingId" class="m-0 text-lg font-semibold">Subtasks</h2>
      <p v-if="counts.total" class="m-0 text-sm text-text-muted">
        {{ counts.done }} of {{ counts.total }} done
      </p>
    </div>
    <Alert
      v-if="failureMessage"
      ref="failureAlert"
      :key="failures"
      :reference="failureReference"
      live
      dismissible
      @dismiss="dismissFailure"
      >{{ failureMessage }}</Alert
    >
    <ErrorState
      v-if="list.error.value && !list.data.value"
      :key="list.failures.value"
      :live="list.failures.value > 1"
      thing="the subtasks"
      :error="list.error.value"
      :pending="list.loading.value"
      @retry="retryList"
    />
    <div v-else-if="!list.data.value" :aria-busy="list.loading.value ? 'true' : 'false'">
      <Skeleton :rows="3" />
    </div>
    <p v-else-if="!items.length" class="m-0 text-sm text-text-muted">No subtasks.</p>
    <ul v-else class="m-0 flex list-none flex-col gap-1 p-0">
      <li
        v-for="(subtask, at) in items"
        :key="subtask.id"
        :data-subtask="subtask.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-2"
      >
        <!-- Esc cancels the rename alone: uncancelled, it would close the side panel too. -->
        <form
          v-if="renaming?.id === subtask.id"
          ref="renameForm"
          class="flex w-full max-w-(--content-narrow) flex-col gap-3"
          novalidate
          @submit.prevent="saveRename"
          @keydown.esc.prevent="endRename"
        >
          <FormAlert
            v-if="renameErrors.alert.value"
            ref="renameAlert"
            :key="renameErrors.alertKey.value"
            :alert="renameErrors.alert.value"
            @dismiss="dismissRename"
            @retry="retryRename"
          />
          <p class="m-0 text-sm text-text-muted">
            <span aria-hidden="true" class="font-bold text-danger">*</span> Required field
          </p>
          <TextField
            :id="`rename-${subtask.id}`"
            ref="renameField"
            v-model="newTitle"
            :label="`Title of ${subtaskId(subtask)}`"
            required
            :error="renameErrors.fieldErrors.value.title"
          />
          <div class="flex flex-wrap gap-3">
            <Button type="submit" :pending="renamePending">Save</Button>
            <Button variant="secondary" @click="endRename">Cancel</Button>
          </div>
        </form>
        <template v-else-if="manages">
          <input
            :id="`done-${subtask.id}`"
            type="checkbox"
            class="size-(--target-min) shrink-0"
            :checked="subtask.is_done"
            :aria-describedby="`id-${subtask.id}`"
            @change="toggle(subtask, $event)"
          />
          <label
            :for="`done-${subtask.id}`"
            :class="[
              'min-w-0 flex-1 break-words',
              { 'text-text-muted line-through': subtask.is_done },
            ]"
            >{{ subtask.title }}</label
          >
          <!-- Ties the box to its row: two subtasks may share a title. -->
          <span :id="`id-${subtask.id}`" class="font-mono text-sm text-text-muted">{{
            subtaskId(subtask)
          }}</span>
          <Button
            v-if="manages || subtask.description"
            variant="ghost"
            data-description
            :aria-label="`${subtask.description ? 'Description of' : 'Add description to'} ${subtaskId(subtask)}`"
            :aria-expanded="shown.has(subtask.id) ? 'true' : 'false'"
            :aria-controls="`subtask-${subtask.id}-description-panel`"
            @click="toggleDescription(subtask)"
            >{{ subtask.description ? 'Description' : 'Add description' }}</Button
          >
          <MoreActionsMenu :name="subtaskId(subtask)" :actions="actions(subtask, at)" />
        </template>
        <template v-else>
          <Icon :name="subtask.is_done ? 'check' : 'circle'" class="shrink-0" />
          <span
            :class="[
              'min-w-0 flex-1 break-words',
              { 'text-text-muted line-through': subtask.is_done },
            ]"
            ><span class="sr-only">{{ subtask.is_done ? 'Done: ' : 'Not done: ' }}</span
            >{{ subtask.title }}</span
          >
          <span class="font-mono text-sm text-text-muted">{{ subtaskId(subtask) }}</span>
          <Button
            v-if="subtask.description"
            variant="ghost"
            data-description
            :aria-label="`Description of ${subtaskId(subtask)}`"
            :aria-expanded="shown.has(subtask.id) ? 'true' : 'false'"
            :aria-controls="`subtask-${subtask.id}-description-panel`"
            @click="toggleDescription(subtask)"
            >Description</Button
          >
        </template>
        <div
          v-if="shown.has(subtask.id) && renaming?.id !== subtask.id"
          :id="`subtask-${subtask.id}-description-panel`"
          class="flex basis-full flex-col gap-2 pl-8"
        >
          <!-- Esc cancels the edit alone: uncancelled, it would close the side panel too. -->
          <form
            v-if="editing?.id === subtask.id"
            ref="descForm"
            class="flex max-w-(--content-narrow) flex-col gap-3"
            novalidate
            @submit.prevent="saveDescription"
            @keydown.esc.prevent="endEdit(subtask)"
          >
            <FormAlert
              v-if="descErrors.alert.value"
              ref="descAlert"
              :key="descErrors.alertKey.value"
              :alert="descErrors.alert.value"
              @dismiss="dismissDesc"
              @retry="retryDesc"
            />
            <MarkdownEditor
              :id="`subtask-${subtask.id}-description`"
              ref="descField"
              v-model="descText"
              :label="`Description of ${subtaskId(subtask)}`"
              :error="descErrors.fieldErrors.value.description"
              @update:model-value="descErrors.clearField('description')"
            />
            <div class="flex flex-wrap gap-3">
              <Button type="submit" :pending="descPending">Save</Button>
              <Button variant="secondary" @click="endEdit(subtask)">Cancel</Button>
            </div>
          </form>
          <template v-else>
            <!-- Under the Subtasks h2: a # in it is an h3. -->
            <MarkdownView :source="subtask.description" :level="2" />
            <div v-if="manages">
              <Button
                variant="ghost"
                :aria-describedby="`id-${subtask.id}`"
                @click="startEdit(subtask)"
                >Edit</Button
              >
            </div>
          </template>
        </div>
      </li>
    </ul>
    <p v-if="list.data.value?.truncated" class="m-0 text-sm text-text-muted">
      Showing the first {{ items.length.toLocaleString() }} subtasks.
    </p>
    <form
      v-if="manages && list.data.value"
      ref="addForm"
      class="flex max-w-(--content-narrow) flex-col gap-3"
      novalidate
      @submit.prevent="add"
    >
      <FormAlert
        v-if="addErrors.alert.value"
        ref="addAlert"
        :key="addErrors.alertKey.value"
        :alert="addErrors.alert.value"
        @dismiss="dismissAdd"
        @retry="retryAdd"
      />
      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-0 flex-1">
          <TextField
            :id="addFieldId"
            ref="addField"
            v-model="title"
            label="New subtask"
            :error="addErrors.fieldErrors.value.title"
          />
        </div>
        <Button type="submit" variant="secondary" :pending="adding" pending-label="Adding…"
          >Add</Button
        >
      </div>
    </form>
    <ConfirmDialog ref="confirming" />
    <p class="sr-only" aria-live="polite">
      {{ list.loading.value && !list.data.value ? 'Loading the subtasks…' : failureSaid || said }}
    </p>
    <p class="sr-only" aria-live="polite">
      {{ addErrors.announcement.value }}{{ renameErrors.announcement.value
      }}{{ descErrors.announcement.value }}
    </p>
  </section>
</template>
