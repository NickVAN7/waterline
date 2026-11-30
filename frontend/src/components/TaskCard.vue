<script lang="ts">
import type { InjectionKey, Ref } from 'vue'

/** The task open in the side panel, from `TaskBoard`: its card says so. */
export const OPEN_TASK: InjectionKey<Ref<number | null>> = Symbol('open task')
</script>

<script setup lang="ts">
// One task's card on the board, drawn inside SVAR's card (`TaskBoard`'s `cardContent`, whose
// padding it has): its ID,
// title, the priority and severity badges (UI-FBK-5), and the assignee. Nothing in it is
// focusable: the card itself is the Tab stop, and a control inside it would be unreachable
// (SVAR's Enter and Space select the card, guide §7.1) and nested in its button (axe).
import { inject } from 'vue'

import type { components } from '@/api/schema'
import { PRIORITY_BADGE, SEVERITY } from '@/app/labels'

import Badge from './Badge.vue'
import Icon from './Icon.vue'

type TaskItem = components['schemas']['TaskItem']

// SVAR also passes `cardShape`, unused here: kept off the root element.
defineOptions({ inheritAttrs: false })
const props = defineProps<{ card: { id: string; task: TaskItem; displayId: string } }>()
const priority = () => PRIORITY_BADGE[props.card.task.priority]
const severity = () => (props.card.task.severity ? SEVERITY[props.card.task.severity] : undefined)
const openTask = inject(OPEN_TASK, null)
// Marked by more than its fill, as the backlog's open row (DL-324): the word and a bold title.
const open = () => openTask?.value === props.card.task.number
</script>

<template>
  <div class="flex flex-col gap-2 text-sm">
    <span class="flex items-center gap-2">
      <span class="font-mono text-text-muted">{{ card.displayId }}</span>
      <span v-if="open()" class="inline-flex items-center gap-1 text-text-muted"
        ><Icon name="panel" />Open</span
      >
    </span>
    <span :class="['text-text', open() ? 'font-semibold' : 'font-medium']">{{
      card.task.title
    }}</span>
    <span v-if="priority() || severity()" class="flex flex-wrap gap-2">
      <Badge v-if="priority()" :tone="priority()!.tone" :icon="priority()!.icon">{{
        priority()!.label
      }}</Badge>
      <Badge v-if="severity()" :tone="severity()!.tone" :icon="severity()!.icon"
        ><span class="sr-only">Severity </span>{{ severity()!.label }}</Badge
      >
    </span>
    <span class="text-text-muted">{{ card.task.assignee_name ?? 'Unassigned' }}</span>
  </div>
</template>
