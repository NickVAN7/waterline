<script setup lang="ts">
// A saved filter's name (DL-450): one dialog for saving the filter bar's setup and for renaming a
// saved filter, its title, button, and request the caller's (`open`). The server validates (a
// blank name, one already used on that list, UI-FRM-4); a 404 means it's gone (a rename of one
// deleted elsewhere, or a project no longer open), which the caller hears as `gone`.
import { nextTick, ref } from 'vue'

import { ApiError } from '@/api/client'
import Button from '@/components/Button.vue'
import FormAlert from '@/components/FormAlert.vue'
import ModalDialog from '@/components/ModalDialog.vue'
import TextField from '@/components/TextField.vue'
import { dismissToSubmit, retryFromSubmit, useFormErrors } from '@/composables/useFormErrors'

export type NameRequest = {
  title: string
  button: string
  name?: string
  /** Sends the name; resolves once saved. */
  send: (name: string) => Promise<unknown>
}

defineProps<{ fallbackFocus?: () => void }>()
const emit = defineEmits<{ saved: [name: string]; gone: [] }>()

const request = ref<NameRequest>({ title: '', button: '', send: async () => undefined })
const name = ref('')
const pending = ref(false)
const status = ref('')
// The API names its problems on `project_id` too (a project no longer open): the alert says them.
const errors = useFormErrors({ name: 'Name' })

const dialog = ref<InstanceType<typeof ModalDialog>>()
const alertBox = ref<InstanceType<typeof FormAlert>>()
const nameField = ref<InstanceType<typeof TextField>>()
const formElement = ref<HTMLFormElement>()

async function open(next: NameRequest): Promise<void> {
  request.value = next
  name.value = next.name ?? ''
  errors.reset()
  status.value = ''
  await dialog.value?.open()
}

async function focus(target: string) {
  await nextTick()
  if (target === 'name') nameField.value?.focus()
  else alertBox.value?.focus()
}

async function submit(): Promise<void> {
  if (pending.value) return
  const empty = errors.requireFilled({ name: name.value.trim() })
  if (empty) return focus(empty)
  pending.value = true
  status.value = 'Saving…'
  try {
    await request.value.send(name.value)
    status.value = ''
    dialog.value?.close()
    emit('saved', name.value.trim())
  } catch (error) {
    status.value = ''
    if (error instanceof ApiError && error.status === 404) {
      dialog.value?.close()
      emit('gone')
      return
    }
    await focus(errors.apply(error))
  } finally {
    pending.value = false
  }
}

const retry = retryFromSubmit(formElement, submit)
const dismissed = () => dismissToSubmit(errors, formElement)

defineExpose({ open })
</script>

<template>
  <ModalDialog ref="dialog" :title="request.title" :fallback-focus="fallbackFocus">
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
        id="saved-filter-name"
        ref="nameField"
        v-model="name"
        label="Name"
        required
        :error="errors.fieldErrors.value.name"
        @update:model-value="errors.clearField('name')"
      />
      <div class="flex flex-wrap gap-3">
        <Button type="submit" :pending="pending">{{ request.button }}</Button>
        <Button variant="secondary" @click="dialog?.close()">Cancel</Button>
      </div>
      <p class="sr-only" aria-live="polite">{{ errors.announcement.value || status }}</p>
    </form>
  </ModalDialog>
</template>
