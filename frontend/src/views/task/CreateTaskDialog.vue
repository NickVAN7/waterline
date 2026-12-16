<script setup lang="ts">
// Creating a task in a dialog (S3-C22, DL-434; UI-SHL-12): the create form, with **Open as a full
// page**, which carries what was typed to `…/tasks/new` (and where it was opened, for its Cancel).
// Opened from the Tasks header or a requirement's **Add task** (its requirement pre-filled, and
// named under the title). It loads the project's requirements for its Requirement field, for those
// who may read them, while the form is filled. Created, it lands on the Tasks tab it came from
// (`landOn`) with the new task open (`?open=TA-n`), its search and filters cleared so the task is
// in the list, and tells its host (`created`), whose list reloads. The host hears of a 403
// (`refused`) and of a gone requirement (`stale`).
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api, client } from '@/api/client'
import type { components } from '@/api/schema'
import Button from '@/components/Button.vue'
import ModalDialog from '@/components/ModalDialog.vue'
import { allows } from '@/composables/allowedActions'
import { useLoad } from '@/composables/useLoad'

import CreateTaskForm from './CreateTaskForm.vue'
import type { TaskDraft, TasksTab } from './draft'

type Project = components['schemas']['ProjectRead']
type Task = components['schemas']['TaskRead']

const props = defineProps<{
  project: Project
  /** The Tasks tab a created task lands on; the backlog from a requirement. */
  landOn: TasksTab
  fallbackFocus?: () => void
}>()
// `dismissed`: closed without creating (Cancel, Esc), for a host that waited to reload.
const emit = defineEmits<{ created: [task: Task]; refused: []; stale: []; dismissed: [] }>()

const route = useRoute()
const router = useRouter()
const dialog = ref<InstanceType<typeof ModalDialog>>()
const form = ref<InstanceType<typeof CreateTaskForm>>()
// Each opening starts the form afresh, with the requirement it was opened for, if any.
const openings = ref(0)
const draft = ref<TaskDraft>()
// The requirement it was opened for, by its ID and title: said under the title while the form
// still has it chosen.
const forRequirement = ref('')
const presetId = ref('')
const stillFor = computed(
  () => !!forRequirement.value && form.value?.values.requirement_id === presetId.value,
)

const readsRequirements = computed(() => allows(props.project, 'requirement.view'))
const requirements = useLoad(() =>
  api(
    client.GET('/api/projects/{key}/requirements', {
      params: { path: { key: props.project.key } },
    }),
  ),
)

/** Opens it afresh; `requirementId` pre-fills the requirement (a requirement's Add task), named
 * by `requirementName` under the title. */
async function open(requirementId?: string, requirementName = ''): Promise<void> {
  openings.value += 1
  made = false
  forRequirement.value = requirementId ? requirementName : ''
  presetId.value = requirementId ?? ''
  draft.value = requirementId
    ? {
        title: '',
        description_md: '',
        type: props.project.task_types[0] ?? 'feature',
        priority: 'medium',
        requirement_id: requirementId,
      }
    : undefined
  if (readsRequirements.value) void requirements.run()
  await dialog.value?.open()
}

// Where the task opens: the tab it came from, without its search and filters, which a new task
// (To do, no assignee) may not match: it's in the list, selected (DL-434).
function landing(task: Task) {
  return {
    name: props.landOn,
    params: { key: props.project.key },
    query: { open: `TA-${task.number}` },
  }
}

// Focus goes to the task that opens, not back to New task.
let made = false
async function created(task: Task) {
  made = true
  dialog.value?.close({ returnFocus: false })
  emit('created', task)
  await router.push(landing(task))
}

// Not while a create is sending: the page it lands on would hold a draft already created.
async function expand() {
  if (form.value!.pending) return
  const values = { ...form.value!.values }
  dialog.value?.close({ returnFocus: false })
  await router.push({
    name: 'project-task-new',
    params: { key: props.project.key },
    state: { draft: values, from: props.landOn, back: route.fullPath },
  })
}

// Try again inside the dialog: the page's heading behind it is inert, so on success focus goes to
// the Requirement field (the button has gone); a failure keeps it on Try again.
async function retryRequirements() {
  await requirements.run()
  if (requirements.data.value) form.value?.focusRequirement()
}

defineExpose({ open })
</script>

<template>
  <ModalDialog
    ref="dialog"
    title="Create a task"
    :fallback-focus="fallbackFocus"
    @close="!made && emit('dismissed')"
  >
    <p v-if="stillFor" class="m-0 mb-4 text-text-muted">For {{ forRequirement }}</p>
    <CreateTaskForm
      ref="form"
      :key="openings"
      :project="project"
      :reads-requirements="readsRequirements"
      :requirements="requirements.data.value?.items ?? null"
      :requirements-failures="requirements.error.value ? requirements.failures.value : 0"
      :requirements-error="requirements.error.value"
      :requirements-pending="requirements.loading.value"
      :preset-name="forRequirement"
      :draft="draft"
      @created="created"
      @refused="emit('refused')"
      @stale="
        () => {
          void requirements.run()
          emit('stale')
        }
      "
      @retry-requirements="retryRequirements"
    >
      <Button variant="secondary" @click="expand">Open as a full page</Button>
      <Button variant="secondary" @click="dialog?.close()">Cancel</Button>
    </CreateTaskForm>
  </ModalDialog>
</template>
