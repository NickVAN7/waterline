<script setup lang="ts">
// One task's card on the board, drawn inside SVAR's card (`TaskBoard`'s `cardContent`, whose
// padding it has): its ID,
// title, the priority and severity badges (UI-FBK-5), and the assignee. Nothing in it is
// focusable: the card itself is the Tab stop, and a control inside it would be unreachable
// (SVAR's Enter and Space select the card, guide §7.1) and nested in its button (axe).
import type { components } from '@/api/schema'
import { PRIORITY_BADGE, SEVERITY } from '@/app/labels'

import Badge from './Badge.vue'

type TaskItem = components['schemas']['TaskItem']

// SVAR also passes `cardShape`, unused here: kept off the root element.
defineOptions({ inheritAttrs: false })
const props = defineProps<{ card: { id: string; task: TaskItem; displayId: string } }>()
const priority = () => PRIORITY_BADGE[props.card.task.priority]
const severity = () => (props.card.task.severity ? SEVERITY[props.card.task.severity] : undefined)
</script>

<template>
  <div class="flex flex-col gap-2 text-sm">
    <span class="font-mono text-text-muted">{{ card.displayId }}</span>
    <span class="font-medium text-text">{{ card.task.title }}</span>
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
