<script setup lang="ts">
// Creating or editing a workstream in one dialog (DL-444): name, description, and lead, saved
// together. A new workstream goes to the bottom of the project's. The lead is one of the project's
// active members (`PersonPicker` over its members, the server's `check_lead` rule); a deactivated
// lead stays until changed, and the help says so. An edit sends only the fields changed from the
// ones it opened with (TD-56); the last save wins (design-doc §10). The server validates (a name
// already used, a lead no longer a member, UI-FRM-4); a 403 tells the page (`refused`), which
// reloads what the user may do (UI-FRM-7), and a 404 on an edit (the workstream gone) tells it
// too (`gone`).
import { computed, nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import Button from '@/components/Button.vue'
import FormAlert from '@/components/FormAlert.vue'
import FormField from '@/components/FormField.vue'
import ModalDialog from '@/components/ModalDialog.vue'
import PersonPicker, {
  PERSON_PAGE,
  remaining,
  type Person,
  type PersonPage,
} from '@/components/PersonPicker.vue'
import TextField from '@/components/TextField.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'

type Workstream = components['schemas']['WorkstreamItem']
type WorkstreamRead = components['schemas']['WorkstreamRead']
type Values = { name: string; description: string; lead: Person | null }

const props = defineProps<{ projectKey: string; fallbackFocus?: () => void }>()
const emit = defineEmits<{
  saved: [workstream: WorkstreamRead, created: boolean]
  refused: []
  gone: []
}>()

const PREFIX = 'workstream'
const EMPTY: Values = { name: '', description: '', lead: null }

const editing = ref<Workstream | null>(null)
// What the form was filled from: an edit sends only what differs from it.
let from: Values = { ...EMPTY }
const values = ref<Values>({ ...EMPTY })
const pending = ref(false)
const status = ref('')
const errors = useFormErrors({ name: 'Name', description: 'Description', lead_id: 'Lead' })

const dialog = ref<InstanceType<typeof ModalDialog>>()
const alertBox = ref<InstanceType<typeof FormAlert>>()
const nameField = ref<InstanceType<typeof TextField>>()
const formElement = ref<HTMLFormElement>()

/** Opens it for a new workstream, or to edit `workstream`. */
async function open(workstream?: Workstream): Promise<void> {
  editing.value = workstream ?? null
  from = workstream
    ? {
        name: workstream.name,
        description: workstream.description ?? '',
        lead: workstream.lead_id
          ? { user_id: workstream.lead_id, name: workstream.lead_name ?? '', email: '' }
          : null,
      }
    : { ...EMPTY }
  values.value = { ...from }
  errors.reset()
  status.value = ''
  await dialog.value?.open()
}

// A deactivated lead stays the lead until changed (as a project's, DL-296).
const leadHelp = computed(() =>
  editing.value?.lead_is_active === false && values.value.lead?.user_id === editing.value.lead_id
    ? `${editing.value.lead_name} is deactivated. Choose an active member, or clear it for no lead.`
    : "One of the project's members. Empty for no lead.",
)

async function searchMembers(q: string, offset: number): Promise<PersonPage> {
  const page = await api(
    client.GET('/api/projects/{key}/members', {
      params: {
        path: { key: props.projectKey },
        query: { limit: PERSON_PAGE, offset, ...(q ? { q } : {}) },
      },
    }),
  )
  return {
    items: page.items.map(({ user_id, name, email }) => ({ user_id, name, email })),
    more: remaining(page, offset),
  }
}
function searchFailed(error: ApiError) {
  if (error.status === 403) emit('refused')
}

async function focus(target: string) {
  await nextTick()
  if (target === 'alert') alertBox.value?.focus()
  else if (target === 'name') nameField.value?.focus()
  else document.getElementById(`${PREFIX}-${target}`)?.focus()
}

/** The body to send: everything filled for a new workstream; only the changes for an edit, an
 * emptied description or lead sent as null to clear it. */
function body() {
  const shown = {
    name: values.value.name,
    description: values.value.description.trim() || null,
    lead_id: values.value.lead?.user_id ?? null,
  }
  const start = {
    name: from.name,
    description: from.description.trim() || null,
    lead_id: from.lead?.user_id ?? null,
  }
  const keys = Object.keys(shown) as (keyof typeof shown)[]
  return Object.fromEntries(
    keys
      .filter((k) => (editing.value ? shown[k] !== start[k] : shown[k] !== null))
      .map((k) => [k, shown[k]]),
  )
}

async function submit(): Promise<void> {
  if (pending.value) return
  const empty = errors.requireFilled({ name: values.value.name.trim() })
  if (empty) return focus(empty)
  const sent = body()
  if (editing.value && !Object.keys(sent).length) {
    dialog.value?.close()
    return
  }
  pending.value = true
  status.value = 'Saving…'
  try {
    const key = props.projectKey
    const saved = editing.value
      ? await api(
          client.PATCH('/api/projects/{key}/workstreams/{workstream_id}', {
            params: { path: { key, workstream_id: editing.value.id } },
            body: sent,
          }),
        )
      : await api(
          client.POST('/api/projects/{key}/workstreams', {
            params: { path: { key } },
            body: sent as components['schemas']['WorkstreamCreate'],
          }),
        )
    status.value = ''
    dialog.value?.close()
    emit('saved', saved, !editing.value)
  } catch (error) {
    status.value = ''
    if (error instanceof ApiError && error.status === 404 && editing.value) {
      dialog.value?.close()
      emit('gone')
      return
    }
    const target = errors.apply(error)
    if (error instanceof ApiError && error.status === 403) emit('refused')
    await focus(target)
  } finally {
    pending.value = false
  }
}

const retry = retryFromSubmit(formElement, submit)
const dismissed = () => dismissToSubmit(errors, formElement)

defineExpose({ open })
</script>

<template>
  <ModalDialog
    ref="dialog"
    :title="editing ? `Edit ${editing.name}` : 'New workstream'"
    :fallback-focus="fallbackFocus"
  >
    <form ref="formElement" novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <FormAlert
        v-if="errors.alert.value"
        :key="errors.alertKey.value"
        ref="alertBox"
        :alert="errors.alert.value"
        @dismiss="dismissed"
        @retry="retry"
      />
      <p class="m-0 text-sm text-text-muted">
        <span aria-hidden="true" class="font-bold text-danger">*</span> Required field
      </p>
      <TextField
        :id="`${PREFIX}-name`"
        ref="nameField"
        v-model="values.name"
        label="Name"
        required
        :error="errors.fieldErrors.value.name"
        @update:model-value="errors.clearField('name')"
      />
      <PersonPicker
        :id="`${PREFIX}-lead_id`"
        v-model="values.lead"
        label="Lead"
        :help="leadHelp"
        :error="errors.fieldErrors.value.lead_id"
        :search="searchMembers"
        @failed="searchFailed"
        @update:model-value="errors.clearField('lead_id')"
      />
      <FormField
        :id="`${PREFIX}-description`"
        label="Description"
        :error="errors.fieldErrors.value.description"
      >
        <template #default="{ describedBy, invalid }">
          <textarea
            :id="`${PREFIX}-description`"
            v-model="values.description"
            rows="3"
            :aria-describedby="describedBy"
            :aria-invalid="invalid ? 'true' : undefined"
            :class="[
              'rounded-md bg-bg p-2 text-text',
              invalid ? 'border-2 border-tone-danger-edge' : 'border border-border',
            ]"
            @input="errors.clearField('description')"
          />
        </template>
      </FormField>
      <div class="flex flex-wrap gap-3">
        <Button type="submit" :pending="pending">{{
          editing ? 'Save workstream' : 'Create workstream'
        }}</Button>
        <Button variant="secondary" @click="dialog?.close()">Cancel</Button>
      </div>
      <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
    </form>
  </ModalDialog>
</template>
