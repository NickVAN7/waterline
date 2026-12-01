<script setup lang="ts">
// A task's edit mode (DL-436, as the requirement's, DL-263): its title, type (those the project's
// type offers, DL-352, by its labels, design-doc §1.1; one it no longer offers kept while it's the
// task's), priority, severity (shown for a bug, design-doc §6: none or S1 to S4), and description
// in the markdown editor, as a form in place, with Save and Cancel. Only the fields changed are
// sent, with the `version` the edit started from, so someone else's save in between is a 409,
// whose alert's Reload shows the latest (UI-FRM-7). Nothing changed, Save closes it as Cancel
// does. A 403 tells the page (`refused`), which reloads what the user may do; a 404 means the task
// is gone (`gone`). The host's `details` (the facts that stay as they are) go in the details grid
// beside the fields that are short (F17).
import { computed, nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { SEVERITY, taskTypeLabel } from '@/app/labels'
import Button from '@/components/Button.vue'
import FormAlert from '@/components/FormAlert.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import SelectField from '@/components/SelectField.vue'
import TextField from '@/components/TextField.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'
import PriorityField from '@/views/requirement/PriorityField.vue'

type Project = components['schemas']['ProjectRead']
type Task = components['schemas']['TaskRead']
type Severity = components['schemas']['Severity']

const props = defineProps<{ project: Project; task: Task }>()
const emit = defineEmits<{ saved: [task: Task]; cancel: []; refused: []; gone: [] }>()

const PREFIX = 'edit-task'
const NONE = ''
// What the edit started from: a reload after a 403 doesn't move it, so a save over someone
// else's is still a 409.
const base = props.task
const values = ref({
  title: base.title,
  type: base.type,
  priority: base.priority,
  severity: (base.severity ?? NONE) as Severity | '',
  description_md: base.description_md,
})
const pending = ref(false)
const status = ref('')
// In the order on screen, so a 422's focus and announcement follow it (UI-FRM-6).
const errors = useFormErrors({
  title: 'Title',
  type: 'Type',
  priority: 'Priority',
  severity: 'Severity',
  description_md: 'Description',
})

const types = computed(() =>
  [...new Set([...props.project.task_types, base.type])].map((value) => ({
    value,
    label: taskTypeLabel(value, props.project.type),
  })),
)
const severities = [
  { value: NONE, label: 'None' },
  ...(Object.keys(SEVERITY) as Severity[]).map((value) => ({
    value,
    label: SEVERITY[value].label,
  })),
]
const isBug = computed(() => values.value.type === 'bug')

const alertBox = ref<InstanceType<typeof FormAlert>>()
const titleField = ref<InstanceType<typeof TextField>>()
const typeField = ref<InstanceType<typeof SelectField>>()
const severityField = ref<InstanceType<typeof SelectField>>()
const descriptionField = ref<InstanceType<typeof MarkdownEditor>>()
const formElement = ref<HTMLFormElement>()

async function focus(target: string) {
  await nextTick()
  if (target === 'alert') alertBox.value?.focus()
  else if (target === 'title') titleField.value?.focus()
  else if (target === 'type') typeField.value?.focus()
  else if (target === 'priority') document.getElementById(`${PREFIX}-priority`)?.focus()
  else if (target === 'severity') severityField.value?.focus()
  else await descriptionField.value?.focus()
}

const changed = computed(() => {
  const v = values.value
  return {
    ...(v.title !== base.title && { title: v.title }),
    ...(v.type !== base.type && { type: v.type }),
    ...(v.priority !== base.priority && { priority: v.priority }),
    // Only while it's shown: a severity set, then hidden by a type change, isn't sent.
    ...(v.type === 'bug' &&
      (v.severity || null) !== base.severity && { severity: v.severity || null }),
    ...(v.description_md !== base.description_md && { description_md: v.description_md }),
  }
})
// Typed but not saved: the side panel asks before it drops them (DL-323).
const dirty = computed(() => Object.keys(changed.value).length > 0)

async function submit(): Promise<void> {
  if (pending.value) return
  const empty = errors.requireFilled({ title: values.value.title.trim() })
  if (empty) return focus(empty)
  if (!dirty.value) return emit('cancel')
  pending.value = true
  status.value = 'Saving the task…'
  try {
    const saved = await api(
      client.PATCH('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.project.key, number: base.number } },
        body: { version: base.version, ...changed.value },
      }),
    )
    status.value = ''
    emit('saved', saved)
  } catch (error) {
    status.value = ''
    if (error instanceof ApiError && error.status === 404) return emit('gone')
    await focus(errors.apply(error))
    if (error instanceof ApiError && error.status === 403) emit('refused')
  } finally {
    pending.value = false
  }
}

const retry = retryFromSubmit(formElement, submit)
const dismissed = () => dismissToSubmit(errors, formElement)

defineExpose({ focus: () => focus('title'), dirty })
</script>

<template>
  <form
    ref="formElement"
    novalidate
    aria-label="Edit the task"
    class="flex max-w-(--content-narrow) flex-col gap-4"
    @submit.prevent="submit"
  >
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
      :id="`${PREFIX}-title`"
      ref="titleField"
      v-model="values.title"
      label="Title"
      autocomplete="off"
      required
      :error="errors.fieldErrors.value.title"
      @update:model-value="errors.clearField('title')"
    />
    <!-- The short fields with the facts that stay as they are, in the details grid (F17). -->
    <div class="grid gap-x-6 gap-y-3 @sm:grid-cols-2">
      <SelectField
        :id="`${PREFIX}-type`"
        ref="typeField"
        v-model="values.type"
        label="Type"
        :options="types"
        :help="isBug ? 'A bug also has a Severity, after the details.' : undefined"
        :error="errors.fieldErrors.value.type"
        @update:model-value="errors.clearField('type')"
      />
      <PriorityField
        v-model="values.priority"
        :prefix="PREFIX"
        :error="errors.fieldErrors.value.priority"
        @edit="errors.clearField('priority')"
      />
      <slot name="details" />
      <!-- Last, as in the read view, so it shifts none of the facts' pairs; Type's help says where
           it is, a bug chosen (ui-reviewer, S3-C23). -->
      <SelectField
        v-if="isBug"
        :id="`${PREFIX}-severity`"
        ref="severityField"
        v-model="values.severity"
        label="Severity"
        :options="severities"
        help="The defect's impact; priority is the order work is done in."
        :error="errors.fieldErrors.value.severity"
        @update:model-value="errors.clearField('severity')"
      />
    </div>
    <MarkdownEditor
      :id="`${PREFIX}-description`"
      ref="descriptionField"
      v-model="values.description_md"
      label="Description"
      help="Markdown: see how it reads in Preview."
      :error="errors.fieldErrors.value.description_md"
      @update:model-value="errors.clearField('description_md')"
    />
    <div class="flex flex-wrap items-center gap-3">
      <Button type="submit" :pending="pending">Save</Button>
      <Button variant="secondary" @click="emit('cancel')">Cancel</Button>
    </div>
    <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
  </form>
</template>
