<script setup lang="ts">
// A searchable choice of one requirement (TD-143): `PersonPicker`'s combobox over options the form
// already has, found by any part of their text ("ERP-RQ-12 Refunds"), the form's "None" or "Top
// level" among them. Typing only searches: the value changes when an option is chosen, and a
// field left with nothing chosen shows again what it had.
import { computed, ref, watch } from 'vue'

import PersonPicker, { PERSON_PAGE, type Person, type PersonPage } from './PersonPicker.vue'

type Option = { value: string; label: string }

const props = defineProps<{
  id: string
  label: string
  options: Option[]
  help?: string
  error?: string
  disabled?: boolean
}>()
const model = defineModel<string>({ required: true })

const asPerson = ({ value, label }: Option): Person => ({ user_id: value, name: label, email: '' })
const current = computed(() => props.options.find((option) => option.value === model.value))
const chosen = ref<Person | null>(null)
function showCurrent() {
  chosen.value = current.value ? asPerson(current.value) : null
}
// By its text, not the object: the options are made again with each list.
watch([model, () => current.value?.label], showCurrent, { immediate: true })

function choose(person: Person | null) {
  chosen.value = person
  if (person) model.value = person.user_id
}

async function search(q: string, offset: number): Promise<PersonPage> {
  const found = props.options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
  const items = found.slice(offset, offset + PERSON_PAGE).map(asPerson)
  return { items, more: found.length - offset - items.length }
}

const picker = ref<InstanceType<typeof PersonPicker>>()
defineExpose({ focus: () => picker.value?.focus() })
</script>

<template>
  <PersonPicker
    :id="id"
    ref="picker"
    :model-value="chosen"
    :label="label"
    :help="help"
    :error="error"
    :disabled="disabled"
    :search="search"
    browse
    :noun="['requirement', 'requirements']"
    empty-text="No requirements match."
    @update:model-value="choose"
    @focusout="!chosen && showCurrent()"
  />
</template>
