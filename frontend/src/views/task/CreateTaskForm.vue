<script setup lang="ts">
// The create-task form (design-doc §6; S3-C22, DL-434), in the dialog and on its full page
// (UI-SHL-12): the title, the type (those the project's type offers, DL-352, by their labels for
// it, design-doc §1.1), the description in the markdown editor, the priority, and the requirement
// it delivers (none, or any in the project, searched by ID or title, for those who may read requirements: the list loads
// beside the form, which can be filled meanwhile; a failed load says so at the field, with Try
// again, UI-FRM-7). No assignee: it's set on the task (DL-434). No
// restriction fields: a new task starts at the project's level, as a requirement does (DL-251).
// `created` hands over the new task. A 403 tells the page (`refused`), which reloads what the user
// may do; a 404 with a requirement chosen means it's gone, so the list reloads (`stale`) and the
// field says so (UI-FRM-7).
import { computed, nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { taskTypeLabel } from '@/app/labels'
import Button from '@/components/Button.vue'
import FormAlert from '@/components/FormAlert.vue'
import ErrorState from '@/components/ErrorState.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import RequirementPicker from '@/components/RequirementPicker.vue'
import SelectField from '@/components/SelectField.vue'
import TextField from '@/components/TextField.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'
import PriorityField from '@/views/requirement/PriorityField.vue'

import type { TaskDraft } from './draft'

type Project = components['schemas']['ProjectRead']
type Item = components['schemas']['RequirementItem']
type Task = components['schemas']['TaskRead']

const props = defineProps<{
  project: Project
  /** Whether the user may read requirements: the Requirement field is for them. */
  readsRequirements: boolean
  /** The project's requirements, or null while they load. */
  requirements: Item[] | null
  /** How often the list has failed to load (0: it hasn't), and whether it's loading again. */
  requirementsFailures?: number
  requirementsError?: ApiError
  requirementsPending?: boolean
  /** The pre-filled requirement's name, for its option until (or unless) the list has it. */
  presetName?: string
  draft?: TaskDraft
}>()
const emit = defineEmits<{
  created: [task: Task]
  refused: []
  stale: []
  retryRequirements: []
}>()

const NONE = ''
const GONE =
  "The requirement you chose isn't there any more. The list has been reloaded; choose again, or leave it with none."
const PREFIX = 'create-task'

const values = ref<TaskDraft>(
  props.draft
    ? { ...props.draft }
    : {
        title: '',
        description_md: '',
        type: props.project.task_types[0] ?? 'feature',
        priority: 'medium',
        requirement_id: NONE,
      },
)
const pending = ref(false)
const status = ref('')
const errors = useFormErrors({
  title: 'Title',
  type: 'Type',
  description_md: 'Description',
  priority: 'Priority',
  requirement_id: 'Requirement',
})

const alertBox = ref<InstanceType<typeof FormAlert>>()
const titleField = ref<InstanceType<typeof TextField>>()
const typeField = ref<InstanceType<typeof SelectField>>()
const descriptionField = ref<InstanceType<typeof MarkdownEditor>>()
const requirementField = ref<InstanceType<typeof RequirementPicker>>()
const formElement = ref<HTMLFormElement>()

const types = computed(() =>
  props.project.task_types.map((value) => ({
    value,
    label: taskTypeLabel(value, props.project.type),
  })),
)
// Computed once per list, not on every keystroke (up to 2,000 options).
const requirementOptions = computed(() => {
  const items = props.requirements ?? []
  const chosen = values.value.requirement_id
  return [
    { value: NONE, label: 'None' },
    // The requirement it was opened for, until the list has it (or if it doesn't: past its cap).
    ...(chosen && !items.some((item) => item.id === chosen)
      ? [
          {
            value: chosen,
            label:
              props.presetName ||
              (props.requirements || failed.value ? 'Not in the list' : 'Loading…'),
          },
        ]
      : []),
    ...items.map((item) => ({
      value: item.id,
      label: `${props.project.key}-RQ-${item.number} ${item.title}`,
    })),
  ]
})
const failed = computed(() => !props.requirements && !!props.requirementsFailures)
// A failure is announced only after this form's own Try again: never on a later opening's, or a
// reload's, which would take focus nobody asked to move (UI-FBK-2, traps).
const retried = ref(false)
function retryRequirements() {
  retried.value = true
  emit('retryRequirements')
}
const requirementHelp = computed(() =>
  props.requirements
    ? 'The requirement this task delivers, if any.'
    : failed.value
      ? "The requirements couldn't be loaded."
      : 'Loading the requirements…',
)

async function focus(target: string) {
  await nextTick()
  if (target === 'alert') alertBox.value?.focus()
  else if (target === 'title') titleField.value?.focus()
  else if (target === 'type') typeField.value?.focus()
  else if (target === 'description_md') await descriptionField.value?.focus()
  else if (target === 'priority') document.getElementById(`${PREFIX}-priority`)?.focus()
  else requirementField.value?.focus()
}

async function submit(): Promise<void> {
  if (pending.value) return
  const empty = errors.requireFilled({ title: values.value.title.trim() })
  if (empty) return focus(empty)
  pending.value = true
  status.value = 'Creating the task…'
  try {
    const created = await api(
      client.POST('/api/projects/{key}/tasks', {
        params: { path: { key: props.project.key } },
        body: {
          title: values.value.title,
          description_md: values.value.description_md,
          type: values.value.type,
          priority: values.value.priority,
          requirement_id: values.value.requirement_id || null,
          // The server's default, required by the generated type: none added (DL-251).
          restriction_categories: [],
        },
      }),
    )
    status.value = ''
    emit('created', created)
  } catch (error) {
    status.value = ''
    // A 404 with a requirement chosen: it's gone. The list reloads without it, so the field goes
    // back to none, saying why. (With none, the project itself is gone: the page's reload shows it.)
    if (error instanceof ApiError && error.status === 404 && values.value.requirement_id) {
      emit('stale')
      values.value.requirement_id = NONE
      return focus(errors.invalidate('requirement_id', GONE))
    }
    if (error instanceof ApiError && error.status === 404) emit('stale')
    await focus(errors.apply(error))
    if (error instanceof ApiError && error.status === 403) emit('refused')
  } finally {
    pending.value = false
  }
}

const retry = retryFromSubmit(formElement, submit)
const dismissed = () => dismissToSubmit(errors, formElement)

defineExpose({
  values,
  pending,
  focus: () => focus('title'),
  focusRequirement: () => focus('requirement_id'),
})
</script>

<template>
  <form
    ref="formElement"
    novalidate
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
    <SelectField
      :id="`${PREFIX}-type`"
      ref="typeField"
      v-model="values.type"
      label="Type"
      :options="types"
      :error="errors.fieldErrors.value.type"
      @update:model-value="errors.clearField('type')"
    />
    <MarkdownEditor
      :id="`${PREFIX}-description`"
      ref="descriptionField"
      v-model="values.description_md"
      label="Description"
      help="Markdown: see how it reads in Preview."
      :error="errors.fieldErrors.value.description_md"
      @update:model-value="errors.clearField('description_md')"
    />
    <PriorityField
      v-model="values.priority"
      :prefix="PREFIX"
      :error="errors.fieldErrors.value.priority"
      @edit="errors.clearField('priority')"
    />
    <div v-if="readsRequirements" class="flex flex-col gap-2">
      <RequirementPicker
        :id="`${PREFIX}-requirement`"
        ref="requirementField"
        v-model="values.requirement_id"
        label="Requirement"
        :options="requirementOptions"
        :help="requirementHelp"
        :disabled="!requirements && !failed"
        :error="errors.fieldErrors.value.requirement_id"
        @update:model-value="errors.clearField('requirement_id')"
      />
      <!-- The list's failure is the field's, not the form's alert, whose Retry is the submit:
           keyed, so a second failure is said again. -->
      <ErrorState
        v-if="failed"
        :key="requirementsFailures"
        :live="retried"
        thing="the requirements"
        :error="requirementsError"
        :pending="!!requirementsPending"
        @retry="retryRequirements"
      />
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <Button type="submit" :pending="pending" pending-label="Creating…">Create task</Button>
      <slot />
    </div>
    <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
  </form>
</template>
