<script setup lang="ts">
// A task's edit mode (DL-436, as the requirement's, DL-263): its title, type (those the project's
// type offers, DL-352, by its labels, design-doc §1.1; one it no longer offers kept while it's the
// task's), priority, severity (shown for a bug, design-doc §6: none or S1 to S4), and description
// in the markdown editor; and (S3-C23a, DL-436, DL-438) the assignee and reviewer (people who may
// update the project's tasks, DL-347), the requirement it delivers (none, or one in the project,
// for those who may read requirements), the phase, the workstream (live ones, and the task's own
// though archived), the start and due dates, and the estimate and time taken (DL-411), as a form
// in place, with Save and Cancel. Its lists load as it opens; while they load, or if they
// failed, each field offers only what the task has. A 404 with a requirement, phase, or
// workstream changed may be that one gone: the task is read again, and if it's there the lists
// reload and the field goes back to what it was, saying why. Only the fields changed are
// sent, with the `version` the edit started from, so someone else's save in between is a 409,
// whose alert's Reload shows the latest (UI-FRM-7). Nothing changed, Save closes it as Cancel
// does. A 403 tells the page (`refused`), which reloads what the user may do; a 404 means the task
// is gone (`gone`). The fields are in the details' groups (Overview, People, Planning;
// DL-451), and the host's facts that stay as they are in their places there (`reporter`,
// `restriction`, and `requirement` for one who may not read requirements; F17).
import { computed, nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import { SEVERITY, taskTypeLabel } from '@/app/labels'
import Button from '@/components/Button.vue'
import DateField from '@/components/DateField.vue'
import DetailsGroup from '@/components/DetailsGroup.vue'
import ItemDetails from '@/components/ItemDetails.vue'
import ErrorState from '@/components/ErrorState.vue'
import FormAlert from '@/components/FormAlert.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import NumberField from '@/components/NumberField.vue'
import PersonPicker, {
  PERSON_PAGE,
  type Person,
  type PersonPage,
  remaining,
} from '@/components/PersonPicker.vue'
import RequirementPicker from '@/components/RequirementPicker.vue'
import SelectField from '@/components/SelectField.vue'
import TextField from '@/components/TextField.vue'
import { allows } from '@/composables/allowedActions'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'
import { useLoad } from '@/composables/useLoad'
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
// The person a task names, as the picker shows them: by name (the read has no email).
const named = (id: string | null, name: string | null): Person | null =>
  id ? { user_id: id, name: name ?? '', email: '' } : null
const values = ref({
  title: base.title,
  type: base.type,
  priority: base.priority,
  assignee: named(base.assignee_id, base.assignee_name),
  reviewer: named(base.reviewer_id, base.reviewer_name),
  reporter: named(base.reporter_id, base.reporter_name),
  requirement_id: base.requirement_id ?? NONE,
  phase_id: base.phase_id ?? NONE,
  workstream_id: base.workstream_id ?? NONE,
  start_date: base.start_date,
  due_date: base.due_date,
  time_estimate: base.time_estimate,
  time_taken: base.time_taken,
  severity: (base.severity ?? NONE) as Severity | '',
  description_md: base.description_md,
})
// The Reporter picker is for those the API lets change it (TD-144).
const reassigns = allows(base, 'task.reassign_reporter')
const pending = ref(false)
const status = ref('')
// In the order on screen, so a 422's focus and announcement follow it (UI-FRM-6).
const errors = useFormErrors({
  title: 'Title',
  type: 'Type',
  priority: 'Priority',
  severity: 'Severity',
  requirement_id: 'Requirement',
  assignee_id: 'Assignee',
  reviewer_id: 'Reviewer',
  reporter_id: 'Reporter',
  phase_id: 'Phase',
  workstream_id: 'Workstream',
  start_date: 'Start date',
  due_date: 'Due date',
  time_estimate: 'Estimate',
  time_taken: 'Time taken',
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

// The lists the planning fields choose from, each for those who may read it (the task's
// `allowed_actions`); live workstreams only: an archived one can't be newly set (DL-409).
const readsRequirements = allows(base, 'requirement.view')
const path = { key: props.project.key }
const lists = useLoad(async () => {
  const [phases, workstreams, requirements] = await Promise.all([
    allows(base, 'phase.view')
      ? api(client.GET('/api/projects/{key}/phases', { params: { path } }))
      : null,
    allows(base, 'workstream.view')
      ? api(client.GET('/api/projects/{key}/workstreams', { params: { path } }))
      : null,
    readsRequirements
      ? api(client.GET('/api/projects/{key}/requirements', { params: { path } }))
      : null,
  ])
  return {
    phases: phases?.items.map((p) => ({ id: p.id, label: p.name })) ?? [],
    workstreams: workstreams?.items.map((w) => ({ id: w.id, label: w.name })) ?? [],
    requirements:
      requirements?.items.map((q) => ({
        id: q.id,
        label: `${props.project.key}-RQ-${q.number} ${q.title}`,
      })) ?? [],
  }
})
void lists.run()
// None, the task's own value while the list lacks it (loading, failed, archived, past the cap),
// then the list. Computed once per list, not on every keystroke (up to 2,000 requirements).
function choices(
  list: { id: string; label: string }[] | undefined,
  own: { id: string | null; label: string },
) {
  return [
    { value: NONE, label: 'None' },
    ...(own.id && !list?.some((item) => item.id === own.id)
      ? [{ value: own.id, label: own.label }]
      : []),
    ...(list ?? []).map((item) => ({ value: item.id, label: item.label })),
  ]
}
const requirementName = base.requirement
  ? `${props.project.key}-RQ-${base.requirement.number} ${base.requirement.title}${base.requirement.deleted ? ' (deleted)' : ''}`
  : ''
const phaseOptions = computed(() =>
  choices(lists.data.value?.phases, { id: base.phase_id, label: base.phase_name ?? '' }),
)
const workstreamOptions = computed(() =>
  choices(lists.data.value?.workstreams, {
    id: base.workstream_id,
    // Not in the live list once loaded: it's archived, kept while it's the task's.
    label: `${base.workstream_name ?? ''}${lists.data.value ? ' (archived)' : ''}`,
  }),
)
const requirementOptions = computed(() =>
  choices(lists.data.value?.requirements, { id: base.requirement_id, label: requirementName }),
)
const listsHelp = computed(() =>
  lists.data.value ? undefined : lists.error.value ? undefined : 'Loading the list…',
)
// The lists asked for, named in a failure.
const asked = [
  allows(base, 'phase.view') && 'phases',
  allows(base, 'workstream.view') && 'workstreams',
  readsRequirements && 'requirements',
].filter(Boolean)
const listsThing = `the ${
  asked.length > 2 ? `${asked.slice(0, -1).join(', ')}, and ${asked.at(-1)}` : asked.join(' and ')
}`
// A failure is announced only after this form's own Try again (UI-FBK-2, traps).
const retried = ref(false)
async function retryLists() {
  retried.value = true
  await lists.run()
  // The first field the lists fill, the Requirement one only for those who may read them.
  if (lists.data.value)
    document
      .getElementById(`${PREFIX}-${readsRequirements ? 'requirement_id' : 'phase_id'}`)
      ?.focus()
}

// The pickers' server search: people who may update the project's tasks (DL-347).
async function searchPeople(q: string, offset: number): Promise<PersonPage> {
  const page = await api(
    client.GET('/api/projects/{key}/task-person-candidates', {
      params: { path, query: { limit: PERSON_PAGE, offset, ...(q ? { q } : {}) } },
    }),
  )
  return { items: page.items, more: remaining(page, offset) }
}
function searchFailed(error: ApiError) {
  if (error.status === 403) emit('refused')
}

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
  else if (target === 'description_md') await descriptionField.value?.focus()
  // The rest by id: each field's control is `edit-task-<field>`.
  else document.getElementById(`${PREFIX}-${target}`)?.focus()
}

const amount = (value: string | null) => (value === null ? null : Number(value))
const changed = computed(() => {
  const v = values.value
  return {
    ...(v.title !== base.title && { title: v.title }),
    ...(v.type !== base.type && { type: v.type }),
    ...(v.priority !== base.priority && { priority: v.priority }),
    ...((v.assignee?.user_id ?? null) !== base.assignee_id && {
      assignee_id: v.assignee?.user_id ?? null,
    }),
    ...((v.reviewer?.user_id ?? null) !== base.reviewer_id && {
      reviewer_id: v.reviewer?.user_id ?? null,
    }),
    ...((v.reporter?.user_id ?? null) !== base.reporter_id && {
      reporter_id: v.reporter?.user_id ?? null,
    }),
    ...((v.requirement_id || null) !== base.requirement_id && {
      requirement_id: v.requirement_id || null,
    }),
    ...((v.phase_id || null) !== base.phase_id && { phase_id: v.phase_id || null }),
    ...((v.workstream_id || null) !== base.workstream_id && {
      workstream_id: v.workstream_id || null,
    }),
    ...(v.start_date !== base.start_date && { start_date: v.start_date }),
    ...(v.due_date !== base.due_date && { due_date: v.due_date }),
    // Compared as numbers ("1.50" read and 1.5 typed are the same), none as none.
    ...(amount(v.time_estimate) !== amount(base.time_estimate) && {
      time_estimate: v.time_estimate,
    }),
    ...(amount(v.time_taken) !== amount(base.time_taken) && { time_taken: v.time_taken }),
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
  const empty = errors.requireFilled({
    title: values.value.title.trim(),
    reporter_id: values.value.reporter?.user_id ?? '',
  })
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
    if (error instanceof ApiError && error.status === 404) return notFound(error)
    await focus(errors.apply(error))
    if (error instanceof ApiError && error.status === 403) emit('refused')
  } finally {
    pending.value = false
  }
}

// A requirement, phase, or workstream newly chosen and gone since: the task is read again (gone
// too, the page's not-found); there, the lists reload, and each chosen one no longer in them goes
// back to what the task has, the first saying why.
const GONE = "What you chose isn't there any more. The list has been reloaded; choose again."
const LINKS = ['requirement_id', 'phase_id', 'workstream_id'] as const
async function notFound(error: ApiError) {
  const sent = LINKS.filter((field) => field in changed.value)
  if (!sent.length) return emit('gone')
  try {
    await api(
      client.GET('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.project.key, number: base.number } },
      }),
    )
  } catch (again) {
    if (again instanceof ApiError && again.status === 404) return emit('gone')
    return focus(errors.apply(error))
  }
  await lists.run()
  const listed = {
    requirement_id: lists.data.value?.requirements,
    phase_id: lists.data.value?.phases,
    workstream_id: lists.data.value?.workstreams,
  }
  const missing = sent.filter(
    (field) => !listed[field]?.some((item) => item.id === values.value[field]),
  )
  for (const field of missing) values.value[field] = base[field] ?? NONE
  await focus(missing[0] ? errors.invalidate(missing[0], GONE) : errors.apply(error))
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
    <!-- The lists the planning fields choose from couldn't load: said here, with Try again, the
         fields meanwhile offering only what the task has (UI-FRM-7). -->
    <ErrorState
      v-if="lists.error.value && !lists.data.value"
      :key="lists.failures.value"
      :live="retried"
      :thing="listsThing"
      :error="lists.error.value"
      :pending="lists.loading.value"
      @retry="retryLists"
    />
    <!-- The fields in the details' groups, each where its value is in the read view, with the
         facts that stay as they are (the reporter, the restriction) in theirs (F17, DL-451). -->
    <ItemDetails>
      <DetailsGroup heading="Overview">
        <SelectField
          :id="`${PREFIX}-type`"
          ref="typeField"
          v-model="values.type"
          label="Type"
          :options="types"
          :error="errors.fieldErrors.value.type"
          @update:model-value="errors.clearField('type')"
        />
        <PriorityField
          v-model="values.priority"
          :prefix="PREFIX"
          :error="errors.fieldErrors.value.priority"
          @edit="errors.clearField('priority')"
        />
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
        <RequirementPicker
          v-if="readsRequirements"
          :id="`${PREFIX}-requirement_id`"
          v-model="values.requirement_id"
          label="Requirement"
          :options="requirementOptions"
          :help="listsHelp ?? 'The requirement this task delivers, if any.'"
          :disabled="!lists.data.value && !lists.error.value"
          :error="errors.fieldErrors.value.requirement_id"
          @update:model-value="errors.clearField('requirement_id')"
        />
        <slot v-else name="requirement" />
        <slot name="restriction" />
      </DetailsGroup>
      <DetailsGroup heading="People">
        <PersonPicker
          :id="`${PREFIX}-assignee_id`"
          v-model="values.assignee"
          label="Assignee"
          help="Empty for unassigned."
          :error="errors.fieldErrors.value.assignee_id"
          :search="searchPeople"
          @failed="searchFailed"
          @update:model-value="errors.clearField('assignee_id')"
        />
        <PersonPicker
          :id="`${PREFIX}-reviewer_id`"
          v-model="values.reviewer"
          label="Reviewer"
          :error="errors.fieldErrors.value.reviewer_id"
          :search="searchPeople"
          @failed="searchFailed"
          @update:model-value="errors.clearField('reviewer_id')"
        />
        <PersonPicker
          v-if="reassigns"
          :id="`${PREFIX}-reporter_id`"
          v-model="values.reporter"
          label="Reporter"
          required
          :error="errors.fieldErrors.value.reporter_id"
          :search="searchPeople"
          @failed="searchFailed"
          @update:model-value="errors.clearField('reporter_id')"
        />
        <slot v-else name="reporter" />
      </DetailsGroup>
      <DetailsGroup heading="Planning">
        <SelectField
          :id="`${PREFIX}-phase_id`"
          v-model="values.phase_id"
          label="Phase"
          :options="phaseOptions"
          :help="
            listsHelp ??
            (lists.data.value?.phases.length ? undefined : 'This project has no phases yet.')
          "
          :error="errors.fieldErrors.value.phase_id"
          @update:model-value="errors.clearField('phase_id')"
        />
        <SelectField
          :id="`${PREFIX}-workstream_id`"
          v-model="values.workstream_id"
          label="Workstream"
          :options="workstreamOptions"
          :help="
            listsHelp ??
            (lists.data.value?.workstreams.length
              ? undefined
              : 'This project has no live workstreams.')
          "
          :error="errors.fieldErrors.value.workstream_id"
          @update:model-value="errors.clearField('workstream_id')"
        />
        <DateField
          :id="`${PREFIX}-start_date`"
          v-model="values.start_date"
          label="Start date"
          help="YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.start_date"
          @update:model-value="errors.clearField('start_date')"
        />
        <DateField
          :id="`${PREFIX}-due_date`"
          v-model="values.due_date"
          label="Due date"
          help="YYYY-MM-DD, or pick it."
          :error="errors.fieldErrors.value.due_date"
          @update:model-value="errors.clearField('due_date')"
        />
        <NumberField
          :id="`${PREFIX}-time_estimate`"
          v-model="values.time_estimate"
          label="Estimate"
          help="Points or hours, as your project counts them."
          :error="errors.fieldErrors.value.time_estimate"
          @update:model-value="errors.clearField('time_estimate')"
        />
        <NumberField
          :id="`${PREFIX}-time_taken`"
          v-model="values.time_taken"
          label="Time taken"
          help="In the estimate's unit."
          :error="errors.fieldErrors.value.time_taken"
          @update:model-value="errors.clearField('time_taken')"
        />
      </DetailsGroup>
    </ItemDetails>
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
