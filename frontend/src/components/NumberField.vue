<script setup lang="ts">
// A labelled number (DL-438): PrimeVue's InputNumber, the model the API's decimal string (or null
// when empty). No grouping and no cap on its decimals, so what's typed is what's sent: the server
// checks its limits (DL-411, a 422 shown on the field), never a keystroke dropped here.
import InputNumber from 'primevue/inputnumber'
import { computed } from 'vue'

import FormField from './FormField.vue'

const props = withDefaults(
  defineProps<{ id: string; label: string; help?: string; error?: string }>(),
  { help: undefined, error: undefined },
)
const model = defineModel<string | null>({ required: true })

const asNumber = computed<number | null>({
  get: () => (model.value === null ? null : Number(model.value)),
  set: (value) => (model.value = value === null ? null : String(value)),
})

defineExpose({ focus: () => document.getElementById(props.id)?.focus() })
</script>

<template>
  <FormField :id="id" :label="label" :help="help" :error="error">
    <template #default="{ describedBy, invalid }">
      <InputNumber
        v-model="asNumber"
        :input-id="id"
        mode="decimal"
        :min-fraction-digits="0"
        :max-fraction-digits="20"
        :use-grouping="false"
        :invalid="invalid"
        :pt="{
          pcInputText: {
            root: {
              'aria-invalid': invalid ? 'true' : undefined,
              'aria-describedby': describedBy,
              autocomplete: 'off',
            },
          },
        }"
        :input-class="[
          'min-h-(--control-height) w-full',
          invalid ? 'border-2 border-tone-danger-edge' : '',
        ]"
        class="w-full max-w-80"
      />
    </template>
  </FormField>
</template>
