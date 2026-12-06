<script setup lang="ts">
// Creating or editing a phase on the Timeline in one dialog (DL-444): name, description, the
// current dates, the baseline dates, and status, saved together. A new phase goes to the bottom
// of the project's. An edit sends only the fields changed from the ones it opened with (TD-56);
// phases have no `version`, the last save winning (design-doc §10). The server validates (an end
// before its start, a name already used, UI-FRM-4); a 403 tells the page (`refused`), which
// reloads what the user may do (UI-FRM-7), and a 404 on an edit (the phase deleted since) tells it
// too (`gone`), closing the dialog for the page to say so.
import { nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { PHASE_STATUS } from '@/app/labels'
import Button from '@/components/Button.vue'
import DateField from '@/components/DateField.vue'
import FormAlert from '@/components/FormAlert.vue'
import FormField from '@/components/FormField.vue'
import ModalDialog from '@/components/ModalDialog.vue'
import SelectField from '@/components/SelectField.vue'
import TextField from '@/components/TextField.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'

type Phase = components['schemas']['PhaseItem']
type PhaseRead = components['schemas']['PhaseRead']
type Status = components['schemas']['PhaseStatus']
type Values = {
  name: string
  description: string
  start_date: string | null
  end_date: string | null
  baseline_start: string | null
  baseline_end: string | null
  status: Status
}

const props = defineProps<{ projectKey: string; fallbackFocus?: () => void }>()
const emit = defineEmits<{ saved: [phase: PhaseRead, created: boolean]; refused: []; gone: [] }>()

const PREFIX = 'phase'
const STATUS_OPTIONS = (Object.keys(PHASE_STATUS) as Status[]).map((value) => ({
  value,
  label: PHASE_STATUS[value].label,
}))
const EMPTY: Values = {
  name: '',
  description: '',
  start_date: null,
  end_date: null,
  baseline_start: null,
  baseline_end: null,
  status: 'planned',
}

const editing = ref<Phase | null>(null)
// What the form was filled from: an edit sends only what differs from it.
let from: Values = { ...EMPTY }
const values = ref<Values>({ ...EMPTY })
const pending = ref(false)
const status = ref('')
const errors = useFormErrors({
  name: 'Name',
  description: 'Description',
  start_date: 'Start date',
  end_date: 'End date',
  baseline_start: 'Baseline start',
  baseline_end: 'Baseline end',
  status: 'Status',
})

const dialog = ref<InstanceType<typeof ModalDialog>>()
const alertBox = ref<InstanceType<typeof FormAlert>>()
const nameField = ref<InstanceType<typeof TextField>>()
const formElement = ref<HTMLFormElement>()

/** Opens it for a new phase, or to edit `phase`. */
async function open(phase?: Phase): Promise<void> {
  editing.value = phase ?? null
  from = phase
    ? {
        name: phase.name,
        description: phase.description ?? '',
        start_date: phase.start_date,
        end_date: phase.end_date,
        baseline_start: phase.baseline_start,
        baseline_end: phase.baseline_end,
        status: phase.status,
      }
    : { ...EMPTY }
  values.value = { ...from }
  errors.reset()
  status.value = ''
  await dialog.value?.open()
}

async function focus(target: string) {
  await nextTick()
  if (target === 'alert') alertBox.value?.focus()
  else if (target === 'name') nameField.value?.focus()
  // The rest by id: each field's control is `phase-<field>`.
  else document.getElementById(`${PREFIX}-${target}`)?.focus()
}

/** The body to send: everything filled for a new phase; only the changes for an edit, an emptied
 * description or date sent as null to clear it. */
function body() {
  const shown = { ...values.value, description: values.value.description.trim() || null }
  const start = { ...from, description: from.description.trim() || null }
  const keys = Object.keys(shown) as (keyof Values)[]
  if (!editing.value)
    return Object.fromEntries(keys.filter((k) => shown[k] !== null).map((k) => [k, shown[k]]))
  return Object.fromEntries(keys.filter((k) => shown[k] !== start[k]).map((k) => [k, shown[k]]))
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
          client.PATCH('/api/projects/{key}/phases/{phase_id}', {
            params: { path: { key, phase_id: editing.value.id } },
            body: sent,
          }),
        )
      : await api(
          client.POST('/api/projects/{key}/phases', {
            params: { path: { key } },
            body: sent as components['schemas']['PhaseCreate'],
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
    :title="editing ? `Edit ${editing.name}` : 'New phase'"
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
      <SelectField
        :id="`${PREFIX}-status`"
        v-model="values.status"
        label="Status"
        :options="STATUS_OPTIONS"
        required
        :error="errors.fieldErrors.value.status"
        @update:model-value="errors.clearField('status')"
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
      <div class="grid gap-4 sm:grid-cols-2">
        <DateField
          :id="`${PREFIX}-start_date`"
          v-model="values.start_date"
          label="Start date"
          help="YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.start_date"
          @update:model-value="errors.clearField('start_date')"
        />
        <DateField
          :id="`${PREFIX}-end_date`"
          v-model="values.end_date"
          label="End date"
          help="YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.end_date"
          @update:model-value="errors.clearField('end_date')"
        />
        <DateField
          :id="`${PREFIX}-baseline_start`"
          v-model="values.baseline_start"
          label="Baseline start"
          help="The start first agreed: YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.baseline_start"
          @update:model-value="errors.clearField('baseline_start')"
        />
        <DateField
          :id="`${PREFIX}-baseline_end`"
          v-model="values.baseline_end"
          label="Baseline end"
          help="The end first agreed: YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.baseline_end"
          @update:model-value="errors.clearField('baseline_end')"
        />
      </div>
      <div class="flex flex-wrap gap-3">
        <Button type="submit" :pending="pending">{{
          editing ? 'Save phase' : 'Create phase'
        }}</Button>
        <Button variant="secondary" @click="dialog?.close()">Cancel</Button>
      </div>
      <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
    </form>
  </ModalDialog>
</template>
