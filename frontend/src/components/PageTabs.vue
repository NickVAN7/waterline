<script setup lang="ts">
// A page's tabs (UI-SHL-16): links to pages, not `role="tab"`, in a nav named by `label`. The page
// says which is `current`. They wrap at 320px (UI-SHL-7).
import type { RouteLocationRaw } from 'vue-router'

import { TAB, TAB_CURRENT, TAB_OTHER, TAB_STRIP } from './tabLook'

defineProps<{
  label: string
  tabs: { label: string; to: RouteLocationRaw; current: boolean }[]
}>()
</script>

<template>
  <nav :aria-label="label" :class="TAB_STRIP">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.label"
      :to="tab.to"
      :aria-current="tab.current ? 'page' : undefined"
      :class="[TAB, tab.current ? TAB_CURRENT : TAB_OTHER]"
      >{{ tab.label }}</RouterLink
    >
  </nav>
</template>
