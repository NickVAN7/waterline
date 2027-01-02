<script setup lang="ts">
// A project's restriction fields (design-doc §3.1), in the create dialog and in settings: the
// level, each with its description, and the group's 422 (GroupError). The categories aren't
// shown (DL-485). The group's id is `{prefix}-restriction-level`, for focus after a failed
// submit. A requirement's dialog uses it too, its None inheriting the project's level
// (`noneDescription`, DL-265).
import { computed } from 'vue'

import type { components } from '@/api/schema'
import { NO_RESTRICTION, RESTRICTION_LEVEL } from '@/app/labels'
import GroupError from '@/components/GroupError.vue'

type Level = components['schemas']['RestrictionLevel']

const props = defineProps<{
  prefix: string
  levelError?: string
  // An item's None, which inherits the project's level (DL-265).
  noneDescription?: string
}>()
const emit = defineEmits<{ editLevel: [] }>()

const level = defineModel<Level | ''>('level', { required: true })

const LEVELS = computed(() => [
  {
    value: '' as const,
    ...NO_RESTRICTION,
    description: props.noneDescription ?? NO_RESTRICTION.description,
  },
  ...(Object.keys(RESTRICTION_LEVEL) as Level[]).map((value) => ({
    value,
    ...RESTRICTION_LEVEL[value],
  })),
])
</script>

<template>
  <fieldset
    :id="`${prefix}-restriction-level`"
    tabindex="-1"
    :aria-describedby="levelError ? `${prefix}-level-error` : undefined"
    :aria-invalid="levelError ? 'true' : undefined"
    class="m-0 flex flex-col gap-2 border-0 p-0"
  >
    <legend class="mb-2 font-medium">Restriction</legend>
    <label v-for="choice in LEVELS" :key="choice.value" class="flex items-start gap-2">
      <input
        v-model="level"
        type="radio"
        :name="`${prefix}-level`"
        :value="choice.value"
        class="size-(--target-min) shrink-0"
        @change="emit('editLevel')"
      />
      <span class="flex flex-col">
        <span class="font-medium">{{ choice.label }}</span>
        <span class="text-sm text-text-muted">{{ choice.description }}</span>
      </span>
    </label>
    <GroupError :id="`${prefix}-level-error`" :error="levelError" />
  </fieldset>
</template>
