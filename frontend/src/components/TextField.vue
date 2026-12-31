<script setup lang="ts">
// A labelled text input (UI-FRM-1 to UI-FRM-5); `focus()` is for moving focus to it after a
// failed submit (UI-FRM-6).
import { ref } from 'vue'

import FormField from './FormField.vue'

withDefaults(
  defineProps<{
    id: string
    label: string
    type?: 'text' | 'email'
    autocomplete?: string
    required?: boolean
    /** Takes focus, to read and copy, but isn't edited. */
    readonly?: boolean
    help?: string
    error?: string
    /** Ids of text outside the field that describes it (a dialog step's text, DL-118). */
    describedBy?: string
  }>(),
  {
    type: 'text',
    autocomplete: undefined,
    required: false,
    readonly: false,
    help: undefined,
    error: undefined,
    describedBy: undefined,
  },
)

const model = defineModel<string>({ required: true })
const input = ref<HTMLInputElement>()
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <FormField
    :id="id"
    :label="label"
    :required="required"
    :help="help"
    :error="error"
    :described-by="describedBy"
  >
    <template #default="{ describedBy: ids, invalid }">
      <input
        :id="id"
        ref="input"
        v-model="model"
        :type="type"
        :name="id"
        :autocomplete="autocomplete"
        :readonly="readonly"
        :aria-required="required ? 'true' : undefined"
        :aria-invalid="invalid ? 'true' : undefined"
        :aria-describedby="ids"
        :class="[
          'min-h-(--control-height) w-full rounded-md px-3 placeholder:text-placeholder',
          readonly
            ? 'border border-border bg-disabled-bg text-text-muted'
            : [
                'bg-bg text-text',
                invalid ? 'border-2 border-tone-danger-edge' : 'border border-border',
              ],
        ]"
      />
    </template>
  </FormField>
</template>
