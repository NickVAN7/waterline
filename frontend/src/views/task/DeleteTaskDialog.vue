<script setup lang="ts">
// Deleting a task (design-doc §9, DL-287, DL-454): a confirmation, so it opens on Cancel
// (UI-FRM-14). The task moves to Trash with its subtasks. Deleted: it closes without returning
// focus, since the host moves on (`deleted`). A 403 tells the host (`refused`), which reloads what
// the user may do; a 404 (gone since it loaded) closes and tells it too (`gone`).
import { nextTick, ref } from 'vue'

import { api, ApiError, client } from '@/api/client'
import type { components } from '@/api/schema'
import Button from '@/components/Button.vue'
import FormAlert from '@/components/FormAlert.vue'
import ModalDialog from '@/components/ModalDialog.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'

type Task = components['schemas']['TaskRead']

const props = defineProps<{ projectKey: string; fallbackFocus?: () => void }>()
const emit = defineEmits<{ deleted: [id: string]; refused: []; gone: [] }>()

const shown = ref<Task>()
const pending = ref(false)
const status = ref('')
const errors = useFormErrors({})

const dialog = ref<InstanceType<typeof ModalDialog>>()
const alertBox = ref<InstanceType<typeof FormAlert>>()
const formElement = ref<HTMLFormElement>()

const id = () => `${props.projectKey}-TA-${shown.value?.number ?? ''}`

async function open(task: Task): Promise<void> {
  shown.value = task
  errors.reset()
  status.value = ''
  await dialog.value?.open()
}

async function submit(): Promise<void> {
  if (pending.value || !shown.value) return
  errors.reset()
  pending.value = true
  status.value = 'Deleting the task…'
  try {
    await api(
      client.DELETE('/api/projects/{key}/tasks/{number}', {
        params: { path: { key: props.projectKey, number: shown.value.number } },
      }),
    )
    status.value = ''
    dialog.value?.close({ returnFocus: false })
    emit('deleted', id())
  } catch (error) {
    status.value = ''
    if (error instanceof ApiError && error.status === 404) {
      dialog.value?.close()
      emit('gone')
      return
    }
    errors.apply(error)
    await nextTick()
    alertBox.value?.focus()
    if (error instanceof ApiError && error.status === 403) emit('refused')
  } finally {
    pending.value = false
  }
}

const retry = retryFromSubmit(formElement, submit)
const dismissed = () => dismissToSubmit(errors, formElement)

defineExpose({ open })
</script>

<template>
  <ModalDialog ref="dialog" :title="`Delete ${id()}?`" :fallback-focus="fallbackFocus">
    <form ref="formElement" novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <FormAlert
        v-if="errors.alert.value"
        :key="errors.alertKey.value"
        ref="alertBox"
        :alert="errors.alert.value"
        @dismiss="dismissed"
        @retry="retry"
      />
      <p class="m-0">
        “{{ shown?.title }}” moves to the project's Trash, where it can be restored.
      </p>
      <p v-if="shown && shown.subtasks_total > 0" class="m-0">Its subtasks go with it.</p>
      <div class="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="danger" :pending="pending" pending-label="Deleting…"
          >Delete task</Button
        >
        <Button variant="secondary" data-autofocus @click="dialog?.close()">Cancel</Button>
      </div>
      <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
    </form>
  </ModalDialog>
</template>
